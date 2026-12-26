<script lang="ts">
  import "@holochain-open-dev/profiles/dist/elements/profiles-context.js";
  import { onDestroy, setContext } from "svelte";
  import type { WeaveClient } from "@theweave/api";
  import CardDetails from "./CardDetails.svelte";
  import type { KanDoStore } from "./stores/kando";
  import type { FocusItem } from "./focus";
  import type { FocusInstance } from "./focusSource";
  import { embeddedStore } from "./focusStores";

  export let instance: FocusInstance;
  export let item: FocusItem;
  export let weave: WeaveClient | undefined = undefined;

  let store: KanDoStore | undefined;
  let error = "";
  let closed = false;

  // CardDetails reads its store from the context. The getter returns the store once it is loaded.
  setContext("store", { getStore: () => store });
  setContext("synStore", { getStore: () => store?.synStore });

  embeddedStore(instance, item.dnaHash, weave)
    .then(async (s) => {
      await s.boardList.setActiveBoard(item.boardHash);
      if (closed) return leave(s);
      store = s;
    })
    .catch((e) => (error = `${e}`));

  /** Leaves the board's session, which commits the changes made here. */
  async function leave(s: KanDoStore) {
    const board = s.boardList.activeBoard;
    let current;
    board.subscribe((b) => (current = b))();
    await current?.leave();
    await s.boardList.setActiveBoard(undefined);
  }

  onDestroy(() => {
    closed = true;
    if (store) leave(store);
  });
</script>

<div class="editor">
  {#if error}
    <div class="error">Could not open the card: {error}</div>
  {:else if !store}
    <div class="loading"><div class="loader"></div></div>
  {:else}
    <profiles-context store={store.profilesStore}>
      <CardDetails cardId={item.cardId} showControls={false} inline />
    </profiles-context>
  {/if}
</div>

<style>
  .editor {
    border-top: 1px solid var(--kd-border);
  }
  .editor :global(.loading) {
    padding: 20px;
  }
  .error {
    color: var(--kd-danger);
    padding: 10px;
  }
</style>
