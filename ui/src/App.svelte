<script lang="ts">
  import Controller from "./Controller.svelte";
  import ControllerCreate from "./ControllerCreate.svelte";
  import ControllerBoard from "./ControllerBoard.svelte";
  import ControllerCard from "./ControllerCard.svelte";
  import ControllerColumn from "./ControllerColumn.svelte";
  import ControllerBlockActiveBoards from "./ControllerBlockActiveBoards.svelte";
  import {
    AppWebsocket,
    AdminWebsocket,
    type AppClient,
    type AppWebsocketConnectionOptions,
  } from "@holochain/client";
  import "@shoelace-style/shoelace/dist/themes/light.css";
  // Applies under the `sl-theme-dark` class, which theme.ts sets when KanDo is drawn dark.
  import "@shoelace-style/shoelace/dist/themes/dark.css";
  import "./theme.css";
  import { applyHints, followSystemScheme } from "./theme";
  import "highlight.js/styles/github.css";
  import {
    WeaveClient,
    isWeaveContext,
    initializeHotReload,
    type WAL,
  } from "@theweave/api";
  import "@holochain-open-dev/profiles/dist/elements/profiles-context.js";
  import "@holochain-open-dev/profiles/dist/elements/profile-prompt.js";
  import "@holochain-open-dev/profiles/dist/elements/create-profile.js";
  import KDLogoIcon from "./icons/KDLogoIcon.svelte";
  import { appletServices } from "./we";
  import { parseContext } from "./walContext";
  import { USING_FEEDBACK } from "./stores/kando";
  import { KanDoCloneManagerStore } from "./stores/cloneManager";
  import { setContext } from "svelte";
  import { get } from "svelte/store";
  import NetworkOnboarding from "./NetworkOnboarding.svelte";
  import { saveDefaultProfile } from "./utils/defaultProfile";
  import { hashEqual } from "./utils/util";
  import FocusView from "./FocusView.svelte";
  import { commitPromptly } from "./board";

  /** How long an asset view waits after a change before it commits. */
  const PROMPT_COMMIT_MS = 1000;
  import { mossFocusInstances, type FocusInstance } from "./focusSource";
  import type { FocusItem } from "./focus";

  const appId = import.meta.env.VITE_APP_ID
    ? import.meta.env.VITE_APP_ID
    : "kando";
  const appPort = import.meta.env.VITE_APP_PORT
    ? import.meta.env.VITE_APP_PORT
    : 8888;
  const adminPort = import.meta.env.VITE_ADMIN_PORT;
  const url = `ws://localhost:${appPort}`;

  let client: AppClient;
  let weaveClient: WeaveClient;
  let kandoCloneManagerStore: KanDoCloneManagerStore | undefined = undefined;

  let connected = false;
  let appPhase: 'loading' | 'onboarding' | 'ready' = 'loading';

  let createView;

  enum RenderType {
    App,
    Hrl,
    CreateBoard,
    BlockActiveBoards,
    CrossGroup,
  }

  let renderType = RenderType.App;
  let wal: WAL;
  let mainViewWal: WAL | undefined;

  let initializationError
  /** In the cross-group view: the KanDo instance of every group. */
  let focusInstances: FocusInstance[] = [];

  initialize();

  async function initialize(): Promise<void> {
    try {
      if ((import.meta as any).env.DEV) {
        console.log("in DEV mode")
        try {
          await initializeHotReload();
        } catch (e) {
          console.warn(
            "Could not initialize applet hot-reloading. This is only expected to work in a We context in dev mode."
          );
        }
      }
      let tokenResp;
      if (!isWeaveContext()) {
        followSystemScheme(document.documentElement);
        console.log("adminPort is", adminPort);
        if (adminPort) {
          const url = `ws://localhost:${adminPort}`;
          console.log("connecting to admin port at:", url);
          const adminWebsocket = await AdminWebsocket.connect({
            url: new URL(url),
          });
          tokenResp = await adminWebsocket.issueAppAuthenticationToken({
            installed_app_id: appId,
          });
          const x = await adminWebsocket.listApps({});
          console.log("apps", x);
          const cellIds = await adminWebsocket.listCellIds();
          console.log("CELL IDS", cellIds);
          await adminWebsocket.authorizeSigningCredentials(cellIds[0]);
        }
        console.log("appPort and Id is", appPort, appId);
        const params: AppWebsocketConnectionOptions = { url: new URL(url), defaultTimeout: 240000 };
        if (tokenResp) params.token = tokenResp.token;
        client = await AppWebsocket.connect(params);
      } else {
        console.log("is Weave context")
        weaveClient = await WeaveClient.connect(appletServices);
        // KanDo follows the Moss theme, and each change of it, in every view.
        applyHints(document.documentElement, weaveClient.getUiHints());
        weaveClient.onUiHintsChange((hints) => applyHints(document.documentElement, hints));

        switch (weaveClient.renderInfo.type) {
          case "applet-view":
            switch (weaveClient.renderInfo.view.type) {
              case "main":
                // here comes your rendering logic for the main view.
                // If a WAL was passed (e.g. via openAppletMain from a board
                // link), remember it so we can open that board once loaded.
                mainViewWal = weaveClient.renderInfo.view.wal;
                break;
              // NOTE: the "block" AppletView variant was removed in @theweave/api 0.7
              // (AppletView is now only main | asset | creatable), so RenderType
              // .BlockActiveBoards is no longer reachable. Left in place with its
              // component in case blocks return to Moss.
              case "asset":
                if (!weaveClient.renderInfo.view.recordInfo) {
                  throw new Error(
                    "KanDo does not implement asset views pointing to DNAs instead of Records."
                  );
                } else {
                  switch (weaveClient.renderInfo.view.recordInfo.roleName) {
                    case "kando":
                      switch (
                        weaveClient.renderInfo.view.recordInfo.integrityZomeName
                      ) {
                        case "syn_integrity":
                          switch (
                            weaveClient.renderInfo.view.recordInfo.entryType
                          ) {
                            case "document":
                              renderType = RenderType.Hrl;
                              // Changes here must reach the person's other views soon.
                              commitPromptly(PROMPT_COMMIT_MS);
                              wal = weaveClient.renderInfo.view.wal;
                              break;
                            default:
                              throw new Error(
                                "Unknown entry type:" +
                                  weaveClient.renderInfo.view.recordInfo.entryType
                              );
                          }
                          break;
                        default:
                          throw new Error(
                            "Unknown integrity zome:" +
                              weaveClient.renderInfo.view.recordInfo
                                .integrityZomeName
                          );
                      }
                      break;
                    default:
                      throw new Error(
                        "Unknown role name:" +
                          weaveClient.renderInfo.view.recordInfo.roleName
                      );
                  }
                }
                break;
              case "creatable":
                switch (weaveClient.renderInfo.view.name) {
                  case "board":
                    renderType = RenderType.CreateBoard;
                    createView = weaveClient.renderInfo.view;
                }
                break;
              default:
                throw new Error("Unsupported applet-view type");
            }
            break;
          case "cross-group-view":
            if (weaveClient.renderInfo.view.type !== "main") {
              throw new Error("Unknown cross-group-view render type.");
            }
            // The focus view of every group. It reads each group's boards
            // itself, so it needs no clone manager or profile.
            renderType = RenderType.CrossGroup;
            // Cards edited here must reach the groups' own views soon.
            commitPromptly(PROMPT_COMMIT_MS);
            focusInstances = await mossFocusInstances(weaveClient);
            connected = true;
            return;
          default:
            throw new Error("Unknown render view type");
        }

        client = weaveClient.renderInfo.appletClient;
      }
      kandoCloneManagerStore = new KanDoCloneManagerStore(
        client,
        weaveClient
      );

      // In non-Weave mode, check if we need onboarding (no clone cells yet)
      if (!isWeaveContext()) {
        const hasClones = await kandoCloneManagerStore.hasClones();
        if (!hasClones) {
          appPhase = 'onboarding';
          connected = true;
          return;
        }
      }

      await kandoCloneManagerStore.activeStore.load();
      // If we were opened into the main view with a board WAL (e.g. via the
      // board-name link in a column asset), navigate to that board.
      if (mainViewWal) {
        let activeStore = get(kandoCloneManagerStore.activeStore);
        // The board can be in another network than the one last open: switch to it first.
        if (activeStore && !hashEqual(activeStore.dnaHash, mainViewWal.hrl[0])) {
          const cell = (await kandoCloneManagerStore.list()).find((c) => hashEqual(c.cellId[0], mainViewWal.hrl[0]));
          if (cell) {
            kandoCloneManagerStore.activate(cell.cellId);
            activeStore = await kandoCloneManagerStore.activeStore.load();
          }
        }
        await activeStore?.setActiveBoard(mainViewWal.hrl[1]);
        const target = parseContext(mainViewWal.context);
        if (target.kind === "card") activeStore?.boardList.setActiveCard(target.id);
      }
      appPhase = 'ready';
      connected = true;
    }
    catch (e) {
      initializationError = e
    }
  }

  /** Opens a card of the focus view on its board, in its group's own view. */
  const openFocusItem = (item: FocusItem) => {
    const appletHash = focusInstances.find((i) => i.id === item.groupId)?.appletHash;
    return appletHash ? weaveClient.openAppletMain(appletHash, item.wal) : weaveClient.openAsset(item.wal);
  };

  setContext("cloneManagerStore", {
    getStore: () => kandoCloneManagerStore,
  });

  async function onOnboardingComplete() {
    try {
      // Force reload the activeCellInfoNormalized first, then activeStore
      await kandoCloneManagerStore.activeCellInfoNormalized.load();
      await kandoCloneManagerStore.activeStore.load();
    } catch (err) {
      console.error("Error completing onboarding:", err);
    }
    appPhase = 'ready';
  }

  $: walTarget = parseContext(wal?.context);
  $: kandoStore = kandoCloneManagerStore?.activeStore;
  $: profilesStore = $kandoStore?.profilesStore;
  $: prof = profilesStore?.myProfile;
