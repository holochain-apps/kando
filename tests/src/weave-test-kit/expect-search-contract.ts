// Weave test kit. Source: upgrade-0.7/.sdd/2026-12-24-tool-tests/kit. Keep the copies the same.
import assert from 'node:assert/strict';
import { fakeAppletHash, fakeWeaveServices } from './fake-weave-services';

type Hash = Uint8Array;

export interface ExpectedHit {
  /** The hash that the hit's WAL must carry. */
  hash: Hash;
  /**
   * The context that the hit's WAL must carry, for a tool that gives several hits in one item,
   * for example each card of a board. When one expected hit has this, the WAL context is part of
   * the identity of every hit, and a hit without it stands for a WAL without a context.
   */
  context?: unknown;
  /** The name that `assetInfo` must give. */
  name?: string;
  /** Texts that must each be the matched text of one of the hit's matches. */
  matches?: string[];
  /** The DNA hash that this hit's WAL must carry, for a tool whose hits span more than one DNA. The default is the contract's `dnaHash`. */
  dnaHash?: Hash;
}

export interface SearchContract {
  /** The tool's own `appletServices`, as it gives them to `WeaveClient.connect`. */
  services: any;
  /** The client of the conductor that holds the records. */
  client: any;
  query: string;
  /** The DNA hash that each WAL must carry. */
  dnaHash: Hash;
  /** Every item that must be a hit. With `exact` (the default), no other item is a hit. */
  expected: ExpectedHit[];
  exact?: boolean;
  /** Hashes that must not be hits. */
  absent?: Hash[];
  /** The expected hits in the order that the tool must return them: hashes, or hash and context. */
  order?: (Hash | { hash: Hash; context?: unknown })[];
  /** The clock (ms) before the test wrote its first record. */
  startedAt: number;
  /** Set to false for a tool whose hits have no time. */
  timed?: boolean;
  /** Gives the `recordInfo` that Moss passes to `getAssetInfo` for a hit. Without it, that call is not made. */
  recordInfoFor?: (hash: Hash) => any;
  weaveServices?: any;
  appletHash?: Hash;
}

const CLOCK_SLACK_MS = 5_000;
const key = (hash: Hash) => Buffer.from(hash).toString('base64');
const contextKey = (hash: Hash, context: unknown) => (context === undefined || context === null || context === '' ? key(hash) : `${key(hash)} ${JSON.stringify(context)}`);

function checkTime(value: unknown, what: string, startedAt: number) {
  assert.equal(typeof value, 'number', `${what} is not a number: ${value}`);
  const ms = value as number;
  const from = startedAt - CLOCK_SLACK_MS;
  const to = Date.now() + CLOCK_SLACK_MS;
  assert.ok(
    ms >= from && ms <= to,
    `${what} is ${ms}, which is not a millisecond time inside this test run (${from} to ${to}). ` +
      (ms > to ? 'It looks like microseconds.' : 'It looks like a time that was divided twice.'),
  );
}

/**
 * Runs the tool's `searchAssets` and legacy `search` over real records and makes sure that
 * the result follows the Moss search contract. Returns the hits for tool-specific checks.
 */
