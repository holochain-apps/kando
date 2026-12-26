// Weave test kit. Source: upgrade-0.7/.sdd/2026-12-24-tool-tests/kit. Keep the copies the same.
import type { Page } from '@playwright/test';
import type { TestApplet } from './conductor';
import { stubMossInit } from './stub-moss';

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

/** A WAL with its hashes in base64. */
export interface TestWal {
  hrl: [string, string];
  context?: unknown;
}

export type TestView =
  /** With a WAL: as after `openAppletMain(appletHash, wal)`. */
  | { type: 'main'; wal?: TestWal }
  | { type: 'asset'; wal: TestWal; recordInfo?: unknown }
  /** The tool over all groups: it gets every applet of `OpenOptions.applets`. */
  | { type: 'cross-group' };

/** The tool in one group, as Moss knows it. Make it with `mossApplet`. */
export interface MossApplet {
  applet: TestApplet;
  /** base64 */
  appletHash: string;
  groupHash: string;
  appletName: string;
  groupProfile: { name: string; icon_src: string };
}

const TOOL_ID = 'test-tool';

/** Puts an applet in a group of its own. `n` (1 to 255) makes its hashes different from the others'. */
export function mossApplet(applet: TestApplet, n: number, groupName: string, appletName = 'Test tool'): MossApplet {
  const hash = (type: number) => b64(Uint8Array.from([132, type, 36, ...new Array(36).fill(n)]));
  return { applet, appletHash: hash(33), groupHash: hash(45), appletName, groupProfile: { name: groupName, icon_src: '' } };
}

export interface OpenOptions {
  view?: TestView;
  /** The UI hints that Moss gives the tool: `{ locale, colorScheme, theme }`. */
  hints?: unknown;
  /** Answers for calls to the Moss API, by name, for example `{ 'assets.assetInfo': {...} }`. */
  answers?: Record<string, unknown>;
  /**
   * The applets that Moss knows. Moss answers `appletInfo` and `groupProfile` for each of them.
   * A main or asset view gets the hash and the group of the one that holds its conductor.
   */
  applets?: MossApplet[];
  /** The absolute path of the tool's `e2e/host.ts`. */
  hostFile: string;
}

/** Opens the tool in the page as Moss opens it, with the given view. */
export async function openTool(page: Page, conductor: TestApplet, options: OpenOptions) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const view = options.view ?? { type: 'main' };
  const known = options.applets ?? [];
  if (view.type === 'cross-group' && known.length === 0) throw new Error('openTool: the cross-group view needs `applets`');
  const own = known.find((a) => a.applet === conductor);
  await page.addInitScript(stubMossInit, {
    ...(view.type === 'cross-group' ? {} : await conductor.connection()),
    view,
    applets: view.type === 'cross-group' ? await Promise.all(known.map(async (a) => ({ ...(await a.applet.connection()), appletHash: a.appletHash }))) : undefined,
    answersByHash: known.length === 0 ? undefined : {
      appletInfo: Object.fromEntries(known.map((a) => [a.appletHash, {
        toolCompatibilityId: TOOL_ID, appletBundleId: TOOL_ID, appletName: a.appletName, appletIcon: '', groupsHashes: [{ __hash: a.groupHash }],
      }])),
      groupProfile: Object.fromEntries(known.map((a) => [a.groupHash, a.groupProfile])),
    },
    groupProfile: own?.groupProfile,
    hints: options.hints,
    answers: options.answers,
    appletHash: own?.appletHash ?? b64(Uint8Array.from([132, 33, 36, ...new Array(36).fill(0)])),
    hostUrl: '/@fs' + options.hostFile,
  });
  await page.goto('/');
  // The tool connected: it gave Moss its applet services.
  await page.waitForFunction(() => (window as any).__WEAVE_APPLET_SERVICES__ || (window as any).__WEAVE_HOST_ERROR__);
  const hostError = await page.evaluate(() => (window as any).__WEAVE_HOST_ERROR__);
  if (hostError) throw new Error('weave test host: ' + hostError);
  return { errors };
}

export interface PageHit {
  wal: TestWal;
  name: string;
  lastModified?: number;
  matchCount?: number;
  matches: { before: string; match: string; after: string; label?: string; timestamp?: number }[];
}

/** Calls the tool's own `searchAssets` in the page, as Moss does. Hashes come back as base64. */
export function searchAssets(page: Page, query: string, options = { limit: 50, maxMatchesPerHit: 5 }): Promise<PageHit[]> {
  return page.evaluate(
    async ([q, o]) => {
      const w = window as any;
      const enc = (u: Uint8Array) => btoa(String.fromCharCode(...u));
      const info = w.__WEAVE_RENDER_INFO__;
      const hits = await w.__WEAVE_APPLET_SERVICES__.searchAssets(info.appletClient, info.appletHash, w.__WEAVE_API__, q, o);
      return hits.map((h: any) => ({
        wal: { hrl: [enc(h.wal.hrl[0]), enc(h.wal.hrl[1])], context: h.wal.context },
        name: h.assetInfo?.name,
        lastModified: h.lastModified,
        matchCount: h.matchCount,
        matches: (h.matches ?? []).map((m: any) => ({ ...m.snippet, label: m.label, timestamp: m.timestamp })),
      }));
    },
    [query, options] as const,
  );
}

/** Changes the theme as Moss does when the person changes it. */
export function setHints(page: Page, hints: unknown) {
  return page.evaluate((h) => (window as any).__WEAVE_TEST_SET_HINTS__(h), hints);
}

/** The names of the Moss API calls that the tool made, in order. */
export function mossCalls(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as any).__WEAVE_CALLS__.map((c: any) => c.name));
}

/** The arguments of each call that the tool made to one Moss API, in order. Hashes come back as base64. */
export function mossCallArgs(page: Page, name: string): Promise<any[][]> {
  return page.evaluate((n) => {
    const plain = (v: any): any => {
      if (v instanceof Uint8Array) return btoa(String.fromCharCode(...v));
      if (Array.isArray(v)) return v.map(plain);
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
      return v;
    };
    return (window as any).__WEAVE_CALLS__.filter((c: any) => c.name === n).map((c: any) => plain(c.args));
  }, name);
}
