import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPgliteDatabase } from './client.js';
import type { CompletedAudit, Finding, ViewportMetrics } from './contracts.js';
import { migrateDatabase, rollbackDatabase } from './migrate.js';
import { AuditRepository, AuditStateError } from './repository.js';
import { audits, findings, sites } from './schema.js';

const metrics: ViewportMetrics = {
  lcpMs: 1_240,
  cls: 0.14,
  fcpMs: 600,
  ttfbMs: 120,
  transferredBytes: 450_000,
  viewportWidth: 1_440,
  viewportHeight: 900,
  pageWidth: 1_440,
  pageHeight: 1_500,
};

const finding: Finding = {
  id: 'contrast-1',
  viewport: 'desktop',
  category: 'a11y',
  severity: 'serious',
  ruleId: 'color-contrast',
  wcagCriteria: ['1.4.3'],
  title: 'Contraste insuficiente',
  description: 'O texto tem contraste insuficiente.',
  selector: '.description',
  htmlSnippet: '<p onclick="alert(1)">Texto</p>',
  bbox: { x: 20, y: 80, width: 100, height: 20, pageWidth: 1_440, pageHeight: 1_500 },
  patchDiff: '- color: #aaa;\n+ color: #555;',
  impactPoints: 10,
  fingerprint: 'a'.repeat(64),
};

function result(overrides: Partial<CompletedAudit> = {}): CompletedAudit {
  return {
    finalUrl: 'https://example.com/',
    scores: { overall: 90, a11y: 80, vitals: 90, layout: 90, assets: 95, seo: 95 },
    desktopMetrics: metrics,
    mobileMetrics: { ...metrics, viewportWidth: 390, viewportHeight: 844, pageWidth: 418 },
    desktopScreenshotKey: 'audits/test/desktop.webp',
    mobileScreenshotKey: 'audits/test/mobile.webp',
    durationMs: 2_400,
    engineVersion: '0.1.0',
    findings: [{ ...finding }],
    ...overrides,
  };
}

