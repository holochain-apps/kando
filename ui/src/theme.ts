/**
 * Follows the Moss theme. Moss sends its colors by role (`surface`, `text`, `accent`, ...).
 * Each role is written onto the Shoelace tokens that the components read, and onto
 * KanDo's own `--kd-*` tokens (see theme.css) that its styles read.
 */

/** Role of the Moss theme to the tokens it sets. */
const ROLE_TOKENS: Record<string, string[]> = {
  // The backdrop of Moss itself. In dark, KanDo's header and board menu are built from it (theme.css).
  'app-bg': ['--kd-theme-app-bg'],
  surface: [
    '--sl-color-neutral-0', '--sl-input-background-color', '--sl-input-background-color-hover',
    '--sl-input-background-color-focus', '--kd-surface',
  ],
  'surface-raised': ['--sl-panel-background-color', '--kd-surface-raised'],
  'surface-sunken': ['--sl-color-neutral-50', '--sl-color-neutral-100', '--kd-surface-sunken', '--kd-board-bg'],
  'surface-hover': ['--kd-hover'],
  border: [
    '--sl-color-neutral-200', '--sl-color-neutral-300', '--sl-input-border-color', '--sl-panel-border-color',
    '--kd-border',
  ],
  'border-strong': ['--sl-color-neutral-400', '--sl-input-border-color-hover', '--kd-border-strong', '--kd-scrollbar'],
  'text-subtle': ['--sl-color-neutral-500', '--sl-input-placeholder-color', '--sl-input-help-text-color', '--kd-text-subtle'],
  'text-muted': ['--sl-color-neutral-600', '--sl-color-neutral-700', '--kd-text-muted'],
  text: [
    '--sl-color-neutral-800', '--sl-color-neutral-900', '--sl-color-neutral-1000', '--sl-input-color',
    '--sl-input-color-hover', '--sl-input-color-focus', '--sl-input-label-color', '--kd-text',
  ],
  'text-on-accent': ['--kd-on-accent'],
  accent: ['--sl-color-primary-500', '--sl-color-primary-600', '--sl-color-primary-700', '--sl-input-border-color-focus', '--kd-accent',
    // KanDo's header and board menu keep their own gradient, turned toward this hue (theme.css).
    '--kd-theme-accent'],
  'accent-subtle': ['--sl-color-primary-50', '--sl-color-primary-100', '--kd-accent-subtle'],
  success: ['--sl-color-success-600'],
  warning: ['--sl-color-warning-600', '--sl-color-warning-700'],
  danger: ['--sl-color-danger-500', '--sl-color-danger-600', '--kd-danger'],
  overlay: ['--sl-overlay-background-color'],
  shadow: ['--kd-shadow'],
};

/** Every token this module can set, so a theme change can clear the ones the new theme lacks. */
export const THEME_TOKENS: string[] = Object.values(ROLE_TOKENS).flat();

/** The tokens to set for a theme. A role the theme lacks sets nothing, so the default stays. */
export function themeTokens(colors: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!colors) return out;
  for (const [role, tokens] of Object.entries(ROLE_TOKENS)) {
    const color = colors[role];
    if (typeof color === 'string' && color !== '') for (const t of tokens) out[t] = color;
  }
  return out;
}

export interface Hints {
  colorScheme?: 'light' | 'dark';
  theme?: { scheme?: 'light' | 'dark'; colors: Record<string, string> };
}

export interface Root {
  classList: { toggle(name: string, on: boolean): unknown };
  style: { setProperty(name: string, value: string): void; removeProperty(name: string): unknown };
}

/**
 * Draws KanDo light or dark, and in the colors of the Moss theme.
 * No scheme in the hints: `fallback`, the scheme of the system.
 */
export function applyHints(root: Root, hints: Hints | undefined, fallback: 'light' | 'dark' = 'light'): void {
  const scheme = hints?.colorScheme ?? hints?.theme?.scheme ?? fallback;
  root.classList.toggle('sl-theme-dark', scheme === 'dark');
  root.classList.toggle('kd-themed', !!hints?.theme);
  const tokens = themeTokens(hints?.theme?.colors);
  for (const t of THEME_TOKENS) {
    if (t in tokens) root.style.setProperty(t, tokens[t]);
    else root.style.removeProperty(t);
  }
}

/** Outside Moss: follows the light or dark setting of the system, and each change of it. */
export function followSystemScheme(root: Root): void {
  const query = window.matchMedia?.('(prefers-color-scheme: dark)');
  const apply = () => applyHints(root, undefined, query?.matches ? 'dark' : 'light');
  apply();
  query?.addEventListener?.('change', apply);
}
