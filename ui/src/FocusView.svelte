<script lang="ts">
  import { get } from "svelte/store";
  import "@shoelace-style/shoelace/dist/components/dropdown/dropdown.js";
  import "@shoelace-style/shoelace/dist/components/menu/menu.js";
  import "@shoelace-style/shoelace/dist/components/menu-item/menu-item.js";
  import "@shoelace-style/shoelace/dist/components/menu-label/menu-label.js";
  import "@shoelace-style/shoelace/dist/components/divider/divider.js";
  import "@shoelace-style/shoelace/dist/components/button/button.js";
  import "@shoelace-style/shoelace/dist/components/input/input.js";
  import { onDestroy, onMount } from "svelte";
  import type { WeaveClient } from "@theweave/api";
  import SvgIcon from "./SvgIcon.svelte";
  import FocusCardEditor from "./FocusCardEditor.svelte";
  import {
    focusBoards,
    focusItems,
    moveItem,
    orderItems,
    shownGroupIds,
    visibleItems,
    type FocusBoardRef,
    type FocusGroup,
    type FocusItem,
  } from "./focus";
  import { FocusSettings } from "./focusSettings";
  import { loadFocusGroups, reportShown, watchFocusGroups, type FocusInstance } from "./focusSource";

  /** The KanDo instances to read: one in an applet view, all in the cross-group view. */
  export let instances: FocusInstance[];
  /** Whether to read the provisioned cell. Only Moss keeps boards there. */
  export let withBase = true;
  export let weave: WeaveClient | undefined = undefined;
  /** Opens the card on its board. */
  export let onOpen: (item: FocusItem) => void;
  /** Whether the items within the limit open for editing here, below their row. */
  export let inlineEdit = false;
  /** Set in an applet view: opens the cross-group view. */
  export let onAllGroups: (() => void) | undefined = undefined;
  /** Set in an applet view: goes back to the boards. */
  export let onClose: (() => void) | undefined = undefined;

  /** A fallback: the boards also report their own changes, see watchFocusGroups. */
  const REFRESH_MS = 60_000;
  /** Changes that arrive together, such as several boards at start, cause one read. */
  const SETTLE_MS = 200;

  const settings = new FocusSettings(localStorage);
  const { hidden, order, limit } = settings;

  let groups: FocusGroup[] = [];
  let loaded = false;
  let loading = false;
  let error = "";

  let again = false;
  async function refresh() {
    if (loading) {
      again = true;
      return;
    }
    loading = true;
    try {
      groups = await loadFocusGroups(instances, withBase);
      error = "";
    } catch (e) {
      error = `${e}`;
    } finally {
      loading = false;
      loaded = true;
    }
    if (again) {
      again = false;
      refresh();
    }
  }

  let settle: ReturnType<typeof setTimeout> | undefined;
  const onBoardsChanged = () => {
    if (settle) clearTimeout(settle);
    settle = setTimeout(refresh, SETTLE_MS);
  };

  let timer: ReturnType<typeof setInterval> | undefined;
  let stopWatch: (() => void) | undefined;
  let stopBoards: (() => void) | undefined;
  const onFocus = () => refresh();
  onMount(() => {
    refresh();
    stopBoards = watchFocusGroups(instances, withBase, onBoardsChanged);
    timer = setInterval(refresh, REFRESH_MS);
    window.addEventListener("focus", onFocus);
    stopWatch = settings.watchOtherWindows(window);
  });
  onDestroy(() => {
    if (timer) clearInterval(timer);
    window.removeEventListener("focus", onFocus);
    stopWatch?.();
    stopBoards?.();
    if (settle) clearTimeout(settle);
  });

  $: multiGroup = instances.length > 1;
  $: all = focusItems(groups);
  $: boards = focusBoards(groups);
  $: shown = orderItems(visibleItems(all, $hidden), $order);
  $: active = shown.filter((i) => i.status === "active");
  $: next = shown.filter((i) => i.status === "next");
  $: withinLimit = $limit > 0 ? active.slice(0, $limit) : active;
  $: overLimit = $limit > 0 ? active.slice($limit) : [];
  $: filtered = $hidden.groups.length > 0 || $hidden.boards.length > 0;
  $: boardsByGroup = instances.map((i) => ({ instance: i, boards: boards.filter((b) => b.groupId === i.id) }));

  // Moss marks the groups that this view shows in its sidebar.
  $: reportShown(weave, instances, shownGroupIds(instances.map((i) => i.id), $hidden, boards));

  function onFilter(e: CustomEvent) {
    const value: string = e.detail.item.value;
    if (value.startsWith("g:")) settings.toggleGroup(value.slice(2));
    else if (value.startsWith("b:")) settings.toggleBoard(value.slice(2));
  }

  const boardShown = (b: FocusBoardRef, h: typeof $hidden) => !h.boards.includes(b.key) && !h.groups.includes(b.groupId);

  function onLimit(e: Event) {
    const input = e.target as HTMLInputElement;
    const n = parseInt(input.value, 10);
    if (!Number.isNaN(n)) settings.setLimit(n);
    // Shows the limit as kept, also when the typed value was out of range or empty.
    input.value = String(get(limit));
  }

  let dragging: { key: string; status: string } | undefined;
  let dropBefore: string | null | undefined;

  function onDragStart(e: DragEvent, item: FocusItem) {
    dragging = { key: item.key, status: item.status };
    e.dataTransfer?.setData("text/plain", item.key);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
  }
  function onDragOver(e: DragEvent, status: string, before: string | null) {
    if (!dragging || dragging.status !== status) return;
    e.preventDefault();
    dropBefore = before;
  }
  function onDrop(e: DragEvent, section: FocusItem[], status: string, before: string | null) {
    if (!dragging || dragging.status !== status) return;
    e.preventDefault();
    if (before !== dragging.key) {
      settings.setOrder(moveItem(all, $order, section, dragging.key, before ?? undefined));
    }
    onDragEnd();
  }
  function onDragEnd() {
    dragging = undefined;
    dropBefore = undefined;
  }

  /** In the cross-group view, the toolbar can open any one group's KanDo. */
  $: crossGroup = weave?.renderInfo.type === "cross-group-view";
  function onOpenGroup(e: CustomEvent) {
    const hash = instances.find((i) => i.id === e.detail.item.value)?.appletHash;
    if (weave && hash) weave.openAppletMain(hash);
  }

  /** The key of the item open for editing. One at a time keeps the person on one thing. */
  let expanded: string | undefined;
  const instanceOf = (item: FocusItem) => instances.find((i) => i.id === item.groupId);
  /** The active items within the limit can open here; all active items when there is no limit. */
  const canExpand = (status: string, i: number, lim: number) => inlineEdit && status === "active" && (lim === 0 || i < lim);
  $: if (expanded && !active.some((i, n) => i.key === expanded && canExpand("active", n, $limit))) expanded = undefined;
  function onRow(item: FocusItem, expandable: boolean) {
    if (expandable) expanded = expanded === item.key ? undefined : item.key;
    else onOpen(item);
  }

  function where(item: FocusItem) {
    return multiGroup ? `${item.groupName} · ${item.boardName} · ${item.columnName}` : `${item.boardName} · ${item.columnName}`;
  }
