<script lang="ts">
    import type { KanDoStore } from './stores/kando'
    import { setContext } from 'svelte';
    import { SynStore } from '@holochain-syn/store';
    import { SynClient } from '@holochain-syn/core';
    import { Board } from './board';
    import type { WAL } from '@theweave/api';

    export let store: KanDoStore;
    export let view

    let synStore: SynStore = store.synStore

    setContext('synStore', {
      getStore: () => synStore,
    });

    setContext('store', {
      getStore: () => store,
    });
  let inputElement
  let disabled = true
  const handleCreate = async ()=>{
    try {
      const synStore = new SynStore(new SynClient(store.client, store.roleName), true);
      //const hrlB64 = hrlWithContextToB64(attachToWAL)
      const board = await Board.Create(synStore, {/*boundTo:[hrlB64]*/name: inputElement.value})
      const boardWal:WAL = { hrl: [store.dnaHash, board.hash], context: "" }
      await store.weaveClient.assets.addAssetRelation(boardWal, boardWal);
      await view.resolve(boardWal)
    } catch(e) {
      console.log("ERR",e)
      view.reject(e)
    }
  }
</script>
  <div class="flex-scrollable-parent">
    <div class="flex-scrollable-container">
      <div class='app'>

      <div class="wrapper">

      <div class="workspace" style="display:flex; flex-direction:column;padding:20px;">
        <sl-input bind:this={inputElement}
          on:sl-input={(e)=>disabled = !e.target.value}
          label="Board Name"></sl-input>
          <div style="margin-top:10px;display:flex;justify-content:flex-end">
            <sl-button on:click={()=>{
              view.cancel()
            }}>Cancel</sl-button>
            <sl-button 
              style="margin-left:10px;"
              variant="primary"
              disabled={disabled}
              on:click={handleCreate}>Create</sl-button>
          </div>
        </div>
        </div>
    </div>
  </div>
</div>
<style>
  .app {
    margin: 0;
    padding-bottom: 10px;
    background-size: cover;
    display: flex;
    flex-direction: column;
    min-height: 0;
    background-color: var(--kd-surface);
    height: 100vh;
    position: relative;
  }

  :global(:root) {
    --resizeable-height: 200px;
    --tab-width: 60px;
  }

  @media (min-width: 640px) {
    .app {
      max-width: none;
    }
  }
  @-webkit-keyframes spin {
    0% { -webkit-transform: rotate(0deg); }
    100% { -webkit-transform: rotate(360deg); }
  }
  @keyframes spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
  }
  .flex-scrollable-parent {
    position: relative;
    display: flex;
    flex: 1;
  }
  .flex-scrollable-container {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
  }

  .wrapper {
    position: relative;
    z-index: 10;
  }

</style>
