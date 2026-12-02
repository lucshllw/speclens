import { randomBytes, randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gt, inArray, lt, or, sql } from 'drizzle-orm';
import type { Database } from './client.js';
import type { CompletedAudit } from './contracts.js';
import { audits, findings, sites, type AuditRow } from './schema.js';

export const CACHE_TTL_MS = 15 * 60 * 1_000;

export class AuditStateError extends Error {
  readonly code = 'AUDIT_STATE_CONFLICT';

  constructor() {
    super('A auditoria não está disponível para esta transição de estado.');
    this.name = 'AuditStateError';
  }
}

export interface CreateAudit {
  normalizedUrl: string;
  targetUrl?: string;
  slug?: string;
  isDemo?: boolean;
  createdAt?: Date;
}

export class AuditRepository {
  constructor(private readonly db: Database) {}

  async createAudit(input: CreateAudit): Promise<AuditRow> {
    const url = new URL(input.normalizedUrl);
    const createdAt = input.createdAt ?? new Date();
    return this.db.transaction(async (tx) => {
      const [site] = await tx.insert(sites).values({
        id: randomUUID(),
        normalizedHost: url.host,
        normalizedUrl: input.normalizedUrl,
        createdAt,
      }).onConflictDoUpdate({
        target: sites.normalizedUrl,
        set: { normalizedHost: url.host },
      }).returning();
      if (!site) throw new Error('Falha ao registrar o site.');
      const [audit] = await tx.insert(audits).values({
        id: randomUUID(),
        slug: input.slug ?? randomBytes(12).toString('hex'),
        siteId: site.id,
        targetUrl: input.targetUrl ?? input.normalizedUrl,
        isDemo: input.isDemo ?? false,
        createdAt,
      }).returning();
      if (!audit) throw new Error('Falha ao registrar a auditoria.');
      return audit;
    });
  }

  async markRunning(id: string): Promise<AuditRow> {
    const [audit] = await this.db.update(audits).set({ status: 'running' })
      .where(and(eq(audits.id, id), eq(audits.status, 'queued'))).returning();
    if (!audit) throw new AuditStateError();
    return audit;
  }

  async completeAudit(id: string, result: CompletedAudit): Promise<AuditRow> {
    return this.db.transaction(async (tx) => {
      const [audit] = await tx.update(audits).set({
        status: 'completed',
        errorCode: null,
        finalUrl: result.finalUrl,
        overallScore: result.scores.overall,
        a11yScore: result.scores.a11y,
        vitalsScore: result.scores.vitals,
        layoutScore: result.scores.layout,
        assetsScore: result.scores.assets,
        seoScore: result.scores.seo,
        desktopMetrics: result.desktopMetrics,
        mobileMetrics: result.mobileMetrics,
        desktopScreenshotKey: result.desktopScreenshotKey,
        mobileScreenshotKey: result.mobileScreenshotKey,
        durationMs: result.durationMs,
        engineVersion: result.engineVersion,
      }).where(and(eq(audits.id, id), inArray(audits.status, ['queued', 'running']))).returning();
      if (!audit) throw new AuditStateError();
      if (result.findings.length > 0) {
        await tx.insert(findings).values(result.findings.map((finding) => ({
          auditId: id,
          id: finding.id,
          viewport: finding.viewport,
          category: finding.category,
          severity: finding.severity,
          ruleId: finding.ruleId,
          wcagCriteria: finding.wcagCriteria,
          title: finding.title,
          description: finding.description,
          selector: finding.selector,
          htmlSnippet: finding.htmlSnippet,
          bbox: finding.bbox,
          patchDiff: finding.patchDiff,
          impactPoints: finding.impactPoints,
          fingerprint: finding.fingerprint,
        })));
      }
      await tx.update(sites).set({
        lastAuditedAt: sql`greatest(${sites.lastAuditedAt}, ${audit.createdAt})`,
      }).where(eq(sites.id, audit.siteId));
      return audit;
    });
  }

  async failAudit(id: string, errorCode: string): Promise<AuditRow> {
    if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(errorCode)) {
      throw new TypeError('O código de falha deve ser um identificador público tipado.');
    }
    const [audit] = await this.db.update(audits).set({ status: 'failed', errorCode })
      .where(and(eq(audits.id, id), inArray(audits.status, ['queued', 'running']))).returning();
    if (!audit) throw new AuditStateError();
    return audit;
  }

  async findCached(normalizedUrl: string, options: { now?: Date; ttlMs?: number } = {}) {
    const ttlMs = options.ttlMs ?? CACHE_TTL_MS;
    if (!Number.isFinite(ttlMs) || ttlMs < 0) throw new RangeError('TTL inválido.');
    const now = options.now ?? new Date();
    const cutoff = new Date(now.getTime() - ttlMs);
    const [row] = await this.db.select({ audit: audits }).from(audits)
      .innerJoin(sites, eq(sites.id, audits.siteId))
      .where(and(
        eq(sites.normalizedUrl, normalizedUrl),
        eq(audits.status, 'completed'),
        gt(audits.createdAt, cutoff),
        sql`${audits.createdAt} <= ${now}`,
      ))
      .orderBy(desc(audits.createdAt), desc(audits.id)).limit(1);
    return row?.audit ?? null;
  }

  async getReport(slug: string) {
    const [audit] = await this.db.select().from(audits).where(eq(audits.slug, slug)).limit(1);
    if (!audit) return null;
    const auditFindings = await this.db.select().from(findings)
      .where(eq(findings.auditId, audit.id)).orderBy(asc(findings.id));
    return { audit, findings: auditFindings };
  }

  async getHistory(siteId: string, options: { limit?: number } = {}) {
    const limit = options.limit ?? 20;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Limite inválido.');
    return this.db.select().from(audits)
      .where(and(eq(audits.siteId, siteId), eq(audits.status, 'completed')))
      .orderBy(desc(audits.createdAt), desc(audits.id)).limit(limit);
  }

  async getPreviousAudit(auditId: string) {
    const [current] = await this.db.select().from(audits).where(eq(audits.id, auditId)).limit(1);
    if (!current) return null;
    const [previous] = await this.db.select().from(audits).where(and(
      eq(audits.siteId, current.siteId),
      eq(audits.status, 'completed'),
      or(
        lt(audits.createdAt, current.createdAt),
        and(eq(audits.createdAt, current.createdAt), lt(audits.id, current.id)),
      ),
    )).orderBy(desc(audits.createdAt), desc(audits.id)).limit(1);
    if (!previous) return null;
    return this.getReport(previous.slug);
  }

  async listDemos() {
    return this.db.select().from(audits)
      .where(and(eq(audits.isDemo, true), eq(audits.status, 'completed')))
      .orderBy(asc(audits.slug));
  }

  async deleteAudit(id: string) {
    await this.db.delete(audits).where(eq(audits.id, id));
  }

  async health(): Promise<boolean> {
    await this.db.execute(sql`select 1`);
    return true;
  }
}
