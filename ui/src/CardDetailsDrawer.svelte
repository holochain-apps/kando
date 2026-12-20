<script lang="ts">

  import '@shoelace-style/shoelace/dist/components/drawer/drawer.js';
  import type { Uuid } from "./board";
  import { getContext } from 'svelte';
  import type { KanDoStore } from './stores/kando';

  import CardDetails from "./CardDetails.svelte";

  const { getStore } :any = getContext("store");
  let store: KanDoStore = getStore();

  let cardId:Uuid = ""

  let dialog
  let details: CardDetails
    
  export const open = (id: Uuid)=>{
    cardId = id
    details.updateLatestComment()
    dialog.show()
  }

  export const reset = ()=>{
    dialog.hide()
    details.reset()
  }

</script>
<sl-drawer class="edit-card" bind:this={dialog}
  style="--size:500px"
  no-header
  >
  <CardDetails bind:this={details} cardId={cardId} />
</sl-drawer>
<style>
  .edit-card::part(base) {
    height: calc(100vh - 97px);
    bottom: 0;
    top: initial;
    z-index: 150;
  }

  .edit-card::part(body) {
    padding: 0;
  }

  .edit-card::part(panel) {
    box-shadow: 0px 10px 15px color-mix(in srgb, var(--kd-shadow) 20%, transparent);
  }

  .edit-card::part(overlay) {
    display: none;
  }

</style>
