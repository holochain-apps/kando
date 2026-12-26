import { describe, expect, it } from 'vitest';
import { applyHints, themeTokens, THEME_TOKENS } from './theme';

function fakeRoot() {
  const classes = new Set<string>();
  const props = new Map<string, string>();
  return {
    classes,
    props,
    classList: { toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)) },
    style: {
      setProperty: (n: string, v: string) => props.set(n, v),
      removeProperty: (n: string) => props.delete(n),
    },
  };
}

describe('themeTokens', () => {
  it('writes a role onto the Shoelace and KanDo tokens', () => {
    const t = themeTokens({ surface: '#111', accent: '#0a0' });
    expect(t['--sl-color-neutral-0']).toBe('#111');
    expect(t['--kd-surface']).toBe('#111');
    expect(t['--kd-theme-accent']).toBe('#0a0');
  });
  it('sets nothing for a role the theme lacks, or for no theme', () => {
    expect(themeTokens({ surface: '' })).toEqual({});
    expect(themeTokens(undefined)).toEqual({});
  });
});

describe('applyHints', () => {
  it('draws dark, and clears the colors of an earlier theme', () => {
    const root = fakeRoot();
    applyHints(root, { colorScheme: 'dark', theme: { colors: { text: '#eee' } } });
    expect(root.classes.has('sl-theme-dark')).toBe(true);
    expect(root.classes.has('kd-themed')).toBe(true);
    expect(root.props.get('--kd-text')).toBe('#eee');

    applyHints(root, { colorScheme: 'light' });
    expect(root.classes.has('sl-theme-dark')).toBe(false);
    expect(root.classes.has('kd-themed')).toBe(false);
    expect(THEME_TOKENS.some((t) => root.props.has(t))).toBe(false);
  });
  it('uses the fallback scheme when the hints have none', () => {
    const root = fakeRoot();
    applyHints(root, undefined, 'dark');
    expect(root.classes.has('sl-theme-dark')).toBe(true);
  });
});
