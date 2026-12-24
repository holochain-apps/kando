import { expect, test, type Page } from '@playwright/test';
import { addProfile, archiveBoard, hostFile, makeBoard, startKando } from '../lib/kando';
import { rowOf } from '../lib/focus';
import { duskDark, mossDark, mossLight } from '../lib/themes';
import type { TestConductor } from '../lib/weave-kit/conductor';
import { lowContrast, textContrast, type ContrastRule } from '../lib/weave-kit/contrast';
import { mossApplet, openTool, setHints, type MossApplet } from '../lib/weave-kit/moss-page';

let conductor: TestConductor;
let applets: MossApplet[];

test.beforeAll(async ({ browser }) => {
  conductor = await startKando();
  const second = await conductor.addApplet();
  applets = [mossApplet(conductor, 1, 'Alpha'), mossApplet(second, 2, 'Beta')];
  await addProfile(conductor, 'Alice');
  await addProfile(second, 'Alice');

  const page = await browser.newPage();
  await openTool(page, conductor, { hostFile, applets });
  await makeBoard(page, {
    name: 'Savanna',
    columns: [{ name: 'Ideas' }, { name: 'Soon', status: 'next' }, { name: 'Doing' }, { name: 'Shipped' }],
    categories: [{ name: 'Animals', color: '#e9d74b' }, { name: 'Plants', color: '#9ddb8f' }],
    labels: [{ emoji: '🦓', name: 'Stripes' }],
    cards: [
      {
        title: 'Count zebras', column: 'Doing', category: 'Animals', label: 'Stripes', assigned: ['me'],
        description: 'All **zebras**, and `code`, and [a link](https://example.com)',
        comment: 'I saw *two* of them', checklist: { title: 'Steps', items: ['Find them', 'Count them'] },
      },
      { title: 'Water the grass', column: 'Doing', category: 'Plants' },
      { title: 'Feed the lion', column: 'Doing' },
      { title: 'Build a fence', column: 'Soon' },
      { title: 'Buy a jeep', column: 'Ideas', description: 'A green one' },
    ],
  });
  const old = await makeBoard(page, { name: 'Old herd', columns: [{ name: 'Then' }] });
  await archiveBoard(page, old.hrl[1]);
  await page.close();
  const other = await browser.newPage();
  await openTool(other, second, { hostFile, applets });
  await makeBoard(other, { name: 'House', columns: [{ name: 'Now' }], cards: [{ title: 'Paint the door', column: 'Now' }] });
  await other.close();
});

test.afterAll(async () => {
  await conductor?.stop();
});

const boardItem = (page: Page, name: string) => page.locator('.board-menu .board', { hasText: name });

/** What theme.ts put on the root, and what the page paints with it. */
const drawn = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    const token = (name: string) => root.style.getPropertyValue(name);
    return {
      dark: root.classList.contains('sl-theme-dark'),
      themed: root.classList.contains('kd-themed'),
      surface: token('--kd-surface'),
      text: token('--sl-color-neutral-900'),
      accent: token('--sl-color-primary-600'),
      background: getComputedStyle(document.body).backgroundColor,
      color: getComputedStyle(document.body).color,
    };
  });

const LIGHT = { dark: false, themed: true, surface: '#ffffff', text: '#151a11', accent: '#7461eb', background: 'rgb(255, 255, 255)', color: 'rgb(21, 26, 17)' };
const DARK = { dark: true, themed: true, surface: '#1c251e', text: '#e0eed5', accent: '#9d90f7', background: 'rgb(28, 37, 30)', color: 'rgb(224, 238, 213)' };

