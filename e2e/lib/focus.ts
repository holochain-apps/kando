import type { Page } from '@playwright/test';

/** The titles in one section of the focus view, from top to bottom. */
export const sectionOf = (page: Page, label: 'Active' | 'Next') =>
  page.locator('.focus section').filter({ has: page.getByRole('heading', { name: label }) }).locator('.item .card-title');

export const rowOf = (page: Page, title: string) =>
  page.locator('.focus .item').filter({ has: page.locator('.open .card-title', { hasText: title }) });
