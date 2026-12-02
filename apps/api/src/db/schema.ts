import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { BoundingBox, ViewportMetrics } from './contracts.js';

export const auditStatus = pgEnum('audit_status', ['queued', 'running', 'completed', 'failed']);
export const findingViewport = pgEnum('finding_viewport', ['desktop', 'mobile']);
export const findingCategory = pgEnum('finding_category', ['a11y', 'vitals', 'layout', 'assets', 'seo']);
export const findingSeverity = pgEnum('finding_severity', ['critical', 'serious', 'moderate', 'minor']);

export const sites = pgTable('sites', {
  id: uuid('id').primaryKey(),
  normalizedHost: text('normalized_host').notNull(),
  normalizedUrl: text('normalized_url').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastAuditedAt: timestamp('last_audited_at', { withTimezone: true }),
});

export const audits = pgTable('audits', {
  id: uuid('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  siteId: uuid('site_id').notNull().references(() => sites.id, { onDelete: 'cascade' }),
  targetUrl: text('target_url').notNull(),
  finalUrl: text('final_url'),
  status: auditStatus('status').notNull().default('queued'),
  errorCode: text('error_code'),
  overallScore: integer('overall_score'),
  a11yScore: integer('a11y_score'),
  vitalsScore: integer('vitals_score'),
  layoutScore: integer('layout_score'),
  assetsScore: integer('assets_score'),
  seoScore: integer('seo_score'),
  desktopMetrics: jsonb('desktop_metrics_json').$type<ViewportMetrics>(),
  mobileMetrics: jsonb('mobile_metrics_json').$type<ViewportMetrics>(),
  desktopScreenshotKey: text('desktop_screenshot_key'),
  mobileScreenshotKey: text('mobile_screenshot_key'),
  durationMs: integer('duration_ms'),
  engineVersion: text('engine_version'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('audits_site_created_idx').on(table.siteId, table.createdAt.desc(), table.id.desc()),
  check('audit_score_range', sql`
    (${table.overallScore} between 0 and 100) and
    (${table.a11yScore} between 0 and 100) and
    (${table.vitalsScore} between 0 and 100) and
    (${table.layoutScore} between 0 and 100) and
    (${table.assetsScore} between 0 and 100) and
    (${table.seoScore} between 0 and 100)
  `),
  check('audit_duration_nonnegative', sql`${table.durationMs} >= 0`),
  check('audit_completed_payload', sql`
    ${table.status} <> 'completed' or (
      ${table.finalUrl} is not null and ${table.errorCode} is null and
      ${table.overallScore} is not null and ${table.a11yScore} is not null and
      ${table.vitalsScore} is not null and ${table.layoutScore} is not null and
      ${table.assetsScore} is not null and ${table.seoScore} is not null and
      ${table.desktopMetrics} is not null and ${table.mobileMetrics} is not null and
      ${table.desktopScreenshotKey} is not null and ${table.mobileScreenshotKey} is not null and
      ${table.durationMs} is not null and ${table.engineVersion} is not null
    )
  `),
  check('audit_failed_error', sql`${table.status} <> 'failed' or ${table.errorCode} is not null`),
  check('audit_desktop_storage_key', sql`
    ${table.desktopScreenshotKey} ~ '^[a-zA-Z0-9/_-]+[.]webp$'
    and length(${table.desktopScreenshotKey}) <= 512
  `),
  check('audit_mobile_storage_key', sql`
    ${table.mobileScreenshotKey} ~ '^[a-zA-Z0-9/_-]+[.]webp$'
    and length(${table.mobileScreenshotKey}) <= 512
  `),
]);

export const findings = pgTable('findings', {
  auditId: uuid('audit_id').notNull().references(() => audits.id, { onDelete: 'cascade' }),
  id: text('id').notNull(),
  viewport: findingViewport('viewport').notNull(),
  category: findingCategory('category').notNull(),
  severity: findingSeverity('severity').notNull(),
  ruleId: text('rule_id').notNull(),
  wcagCriteria: jsonb('wcag_criteria').$type<string[]>().notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  selector: text('selector'),
  htmlSnippet: text('html_snippet'),
  bbox: jsonb('bbox_json').$type<BoundingBox>(),
  patchDiff: text('patch_diff'),
  impactPoints: integer('impact_points').notNull(),
  fingerprint: text('fingerprint').notNull(),
}, (table) => [
  primaryKey({ columns: [table.auditId, table.id] }),
  index('findings_audit_idx').on(table.auditId),
  check('finding_impact_nonnegative', sql`${table.impactPoints} >= 0`),
]);

export type SiteRow = typeof sites.$inferSelect;
export type AuditRow = typeof audits.$inferSelect;
export type FindingRow = typeof findings.$inferSelect;
