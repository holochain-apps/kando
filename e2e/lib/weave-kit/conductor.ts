// Weave test kit. Source: upgrade-0.7/.sdd/2026-12-24-tool-tests/kit. Keep the copies the same.
import { randomUUID } from 'node:crypto';
import { enableAndGetAgentApp, Scenario, type PlayerApp } from '@holochain-open-dev/tryorama';
import { generateSigningKeyPair } from '@holochain/client';

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

/** The happ installed for one agent. In Moss: the tool in one group. */
export interface TestApplet {
  player: PlayerApp;
  /** What one page needs to connect: a port, a fresh token and signing keys. */
  connection(): Promise<Record<string, unknown>>;
}

export interface TestConductor extends TestApplet {
  /**
   * Installs the happ once more in this conductor, with its own network and its own agent,
   * as Moss does for the same tool in another group.
   */
  addApplet(): Promise<TestApplet>;
  /**
   * Starts a second conductor with another agent in the network of `applet` (by default the
   * first one). The two know each other when this returns.
   */
  addPeer(applet?: TestApplet): Promise<TestApplet>;
  /** Stops all conductors that were started here. */
  stop(): Promise<void>;
}

/** Opens an app port for the applet and makes signing keys. Signing keys are per cell. */
async function openApplet(player: PlayerApp): Promise<TestApplet> {
  const admin = player.conductor.adminWs();
  const { port } = await admin.attachAppInterface({ allowed_origins: '*' });
  const credentials: Record<string, unknown>[] = [];
  for (const cell of player.cells) {
    const [keyPair, signingKey] = await generateSigningKeyPair();
    const capSecret = await admin.grantSigningKey(cell.cell_id, { type: 'all' } as any, signingKey);
    credentials.push({
      dnaHash: b64(cell.cell_id[0]),
      agent: b64(cell.cell_id[1]),
      capSecret: b64(capSecret),
      privateKey: b64((keyPair as any).privateKey),
      publicKey: b64((keyPair as any).publicKey),
      signingKey: b64(signingKey),
    });
  }
  return {
    player,
    async connection() {
      const { token } = await admin.issueAppAuthenticationToken({ installed_app_id: player.appId });
      return { appPort: port, token: Array.from(token), credentials };
    },
  };
}

/**
 * Starts one conductor with the happ, through tryorama. The spec writes records with
 * `player.cells[n].callZome`, and a page connects with `connection()`.
 */
export async function startConductor(happPath: string): Promise<TestConductor> {
  const scenario = new Scenario();
  const source = { type: 'path' as const, value: happPath };
  const player = await scenario.addPlayerWithApp({ appBundleSource: source });
  const first = await openApplet(player);
  const seeds = new Map<TestApplet, string>();
  return {
    ...first,
    async addApplet() {
      const { conductor } = player;
      const networkSeed = randomUUID();
      const info = await conductor.installApp({ appBundleSource: source, options: { networkSeed } });
      const { token } = await conductor.adminWs().issueAppAuthenticationToken({ installed_app_id: info.installed_app_id });
      const appWs = await conductor.connectAppWs(token, await conductor.attachAppInterface());
      const applet = await openApplet({ conductor, appWs, ...(await enableAndGetAgentApp(conductor.adminWs(), appWs, info)) });
      seeds.set(applet, networkSeed);
      return applet;
    },
    async addPeer(applet) {
      const networkSeed = (applet && seeds.get(applet)) ?? scenario.networkSeed;
      const peer = await scenario.addPlayerWithApp({ appBundleSource: source, options: { networkSeed } });
      await scenario.shareAllAgents();
      return openApplet(peer);
    },
    stop: () => scenario.cleanUp(),
  };
}
