import type { Page } from '@playwright/test';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MadeBoard, NewBoard } from '../seed';
import { startConductor, type TestApplet } from './weave-kit/conductor';

const e2e = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const hostFile = resolve(e2e, 'host.ts');
export const recordInfo = { roleName: 'kando', integrityZomeName: 'syn_integrity', entryType: 'document' };

/** One conductor with the tool's happ. */
export const startKando = () => startConductor(resolve(e2e, '../workdir/kando.happ'));

/** Without a profile the UI shows only its profile form. */
export async function addProfile(applet: TestApplet, nickname: string) {
  await applet.player.cells[0].callZome({
    zome_name: 'profiles',
    fn_name: 'create_profile',
    payload: { input: { nickname, fields: {} }, local: true },
  });
}

const callSeed = <T>(page: Page, fn: string, args: unknown[]): Promise<T> =>
  page.evaluate(
    async ([url, fn, args]) => (await import(url as string))[fn as string](...(args as unknown[])),
    ['/@fs' + resolve(e2e, 'seed.ts'), fn, args] as const,
  );

/** Makes a board in a page that shows the tool's main view, with the UI's own code (e2e/seed.ts). */
export const makeBoard = (page: Page, board: NewBoard) => callSeed<MadeBoard>(page, 'makeBoard', [board]);
export const archiveBoard = (page: Page, hash: string) => callSeed<void>(page, 'archiveBoard', [hash]);