for (const [view, ready] of [
  ['main', (page: Page) => boardItem(page, 'Savanna')],
  ['cross-group', (page: Page) => rowOf(page, 'Paint the door')],
] as const) {
  test(`the ${view} view follows the Moss theme, also when it changes in an open page`, async ({ page }) => {
    const { errors } = await openTool(page, conductor, { hostFile, applets, view: { type: view }, hints: mossLight });
    await expect(ready(page)).toBeVisible();
    expect(await drawn(page)).toEqual(LIGHT);

    await setHints(page, mossDark);
    expect(await drawn(page)).toEqual(DARK);
    await setHints(page, duskDark);
    expect(await drawn(page)).toMatchObject({ dark: true, surface: duskDark.theme.colors.surface, accent: duskDark.theme.colors.accent });
    await setHints(page, mossLight);
    expect(await drawn(page)).toEqual(LIGHT);
    expect(errors).toEqual([]);
  });
}

test('a Moss that opens dark gives a dark tool', async ({ page }) => {
  await openTool(page, conductor, { hostFile, applets, hints: mossDark });
  await expect(boardItem(page, 'Savanna')).toBeVisible();
  expect(await drawn(page)).toEqual(DARK);
});

test('without hints the tool keeps its own light look', async ({ page }) => {
  await openTool(page, conductor, { hostFile, applets });
  await expect(boardItem(page, 'Savanna')).toBeVisible();
  expect(await drawn(page)).toEqual({ dark: false, themed: false, surface: '', text: '', accent: '', background: 'rgb(255, 255, 255)', color: 'rgb(35, 32, 74)' });
  expect(await page.evaluate(() => Array.from(document.documentElement.style).filter((n) => /^--(sl|kd)-/.test(n)))).toEqual([]);
});