</script>

<svelte:head></svelte:head>
{#if connected && renderType == RenderType.CrossGroup}
  <div class="cross-group">
    <FocusView instances={focusInstances} weave={weaveClient} onOpen={openFocusItem} inlineEdit={true} />
  </div>
{:else if connected}
  {#if appPhase === 'onboarding'}
    <NetworkOnboarding
      cloneManagerStore={kandoCloneManagerStore}
      on:complete={onOnboardingComplete}
    />
  {:else if appPhase === 'ready'}
    <profiles-context store={profilesStore}>
      {#if $prof.status == "pending"}
        <div class="loading"><div class="loader"></div></div>
      {:else if $prof.status == "complete" && $prof.value == undefined}
        <div class="create-profile">
          {#if USING_FEEDBACK}
            <div class="welcome-text-feedback" >
              <h2 style="display:flex;justify-content:center">Welcome to the Moss feedback boards</h2>
              <p style="display:flex;justify-content:center">powered by <span style="margin-left:10px;width:100px;" class="logo-frame"><KDLogoIcon color="#3498db"/></span></p>
              <p style="display:flex;justify-content:center;font-size:110%;width:500px;">Our feedback system is public so the community can learn what others are saying about Moss and the various tools.  Thus that profile info you enter below will be visible to all Moss users.</p>
            </div>
          {:else}
            <div class="welcome-text">
              <div><KDLogoIcon /></div>
            </div>
          {/if}
          <create-profile on:profile-created={(e) => {
            if (e.detail?.profile) {
              saveDefaultProfile({
                nickname: e.detail.profile.nickname,
                avatar: e.detail.profile.fields?.avatar,
              });
            }
          }}></create-profile>
        </div>
      {:else if $prof.status == "error"}
        Error when loading profile: {$prof.error}
      {:else if renderType == RenderType.CreateBoard}
        <ControllerCreate
          view={createView}
          store={$kandoStore}
        ></ControllerCreate>
      {:else if renderType == RenderType.App}
        <Controller store={$kandoStore}
        ></Controller>
      {:else if renderType == RenderType.Hrl && walTarget.kind == "board"}
        <ControllerBoard
          board={wal.hrl[1]}
          store={$kandoStore}
        ></ControllerBoard>
      {:else if renderType == RenderType.Hrl && walTarget.kind == "column"}
        <ControllerColumn
          board={wal.hrl[1]}
          columnId={walTarget.id}
          store={$kandoStore}
        ></ControllerColumn>
      {:else if renderType == RenderType.Hrl && walTarget.kind == "card"}
        <ControllerCard
          board={wal.hrl[1]}
          cardId={walTarget.id}
          store={$kandoStore}
        ></ControllerCard>
      {:else if renderType == RenderType.BlockActiveBoards}
        <ControllerBlockActiveBoards
          store={$kandoStore}
        ></ControllerBlockActiveBoards>
      {/if}
    </profiles-context>
  {/if}
{:else}
  {#if initializationError}
    <div class="init-error">
      <h3>Initialization Error: </h3>
        {initializationError}
    </div>
  {:else}
    <div class="loading"><div class="loader"></div></div>
  {/if}
{/if}

<style>
  .cross-group {
    height: 100vh;
    display: flex;
  }
  .init-error {
    display:flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    margin-top: 100px;
  }
  .welcome-text {
    margin: 40px 10px 40px 10px;
    border-radius: 20px;
    background-color: #3498db;
    padding: 8%;
    width: 100%;
  }

  @media screen and (min-width: 475px) {
    .welcome-text {
      width: 150%;
    }
  }
  .welcome-text-feedback {
    margin-bottom:50px;
  }
  .create-profile {
    padding-top: 100px;
    margin-left: auto;
    margin-right: auto;
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  create-profile {
    box-shadow: 0px 10px 10px color-mix(in srgb, var(--kd-shadow) 15%, transparent);
  }
  :global(body) {
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  :global(.loading) {
    text-align: center;
    padding-top: 100px;
    display: flex;
    margin-left: auto;
    margin-right: auto;
    align-items: center;
  }
  :global(.loader) {
    border: 8px solid var(--kd-surface-sunken);
    border-radius: 50%;
    border-top: 8px solid var(--kd-accent);
    width: 50px;
    height: 50px;
    -webkit-animation: spin 2s linear infinite; /* Safari */
    animation: spin 2s linear infinite;
    display: inline-block;
  }
  @-webkit-keyframes spin {
    0% {
      -webkit-transform: rotate(0deg);
    }
    100% {
      -webkit-transform: rotate(360deg);
    }
  }
  @keyframes spin {
    0% {
      transform: rotate(0deg);
    }
    100% {
      transform: rotate(360deg);
    }
  }
</style>
