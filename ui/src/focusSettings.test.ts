import { describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { DEFAULT_LIMIT, FocusSettings } from './focusSettings';

function memory() {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe('FocusSettings', () => {
  it('keeps hidden groups and boards, order and limit across instances', () => {
    const st = memory();
    const s = new FocusSettings(st);
    s.toggleGroup('g1');
    s.toggleBoard('b1');
    s.toggleBoard('b2');
    s.toggleBoard('b1');
    s.setOrder(['x', 'y']);
    s.setLimit(5);
    const t = new FocusSettings(st);
    expect(get(t.hidden)).toEqual({ groups: ['g1'], boards: ['b2'] });
    expect(get(t.order)).toEqual(['x', 'y']);
    expect(get(t.limit)).toBe(5);
  });

  it('falls back on bad stored values', () => {
    const st = memory();
    st.m.set('kando.focus.hidden', '{nope');
    st.m.set('kando.focus.order', '[1]');
    st.m.set('kando.focus.limit', '-2');
    const s = new FocusSettings(st);
    expect(get(s.hidden)).toEqual({ groups: [], boards: [] });
    expect(get(s.order)).toEqual([]);
    expect(get(s.limit)).toBe(DEFAULT_LIMIT);
  });

  it('keeps the limit between 1 and 99', () => {
    const s = new FocusSettings(memory());
    s.setLimit(0);
    expect(get(s.limit)).toBe(1);
    s.setLimit(500);
    expect(get(s.limit)).toBe(99);
    const st = memory();
    st.m.set('kando.focus.limit', '0');
    expect(get(new FocusSettings(st).limit)).toBe(DEFAULT_LIMIT);
  });

  it('follows another window', () => {
    const st = memory();
    const a = new FocusSettings(st);
    const b = new FocusSettings(st);
    const target = new EventTarget();
    const stop = b.watchOtherWindows(target);
    a.toggleGroup('g1');
    const e = new Event('storage');
    Object.defineProperty(e, 'key', { value: 'kando.focus.hidden' });
    target.dispatchEvent(e);
    expect(get(b.hidden).groups).toEqual(['g1']);
    stop();
  });
});