for (const [scheme, hints] of [['light', mossLight], ['dark', mossDark], ['no-theme', undefined]] as const) {
  const legibleIn = (page: Page) =>
    /** Saves a screenshot and measures the text. `shows` makes sure that the view is really on the screen. */
    async (view: string, shows: string[], rule: ContrastRule = {}) => {
      const seen = () => textContrast(page, rule.within).then((all) => all.map((t) => t.text));
      await expect.poll(seen, { message: view, timeout: 8_000 }).toEqual(expect.arrayContaining(shows));
      const low = await lowContrast(page, rule);
      await page.screenshot({ path: test.info().outputPath(`${view}.png`) });
      expect.soft(low, `text below 3:1 in ${view}`).toEqual([]);
    };
  const fadedSave: ContrastRule['allow'] = [{ match: (t) => t.disabled, reason: 'Shoelace fades a disabled control.' }];

  test(`all text of the group's view is legible: ${scheme}`, async ({ page }) => {
    const legible = legibleIn(page);
    await openTool(page, conductor, { hostFile, applets, hints });
    await expect(boardItem(page, 'Savanna')).toBeVisible();
    await page.locator('.board-menu sl-checkbox').click();
    await legible('board-list', ['Boards', 'New Board', 'Savanna', 'Show', 'Old herd', 'Search']);

    await page.getByPlaceholder('Search').fill('zebra');
    await legible('search-results', ['Cards', 'Count zebras', 'Savanna'], { within: '.search' });
    await page.getByPlaceholder('Search').fill('');

    await page.getByTitle('New Board').click();
    await legible('new-board', ['New Board', 'Title', 'Cancel'], { within: 'sl-dialog[open]', allow: fadedSave });
    await page.keyboard.press('Escape');

    await page.getByTitle('About KanDo!').click();
    await legible('about', ['Version:', 'github repo'], { within: 'sl-dialog[open]' });
    await page.keyboard.press('Escape');

    await page.getByTitle('Settings', { exact: true }).click();
    await legible('settings', ['Settings', 'Notifications', 'Custom notifications', 'Import', 'Export all', 'New board from'], { within: 'sl-dialog[open]' });
    await page.getByRole('button', { name: 'Custom notifications' }).click();
    await page.locator('.custom sl-radio-group').first().locator('sl-radio-button').first().click();
    await legible('notification-levels', ['My cards', 'Other cards', 'Assigned to me', 'Off', 'Feed', 'Dot', 'Alert'], { within: 'sl-dialog[open]' });
    await page.getByRole('heading', { name: 'Notifications' }).scrollIntoViewIfNeeded();
    await legible('notification-settings', ['Notifications', 'Custom', 'Your own levels, set below.', 'Custom notifications'], { within: 'sl-dialog[open]' });
    await page.locator('.presets sl-radio-button').first().click();
    await legible('notification-preset-warning', ['Replace', 'Keep my levels'], { within: '.warning' });
    await page.keyboard.press('Escape');

    await boardItem(page, 'Savanna').click();
    await expect(page.locator('.card')).toHaveCount(5);
    await legible('open-board', ['Savanna', 'Doing', 'Count zebras', 'Add Card', 'A green one']);

    await page.locator('sl-button.settings').click();
    await legible('board-menu', ['Settings', 'Archive', 'Notifications', 'Muted', 'Leave board'], { within: '.board-options' });
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await legible('board-settings', ['Edit Board', 'Columns', 'Ideas', 'Auto: Backlog', 'Next', 'Add Column', 'Stripes', 'Animals'], { within: 'sl-dialog[open]' });
    await page.locator('sl-dialog[open]').getByRole('button', { name: 'Cancel' }).last().click();

    await page.locator('.column', { hasText: 'Ideas' }).getByText('Add Card').click();
    await legible('new-card', ['New Card', 'Title', 'Description', 'Checklists', 'Category', 'Labels', 'Assigned To', 'Save'], { within: 'sl-dialog[open]' });
    await page.locator('sl-dialog[open]').getByRole('button', { name: 'Cancel' }).last().click();

    await page.getByTitle('Filter by assigned').click();
    await legible('assigned-filter', ['Not assigned', 'Alice'], { within: '.filter-by' });
    await page.keyboard.press('Escape');

    await page.locator('.right-items > svg').dispatchEvent('mousedown');
    await legible('activity', ['Activity'], { within: '.right-pane' });
    await page.locator('.right-items > svg').dispatchEvent('mousedown');
    await page.locator('.right-items > span').dispatchEvent('mousedown');
    await legible('commits', ['Commits'], { within: '.right-pane' });
    await page.locator('.right-items > span').dispatchEvent('mousedown');

    await page.locator('.card', { hasText: 'Count zebras' }).click();
    await legible('card-details', ['Count zebras', 'In:', 'Created by:', 'code', 'a link', 'Steps', 'Labels', 'Assigned to', 'Add a comment'], { within: 'sl-drawer' });
    await page.locator('.edit-card .card-wrapper').evaluate((e) => (e.scrollTop = e.scrollHeight));
    await legible('card-comments', ['Comments', 'two'], { within: 'sl-drawer' });
  });

  test(`all text of the cross-group view is legible: ${scheme}`, async ({ page }) => {
    const legible = legibleIn(page);
    await openTool(page, conductor, { hostFile, applets, hints, view: { type: 'cross-group' } });
    await expect(rowOf(page, 'Paint the door')).toBeVisible();
    await legible('focus', ['My focus', 'Limit', 'Active', 'Next', 'Count zebras', 'Alpha · Savanna · Doing', 'Over your limit of', 'Paint the door', 'Open group']);

    await page.getByTitle('Choose groups and boards').click();
    await page.locator('.focus sl-menu-item', { hasText: 'Beta' }).first().click();
    await legible('focus-filter', ['Alpha', 'Savanna', 'Beta', 'House'], { within: '.focus sl-dropdown', allow: fadedSave });
    await page.locator('.focus sl-menu-item', { hasText: 'Alpha' }).first().click();
    await page.keyboard.press('Escape');
    await legible('focus-empty', ['You have no cards in an Active or Next column', 'of the boards you show']);
    await page.getByTitle('Choose groups and boards').click();
    await page.locator('.focus sl-menu-item', { hasText: 'Alpha' }).first().click();
    await page.keyboard.press('Escape');

    await rowOf(page, 'Count zebras').getByTitle('Open here to edit').first().click();
    await legible('focus-card', ['Count zebras', 'In:', 'code', 'Steps', 'Find them'], { within: '.focus' });
  });
}
