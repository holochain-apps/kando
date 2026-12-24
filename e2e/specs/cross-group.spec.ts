import { expect, test } from '@playwright/test';
import { rowOf } from '../lib/focus';
import { addProfile, hostFile, makeBoard, startKando } from '../lib/kando';
import type { MadeBoard } from '../seed';
import type { TestConductor } from '../lib/weave-kit/conductor';
import { mossApplet, mossCallArgs, openTool, type MossApplet } from '../lib/weave-kit/moss-page';

const OTHER = 'uhCAkOtherPersonOtherPersonOtherPersonOtherPersonOtherP';

let conductor: TestConductor;
let alpha: MossApplet;
let beta: MossApplet;
let roadmap: MadeBoard;
let house: MadeBoard;

test.beforeAll(async ({ browser }) => {
  conductor = await startKando();
  // The same person in two groups: two applets, each with its own network and key.
  const second = await conductor.addApplet();
  alpha = mossApplet(conductor, 1, 'Alpha');
  beta = mossApplet(second, 2, 'Beta');
  await addProfile(conductor, 'Alice');
  await addProfile(second, 'Alice');

  const inAlpha = await browser.newPage();
  await openTool(inAlpha, conductor, { hostFile, applets: [alpha, beta] });
  roadmap = await makeBoard(inAlpha, {
    name: 'Roadmap',
    columns: [{ name: 'Ideas', status: 'backlog' }, { name: 'Soon', status: 'next' }, { name: 'Doing', status: 'active' }, { name: 'Shipped', status: 'done' }],
    cards: [
      { title: 'Assigned to me', column: 'Doing', assigned: ['me'], creator: OTHER, description: 'With a description' },
      { title: 'Made by me for no one', column: 'Doing' },
      { title: 'Made by another for no one', column: 'Doing', creator: OTHER },
      { title: 'Made by me for another', column: 'Doing', assigned: [OTHER] },
      { title: 'Up next', column: 'Soon' },
      { title: 'An idea', column: 'Ideas' },
      { title: 'It is done', column: 'Shipped' },
    ],
  });
  const inBeta = await browser.newPage();
  await openTool(inBeta, second, { hostFile, applets: [alpha, beta] });
  // No statuses: the first column is backlog, the last is done.
  house = await makeBoard(inBeta, {
    name: 'House',
    columns: [{ name: 'Someday' }, { name: 'Now' }, { name: 'Finished' }],
    cards: [{ title: 'Paint the door', column: 'Now' }, { title: 'New roof', column: 'Someday' }],
  });
  await inAlpha.close();
  await inBeta.close();
});

test.afterAll(async () => {
  await conductor?.stop();
});

test('the cross-group view shows my cards of all groups, and filters by group', async ({ page }) => {
  const { errors } = await openTool(page, conductor, { hostFile, view: { type: 'cross-group' }, applets: [beta, alpha] });
  const rows = page.locator('.focus .item');
  const text = () => rows.evaluateAll((all) => all.map((r) => [r.querySelector('.card-title')!.textContent, r.querySelector('.where')!.textContent]));
  const inAlpha = [
    ['Assigned to me', 'Alpha · Roadmap · Doing'],
    ['Made by me for no one', 'Alpha · Roadmap · Doing'],
  ];
  const next = ['Up next', 'Alpha · Roadmap · Soon'];
  const inBeta = ['Paint the door', 'Beta · House · Now'];
  await expect.poll(text).toEqual([...inAlpha, inBeta, next]);
  await page.screenshot({ path: test.info().outputPath('cross-group.png') });

  // Undefined tells Moss that every group shows.
  const shown = async () => (await mossCallArgs(page, 'setShownApplets')).at(-1);
  expect(await shown()).toEqual([undefined]);

  await page.getByTitle('Choose groups and boards').click();
  const item = (name: string) => page.locator('.focus sl-dropdown').first().locator('sl-menu-item', { hasText: name });
  await item('Beta').click();
  await expect.poll(text).toEqual([...inAlpha, next]);
  expect(await shown()).toEqual([[alpha.appletHash]]);

  await item('Beta').click();
  await item('Roadmap').click();
  await expect.poll(text).toEqual([inBeta]);
  // Alpha has no other board, so it does not show either.
  expect(await shown()).toEqual([[beta.appletHash]]);

  await item('Roadmap').click();
  await expect.poll(text).toEqual([...inAlpha, inBeta, next]);
  expect(await shown()).toEqual([undefined]);
  expect(errors).toEqual([]);
});

test('a card of the cross-group view opens on its board in its own group', async ({ page, context }) => {
  const { errors } = await openTool(page, conductor, { hostFile, view: { type: 'cross-group' }, applets: [alpha, beta] });
  const openArrow = (title: string) => rowOf(page, title).getByRole('button', { name: 'Open on its board' });
  await openArrow('Paint the door').click();
  await openArrow('Assigned to me').click();
  const door = { hrl: house.hrl, context: house.cards['Paint the door'] };
  const mine = { hrl: roadmap.hrl, context: roadmap.cards['Assigned to me'] };
  expect(await mossCallArgs(page, 'openAppletMain')).toEqual([[beta.appletHash, door], [alpha.appletHash, mine]]);

  // An active card opens in the list for editing. The other groups stay as they are.
  await rowOf(page, 'Assigned to me').getByTitle('Open here to edit').first().click();
  await expect(rowOf(page, 'Assigned to me').locator('.editor .details')).toHaveText('With a description');
  await expect(rowOf(page, 'Paint the door')).toBeVisible();
  await page.getByRole('button', { name: 'Open on board “Roadmap”' }).click();
  expect((await mossCallArgs(page, 'openAppletMain')).at(-1)).toEqual([alpha.appletHash, mine]);

  // What Moss does with the call: the main view of that group, with the WAL.
  const main = await context.newPage();
  const opened = await openTool(main, beta.applet, { hostFile, view: { type: 'main', wal: door }, applets: [alpha, beta] });
  await expect(main.locator('sl-drawer.edit-card[open] .card-title')).toHaveText('Paint the door');
  await main.screenshot({ path: test.info().outputPath('card-on-its-board.png') });

  // The main view's My focus button opens the cross-group view of this tool.
  await main.locator('.focus-button').click();
  expect(await mossCallArgs(main, 'openCrossGroupMain')).toEqual([['test-tool']]);
  expect(errors).toEqual([]);
  expect(opened.errors).toEqual([]);
});
