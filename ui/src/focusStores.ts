import { CellType, encodeHashToBase64, type DnaHash } from '@holochain/client';
import { ProfilesClient, ProfilesStore } from '@holochain-open-dev/profiles';
import type { WeaveClient } from '@theweave/api';
import { KanDoCloneManagerStore } from './stores/cloneManager';
import { KanDoStore, ROLE_NAME } from './stores/kando';
import type { FocusInstance } from './focusSource';
import { hashEqual } from './utils/util';

const stores = new Map<string, Promise<KanDoStore>>();

async function makeStore(instance: FocusInstance, dnaHash: DnaHash, weave: WeaveClient | undefined): Promise<KanDoStore> {
  const info = await instance.client.appInfo();
  const cell = (info?.cell_info[ROLE_NAME] ?? []).find(
    (c) => (c.type === CellType.Provisioned || c.type === CellType.Cloned) && hashEqual(c.value.cell_id[0], dnaHash),
  );
  if (!cell) throw new Error('KanDo network not found');
  const roleName = cell.type === CellType.Cloned ? cell.value.clone_id : ROLE_NAME;
  const manager = new KanDoCloneManagerStore(instance.client, weave);
  const profiles = new ProfilesStore(new ProfilesClient(instance.client, roleName));
  return new KanDoStore(manager, profiles, dnaHash, roleName, true);
}

/**
 * A KanDo store for one network of one instance, to edit a card inside the
 * focus view. One per network, kept while the view is open.
 */
export function embeddedStore(instance: FocusInstance, dnaHash: DnaHash, weave: WeaveClient | undefined): Promise<KanDoStore> {
  const key = `${instance.id}/${encodeHashToBase64(dnaHash)}`;
  let store = stores.get(key);
  if (!store) {
    store = makeStore(instance, dnaHash, weave);
    stores.set(key, store);
    store.catch(() => stores.delete(key));
  }
  return store;
}
