<script lang="ts">
    import { getContext } from "svelte";
    import { USING_FEEDBACK, type KanDoStore } from "./stores/kando";
    import type { EntryHash } from '@holochain/client';
    import GroupParticipants from './GroupParticipants.svelte';
    import NewBoardDialog from './NewBoardDialog.svelte';
    import SvgIcon from "./SvgIcon.svelte";
    import BoardMenuItem from "./BoardMenuItem.svelte";
    import { BoardType } from "./boardList";
    import { isWeaveContext } from "@theweave/api";
    import { UngroupedName } from "./board";
    import CloneManagerDialog from "./CloneManagerDialog.svelte";
    import NetworkTabs from "./NetworkTabs.svelte";
    export let wide = false

    let newBoardDialog
    let cloneManagerDialog
    let networkTabs

    const { getStore } :any = getContext('store');

    const store:KanDoStore = getStore();

    $: activeBoards = store.boardList.activeBoardHashes
    $: archivedBoards = store.boardList.archivedBoardHashes

    $: uiProps = store.uiProps

    const bgUrl = "none"

    const closeActiveCard = ()=> {
        store.boardList.setActiveCard(undefined)
    }

    const selectBoard = async (hash: EntryHash) => {
        store.setUIprops({showMenu:false})
        store.setActiveBoard(hash)
        closeActiveCard()
    }

    const unarchiveBoard = async (hash: EntryHash) => {
        store.boardList.unarchiveBoard(hash)
        selectBoard(hash)
    }

</script>

