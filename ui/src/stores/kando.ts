import {
    type AppClient,
    type EntryHash,
    type AgentPubKeyB64,
    type RoleName,
    encodeHashToBase64,
    type AgentPubKey,
    decodeHashFromBase64,
    type Timestamp,
    type DnaHash,
    HoloHashMap,
} from '@holochain/client';
import { SynStore,  SynClient} from '@holochain-syn/core';
import { BoardList } from '../boardList';
import { setMainBoardSource } from '../boardSource';
import TimeAgo from "javascript-time-ago"
import en from 'javascript-time-ago/locale/en'
import type { Uuid } from "../board";
import { derived, get, writable, type Unsubscriber, type Writable } from "svelte/store";
import type { ProfilesStore } from '@holochain-open-dev/profiles';
import { UngroupedName, type BoardState } from '../board';
import type { WeaveClient } from '@theweave/api';
import type { KanDoCloneManagerStore } from './cloneManager';
import { loadLevels, saveLevels } from "../notificationSettings";
import type { Level, NotificationLevels } from "../notifications";

// @ts-ignore
export const USING_FEEDBACK :boolean | undefined = window.__USING_FEEDBACK || (import.meta as any).env.VITE_USING_FEEDBACK

TimeAgo.addDefaultLocale(en)

const ZOME_NAME = 'syn'
export const ROLE_NAME = 'kando'

export enum SeenType {
    Tip="t",
    Comment="c",
}

export interface UIProps {
    showArchived: {[key: string]: boolean},
    showMenu: boolean,
    showFeedback: boolean,
    /** Shows the focus view of this group in place of the boards. */
    showFocus: boolean,
    tips: HoloHashMap<EntryHash,EntryHash>,
    latestComment: {[key: string]: Timestamp}
    /** The person's notification level for each event, see notifications.ts. */
    notifications: NotificationLevels
    showArchivedBoards: boolean
  }

export class KanDoStore {
    myAgentPubKeyB64: AgentPubKeyB64
    timeAgo = new TimeAgo('en-US')
    boardList: BoardList;
    updating = false
    synStore: SynStore;
    uiProps: Writable<UIProps>
    unsub: Unsubscriber
    weaveClient: WeaveClient
    client: AppClient

    constructor(
        public managerStore: KanDoCloneManagerStore,
        public profilesStore: ProfilesStore,
        public dnaHash: DnaHash,
        public roleName: RoleName,
        /** A store that another view embeds, such as the cross-group focus
         *  view: it sends no notifications and does not become this window's
         *  board source for search. */
        public embedded = false,
    ) {
        this.weaveClient = this.managerStore.weaveClient;
        this.client = this.managerStore.client;

        this.myAgentPubKeyB64 = encodeHashToBase64(this.client.myPubKey);
        this.synStore = new SynStore(new SynClient(this.client,this.roleName,ZOME_NAME), true)
        this.uiProps = writable({
            showArchived: {},
            showArchivedBoards: false,
            showMenu: true,
            showFeedback: USING_FEEDBACK,
            showFocus: false,
            tips: new HoloHashMap,
            latestComment: {},
            notifications: loadLevels(localStorage)
        })
        for (let i = 0; i < localStorage.length; i+=1){
            const key = localStorage.key(i)
            const [type, boardHashB64, cardId] = key.split(":")
            switch (type) {
                case SeenType.Tip:
                    const tipB64 = localStorage.getItem(key)
                    this.setSeenTip(decodeHashFromBase64(boardHashB64), decodeHashFromBase64(tipB64))
                    break;
                case SeenType.Comment:
                    const timestampStr = localStorage.getItem(key)
                    this.setLatestComment(decodeHashFromBase64(boardHashB64),cardId, parseInt(timestampStr))
                    break;
            }
        }
        // The group's own window sends the notifications, so an embedded store's list gets no weave client.
        this.boardList = new BoardList(this.profilesStore, this.dnaHash, this.synStore, embedded ? undefined : this.weaveClient, derived(this.uiProps, props=>props.notifications))
        // Search and asset info in this window read the base cell's boards from this list
        if (this.roleName === ROLE_NAME && !embedded) setMainBoardSource(this.boardList)
        this.boardList.activeBoard.subscribe((board)=>{
            if (this.unsub) {
                this.unsub()
                this.unsub = undefined
            }
            if (board != undefined) {
                this.unsub = board.workspace.tip.subscribe((tip)=>{
                    if (tip.status == "complete" && tip.value) {
                        this.updateSeenTip(board.hash, tip.value.entryHash)
                    }
                })
            }
        })

    }

