<script lang="ts">
  import "@shoelace-style/shoelace/dist/components/radio-group/radio-group.js";
  import "@shoelace-style/shoelace/dist/components/radio-button/radio-button.js";
  import "@shoelace-style/shoelace/dist/components/button/button.js";
  import type { KanDoStore } from "./stores/kando";
  import SvgIcon from "./SvgIcon.svelte";
  import { get } from "svelte/store";
  import { slide } from "svelte/transition";
  import {
    EVENTS,
    LEVELS,
    LEVEL_HELP,
    LEVEL_LABELS,
    PRESETS,
    presetOf,
    settingKey,
    type EventDef,
    type Level,
    type Scope,
  } from "./notifications";

  export let store: KanDoStore;

  $: uiProps = store.uiProps;
  $: levels = $uiProps.notifications;
  $: preset = presetOf(levels);
  $: presetHelp = PRESETS.find((p) => p.id === preset)?.help ?? "Your own levels, set below.";

  const CARD_SCOPES: Scope[] = ["my", "other"];
  const cardEvents = EVENTS.filter((e) => !e.scopes.includes("all"));
  const boardEvents = EVENTS.filter((e) => e.scopes.includes("all"));

  /** The grid of levels is folded away, unless the levels are the person's own. */
  export let customOpen = !presetOf(get(store.uiProps).notifications);
  /** A preset chosen while the levels are custom, waiting for the person to confirm. */
  let pending: (typeof PRESETS)[number] | undefined;
  let presetGroup: HTMLElement & { value: string };

  function onPreset(e: Event) {
    const p = PRESETS.find((x) => x.id === (e.target as HTMLInputElement).value);
    if (!p) return;
    if (!preset) {
      // Custom levels would be lost: ask first, and show Custom as chosen until then.
      pending = p;
      presetGroup.value = "custom";
      return;
    }
    store.setNotificationLevels({ ...p.levels });
  }
  function confirmPreset() {
    if (pending) store.setNotificationLevels({ ...pending.levels });
    pending = undefined;
  }
  const onLevel = (event: EventDef, scope: Scope) => (e: Event) =>
    store.setNotificationLevel(settingKey(event.id, scope), (e.target as HTMLInputElement).value as Level);
</script>

<div class="notification-settings">
  <h3>Notifications</h3>
  <div class="presets">
    <sl-radio-group value={preset ?? "custom"} on:sl-change={onPreset} bind:this={presetGroup}>
      {#each PRESETS as p}
        <sl-radio-button value={p.id}>{p.label}</sl-radio-button>
      {/each}
      {#if !preset}<sl-radio-button value="custom">Custom</sl-radio-button>{/if}
    </sl-radio-group>
    <p class="help">{presetHelp}</p>
    <p class="help">To mute one board, or limit it to your cards, use the menu under the board's name.</p>
    {#if pending}
      <div class="warning">
        <span>"{pending.label}" replaces your custom notification levels.</span>
        <sl-button size="small" variant="warning" on:click={confirmPreset}>Replace</sl-button>
        <sl-button size="small" on:click={() => (pending = undefined)}>Keep my levels</sl-button>
      </div>
    {/if}
  </div>

  <button class="disclosure" aria-expanded={customOpen} on:click={() => (customOpen = !customOpen)}>
    <span class="caret" class:open={customOpen}><SvgIcon icon="faCaretRight" size="10px" color="var(--kd-text-muted)" /></span>
    Custom notifications
  </button>

  {#if customOpen}
  <div class="custom" transition:slide={{ duration: 200 }}>
  <p class="legend">
    {#each LEVELS as l}
      <span><strong>{LEVEL_LABELS[l]}</strong>: {LEVEL_HELP[l]}.</span>
    {/each}
  </p>

  <table>
    <thead>
      <tr>
        <th></th>
        <th title="Cards assigned to you, or made by you and assigned to no one">My cards</th>
        <th>Other cards</th>
      </tr>
    </thead>
    <tbody>
      {#each cardEvents as event}
        <tr>
          <td class="label">{event.label}</td>
          {#each CARD_SCOPES as scope}
            <td>
              {#if event.scopes.includes(scope)}
                <sl-radio-group size="small" value={levels[settingKey(event.id, scope)]} on:sl-change={onLevel(event, scope)}>
                  {#each LEVELS as l}<sl-radio-button value={l}>{LEVEL_LABELS[l]}</sl-radio-button>{/each}
                </sl-radio-group>
              {:else}
                <span class="none">—</span>
              {/if}
            </td>
          {/each}
        </tr>
      {/each}
      <tr class="group"><td colspan="3">Boards</td></tr>
      {#each boardEvents as event}
        <tr>
          <td class="label">{event.label}</td>
          <td colspan="2">
            <sl-radio-group size="small" value={levels[settingKey(event.id, "all")]} on:sl-change={onLevel(event, "all")}>
              {#each LEVELS as l}<sl-radio-button value={l}>{LEVEL_LABELS[l]}</sl-radio-button>{/each}
            </sl-radio-group>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
  </div>
  {/if}
</div>

<style>
  .notification-settings {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  h3 {
    margin: 0;
    font-size: 18px;
  }
  .help,
  .legend {
    font-size: 14px;
    color: var(--kd-text-muted);
    margin: 0;
  }
  .warning {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 4px;
    background: var(--sl-color-warning-100);
    font-size: 14px;
  }
  .disclosure {
    display: flex;
    align-items: center;
    gap: 6px;
    align-self: flex-start;
    margin: 0;
    padding: 2px 0;
    border: none;
    background: none;
    font: inherit;
    font-size: 15px;
    color: var(--kd-text);
    cursor: pointer;
  }
  .caret {
    display: flex;
    transition: transform 0.15s;
  }
  .caret.open {
    transform: rotate(90deg);
  }
  .custom {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
  }
  table {
    border-collapse: collapse;
    align-self: flex-start;
  }
  tbody tr {
    border-top: 1px solid var(--kd-border);
  }
  tr.group td {
    padding-top: 12px;
    font-size: 14px;
    font-weight: 600;
    color: var(--kd-text-muted);
  }
  th {
    text-align: left;
    font-size: 14px;
    padding: 4px 8px;
  }
  td {
    padding: 4px 8px;
  }
  /* Space between the My cards and Other cards columns. */
  th:nth-child(3),
  td:nth-child(3) {
    padding-left: 24px;
  }
  td.label {
    font-size: 14px;
    white-space: nowrap;
  }
  .none {
    color: var(--kd-text-subtle);
  }
</style>
