<script lang="ts">
  import { getContext } from "svelte";
  import '@shoelace-style/shoelace/dist/components/dialog/dialog.js';
  import SvgIcon from "./SvgIcon.svelte";
  import type { CellInfoNormalized, KanDoCloneManagerStore } from "./stores/cloneManager";
  import { CellType, type CellId } from "@holochain/client";
  import { hashEqual } from "./utils/util";
  import type { DnaJoiningInfo } from "./utils/dnaJoiningInfo";
  import { get } from "svelte/store";
  import CloneManagerCreateDialog from "./CloneManagerCreateDialog.svelte";
  import CloneManagerShareDialog from "./CloneManagerShareDialog.svelte";
  import CloneManagerJoinDialog from "./CloneManagerJoinDialog.svelte";
  
  let dialog;
  let newCloneDialog;
  let shareCloneDialog;
  let joinCloneDialog;
  let shareInstance: CellInfoNormalized | undefined;
  export let onChange: (() => void) | undefined = undefined;
  export const open = () => { dialog.show() };
  
  let instances: CellInfoNormalized[];
  let loading = true;
  let error;
  
  const { getStore }: any = getContext('cloneManagerStore');
  let cloneManagerStore: KanDoCloneManagerStore = getStore();
  
  async function listInstances() {
    loading = true;
    try {
      instances = await cloneManagerStore.list();
    } catch(e) {
      error = e;
    }
    loading = false;
  }
  
  const activate = (cellId: CellId) => cloneManagerStore.activate(cellId);
  const disable = async (cellId: CellId) => {
    await cloneManagerStore.disable(cellId);
    listInstances();
    onChange?.();
  };
  const enable = async (cellId: CellId) => {
    await cloneManagerStore.enable(cellId);
    listInstances();
    onChange?.();
  };
  const create = async (name: string, _useDefaultProfile: boolean) => {
    await cloneManagerStore.create(name);
    listInstances();
    onChange?.();
  };
  const share = (instance: CellInfoNormalized) => {
    shareInstance = instance;
    shareCloneDialog.open();
  };
  const join = async (joiningCode: DnaJoiningInfo, _useDefaultProfile: boolean) => {
    await cloneManagerStore.join(joiningCode.name, joiningCode.networkSeed);
    listInstances();
    onChange?.();
  };
  const isInstanceActive = (instance: CellInfoNormalized) => hashEqual(get(cloneManagerStore.activeDnaHash), instance.cellId[0]);
  
  listInstances();
</script>

<sl-dialog label="Networks" bind:this={dialog} width={1000} >
  <div style="display:flex;flex-direction:column">
    {#if loading}
    <div class="spinning" style="display:inline-block"> <SvgIcon icon=faSpinner></SvgIcon></div>
    {:else if instances && instances.length > 0}
    {#each instances as instance}
    <div style="display: flex; justify-content: space-between; align-items: center;" class={isInstanceActive(instance) ? "instance-active" : "instance-inactive"}>
      <div class={isInstanceActive(instance) ? "instance-active-name" : ""}>
        {instance.displayName}
      </div>
      <div class="button-container">
        {#if isInstanceActive(instance)}
        <div style="width: 30px; height: 30px; margin-left: 10px"></div>
        {:else if (instance.cellInfo.type === CellType.Cloned && instance.cellInfo.value.enabled) || 
          instance.cellInfo.type === CellType.Provisioned}
        <div class="details-button" title="Switch to this Network" on:click={() => activate(instance.cellId)}>
          <SvgIcon icon="faToggleOff" size="16px"/>
        </div>
        {/if}
        
        <div class="details-button" title="Share Joining Code" on:click={() => share(instance)}>
          <SvgIcon icon="faShare" size="16px"/>
        </div>
        
        {#if !isInstanceActive(instance) && instance.cellInfo.type === CellType.Cloned && instance.cellInfo.value.enabled}
        <div class="details-button" title="Disable Network" on:click={() => disable(instance.cellId)}>
          <SvgIcon icon="faStopCircle" size="16px"/>
        </div>
        {:else if instance.cellInfo.type === CellType.Cloned && instance.cellInfo.value.enabled === false}
        <div class="details-button" title="Enable Network" on:click={() => enable(instance.cellId)}>
          <SvgIcon icon="faPlayCircle" size="16px"/>
        </div>
        {:else}
        <div style="width: 30px; height: 30px; margin-left: 10px;"></div>
        {/if}
      </div>
    </div>
    {/each}          
    
    <div style="margin-top: 20px; width: 100%; display: flex; justify-content: space-between; align-items: center;">
      <div class="new-clone" on:click={()=>newCloneDialog.open()} on:keydown={()=>newCloneDialog.open()} title="New Network"><SvgIcon color="var(--kd-chrome-text)" size="25px" icon="faSquarePlus" style="margin-left: 15px;"/><span>New Network</span></div>
      <div class="new-clone" on:click={()=>joinCloneDialog.open()} on:keydown={()=>joinCloneDialog.open()} title="Join Network"><SvgIcon color="var(--kd-chrome-text)" size="25px" icon="personMail" style="margin-left: 15px;"/><span>Join Network</span></div>
    </div>
    {:else if error}
    Error: {error}
    {/if}
  </div>
  
</sl-dialog>

<CloneManagerCreateDialog bind:this={newCloneDialog} handleSave={create} />
<CloneManagerShareDialog bind:this={shareCloneDialog} cell={shareInstance} on:close={() => {shareInstance = undefined;}} />
<CloneManagerJoinDialog bind:this={joinCloneDialog} handleJoin={join} />
  
  <style>
    .new-clone {
      box-sizing: border-box;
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
    
    .new-clone:hover {
      cursor: pointer;
      padding: 15px 5px;
      border: 1px solid color-mix(in srgb, var(--kd-chrome-text) 40%, transparent);
      background: color-mix(in srgb, var(--kd-menu-button) 70%, black);
      margin: 0 -5px 0 -5px;
      box-shadow: 0px 4px 15px color-mix(in srgb, var(--kd-shadow) 80%, transparent);
    }
    
    .new-clone span {
      color: var(--kd-chrome-text);
      display: block;
      padding: 0 15px;
    }
    
    .instance-active {
      background-color: var(--kd-menu-button);
      border-radius: 5px;
      padding: 4px 8px;
      font-weight: bold;
    }
    
    .instance-inactive {
      border-radius: 5px;
      padding: 4px 8px;
      font-weight: bold;
    }
    
    .instance-active-name {
      color: var(--kd-chrome-text);
    }
    
    .button-container {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    
    .details-button {
      cursor: pointer;
      border-radius: 50%;
      padding:2px;
      width: 30px;
      height: 30px;
      display: flex;
      justify-content: center;
      align-items: center;
      transform: scale(1);
      transition: all .25s ease;
      opacity: 0.7;
      
      margin-left: 10px;
      background: var(--kd-surface);
      border: 1px solid var(--kd-border);
      box-shadow: 0px 4px 4px color-mix(in srgb, var(--kd-shadow) 10%, transparent);
      border-radius: 5px;
    }
    
    .details-button:hover {
      transform: scale(1.25);
      background-color: var(--kd-accent-subtle);
      border: solid 1px var(--kd-accent);
      color: var(--kd-accent);
      
    }
    
    .details-button:active {
      transform: scale(1.1);
      box-shadow: 0px 8px 10px color-mix(in srgb, var(--kd-accent) 35%, transparent);
    }
  </style>