describe('PostgreSQL persistence with PGlite', () => {
  const connection = createPgliteDatabase();
  const repo = new AuditRepository(connection.db);

  beforeAll(async () => { await migrateDatabase(connection); }, 20_000);
  beforeEach(async () => { await connection.db.execute(sql`truncate table sites cascade`); });
  afterAll(async () => { await connection.close(); });

  async function completed(url: string, createdAt: Date, overrides: Partial<CompletedAudit> = {}) {
    const audit = await repo.createAudit({ normalizedUrl: url, createdAt });
    await repo.markRunning(audit.id);
    return repo.completeAudit(audit.id, result(overrides));
  }

  it('persists site, audit, findings and metrics with exact JSON and text', async () => {
    const createdAt = new Date('2026-12-02T10:00:00Z');
    const saved = await completed('https://example.com/', createdAt);
    const report = await repo.getReport(saved.slug);
    expect(report?.audit.status).toBe('completed');
    expect(report?.audit.desktopMetrics).toEqual(metrics);
    expect(report?.findings).toEqual([{ ...finding, auditId: saved.id }]);
    const [site] = await connection.db.select().from(sites);
    expect(site?.normalizedHost).toBe('example.com');
    expect(site?.lastAuditedAt).toEqual(createdAt);
    expect(await repo.health()).toBe(true);
  });

  it('rolls back the completed state and findings on a constraint failure', async () => {
    const audit = await repo.createAudit({ normalizedUrl: 'https://example.com/' });
    await repo.markRunning(audit.id);
    await expect(repo.completeAudit(audit.id, result({
      findings: [finding, { ...finding, id: 'negative', impactPoints: -1 }],
    }))).rejects.toThrow();
    const report = await repo.getReport(audit.slug);
    expect(report?.audit.status).toBe('running');
    expect(report?.audit.overallScore).toBeNull();
    expect(report?.findings).toEqual([]);
    const [site] = await connection.db.select().from(sites);
    expect(site?.lastAuditedAt).toBeNull();
  });

  it('rejects invalid score and screenshot payloads at the database boundary', async () => {
    const audit = await repo.createAudit({ normalizedUrl: 'https://example.com/' });
    await expect(repo.completeAudit(audit.id, result({
      scores: { ...result().scores, overall: 101 },
    }))).rejects.toThrow();
    await expect(repo.completeAudit(audit.id, result({
      desktopScreenshotKey: 'data:image/webp;base64,AAAA',
    }))).rejects.toThrow();
    expect((await repo.getReport(audit.slug))?.audit.status).toBe('queued');
  });

  it('enforces transitions and preserves a completed audit on retries', async () => {
    const audit = await completed('https://example.com/', new Date());
    await expect(repo.markRunning(audit.id)).rejects.toBeInstanceOf(AuditStateError);
    await expect(repo.completeAudit(audit.id, result())).rejects.toBeInstanceOf(AuditStateError);
    await expect(repo.failAudit(audit.id, 'AUDIT_FAILED')).rejects.toBeInstanceOf(AuditStateError);
    expect((await repo.getReport(audit.slug))?.findings).toHaveLength(1);
  });

  it('uses one site for concurrent executions of the same normalized URL', async () => {
    const [first, second] = await Promise.all([
      repo.createAudit({ normalizedUrl: 'https://example.com/' }),
      repo.createAudit({ normalizedUrl: 'https://example.com/' }),
    ]);
    expect(first.siteId).toBe(second.siteId);
    expect(first.id).not.toBe(second.id);
    expect(await connection.db.select().from(sites)).toHaveLength(1);
  });

  it('commits exactly one competing completion for the same audit', async () => {
    const audit = await repo.createAudit({ normalizedUrl: 'https://example.com/' });
    const outcomes = await Promise.allSettled([
      repo.completeAudit(audit.id, result()),
      repo.completeAudit(audit.id, result()),
    ]);
    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
    expect((await repo.getReport(audit.slug))?.findings).toHaveLength(1);
  });

  it('hits a completed cache entry within TTL and misses at its exact boundary', async () => {
    const now = new Date('2026-12-02T10:15:00Z');
    const audit = await completed('https://example.com/', new Date('2026-12-02T10:00:01Z'));
    expect((await repo.findCached('https://example.com/', { now }))?.id).toBe(audit.id);
    expect(await repo.findCached('https://example.com/', {
      now: new Date('2026-12-02T10:15:01Z'),
    })).toBeNull();
    expect(await repo.findCached('https://example.com/other', { now })).toBeNull();
  });

  it('ignores failed, queued and future audits in cache', async () => {
    const now = new Date('2026-12-02T10:00:00Z');
    const failed = await repo.createAudit({ normalizedUrl: 'https://example.com/', createdAt: now });
    await repo.failAudit(failed.id, 'DNS_FAILED');
    await repo.createAudit({ normalizedUrl: 'https://example.com/', createdAt: now });
    await completed('https://example.com/', new Date('2026-12-02T10:00:01Z'));
    expect(await repo.findCached('https://example.com/', { now })).toBeNull();
    expect((await repo.getReport(failed.slug))?.audit.errorCode).toBe('DNS_FAILED');
    await expect(repo.failAudit(failed.id, 'Internal error at 10.0.0.1')).rejects.toThrow(TypeError);
  });

  it('selects the prior completed execution of the same URL and orders history', async () => {
    const first = await completed('https://example.com/', new Date('2026-12-02T10:00:00Z'));
    const failed = await repo.createAudit({ normalizedUrl: 'https://example.com/', createdAt: new Date('2026-12-02T10:01:00Z') });
    await repo.failAudit(failed.id, 'NAVIGATION_TIMEOUT');
    const current = await completed('https://example.com/', new Date('2026-12-02T10:02:00Z'));
    const future = await completed('https://example.com/', new Date('2026-12-02T10:03:00Z'));
    await completed('https://other.example/', new Date('2026-12-02T10:01:30Z'));
    expect((await repo.getPreviousAudit(current.id))?.audit.id).toBe(first.id);
    expect(await repo.getPreviousAudit(first.id)).toBeNull();
    expect((await repo.getHistory(current.siteId)).map((audit) => audit.id)).toEqual([future.id, current.id, first.id]);
    expect(await repo.getHistory(current.siteId, { limit: 1 })).toHaveLength(1);
    const [site] = await connection.db.select().from(sites).where(eq(sites.id, current.siteId));
    expect(site?.lastAuditedAt).toEqual(future.createdAt);
  });

  it('keeps last-audited timestamp monotonic when an older execution finishes later', async () => {
    const old = await repo.createAudit({ normalizedUrl: 'https://example.com/', createdAt: new Date('2026-12-02T10:00:00Z') });
    const recent = await completed('https://example.com/', new Date('2026-12-02T10:01:00Z'));
    await repo.completeAudit(old.id, result());
    const [site] = await connection.db.select().from(sites).where(eq(sites.id, old.siteId));
    expect(site?.lastAuditedAt).toEqual(recent.createdAt);
  });

  it('seeds demos through the normal persistence path and excludes incomplete demos', async () => {
    const demo = await repo.createAudit({ normalizedUrl: 'https://example.com/', slug: 'demo-ecommerce', isDemo: true });
    await repo.completeAudit(demo.id, result());
    await repo.createAudit({ normalizedUrl: 'https://example.com/dashboard', slug: 'demo-dashboard', isDemo: true });
    await completed('https://example.com/editorial', new Date());
    expect((await repo.listDemos()).map((row) => row.slug)).toEqual(['demo-ecommerce']);
  });

  it('enforces foreign keys and deletes audit findings through cascade', async () => {
    await expect(connection.db.insert(audits).values({
      id: randomUUID(), siteId: randomUUID(), slug: 'orphan', targetUrl: 'https://example.com/',
    })).rejects.toThrow();
    const audit = await completed('https://example.com/', new Date());
    await repo.deleteAudit(audit.id);
    expect(await connection.db.select().from(findings)).toEqual([]);
    expect(await repo.getReport(audit.slug)).toBeNull();
    expect(await connection.db.select().from(sites)).toHaveLength(1);
  });
});

it('applies the Drizzle migration idempotently, rolls back and reapplies cleanly', async () => {
  const connection = createPgliteDatabase();
  try {
    await migrateDatabase(connection);
    await migrateDatabase(connection);
    expect((await connection.db.select().from(sites))).toEqual([]);
    await rollbackDatabase(connection);
    const tables = await connection.db.execute<{ table_name: string }>(sql`
      select table_name from information_schema.tables where table_schema = 'public'
    `);
    expect(tables.rows).toEqual([]);
    await migrateDatabase(connection);
    expect((await connection.db.select().from(sites))).toEqual([]);
  } finally {
    await connection.close();
  }
}, 20_000);
