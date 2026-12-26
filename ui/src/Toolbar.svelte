<script lang="ts">
  import Folk from "./Folk.svelte";
  import Search from './Search.svelte';
  import { getContext } from "svelte";
  import type { KanDoStore } from "./stores/kando";
  import SvgIcon from "./SvgIcon.svelte";
  import ExternalLink from './ExternalLink.svelte';
  import { toolId } from "./focusSource";
  import { isWeaveContext } from "@theweave/api";
  import { USING_FEEDBACK } from "./stores/kando";
  import type { KanDoCloneManagerStore } from "./stores/cloneManager";
  import AboutDialog from "./AboutDialog.svelte";
  import SettingsDialog from "./SettingsDialog.svelte";
  import CloneManagerShareDialog from "./CloneManagerShareDialog.svelte";
  
  const { getStore } :any = getContext("store");
  let store: KanDoStore = getStore();

  // In Moss a group's view can read only its own group, so My focus opens the
  // cross-group view, which reads every group. Outside Moss it shows here.
  const weave = store.weaveClient;
  let crossGroupTool: string | undefined;
  if (weave) toolId(weave).then((id) => (crossGroupTool = id));
  const openFocus = () => {
    if (weave && crossGroupTool) weave.openCrossGroupMain(crossGroupTool);
    else store.setUIprops({ showFocus: !$uiProps.showFocus });
  };

  const { getStore: getCloneManagerStore }: any = getContext("cloneManagerStore");
  const cloneManagerStore: KanDoCloneManagerStore = getCloneManagerStore();
  $: activeCell = cloneManagerStore.activeCellInfoNormalized;

  let aboutDialog
  let settingsDialog
  let shareDialog

  // In Moss the share button names the group, but only when there is more than one network to tell apart.
  let groupName: string | undefined
  let cellCount = 1
  if (weave) {
    //@ts-ignore  a group's view always has an appletHash
    weave.appletInfo(weave.renderInfo.appletHash)
      .then((info) => weave.groupProfile(info!.groupsHashes[0]))
      .then((profile) => (groupName = profile?.name));
    cloneManagerStore.list().then((cells) => (cellCount = cells.length));
  }
  $: activeName = $activeCell?.networkSeed ? $activeCell.displayName : groupName;

  $: uiProps = store.uiProps
  $: activeHash = store.boardList.activeBoardHash;
</script>

<div class='toolbar'>
  <div class="items">
    {#if $activeHash}
      {#if $uiProps.showMenu}
        <span style="display:flex;align-items:center;cursor:pointer" on:click={()=>{store.setUIprops({showMenu:false})}}><div class="close"  title="Hide Board Menu"><SvgIcon icon="faClose" size="20px" /></div></span>
      {:else}
        <div class="nav-button open" on:click={()=>{store.setUIprops({showMenu:true})}}  title="Show Board Menu"><SvgIcon size="20px" icon="faBars" /></div>
      {/if}
    {/if}
    <div class="nav-button focus-button" class:on={$uiProps.showFocus} title="My focus: cards assigned to you, or made by you and assigned to no one, in Active and Next columns"
      on:click={openFocus}>
      <SvgIcon icon="faBullseye" size=20px />
    </div>
  </div>
  <div class="items"><Search></Search></div>
  <div class="items">
    {#if isWeaveContext()}
      <div class="tool-button share" title="Share this network" on:click={()=>shareDialog.open()}>
        {#if cellCount > 1 && activeName}<span>{activeName}</span>{/if}
        <SvgIcon icon="faShare" size="18px"/>
      </div>
    {/if}
    {#if USING_FEEDBACK}
      <sl-button size="small" pill on:click={()=>store.setUIprops({showFeedback:!$uiProps.showFeedback})}>My Feedback Items</sl-button>
    {/if}
    <ExternalLink href="https://github.com/holochain-apps/kando/issues" title="Report a problem in our GitHub repo">
      <div class="tool-button"><SvgIcon icon="faBug" size=20px /></div>
    </ExternalLink>
    <div class="tool-button" title="About KanDo!" on:click={()=>aboutDialog.open()}><SvgIcon icon="info" size="20px"/></div>
    <div class="tool-button" title="Settings" on:click={()=>settingsDialog.open()}><SvgIcon icon="faCog" size="20px"/></div>
    <Folk></Folk>
  </div>
</div>

<AboutDialog bind:this={aboutDialog} />
<SettingsDialog bind:this={settingsDialog} />
{#if isWeaveContext()}
  <CloneManagerShareDialog bind:this={shareDialog} cell={$activeCell} name={activeName}/>
{/if}

<style>
  .board-name {
    font-size: 20px;
  }

  .bug-link {
    padding: 8px 8px;
    display: flex;
    border-radius: 50%;
  }
  a:hover.bug-link {
    background-color: #ddd;
  }
  .toolbar {
    background: var(--kd-chrome);
    /* An accent line in dark themes, none otherwise. */
    box-shadow: inset 0 -2px 0 var(--kd-chrome-line, transparent);
    align-items: center;
    justify-content: space-between;
    color: var(--kd-chrome-text);
    height: 50px;
    position: relative;
    z-index: 250;
    display: flex;
  }

  .close, .open {
    color: var(--kd-chrome-text);
    margin-left: 15px;
    width: 30px;
    height: 30px;
  }
  
  .open {
    margin-left: 10px;
  }

  /* Icons draw in the text color, which app.css sets on every .nav-button. */
  .toolbar :global(.nav-button),
  .toolbar :global(.nav-button:hover),
  .toolbar :global(.share span) {
    color: var(--kd-chrome-text);
  }
  .focus-button {
    color: var(--kd-chrome-text);
    margin-left: 10px;
    display: flex;
    padding: 8px;
    border-radius: 50%;
    cursor: pointer;
  }
  .focus-button.on {
    background-color: color-mix(in srgb, var(--kd-chrome-text) 25%, transparent);
  }
  .tool-button {
    color: var(--kd-chrome-text);
    display: flex;
    padding: 8px;
    border-radius: 50%;
    cursor: pointer;
  }
  .tool-button:hover {
    background-color: color-mix(in srgb, var(--kd-chrome-text) 15%, transparent);
  }
  .share {
    align-items: center;
    gap: 8px;
    font-weight: bold;
  }
  .share:has(span) {
    border-radius: 10px;
  }
  .items {
    margin-right: 6px;
    display: flex;
    flex: 0 0 auto;
    align-items: center;
  }
  
</style>