<div class="board-menu"
    class:wide={wide} >

    {#if !isWeaveContext() && !USING_FEEDBACK}
        <div class="networks">
            <NetworkTabs bind:this={networkTabs} />
            <div class="manage" on:click={()=>cloneManagerDialog.open()} title="Manage Networks"><SvgIcon icon="faCircleNodes" size="20px" color="var(--kd-chrome-text)"/></div>
        </div>
        <GroupParticipants/>
    {/if}
        <h3 class="type-header">Boards</h3>
        <div class="boards-section">
            <div class="new-board" on:click={()=>newBoardDialog.open()} title="New Board"><SvgIcon color="var(--kd-chrome-text)" size=25px icon=faSquarePlus style="margin-left: 15px;"/><span>New Board</span></div>
            {#if $activeBoards.status == "complete" && $activeBoards.value.length > 0}
                {#each $activeBoards.value as hash}
                    <div
                        on:click={()=>selectBoard(hash)}
                        class="board" >
                        <BoardMenuItem boardType={BoardType.active} boardHash={hash}></BoardMenuItem>
                        <div class="board-bg" style="background-image: url({bgUrl});"></div>
                    </div>
                {/each}
            {/if}
        </div>
    <!-- {#if $uiProps.recent.length > 0 || activeBoards}
        <h3 class="type-header">Active Boards</h3>
        <div class="boards-section">
            {#if $uiProps.recent.length > 0}
                {#each $uiProps.recent as boardHash }
                    <div class="board"
                        on:click={()=>{
                            selectBoard(decodeHashFromBase64(boardHash))
                        }}>
                            <BoardMenuItem boardType={BoardType.active} boardHash={hash}></BoardMenuItem>
                            <div class="board-bg" style="background-image: url({bgUrl});"></div>
                    </div>
                {/each}
            {/if}
            {#if activeBoards}
                {#each $boardList.boards as board }
                    {#if board.status !== "archived" && !$uiProps.recent.includes(board.hash)}
                        <div
                            on:click={()=>selectBoard(board.hash)}
                            class="board" id={board.hash}>
                            <BoardMenuItem boardType={BoardType.active} boardHash={hash}></BoardMenuItem>
                            <div class="board-bg" style="background-image: url({bgUrl});"></div>
                        </div>
                    {/if}
                {/each}
            {/if}
        </div>
    {/if} -->
    <div style="display:flex; align-items:center;margin-top:20px;">
        <h3 class="type-header">{UngroupedName} Boards</h3>
        <sl-checkbox
            style="margin-left:10px;color:var(--kd-menu-text);--sl-input-label-color:var(--kd-menu-text)"
            checked={$uiProps.showArchivedBoards}
            on:sl-input={(e)=>store.setUIprops({showArchivedBoards:e.target.checked})}
            >
            Show
        </sl-checkbox>
    </div>
    {#if $uiProps.showArchivedBoards}
        {#if $archivedBoards.status == "complete"}
            {#if $archivedBoards.value.length > 0}
                <div class="boards-section">
                    {#each $archivedBoards.value as hash}
                        <div
                            on:click={()=>unarchiveBoard(hash)}
                            class="board" >
                            <BoardMenuItem boardType={BoardType.archived} boardHash={hash}></BoardMenuItem>
                            <div class="board-bg" style="background-image: url({bgUrl});"></div>
                        </div>
                    {/each}
                </div>
            {:else}
                <p style="color:var(--kd-menu-text);margin-left:40px;">(no archived boards)</p>
            {/if}
        {/if}
    {/if}

    <NewBoardDialog bind:this={newBoardDialog}></NewBoardDialog>
</div>

{#if !isWeaveContext() && !USING_FEEDBACK}
    <CloneManagerDialog bind:this={cloneManagerDialog} onChange={() => networkTabs?.loadClones()} />
{/if}

<style>
    .wide {
        width: 100%;
    }
    .boards-section {
        display: flex;
        flex-wrap: wrap;
    }

    .board-menu {
        height: calc(100vh - 50px);
        overflow-y: auto;
        overflow-x: hidden;
        min-width: 330px;
        width: 330px;
        max-width: 0;
        display: flex;
        flex-direction: column;
        background: var(--kd-menu-bg);
        flex: 0 0 auto;
        align-items: flex-start;
        position: relative;
        padding: 15px;
    }

    .wide.board-menu {
        width: 100vw;
        height: calc(100vh - 50px);
    }


    .board-menu::-webkit-scrollbar {
        width: 10px;
        background-color: transparent;
    }

    .board-menu::-webkit-scrollbar-thumb {
        height: 5px;
        border-radius: 0;
        background: var(--kd-scrollbar);
        opacity: 1;
    }

    .wide {
        width: 100vw;
        max-width: 100vw;
    }

    .type-header {
        font-size: 16px;
        font-weight: normal;
        color: var(--kd-menu-text);
        margin-left: 5px;
    }

    .board-name {
        font-size: 16px;
        font-weight: bold;
    }

    .new-board {
        box-sizing: border-box;
        position: relative;
        width: 290px;
        height: 50px;
        background: var(--kd-menu-button);
        border: 1px solid color-mix(in srgb, var(--kd-chrome-text) 25%, transparent);
        color: var(--kd-chrome-text);
        display: flex;
        align-items: center;
        border-radius: 5px;
        font-size: 16px;
        font-weight: bold;
        transition: all .25s ease;
        top: 3px;
        padding: 15px 0;
        box-shadow: none;
    }

    .new-board:hover {
        cursor: pointer;
        padding: 15px 5px;
        width: 300px;
        border: 1px solid color-mix(in srgb, var(--kd-chrome-text) 40%, transparent);
        background: color-mix(in srgb, var(--kd-menu-button) 70%, black);
        margin: 0 -5px 0 -5px;
        box-shadow: 0px 4px 15px color-mix(in srgb, var(--kd-shadow) 80%, transparent);
    }

    .new-board span {
        color: var(--kd-chrome-text);
        display: block;
        padding: 0 15px;
    }

    .board {
        width: 290px;
        border-radius: 5px;
        padding: 10px;
        margin: 5px;
        transition: all .25s ease;
        border: 1px solid;
        background: linear-gradient(180deg, var(--kd-surface) 0%, color-mix(in srgb, var(--kd-surface) 78%, var(--kd-accent)) 100%);
        position: relative;
        display: block;
        box-shadow: 0px 4px 8px color-mix(in srgb, var(--kd-shadow) 80%, transparent);
    }

    .board:hover {
        cursor: pointer;
        z-index: 100;
        padding: 15px;
        width: 300px;
        background: linear-gradient(180deg, var(--kd-surface) 0%, var(--kd-surface) 100%);
        margin: 0 -10px 0 -5px;
        box-shadow: 0px 4px 14px color-mix(in srgb, var(--kd-shadow) 80%, transparent);
        z-index: 100;
    }

    .wide .board:hover {
        margin: 0 0 0 0;
    }

    .networks {
        display: flex;
        align-items: center;
        width: 100%;
        margin-bottom: 10px;
    }
    .manage {
        display: flex;
        margin-left: auto;
        padding-left: 10px;
        cursor: pointer;
    }

    .board-bg {
        position: absolute;
        z-index: 0;
        height: 100%;
        width: 100%;
        background-size: cover;
    }
</style>