export async function expectSearchContract(c: SearchContract): Promise<any[]> {
  const weave = c.weaveServices ?? fakeWeaveServices();
  const applet = c.appletHash ?? fakeAppletHash();
  const timed = c.timed !== false;
  const withContext = c.expected.some((e) => e.context !== undefined);
  /** What tells two hits apart: the hash of the item, and the WAL context when the expectations use it. */
  const wantKey = (w: { hash: Hash; context?: unknown }) => (withContext ? contextKey(w.hash, w.context) : key(w.hash));
  const walKey = (wal: any) => wantKey({ hash: wal.hrl[1], context: wal.context });
  const run = (query: string, options: any): Promise<any[]> =>
    c.services.searchAssets(c.client, applet, weave, query, options);

  const hits = await run(c.query, { limit: 100, maxMatchesPerHit: 100 });
  assert.ok(Array.isArray(hits), 'searchAssets did not return an array');
  const byHash = new Map<string, any>();
  for (const hit of hits) {
    assert.ok(hit.wal?.hrl?.length === 2, 'a hit has no WAL with an hrl');
    const want = c.expected.find((e) => wantKey(e) === walKey(hit.wal));
    assert.equal(key(hit.wal.hrl[0]), key(want?.dnaHash ?? c.dnaHash), 'a hit WAL carries the wrong DNA hash');
    assert.ok(!byHash.has(walKey(hit.wal)), 'two hits carry the same WAL');
    byHash.set(walKey(hit.wal), hit);
  }

  // The expected items are hits, with their names and matches.
  for (const want of c.expected) {
    const hit = byHash.get(wantKey(want));
    assert.ok(hit, `no hit for ${want.name ?? key(want.hash)}. Hits: ${hits.map((h) => h.assetInfo?.name).join(', ')}`);
    assert.ok(hit.assetInfo?.name, 'a hit has no assetInfo.name');
    assert.ok(hit.assetInfo?.icon_src, 'a hit has no assetInfo.icon_src');
    if (want.name !== undefined) assert.equal(hit.assetInfo.name, want.name);
    const matched = (hit.matches ?? []).map((m: any) => String(m.snippet?.match ?? '').toLowerCase());
    for (const text of want.matches ?? []) {
      assert.ok(matched.includes(text.toLowerCase()), `the hit ${hit.assetInfo.name} has no match "${text}". Matches: ${matched.join(', ')}`);
    }
    if (hit.matchCount !== undefined) {
      assert.ok(hit.matchCount >= (hit.matches ?? []).length, 'matchCount is smaller than the number of matches');
    }
  }
  if (c.exact !== false) assert.equal(hits.length, c.expected.length, `expected ${c.expected.length} hits, got ${hits.length}`);
  for (const hash of c.absent ?? []) assert.ok(!hits.some((h) => key(h.wal.hrl[1]) === key(hash)), 'an item that must not match is a hit');

  // Times are milliseconds from this test run.
  for (const hit of hits) {
    if (timed) checkTime(hit.lastModified, `lastModified of ${hit.assetInfo?.name}`, c.startedAt);
    for (const match of hit.matches ?? []) {
      if (match.timestamp !== undefined) checkTime(match.timestamp, `a match timestamp of ${hit.assetInfo?.name}`, c.startedAt);
    }
  }

  // Most recent first, hits without a time last.
  for (let i = 1; i < hits.length; i++) {
    const a = hits[i - 1].lastModified;
    const b = hits[i].lastModified;
    assert.ok(a !== undefined || b === undefined, 'a hit without a time is before a hit with a time');
    if (a !== undefined && b !== undefined) assert.ok(a >= b, 'the hits are not in order, most recent first');
  }
  if (c.order) {
    const order = c.order.map((o) => wantKey(o instanceof Uint8Array ? { hash: o } : o));
    const got = hits.map((h) => walKey(h.wal)).filter((k) => order.includes(k));
    assert.deepEqual(got, order, 'the hits are not in the expected order');
  }

  // limit cuts after the sort.
  if (hits.length > 1) {
    const one = await run(c.query, { limit: 1, maxMatchesPerHit: 100 });
    assert.equal(one.length, 1, 'limit 1 did not give one hit');
    assert.equal(walKey(one[0].wal), walKey(hits[0].wal), 'limit 1 did not give the most recent hit');
  }

  // maxMatchesPerHit cuts the matches and keeps the count.
  const capped = await run(c.query, { limit: 100, maxMatchesPerHit: 1 });
  const none = await run(c.query, { limit: 100, maxMatchesPerHit: 0 });
  assert.equal(capped.length, hits.length, 'maxMatchesPerHit changed the number of hits');
  assert.equal(none.length, hits.length, 'maxMatchesPerHit 0 changed the number of hits');
  for (const full of hits) {
    const total = (full.matches ?? []).length;
    const cut = capped.find((h) => walKey(h.wal) === walKey(full.wal));
    const zero = none.find((h) => walKey(h.wal) === walKey(full.wal));
    assert.ok(cut && zero, 'a hit is missing when maxMatchesPerHit changes');
    assert.ok((cut.matches ?? []).length <= 1, 'maxMatchesPerHit 1 gave more than one match');
    assert.equal((zero.matches ?? []).length, 0, 'maxMatchesPerHit 0 gave matches');
    if (total > 1) assert.equal(cut.matchCount, total, 'matchCount does not keep the full number of matches');
  }

  // No query, no hits.
  assert.deepEqual(await run('', { limit: 100, maxMatchesPerHit: 100 }), [], 'an empty query gave hits');

  // The legacy search gives the WALs of the same hits.
  if (typeof c.services.search === 'function') {
    const wals: any[] = await c.services.search(c.client, applet, weave, c.query);
    assert.deepEqual(
      wals.map(walKey).sort(),
      [...byHash.keys()].sort(),
      'the legacy search does not return the WALs of the searchAssets hits',
    );
  }

  // Moss can resolve each hit.
  if (c.recordInfoFor) {
    for (const hit of hits) {
      const info = await c.services.getAssetInfo(c.client, hit.wal, c.recordInfoFor(hit.wal.hrl[1]));
      assert.ok(info?.name, `getAssetInfo gave no name for the hit ${hit.assetInfo.name}`);
      assert.equal(info.name, hit.assetInfo.name, 'getAssetInfo and the hit give different names');
    }
  }
  return hits;
}