    /** Sets the level of one event, by its key in notifications.ts. */
    setNotificationLevel(key: string, level: Level) {
        this.setNotificationLevels({...get(this.uiProps).notifications, [key]: level})
    }

    setNotificationLevels(levels: NotificationLevels) {
        this.setUIprops({notifications: levels})
        saveLevels(localStorage, levels)
    }

    updateSeenTip(boardHash: EntryHash, tip:EntryHash) {
        if (boardHash && tip) {
            localStorage.setItem(`${SeenType.Tip}:${encodeHashToBase64(boardHash)}`, encodeHashToBase64(tip))
            this.setSeenTip(boardHash, tip)
        }
    }

    setSeenTip(boardHash:EntryHash, tip: EntryHash) {
        this.uiProps.update((n) => {
            n.tips.set(boardHash,tip)
            return n
        })
    }

    updateLatestComment(boardHash: EntryHash, cardId:Uuid, timestamp:Timestamp) {
        localStorage.setItem(`${SeenType.Comment}:${encodeHashToBase64(boardHash)}:${cardId}`, `${timestamp}`)
        this.setLatestComment(boardHash,cardId,timestamp)
    }

    setLatestComment(boardHash: EntryHash, cardId:Uuid, timestamp:Timestamp) {
        this.uiProps.update((n) => {
            n.latestComment[`${encodeHashToBase64(boardHash)}:${cardId}`] = timestamp
            return n
        })
    }

    getLatestComment(boardHash: EntryHash, cardId:Uuid) : Timestamp {
        return get(this.uiProps).latestComment[`${encodeHashToBase64(boardHash)}:${cardId}`]
    }

    setUIprops(props:{}) {
        this.uiProps.update((n) => {
            Object.keys(props).forEach(key=>n[key] = props[key])
            return n
        })
    }

    async setActiveBoard(hash: EntryHash | undefined) {
        const board = await this.boardList.setActiveBoard(hash)
        // let bgUrl = ""
        // if (board) {
        //     const state = board.state()
        //     if (state) {
        //         bgUrl = state.props.bgUrl
        //     }
        // }
        this.setUIprops({showMenu:false/*, bgUrl*/})
    }

    async closeActiveBoard(leave: boolean) {
        await this.boardList.closeActiveBoard(leave)
        this.setUIprops({showMenu:true, bgUrl:""})
    }


    async archiveBoard(documentHash: EntryHash) {
        const wasActive = this.boardList.archiveBoard(documentHash)
        if (wasActive ) {
            this.setUIprops({showMenu:true, bgUrl:""})
        }
    }

    get myAgentPubKey(): AgentPubKey {
        return this.client.myPubKey;
    }

    getCardGroupId(cardId: Uuid, state: BoardState) : Uuid  {
        const keyValPairs = Object.entries(state.grouping)
        for (const [gId, cardIds] of keyValPairs) {
            if (cardIds.includes(cardId)) {
                return gId
            }
        }
        return undefined
    }

    getCardGroupName(cardId: Uuid, state: BoardState) : string  {
        const gId = this.getCardGroupId(cardId, state)
        if (gId === "_") {
            return UngroupedName
        }
        const g = (state.groups.find((g)=>g.id == gId))
        if (g) {
            return g.name
        }
        return "Unknown"
    }

}
