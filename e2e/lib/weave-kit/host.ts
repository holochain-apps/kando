// Weave test kit. Source: upgrade-0.7/.sdd/2026-12-24-tool-tests/kit. Keep the copies the same.
import { AppWebsocket, HoloHashMap, setSigningCredentials, type AppClient } from '@holochain/client';

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export interface HostParts {
  /** The profiles client that Moss gives the tool. */
  profilesClient?: unknown;
}

/** Connects the real app client of one applet, with its signing keys. */
async function connect(cfg: any): Promise<AppClient> {
  for (const c of cfg.credentials) {
    setSigningCredentials([bytes(c.dnaHash), bytes(c.agent)], {
      capSecret: bytes(c.capSecret),
      keyPair: { privateKey: bytes(c.privateKey), publicKey: bytes(c.publicKey) } as any,
      signingKey: bytes(c.signingKey),
    });
  }
  return AppWebsocket.connect({
    url: new URL(`ws://localhost:${cfg.appPort}`),
    token: cfg.token,
    defaultTimeout: 60_000,
  });
}

/**
 * Runs in the page. Connects the real app client and gives the tool the render info
 * that Moss gives it. The tool's `e2e/host.ts` calls this with the parts that only
 * the tool can build, for example its profiles client. In the cross-group view there is
 * one client for each applet, and `parts` runs once for each.
 */
export async function startHost(parts: (client: AppClient) => Promise<HostParts> | HostParts = () => ({})) {
  const w = window as any;
  const cfg = w.__WEAVE_TEST__;

  if (cfg.view.type === 'cross-group') {
    const applets = new HoloHashMap<Uint8Array, unknown>();
    for (const a of cfg.applets) {
      const appletClient = await connect(a);
      applets.set(bytes(a.appletHash), { appletClient, profilesClient: (await parts(appletClient)).profilesClient });
    }
    w.__WEAVE_RENDER_INFO__ = { type: 'cross-group-view', view: { type: 'main' }, applets };
    window.dispatchEvent(new CustomEvent('applet-iframe-ready'));
    return;
  }

  const client = await connect(cfg);
  const { profilesClient } = await parts(client);
  const peerStatusStore = { subscribe: (run: (v: unknown) => void) => (run({}), () => {}) };
  const appletHash = bytes(cfg.appletHash);

  const readWal = (w: any) => ({
    hrl: [bytes(w.hrl[0]), bytes(w.hrl[1])],
    ...(w.context !== undefined ? { context: w.context } : {}),
  });

  let view: any = { type: 'main', ...(cfg.view.wal ? { wal: readWal(cfg.view.wal) } : {}) };
  if (cfg.view.type === 'asset') {
    view = { type: 'asset', wal: readWal(cfg.view.wal), recordInfo: cfg.view.recordInfo };
  } else if (cfg.view.type !== 'main') {
    throw new Error('weave test host: the view type ' + cfg.view.type + ' is not supported yet');
  }
  w.__WEAVE_RENDER_INFO__ = {
    type: 'applet-view',
    view,
    appletClient: client,
    profilesClient,
    peerStatusStore,
    appletHash,
    groupProfiles: [cfg.groupProfile ?? { name: 'Test group', icon_src: '' }],
    groupHash: null,
  };
  window.dispatchEvent(new CustomEvent('applet-iframe-ready'));
}
