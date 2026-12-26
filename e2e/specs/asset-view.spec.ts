import { expect, test } from '@playwright/test';
import { addProfile, hostFile, makeBoard, recordInfo, startKando } from '../lib/kando';
import type { TestConductor } from '../lib/weave-kit/conductor';
import { mossApplet, mossCallArgs, openTool, searchAssets, type MossApplet, type PageHit } from '../lib/weave-kit/moss-page';

let conductor: TestConductor;
let applets: MossApplet[];

test.beforeAll(async () => {
  conductor = await startKando();
  await addProfile(conductor, 'Alice');
  applets = [mossApplet(conductor, 1, 'Alpha')];
});

test.afterAll(async () => {
  await conductor?.stop();
});

test('a search hit opens as an asset view of that board, card or column', async ({ page, context }) => {
  // The main view, as Moss opens it.
  const main = await openTool(page, conductor, { hostFile, applets });
  const savanna = await makeBoard(page, {
    name: 'Savanna',
    columns: [{ name: 'Zebra pen' }, { name: 'Grass' }],
    cards: [
      { title: 'Count zebras', column: 'Grass', description: 'All of them' },
      { title: 'Feed the lion', column: 'Zebra pen', comment: 'Not a ZEBRA again' },
    ],
  });
  await makeBoard(page, { name: 'Farm', columns: [{ name: 'Barn' }], cards: [{ title: 'Milk the cow', column: 'Barn' }] });
  await expect(page.locator('.board', { hasText: 'Savanna' })).toBeVisible();
  await expect(page.locator('.board', { hasText: 'Farm' })).toBeVisible();

  // The search in the app finds cards by title and by comment, in any case.
  await page.getByPlaceholder('Search').fill('zebra');
  await expect(page.locator('sl-menu.search-results sl-menu-item')).toContainText(['Feed the lion', 'Count zebras']);
  await page.getByPlaceholder('Search').fill('');

  // Moss searches through the applet services that the tool registered.
  const hits = await searchAssets(page, 'zebra');
  expect(hits.map((h) => h.name).sort()).toEqual(['Savanna: Count zebras', 'Savanna: Feed the lion', 'Savanna: Zebra pen']);
  const [board] = await searchAssets(page, 'savanna');
  expect(board.name).toBe('Savanna');
  const hit = (name: string) => hits.find((h) => h.name === name)!;
  expect(hit('Savanna: Count zebras').wal).toEqual({ hrl: savanna.hrl, context: savanna.cards['Count zebras'] });
  expect(Math.abs(Date.now() - board.lastModified!)).toBeLessThan(120_000);

  // Moss opens each hit's WAL in a new frame.
  const openHit = async (h: PageHit) => {
    const asset = await context.newPage();
    const { errors } = await openTool(asset, conductor, { hostFile, applets, view: { type: 'asset', wal: h.wal, recordInfo } });
    return { asset, errors };
  };

  const whole = await openHit(board);
  await expect(whole.asset.getByRole('heading', { name: 'Savanna' })).toBeVisible();
  await expect(whole.asset.locator('.card .card-title')).toHaveText(['Feed the lion', 'Count zebras']);
  await expect(whole.asset.locator('.board-menu')).toHaveCount(0);
  await whole.asset.screenshot({ path: test.info().outputPath('board.png') });

  const card = await openHit(hit('Savanna: Count zebras'));
  await expect(card.asset.locator('.card-title')).toHaveText('Count zebras');
  await expect(card.asset.locator('.details')).toHaveText('All of them');
  await expect(card.asset.getByText('Feed the lion')).toHaveCount(0);
  await card.asset.screenshot({ path: test.info().outputPath('card.png') });

  const column = await openHit(hit('Savanna: Zebra pen'));
  await expect(column.asset.getByRole('heading')).toHaveText('Savanna: Zebra pen');
  await expect(column.asset.locator('.card .card-title')).toHaveText(['Feed the lion']);
  await column.asset.screenshot({ path: test.info().outputPath('column.png') });
  // Its board name opens the board in the group's own view.
  await column.asset.getByTitle('Open board').click();
  expect(await mossCallArgs(column.asset, 'openAppletMain')).toEqual([[applets[0].appletHash, { hrl: savanna.hrl, context: '' }]]);

  for (const { errors } of [main, whole, card, column]) expect(errors).toEqual([]);
});
