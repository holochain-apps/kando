<script lang="ts">
  import { getContext, onMount } from "svelte";
  import type { CellInfoNormalized, KanDoCloneManagerStore } from "./stores/cloneManager";
  import { hashEqual } from "./utils/util";
  import { get } from "svelte/store";

  const { getStore }: any = getContext('cloneManagerStore');
  let cloneManagerStore: KanDoCloneManagerStore = getStore();

  let clones: CellInfoNormalized[] = [];

  export async function loadClones() {
    clones = await cloneManagerStore.listEnabledClones();
  }

  onMount(() => {
    loadClones();
  });

  const isActive = (clone: CellInfoNormalized) =>
    hashEqual(get(cloneManagerStore.activeDnaHash), clone.cellId[0]);

  const switchTo = (clone: CellInfoNormalized) => {
    cloneManagerStore.activate(clone.cellId);
  };
</script>

<div class="tabs-scroll">
  {#each clones.length > 1 ? clones : [] as clone}
    <button
      class="tab"
      class:active={isActive(clone)}
      on:click={() => switchTo(clone)}
      title={clone.displayName}
    >
      {clone.displayName}
    </button>
  {/each}
</div>

<style>
  .tabs-scroll {
    display: flex;
    overflow-x: auto;
    scrollbar-width: none;
    align-items: stretch;
    align-self: stretch;
    gap: 4px;
    flex: 1;
    min-width: 0;
  }

  .tabs-scroll::-webkit-scrollbar {
    display: none;
  }

  .tab {
    background: transparent;
    border: 1px solid transparent;
    border-radius: 6px;
    color: color-mix(in srgb, var(--kd-chrome-text) 50%, transparent);
    padding: 4px 10px;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: all 0.15s ease;
    display: flex;
    align-items: center;
  }

  .tab:hover {
    color: color-mix(in srgb, var(--kd-chrome-text) 80%, transparent);
    background: color-mix(in srgb, var(--kd-chrome-text) 8%, transparent);
  }

  .tab.active {
    background: color-mix(in srgb, var(--kd-chrome-text) 10%, transparent);
    border-color: color-mix(in srgb, var(--kd-chrome-text) 25%, transparent);
    color: var(--kd-chrome-text);
    font-weight: 600;
  }
</style>
