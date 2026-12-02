import AxeBuilder from '@axe-core/playwright';
import type { AuditEvent, Report } from '../../packages/core/src/contracts.js';
import { test, expect } from './fixtures.js';

test('audita pelo scanner, transmite SSE, posiciona pinos e mede regressão positiva', async ({ page, context, system }) => {
  const devtools = await context.newCDPSession(page);
  await devtools.send('Network.enable');
  const events: AuditEvent[] = [];
  devtools.on('Network.eventSourceMessageReceived', (event) => {
    if (event.eventName === 'stage') events.push(JSON.parse(event.data) as AuditEvent);
  });
  await page.goto(system.webOrigin);
  await page.getByLabel('URL pública', { exact: true }).fill(system.fixtureUrl);
  await page.getByRole('button', { name: 'Auditar URL', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Auditoria em andamento' })).toBeVisible();
  await expect(page).toHaveURL(/\/report\/[a-f\d]{24}$/, { timeout: 30_000 });
  expect(events.filter((event) => event.type === 'stage').map((event) => event.stage)).toEqual([
    'url_validated', 'ssrf_checked', 'desktop_loaded', 'desktop_audited',
    'mobile_loaded', 'mobile_audited', 'patches_generated', 'persisted',
  ]);
  const slug = new URL(page.url()).pathname.split('/').at(-1)!;
  const report = await (await page.request.get(system.webOrigin + '/api/reports/' + slug)).json() as Report;
  const selected = report.findings.find((finding) => finding.viewport === 'desktop' && finding.patchDiff && finding.bbox)!;
  expect(selected).toBeDefined();
  const pin = page.locator(`[data-finding-id="${selected.id}"]`);
  await expect(pin).toBeVisible();
  const geometricError = await pin.evaluate((button, box) => {
    const annotation = button.parentElement!;
    const capture = annotation.parentElement!;
    const image = capture.querySelector('img')!;
    const imageRect = image.getBoundingClientRect();
    const mark = annotation.getBoundingClientRect();
    return {
      x: Math.abs((mark.left - imageRect.left) * image.naturalWidth / imageRect.width - box.x),
      y: Math.abs((mark.top - imageRect.top) * image.naturalHeight / imageRect.height - box.y),
      width: Math.abs(mark.width * image.naturalWidth / imageRect.width - box.width),
      height: Math.abs(mark.height * image.naturalHeight / imageRect.height - box.height),
    };
  }, selected.bbox!);
  for (const error of Object.values(geometricError)) expect(error).toBeLessThan(0.2);
  await pin.click();
  const inspector = page.getByRole('complementary', { name: 'Inspector do achado' });
  await expect(inspector.getByRole('heading', { name: selected.title, exact: true })).toBeVisible();
  for (const [name, content] of [
    ['Copiar Patch', selected.patchDiff!], ['Copiar Review PR (Markdown)', selected.ruleId], ['Copiar Prompt SDD', 'Corrija este achado do SpecLens'],
  ]) {
    await inspector.getByRole('button', { name, exact: true }).click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.replaceAll('\r\n', '\n')).toContain(content);
  }
  await page.getByRole('button', { name: 'Mobile 390', exact: true }).click();
  await expect(page.locator('[data-viewport="mobile"]')).toBeVisible();
  await page.getByRole('button', { name: 'Split', exact: true }).click();
  await expect(page.locator('[data-viewport]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Desktop 1440', exact: true }).click();
  const beforeZoom = Number((await page.getByLabel('Zoom desktop', { exact: true }).innerText()).replace('%', ''));
  await page.getByRole('button', { name: 'Aumentar zoom desktop', exact: true }).click();
  await expect.poll(async () => Number((await page.getByLabel('Zoom desktop', { exact: true }).innerText()).replace('%', ''))).toBeGreaterThan(beforeZoom);
  await page.getByRole('button', { name: 'Compartilhar', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
  const publicPage = await context.newPage();
  await publicPage.goto(page.url());
  await expect(publicPage.getByRole('heading', { level: 1 })).toContainText('fixture.speclens.test');
  const ogPath = await publicPage.locator('meta[property="og:image"]').getAttribute('content');
  expect(ogPath).toBeTruthy();
  const og = await page.request.get(system.webOrigin + new URL(ogPath!, system.webOrigin).pathname);
  expect(og.status()).toBe(200);
  expect(og.headers()['content-type']).toContain('image/png');
  expect((await og.body()).byteLength).toBeGreaterThan(1_000);
  await publicPage.close();
  system.restoreFixture(true);
  try {
    await page.getByRole('link', { name: 'Auditar novamente', exact: true }).click();
    await expect(page.getByLabel('URL pública', { exact: true })).toHaveValue(system.fixtureUrl);
    await page.getByRole('button', { name: 'Auditar URL', exact: true }).click();
    await expect(page).toHaveURL(/\/report\/[a-f\d]{24}$/, { timeout: 30_000 });
    const newSlug = new URL(page.url()).pathname.split('/').at(-1)!;
    expect(newSlug).not.toBe(slug);
    const improved = await (await page.request.get(system.webOrigin + '/api/reports/' + newSlug)).json() as Report;
    expect(improved.delta?.resolved.some((finding) => finding.ruleId === 'color-contrast')).toBe(true);
    expect(improved.delta?.resolved.some((finding) => finding.ruleId === 'horizontal-overflow')).toBe(true);
    expect(improved.scores.overall).toBeGreaterThan(improved.delta!.previousScore);
    await expect(page.getByRole('region', { name: 'Histórico de regressão' })).toContainText('resolvidos');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  } finally { system.restoreFixture(false); }
  await devtools.detach();
});

test('rejeita loopback e DNS inexistente e cancela a execução real', async ({ page, system }) => {
  await page.goto(system.webOrigin);
  await page.getByLabel('URL pública', { exact: true }).fill('http://127.0.0.1');
  await page.getByRole('button', { name: 'Auditar URL', exact: true }).click();
  await expect(page.getByText('Este destino está bloqueado para auditoria pela web.', { exact: true })).toBeVisible();
  await page.getByLabel('URL pública', { exact: true }).fill('https://speclens-unregistered.invalid');
  await page.getByRole('button', { name: 'Auditar URL', exact: true }).click();
  await expect(page.getByText(/endereço informado não respondeu|Não foi possível resolver/)).toBeVisible();
  await page.goto(system.webOrigin + '/?url=' + encodeURIComponent(system.fixtureUrl));
  const accepted = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().endsWith('/api/audits') && response.status() === 202);
  await page.getByRole('button', { name: 'Auditar URL', exact: true }).click();
  const job = await (await accepted).json() as { slug: string };
  await page.getByRole('button', { name: 'Cancelar auditoria', exact: true }).click();
  await expect(page.getByText('Auditoria cancelada.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('URL pública', { exact: true })).toBeFocused();
  await expect.poll(async () => (await system.repository.getReport(job.slug))?.audit.errorCode).toBe('AUDIT_CANCELLED');
});

test('mantém as ações do scanner visíveis no primeiro viewport e evita overflow', async ({ page, system }) => {
  const errors: string[] = [];
  page.on('console', (entry) => { if (entry.type() === 'error') errors.push(entry.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  for (const size of [{ width: 390, height: 844 }, { width: 1366, height: 650 }]) {
    await page.setViewportSize(size);
    await page.goto(system.webOrigin);
    for (const control of [page.getByLabel('URL pública', { exact: true }), page.getByRole('button', { name: 'Auditar URL', exact: true }), page.getByRole('button', { name: 'Copiar comando CLI', exact: true })]) {
      const box = await control.boundingBox();
      expect(box).toBeTruthy();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
    }
    for (const title of ['E-commerce', 'Dashboard SaaS', 'Landing Editorial']) {
      const box = await page.getByRole('link', { name: new RegExp(title) }).boundingBox();
      expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
    }
  }
  for (const size of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1366, height: 650 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size);
    for (const path of ['/', '/report/demo-ecommerce']) {
      await page.goto(system.webOrigin + path);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    }
  }
  expect(errors).toEqual([]);
});

test('aprova acessibilidade automatizada em dark e light', async ({ page, system }) => {
  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    for (const path of ['/', '/report/demo-ecommerce']) {
      await page.goto(system.webOrigin + path);
      for (const theme of ['dark', 'light'] as const) {
        const current = await page.locator('html').getAttribute('data-theme');
        if (current !== theme) await page.getByRole('button', { name: theme === 'light' ? 'Alternar para tema claro' : 'Alternar para tema escuro' }).click();
        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        const violations = results.violations.filter((violation) => violation.impact === 'critical' || violation.impact === 'serious');
        expect(violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) }))).toEqual([]);
      }
    }
  }
});

test('oferece inspector mobile por teclado, Esc com retorno e reduced motion', async ({ page, system }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(system.webOrigin + '/report/demo-ecommerce');
  const open = page.getByRole('button', { name: 'Abrir inspector', exact: true });
  await open.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Fechar inspector', exact: true })).toBeFocused();
  await dialog.getByRole('button', { name: 'Copiar Patch', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('suggested.css');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(open).toBeFocused();
  const list = page.getByRole('button', { name: /\d+ achados/ });
  await list.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  const finding = dialog.locator('button[data-active]').first();
  await finding.focus();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('button', { name: 'Fechar inspector', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list).toBeFocused();
  await page.getByRole('button', { name: 'Mobile 390', exact: true }).click();
  const region = page.getByRole('region', { name: 'Prancha Mobile 390', exact: true });
  await region.focus();
  const before = await region.locator('img').evaluate((image) => image.parentElement!.style.transform);
  await page.keyboard.press('ArrowRight');
  const moved = await region.locator('img').evaluate((image) => image.parentElement!.style.transform);
  expect(moved).not.toBe(before);
  await page.keyboard.press('0');
  const immediate = await region.locator('img').evaluate((image) => image.parentElement!.style.transform);
  await page.waitForTimeout(220);
  expect(await region.locator('img').evaluate((image) => image.parentElement!.style.transform)).toBe(immediate);
});
