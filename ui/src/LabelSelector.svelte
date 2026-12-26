<script lang="ts">
  import EmojiIcon from './EmojiIcon.svelte'
  import { getContext } from "svelte";
  import type { KanDoStore } from "./stores/kando";

  export let setOption
  export let option

  const handleClick = o => () => {
    if (o === option) {
      setOption(null)
    } else {
      setOption(o)
    }
  }
  const { getStore } :any = getContext("store");
  let store: KanDoStore = getStore();

  $: activeBoard = store.boardList.activeBoard;
  $: state = $activeBoard ? $activeBoard.readableState() : undefined

</script>

<div class='options'>
  {#each $state.labelDefs as {type, toolTip, emoji}}
  <div on:click={handleClick(type)} class='wrapper board-button' class:selected={option === type} title="Filter by {toolTip}">
    <EmojiIcon emoji="{emoji}" on:click={handleClick(type)}/>
  </div>
  {/each}
</div>


<style>
  .options {
    display: flex;
  }
  .wrapper {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    cursor: pointer;
  }
  .board-button {
    margin-left: 10px;
    background: var(--kd-surface);
    border: 1px solid var(--kd-border);
    box-shadow: 0px 4px 4px color-mix(in srgb, var(--kd-shadow) 10%, transparent);
    border-radius: 5px;
    transition: all .25s ease;
    transform: scale(1);
  }

  .board-button:hover {
    transform: scale(1.25);
  }

  .board-button:active {
    box-shadow: 0px 8px 10px color-mix(in srgb, var(--kd-accent) 35%, transparent);
    transform: scale(1.1);
  }

  .selected {
    background-color: var(--kd-accent);
  }
</style>