</script>

<div class="focus">
  <div class="header">
    <div class="title">
      {#if onClose}
        <button class="nav-button" title="Back to boards" on:click={onClose}><SvgIcon icon="faArrowLeft" size="18px" /></button>
      {/if}
      <h2>My focus</h2>
      {#if loading}<span class="spinner" title="Reading boards"><SvgIcon icon="faSpinner" size="14px" /></span>{/if}
    </div>
    <div class="controls">
      <label class="limit" title="How many active items you want to work on at one time.">
        Limit
        <input type="number" min="1" max="99" value={$limit} on:change={onLimit} />
      </label>
      {#if boards.length > 0}
        <sl-dropdown stay-open-on-select placement="bottom-end">
          <sl-button slot="trigger" size="small" caret title="Choose groups and boards">
            <span class="filter-icon" class:active={filtered}><SvgIcon icon="faFilter" size="14px" /></span>
          </sl-button>
          <sl-menu on:sl-select={onFilter}>
            {#each boardsByGroup as { instance, boards: gBoards } (instance.id)}
              {#if multiGroup}
                <sl-menu-item type="checkbox" checked={!$hidden.groups.includes(instance.id)} value="g:{instance.id}">
                  {#if instance.icon}<img slot="prefix" class="group-icon" src={instance.icon} alt="" />{/if}
                  <strong>{instance.name}</strong>
                </sl-menu-item>
              {/if}
              {#each gBoards as b (b.key)}
                <sl-menu-item
                  type="checkbox"
                  class:indent={multiGroup}
                  disabled={$hidden.groups.includes(b.groupId)}
                  checked={boardShown(b, $hidden)}
                  value="b:{b.key}">{b.name}</sl-menu-item
                >
              {/each}
              {#if multiGroup}<sl-divider></sl-divider>{/if}
            {/each}
          </sl-menu>
        </sl-dropdown>
      {/if}
      <sl-button size="small" title="Read the boards again" on:click={refresh}><SvgIcon icon="faRotate" size="14px" /></sl-button>
      {#if crossGroup && instances.length > 0}
        <sl-dropdown placement="bottom-end">
          <sl-button slot="trigger" size="small" caret>Open group</sl-button>
          <sl-menu on:sl-select={onOpenGroup}>
            {#each instances as instance (instance.id)}
              <sl-menu-item value={instance.id}>
                {#if instance.icon}<img slot="prefix" class="group-icon" src={instance.icon} alt="" />{/if}
                {instance.name}
              </sl-menu-item>
            {/each}
          </sl-menu>
        </sl-dropdown>
      {/if}
      {#if onAllGroups}
        <sl-button size="small" on:click={onAllGroups}>All groups</sl-button>
      {/if}
    </div>
  </div>

  <div class="body">
    {#if error}
      <div class="error">Could not read the boards: {error}</div>
    {/if}
    {#if !loaded}
      <div class="loading"><div class="loader"></div></div>
    {:else if active.length === 0 && next.length === 0}
      <div class="empty">
        <p>You have no cards in an Active or Next column{filtered ? " of the boards you show" : ""}.</p>
        <p class="hint">A board's columns can be set to Backlog, Next, Active or Done in its settings.</p>
      </div>
    {:else}
      {#each [{ status: "active", label: "Active", items: active }, { status: "next", label: "Next", items: next }] as section (section.status)}
        {#if section.items.length > 0}
          <section>
            <h3>{section.label} <span class="count">{section.items.length}</span></h3>
            <ol
              on:dragover={(e) => onDragOver(e, section.status, null)}
              on:drop={(e) => onDrop(e, section.items, section.status, null)}
            >
              {#each section.items as item, i (item.key)}
                {@const expandable = canExpand(section.status, i, $limit)}
                {#if section.status === "active" && overLimit.length > 0 && i === withinLimit.length}
                  <li class="limit-line">Over your limit of {$limit}</li>
                {/if}
                <li
                  class="item"
                  class:over={section.status === "active" && $limit > 0 && i >= $limit}
                  class:drop-before={dropBefore === item.key}
                  class:dragging={dragging?.key === item.key}
                  on:dragover|stopPropagation={(e) => onDragOver(e, section.status, item.key)}
                  on:drop|stopPropagation={(e) => onDrop(e, section.items, section.status, item.key)}
                >
                  <div class="row" draggable="true" on:dragstart={(e) => onDragStart(e, item)} on:dragend={onDragEnd}>
                    <span class="grip"><SvgIcon icon="faGripVertical" size="12px" /></span>
                    <span class="bar" style:background={item.color ?? "transparent"}></span>
                    {#if expandable}
                      <button class="turn" class:down={expanded === item.key} title={expanded === item.key ? "Close" : "Open here to edit"}
                        on:click={() => onRow(item, true)}><SvgIcon icon="faCaretRight" size="12px" /></button>
                    {/if}
                    <button class="open" on:click={() => onRow(item, expandable)}
                      title={expandable ? (expanded === item.key ? "Close" : "Open here to edit") : "Open on its board"}>
                      <span class="card-title">{item.title || "(untitled)"}</span>
                      <span class="where">{where(item)}</span>
                    </button>
                    <button class="to-board" title="Open on its board" on:click={() => onOpen(item)}>
                      <SvgIcon icon="faArrowRight" size="14px" />
                    </button>
                  </div>
                  {#if expanded === item.key && instanceOf(item)}
                    <div class="expanded">
                      <FocusCardEditor instance={instanceOf(item)} {item} {weave} />
                      <div class="expanded-actions">
                        <sl-button size="small" on:click={() => onOpen(item)}>Open on board “{item.boardName}”</sl-button>
                      </div>
                    </div>
                  {/if}
                </li>
              {/each}
            </ol>
          </section>
        {/if}
      {/each}
    {/if}
  </div>
</div>

<style>
  .focus {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    width: 100%;
    background: var(--kd-surface-sunken);
  }
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 0 12px;
    height: 50px;
    flex: 0 0 auto;
    color: var(--kd-chrome-text);
    background: var(--kd-chrome);
    box-shadow: inset 0 -2px 0 var(--kd-chrome-line, transparent);
  }
  /* app.css colors every div, span and heading: the header's own text color wins here. */
  .header h2,
  .header .limit,
  .header .spinner {
    color: var(--kd-chrome-text);
  }
  .title,
  .controls {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  h2 {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
  }
  .nav-button {
    color: inherit;
    background: none;
    border: none;
    cursor: pointer;
    display: flex;
    padding: 4px;
  }
  .spinner {
    display: flex;
    animation: spin 1.5s linear infinite;
  }
  .limit {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 13px;
  }
  /* As tall as the small Shoelace button beside it. */
  .limit input {
    box-sizing: border-box;
    height: var(--sl-input-height-small);
    width: 50px;
    padding: 0 6px;
    font-size: var(--sl-button-font-size-small);
    color: var(--kd-text);
    background: var(--kd-surface);
    border: 1px solid var(--sl-input-border-color);
    border-radius: var(--sl-input-border-radius-small);
  }
  .filter-icon {
    position: relative;
    display: inline-flex;
    vertical-align: middle;
  }
  .filter-icon.active::after {
    content: "";
    position: absolute;
    top: -3px;
    right: -4px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--sl-color-primary-600);
  }
  .group-icon {
    width: 16px;
    height: 16px;
    border-radius: 50%;
  }
  sl-menu-item.indent::part(base) {
    padding-left: 12px;
  }
  .body {
    flex: 1 1 auto;
    overflow-y: auto;
    padding: 16px;
    max-width: 760px;
    width: 100%;
    box-sizing: border-box;
    margin: 0 auto;
  }
  section + section {
    margin-top: 20px;
  }
  h3 {
    margin: 0 0 8px;
    font-size: 14px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--kd-text-muted);
  }
  .count {
    font-weight: normal;
    color: var(--kd-text-subtle);
    margin-left: 4px;
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0 0 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .item {
    display: flex;
    flex-direction: column;
    background: var(--kd-surface);
    border-radius: 6px;
    box-shadow: 0 1px 3px color-mix(in srgb, var(--kd-shadow) 12%, transparent);
    border-top: 2px solid transparent;
  }
  .item.over {
    opacity: 0.55;
  }
  .item.dragging {
    opacity: 0.3;
  }
  .item.drop-before {
    border-top-color: var(--kd-accent);
  }
  .row {
    display: flex;
    align-items: stretch;
  }
  .turn {
    background: none;
    border: none;
    cursor: pointer;
    display: flex;
    align-items: center;
    padding-left: 6px;
    transition: transform 0.15s;
  }
  .turn.down {
    transform: rotate(90deg);
  }
  .to-board {
    background: none;
    border: none;
    padding: 0 12px;
    cursor: pointer;
    opacity: 0.5;
  }
  .to-board:hover {
    opacity: 1;
  }
  .expanded-actions {
    display: flex;
    justify-content: flex-end;
    padding: 8px 10px;
    border-top: 1px solid var(--kd-border);
  }
  .grip {
    display: flex;
    align-items: center;
    padding: 0 6px;
    cursor: grab;
    color: var(--kd-text-subtle);
  }
  .bar {
    width: 4px;
    border-radius: 2px;
    margin: 6px 0;
  }
  .open {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    background: none;
    border: none;
    text-align: left;
    padding: 8px 10px;
    cursor: pointer;
    min-width: 0;
  }
  .card-title {
    font-size: 15px;
    color: var(--kd-text);
    overflow-wrap: anywhere;
  }
  .where {
    font-size: 12px;
    color: var(--kd-text-muted);
  }
  .limit-line {
    font-size: 12px;
    color: var(--sl-color-warning-700);
    border-top: 1px dashed var(--sl-color-warning-400);
    padding-top: 4px;
    margin-top: 4px;
  }
  .empty {
    text-align: center;
    color: var(--kd-text-muted);
    margin-top: 60px;
  }
  .hint {
    font-size: 13px;
    color: var(--kd-text-subtle);
  }
  .error {
    color: var(--kd-danger);
    margin-bottom: 10px;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
