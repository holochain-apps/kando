import { expect, test, type Browser, type Page } from '@playwright/test';
import { dhtSync } from '@holochain-open-dev/tryorama';
import { sectionOf } from '../lib/focus';
import { addProfile, hostFile, makeBoard, recordInfo, startKando } from '../lib/kando';
import type { MadeBoard } from '../seed';
import type { TestApplet, TestConductor } from '../lib/weave-kit/conductor';
import { mossApplet, openTool, type MossApplet } from '../lib/weave-kit/moss-page';

// A card moved in one view shows in the open cross-group view without a reload. The view also
// reads the boards again each 60 seconds, so each wait here is shorter than that.

let conductor: TestConductor;
let alpha: MossApplet;
let beta: MossApplet;

test.beforeAll(async () => {
  conductor = await startKando();
  alpha = mossApplet(conductor, 1, 'Alpha');
  beta = mossApplet(await conductor.addApplet(), 2, 'Beta');
  await addProfile(conductor, 'Alice');
  await addProfile(beta.applet, 'Alice');
});

test.afterAll(async () => {
  await conductor?.stop();
});

/** Moss gives the cross-group view an origin of its own, so nothing goes between the pages in the browser. */
const newOrigin = async (browser: Browser) => (await browser.newContext()).newPage();

const columns = [{ name: 'Ideas' }, { name: 'Soon', status: 'next' as const }, { name: 'Doing' }, { name: 'Shipped' }];

async function openFocus(browser: Browser, board: string) {
  const focus = await newOrigin(browser);
  const { errors } = await openTool(focus, conductor, { hostFile, view: { type: 'cross-group' }, applets: [alpha, beta] });
  await expect(sectionOf(focus, 'Active')).toHaveText([`${board} card`]);
  // A reload would lose this.
  await focus.evaluate(() => ((window as any).__notReloaded = true));
  return { focus, errors };
}

async function openCard(browser: Browser, applet: TestApplet, made: MadeBoard, title: string) {
  const asset = await newOrigin(browser);
  const wal = { hrl: made.hrl, context: made.cards[title] };
  const { errors } = await openTool(asset, applet, { hostFile, view: { type: 'asset', wal, recordInfo } });
  await expect(asset.locator('.card-title')).toHaveText(title);
  return { asset, errors };
}

async function moveTo(asset: Page, column: string) {
  const select = asset.locator('.belongs-to sl-select');
  await select.click();
  await select.locator('sl-option', { hasText: column }).click();
  await expect(select.locator('input.select__display-input')).toHaveValue(column);
}

async function moveAndWatch(focus: Page, asset: Page, title: string, timeout: number) {
  const took: Record<string, number> = {};
  const step = async (column: string, check: () => Promise<void>) => {
    await moveTo(asset, column);
    const from = Date.now();
    await check();
    took[column] = Date.now() - from;
  };
  await step('Soon', async () => {
    await expect(sectionOf(focus, 'Next')).toHaveText([title], { timeout });
    await expect(sectionOf(focus, 'Active')).toHaveCount(0);
  });
  await step('Doing', () => expect(sectionOf(focus, 'Active')).toHaveText([title], { timeout }));
  await step('Shipped', () => expect(focus.locator('.focus .item')).toHaveCount(0, { timeout }));
  expect(await focus.evaluate(() => (window as any).__notReloaded)).toBe(true);
  console.log('cross-group view updated after (ms)', took);
}

test('a card that I move in its asset panel moves in the open cross-group view', async ({ browser }) => {
  const seedPage = await newOrigin(browser);
  await openTool(seedPage, conductor, { hostFile, applets: [alpha, beta] });
  const board = await makeBoard(seedPage, { name: 'Mine', columns, cards: [{ title: 'Mine card', column: 'Doing' }] });
  await seedPage.close();

  const { focus, errors } = await openFocus(browser, 'Mine');
  const panel = await openCard(browser, conductor, board, 'Mine card');
  await moveAndWatch(focus, panel.asset, 'Mine card', 10_000);
  expect(errors).toEqual([]);
  expect(panel.errors).toEqual([]);
});

test('a card that another agent moves in the asset panel moves in my open cross-group view', async ({ browser }) => {
  const seedPage = await newOrigin(browser);
  await openTool(seedPage, conductor, { hostFile, applets: [alpha, beta] });
  const board = await makeBoard(seedPage, { name: 'Shared', columns, cards: [{ title: 'Shared card', column: 'Doing' }] });
  await seedPage.close();

  const bob = await conductor.addPeer();
  await addProfile(bob, 'Bob');
  await dhtSync([conductor.player, bob.player], conductor.player.cells[0].cell_id[0]);

  const { focus, errors } = await openFocus(browser, 'Shared');
  const panel = await openCard(browser, bob, board, 'Shared card');
  await moveAndWatch(focus, panel.asset, 'Shared card', 50_000);
  expect(errors).toEqual([]);
  expect(panel.errors).toEqual([]);
});
