import { resolveTarget } from '@speclens/core/network';
import { compareFindings, scoreAudit, type AuditStage } from '@speclens/core';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startEgress, type EgressProxy } from '../egress.js';
import { startFixtures } from '../fixtures.js';
import { AuditBrowser } from './browser.js';

describe('real Chromium auditor against controlled fixtures', () => {
  const browser = new AuditBrowser();
  let fixture: Awaited<ReturnType<typeof startFixtures>>;
  let proxy: EgressProxy;

  beforeAll(async () => {
    fixture = await startFixtures();
    proxy = await startEgress({ resolve: (url) => resolveTarget(url, { allowLocal: true }) });
    expect(await browser.health()).toBe(true);
  }, 20_000);

  afterAll(async () => {
    await browser.close();
    await proxy?.close();
    await fixture?.close();
  });

  const audit = (path: string, onStage: (stage: AuditStage) => void = () => {}) => browser.audit(fixture.origin + path, {
    signal: new AbortController().signal, proxyServer: proxy.url, onStage,
  });

  it('measures real accessibility, overflow, images, metrics and screenshot coordinates', async () => {
    const stages: AuditStage[] = [];
    const result = await audit('/ecommerce/', (stage) => stages.push(stage));
    expect(stages).toEqual(['desktop_loaded', 'desktop_audited', 'mobile_loaded', 'mobile_audited', 'patches_generated']);
    expect(result.findings.some((finding) => finding.ruleId === 'color-contrast' && finding.patchDiff)).toBe(true);
    expect(result.findings.some((finding) => finding.ruleId === 'horizontal-overflow' && finding.viewport === 'mobile')).toBe(true);
    expect(result.findings.some((finding) => finding.ruleId === 'image-missing-dimensions')).toBe(true);
    expect(result.findings.some((finding) => finding.ruleId === 'heading-order')).toBe(true);
    expect(result.scores).toEqual(scoreAudit(result.findings));
    for (const viewport of ['desktop', 'mobile'] as const) {
      const metadata = await sharp(result.screenshots[viewport]).metadata();
      expect(metadata.format).toBe('webp');
      expect(metadata.width).toBe(result.metrics[viewport].pageWidth);
      expect(metadata.height).toBe(result.metrics[viewport].pageHeight);
      expect(result.metrics[viewport].transferredBytes).toBeGreaterThan(0);
      expect(result.metrics[viewport].lcpMs).toBeGreaterThan(0);
      expect(result.metrics[viewport].fcpMs).toBeGreaterThan(0);
      expect(result.metrics[viewport].ttfbMs).toBeGreaterThanOrEqual(0);
      for (const finding of result.findings.filter((finding) => finding.viewport === viewport && finding.bbox)) {
        expect(finding.bbox?.pageWidth).toBe(metadata.width);
        expect(finding.bbox?.pageHeight).toBe(metadata.height);
      }
    }
    fixture.setRestored(true);
    const restored = await audit('/ecommerce/');
    fixture.setRestored(false);
    expect(restored.scores.overall).toBeGreaterThan(result.scores.overall);
    const delta = compareFindings(result.findings, restored.findings);
    expect(delta.resolved.some((finding) => finding.ruleId === 'color-contrast')).toBe(true);
    expect(delta.resolved.some((finding) => finding.ruleId === 'horizontal-overflow')).toBe(true);
  }, 30_000);

  it('audits the dashboard with touch review and the editorial heavy image', async () => {
    const dashboard = await audit('/dashboard/');
    expect(dashboard.findings.some((finding) => finding.ruleId === 'touch-target-review' && finding.viewport === 'mobile')).toBe(true);
    expect(dashboard.findings.some((finding) => finding.ruleId === 'button-name')).toBe(true);
    const editorial = await audit('/editorial/');
    expect(editorial.findings.some((finding) => finding.ruleId === 'heavy-image')).toBe(true);
    expect(editorial.findings.some((finding) => finding.ruleId === 'meta-description')).toBe(true);
  }, 30_000);

  it('fails a non-200 navigation instead of returning an empty success report', async () => {
    await expect(audit('/missing')).rejects.toMatchObject({ code: 'AUDIT_FAILED' });
  }, 15_000);

  it('sends loopback navigation through the default-deny egress policy', async () => {
    let blocked = false;
    const deniedProxy = await startEgress({ onBlocked: () => { blocked = true; } });
    try {
      await expect(browser.audit(fixture.origin + '/ecommerce/', {
        signal: new AbortController().signal, proxyServer: deniedProxy.url, onStage: () => {},
      })).rejects.toMatchObject({ code: 'AUDIT_FAILED' });
      expect(blocked).toBe(true);
    } finally {
      await deniedProxy.close();
    }
  }, 15_000);

  it('cancels a live context and keeps the shared browser available', async () => {
    const controller = new AbortController();
    await expect(browser.audit(fixture.origin + '/ecommerce/', {
      signal: controller.signal, proxyServer: proxy.url,
      onStage: (stage) => { if (stage === 'desktop_loaded') controller.abort(); },
    })).rejects.toMatchObject({ code: 'AUDIT_CANCELLED' });
    expect(await browser.health()).toBe(true);
  }, 15_000);
});
