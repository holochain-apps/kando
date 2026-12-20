import { CellType, encodeHashToBase64, type AppClient } from '@holochain/client';
import type { AppletClients, AppletHash, WeaveClient } from '@theweave/api';
import { boardSource } from './boardSource';
import type { FocusCell, FocusGroup } from './focus';

const ROLE_NAME = 'kando';

/** One KanDo instance that the focus view reads: in Moss, one group's tool. */
export interface FocusInstance {
  id: string;
  name: string;
  icon?: string;
  client: AppClient;
  /** The Moss applet hash, to report the instances shown and to open one. */
  appletHash?: AppletHash;
}

/**
 * The cells of one instance with their active boards. `withBase` includes the
 * provisioned cell, which only Moss uses for boards. A cell that fails to load
 * is left out, so one broken network does not hide the others.
 */
async function cellsOf(client: AppClient, withBase: boolean): Promise<FocusCell[]> {
  const info = await client.appInfo();
  const cells = (info?.cell_info[ROLE_NAME] ?? []).filter(
    (c) => (c.type === CellType.Provisioned && withBase) || (c.type === CellType.Cloned && c.value.enabled),
  );
  const loaded = await Promise.all(
    cells.map(async (c): Promise<FocusCell | undefined> => {
      const value = c.value as { cell_id: [Uint8Array, Uint8Array]; name: string; clone_id?: string };
      const roleName = c.type === CellType.Cloned ? value.clone_id! : ROLE_NAME;
      try {
        const boards = await boardSource(client, roleName, ROLE_NAME).activeBoards();
        return { dnaHash: value.cell_id[0], name: c.type === CellType.Cloned ? value.name : '', boards };
      } catch (e) {
        console.warn('Focus: could not read the boards of a cell', roleName, e);
        return undefined;
      }
    }),
  );
  return loaded.filter((c): c is FocusCell => !!c);
}

/** The role names of the cells of one instance that the focus view reads. */
async function rolesOf(client: AppClient, withBase: boolean): Promise<string[]> {
  const info = await client.appInfo();
  return (info?.cell_info[ROLE_NAME] ?? []).flatMap((c) => {
    if (c.type === CellType.Provisioned) return withBase ? [ROLE_NAME] : [];
    if (c.type === CellType.Cloned && c.value.enabled) return [c.value.clone_id];
    return [];
  });
}

/**
 * Calls `onChange` when a board of any instance changes. The boards follow
 * each group's LinkCreated signals, so a change committed in another window,
 * such as an asset view in another origin, shows without waiting for a poll.
 * Returns the function that stops watching.
 */
export function watchFocusGroups(instances: FocusInstance[], withBase: boolean, onChange: () => void): () => void {
  const stops: Array<() => void> = [];
  let stopped = false;
  for (const i of instances) {
    rolesOf(i.client, withBase)
      .then((roles) => {
        if (stopped) return;
        for (const role of roles) stops.push(boardSource(i.client, role, ROLE_NAME).watchActive(onChange));
      })
      .catch((e) => console.warn('Focus: could not watch a group', i.name, e));
  }
  return () => {
    stopped = true;
    for (const stop of stops) stop();
  };
}

export async function loadFocusGroups(instances: FocusInstance[], withBase: boolean): Promise<FocusGroup[]> {
  return Promise.all(
    instances.map(async (i) => ({
      id: i.id,
      name: i.name,
      ...(i.icon ? { icon: i.icon } : {}),
      me: encodeHashToBase64(i.client.myPubKey),
      cells: await cellsOf(i.client, withBase).catch((e) => {
        console.warn('Focus: could not read a group', i.name, e);
        return [];
      }),
    })),
  );
}

async function names(weave: WeaveClient, appletHash: AppletHash): Promise<{ group: string; instance: string; icon?: string }> {
  try {
    const info = await weave.appletInfo(appletHash);
    const instance = info?.appletName ?? '';
    const groupHash = info?.groupsHashes[0];
    if (!groupHash) return { group: 'Group', instance };
    const profile = await weave.groupProfile(groupHash);
    return { group: profile?.name ?? 'Group', instance, icon: profile?.icon_src };
  } catch {
    return { group: 'Group', instance: '' };
  }
}

/**
 * The KanDo instances of a Moss view: the one of an applet view, or one per
 * instance in the cross-group view, sorted by name. An instance shared with
 * several groups shows under the first group that Moss reports.
 */
export async function mossFocusInstances(weave: WeaveClient): Promise<FocusInstance[]> {
  const info = weave.renderInfo;
  if (info.type === 'applet-view') {
    return [
      {
        id: encodeHashToBase64(info.appletHash),
        name: info.groupProfiles?.[0]?.name ?? 'Group',
        icon: info.groupProfiles?.[0]?.icon_src,
        client: info.appletClient,
        appletHash: info.appletHash,
      },
    ];
  }
  const entries = [...(info.applets as ReadonlyMap<AppletHash, AppletClients>)];
  const found = await Promise.all(entries.map(async ([hash, clients]) => ({ hash, clients, ...(await names(weave, hash)) })));
  const count = new Map<string, number>();
  for (const f of found) count.set(f.group, (count.get(f.group) ?? 0) + 1);
  return found
    .map((f) => ({
      id: encodeHashToBase64(f.hash),
      name: (count.get(f.group) ?? 0) > 1 && f.instance ? `${f.group} · ${f.instance}` : f.group,
      icon: f.icon,
      client: f.clients.appletClient,
      appletHash: f.hash,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The id of the KanDo tool, to open the cross-group view from an applet view. */
export async function toolId(weave: WeaveClient): Promise<string | undefined> {
  const info = weave.renderInfo;
  if (info.type !== 'applet-view') return undefined;
  try {
    const applet = (await weave.appletInfo(info.appletHash)) as { toolCompatibilityId?: string; appletBundleId?: string } | undefined;
    return applet?.toolCompatibilityId ?? applet?.appletBundleId;
  } catch {
    return undefined;
  }
}

/**
 * Tells Moss which instances the cross-group view shows, so its sidebar marks
 * their groups. Hosts without the feature have no `setShownApplets`. Undefined means all.
 */
export function reportShown(weave: WeaveClient | undefined, instances: FocusInstance[], shownIds: string[] | undefined) {
  const set = (weave as { setShownApplets?: (h: AppletHash[] | undefined) => Promise<void> } | undefined)?.setShownApplets;
  if (!weave || weave.renderInfo.type !== 'cross-group-view' || !set) return;
  const hashes = shownIds?.map((id) => instances.find((i) => i.id === id)?.appletHash).filter((h): h is AppletHash => !!h);
  set.call(weave, hashes).catch((e: unknown) => console.warn('Focus: setShownApplets failed', e));
}
