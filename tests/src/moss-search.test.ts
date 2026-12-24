import './browser-window';
import { afterAll, afterEach, assert, beforeAll, test, vi } from 'vitest';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runScenario } from '@holochain-open-dev/tryorama';
import { ProfilesClient, ProfilesStore } from '@holochain-open-dev/profiles';

import { Board, type BoardDelta, type BoardState, type Card, Group, newFeedKey, UngroupedId } from '../../ui/src/board';
import { setMainBoardSource } from '../../ui/src/boardSource';
import { KanDoStore } from '../../ui/src/stores/kando';
import { columnContext } from '../../ui/src/walContext';
import { appletServices } from '../../ui/src/we';
import { expectSearchContract } from './weave-test-kit/expect-search-contract';

const happ = resolve(dirname(fileURLToPath(import.meta.url)), '../../workdir/kando.happ');
const ROLE = 'kando';

beforeAll(() => {
  // KanDoStore keeps what the person has seen in the browser's storage.
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    get length() { return kept.size; },
    key: (i: number) => [...kept.keys()][i] ?? null,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  });
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => setMainBoardSource(undefined));

// Runs the tool's own Moss search (ui/src/we.ts and its loaders in boardSource.ts and
// boardList.ts) over boards that a real conductor returns. The unit tests in ui/ give the
// search hand-built states, so they cannot see a loader that reads a wrong field or a time
// in the wrong unit.
test('Moss search over real boards follows the search contract', async () => {
  await runScenario(async (scenario) => {
    const startedAt = Date.now();
    const alice = await scenario.addPlayerWithApp({ appBundleSource: { type: 'path', value: happ } });
    const dnaHash = alice.namedCells.get(ROLE)!.cell_id[0];
    const profiles = new ProfilesStore(new ProfilesClient(alice.appWs, ROLE));
    // An embedded store does not become the source that search reads.
    const storeOn = (embedded: boolean) => new KanDoStore({ client: alice.appWs } as any, profiles, dnaHash, ROLE, embedded);

    // Boards are made and changed as the dialogs, KanDoPane and CardDetails do.
    const writer = storeOn(true);
    const me = writer.myAgentPubKeyB64;
    const makeBoard = (name: string, state: Partial<BoardState> = {}) => {
      const feed = { [newFeedKey(me)]: { delta: { type: 'create', name } as BoardDelta, context: null } };
      return writer.boardList.makeBoard({ name, groups: [], labelDefs: [], categoryDefs: [], props: { bgUrl: '', attachments: [] }, status: '', feed, ...state });
    };
    // The card ids here hold no time. The search falls back on the time in a uuid, which would
    // hide a loader that reads no time.
    const card = (id: string, title: string, description = '', more: Partial<Card> = {}): Card => ({
      id,
      creator: me,
      comments: {},
      checklists: {},
      props: { title, description, category: '', agents: [], labels: [], attachments: [] },
      ...more,
    });
    const change = async (board: Board, deltas: BoardDelta[]) => {
      await board.join();
      board.requestChanges(deltas);
      await board.commitChanges();
      // The next change is later than this one, so that the order of the hits is certain.
      await new Promise((done) => setTimeout(done, 5));
    };

    const renamed = await makeBoard('Horses');
    // Nobody changes these after they are made. Moss's create dialog gives a board only a name.
    const untouched = await makeBoard('Zebra plan');
    const created = await Board.Create(writer.synStore, { name: 'Zebra dialog' });
    // An imported board brings its old activity along.
    const imported = await makeBoard('Zebra import', { feed: { [`${me}.1577836800000`]: { delta: { type: 'create', name: 'x' }, context: null } } });

    const full = await makeBoard('Savanna');
    const pen = new Group('Zebra pen');
    const now = () => Date.now();
    await change(full, [
      { type: 'set-groups', groups: [{ id: 'todo', name: 'To do' }, pen] },
      { type: 'set-label-defs', labelDefs: [{ type: 'l', emoji: '*', toolTip: 'zebra label' }] },
      { type: 'set-category-defs', categoryDefs: [{ type: 'k', name: 'zebra category', color: '#ffffff' }] },
    ]);
    await change(full, [{ type: 'add-card', group: 'todo', value: card('deleted', 'A zebra that left') }]);
    await change(full, [{ type: 'add-card', group: 'todo', value: card('archived', 'Zebra archived card') }]);
    await change(full, [{ type: 'update-card-group', id: 'archived', group: UngroupedId, index: 0 }]);
    await change(full, [{ type: 'delete-card', id: 'deleted' }]);
    await change(full, [{ type: 'add-card', group: 'todo', value: card('plain', 'Plain card', 'a giraffe') }]);
    await change(full, [{ type: 'add-card', group: 'todo', value: card('talk', 'Talk') }]);
    await change(full, [
      { type: 'add-card-comment', id: 'talk', comment: { id: 'm1', agent: me, text: 'A zebra?', timestamp: now() } },
      { type: 'add-card-comment', id: 'talk', comment: { id: 'm2', agent: me, text: 'gone zebra', timestamp: now() } },
      { type: 'delete-card-comment', id: 'talk', commentId: 'm2' },
    ]);
    await change(full, [
      { type: 'add-card', group: 'todo', value: card('many', 'Animal', 'x', { props: { title: 'Animal', description: 'x', category: 'k', agents: [], labels: ['l'], attachments: [] } }) },
      { type: 'update-card-props', id: 'many', props: { title: 'ZEBRA count', description: 'one zebra, two zebras', category: 'k', agents: [], labels: ['l'], attachments: [] } },
      { type: 'add-card-checklist', id: 'many', checklist: { id: 'list', timestamp: now(), order: 0, title: 'Zebra steps', items: [{ checked: false, text: 'feed the zebra' }, { checked: false, text: 'rest' }] } },
    ]);

    // Archived boards are not in the Moss search. The search in the app does show them.
    const archived = await makeBoard('Zebra archive');
    await writer.boardList.setActiveBoard(archived.hash);
    await writer.boardList.archiveBoard(archived.hash);
    const restored = await makeBoard('Zebra restored');
    await writer.boardList.setActiveBoard(restored.hash);
    await writer.boardList.archiveBoard(restored.hash);
    await writer.boardList.unarchiveBoard(restored.hash);

    const grass = new Group('Grass');
    const lost = await makeBoard('Zebra lost', { groups: [grass] });
    await change(lost, [{ type: 'set-name', name: 'Giraffe' }]);
    // The oldest board gets the word in its name last, so it is the most recent hit.
    await change(renamed, [{ type: 'set-name', name: 'Zebra renamed' }]);
    for (const board of [renamed, full, lost, await writer.boardList.getBoard(archived.hash), await writer.boardList.getBoard(restored.hash)]) {
      await board?.leave();
    }

    const search = (query: string) =>
      appletServices.searchAssets!(alice.appWs, dnaHash, undefined as any, query, { limit: 20, maxMatchesPerHit: 5 });
    const check = async () => {
      const hits = await expectSearchContract({
        services: appletServices,
        client: alice.appWs,
        query: 'zebra',
        dnaHash,
        startedAt,
        expected: [
          { hash: renamed.hash, name: 'Zebra renamed', matches: ['zebra'] },
          { hash: untouched.hash, name: 'Zebra plan', matches: ['zebra'] },
          { hash: created.hash, name: 'Zebra dialog', matches: ['zebra'] },
          { hash: imported.hash, name: 'Zebra import', matches: ['zebra'] },
          { hash: restored.hash, name: 'Zebra restored', matches: ['zebra'] },
          { hash: full.hash, context: 'many', name: 'Savanna: ZEBRA count', matches: ['zebra'] },
          { hash: full.hash, context: 'talk', name: 'Savanna: Talk', matches: ['zebra'] },
          { hash: full.hash, context: 'archived', name: 'Savanna: Zebra archived card', matches: ['zebra'] },
          { hash: full.hash, context: columnContext(pen.id), name: 'Savanna: Zebra pen', matches: ['zebra'] },
        ],
        absent: [archived.hash, lost.hash],
        order: [
          { hash: renamed.hash },
          { hash: restored.hash },
          { hash: full.hash, context: 'many' },
          { hash: full.hash, context: 'talk' },
          { hash: full.hash, context: 'archived' },
          { hash: imported.hash },
          { hash: created.hash },
          { hash: untouched.hash },
        ],
        recordInfoFor: () => ({ roleName: ROLE, integrityZomeName: 'syn_integrity', entryType: 'document' }),
      });
      const matches = (name: string) => hits.find((h) => h.assetInfo.name === name).matches.map((m: any) => [m.label, m.snippet.before, m.snippet.after]);
      // Every place in a card, the title first. The names of its label and category are not searched.
      assert.deepEqual(matches('Savanna: ZEBRA count'), [
        ['Title', '', ' count'],
        ['Description', 'one ', ', two zebras'],
        ['Description', 'one zebra, two ', 's'],
        ['Checklist', '', ' steps'],
        ['Checklist', 'feed the ', ''],
      ]);
      assert.deepEqual(matches('Savanna: Talk'), [['Comment', 'A ', '?']]);
      assert.deepEqual(matches('Savanna: Zebra pen'), [['Column', '', ' pen']]);
      assert.deepEqual(matches('Zebra renamed'), [['Board', '', ' renamed']]);
      const comment = hits.find((h) => h.wal.context === 'talk').matches[0];
      assert.ok(comment.timestamp, 'a comment match has its own time');
    };

    // A window without the main view: the search loads the boards itself.
    await check();

    // The main view is open: the search reads its board list.
    const main = storeOn(false);
    await check();

    // An open board is searched with the changes that are not committed yet.
    await main.boardList.setActiveBoard(lost.hash);
    const open = (await main.boardList.getBoard(lost.hash))!;
    open.requestChanges([{ type: 'add-card', group: grass.id, value: card('foal', 'A foal') }]);
    assert.deepEqual((await search('foal')).map((h) => h.assetInfo.name), ['Giraffe: A foal']);
    await open.leave();
  });
});
