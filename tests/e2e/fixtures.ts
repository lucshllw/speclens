import { test as base, expect } from '@playwright/test';
import { startSystem, type E2ESystem } from './system.js';

export const test = base.extend<{ appErrors: string[] }, { system: E2ESystem }>({
  // Playwright inspects the destructured first parameter to resolve fixture dependencies.
  // eslint-disable-next-line no-empty-pattern
  system: [async ({}, use) => {
    const system = await startSystem();
    try { await use(system); } finally { await system.close(); }
  }, { scope: 'worker', timeout: 120_000 }],
  appErrors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) errors.push(message.text());
    });
    await use(errors);
    expect(errors, 'Erros de runtime da interface').toEqual([]);
  }, { auto: true }],
});

export { expect };
