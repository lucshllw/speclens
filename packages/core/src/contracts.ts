import { z } from "zod"

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const
export const CATEGORIES = ["a11y", "vitals", "layout", "assets", "seo"] as const
export const SEVERITIES = ["critical", "serious", "moderate", "minor"] as const
export const ENGINE_VERSION = "0.1.0"
export const DEMOS = [
  { slug: "demo-ecommerce", title: "E-commerce", subtitle: "Contraste e layout" },
  { slug: "demo-dashboard", title: "Dashboard SaaS", subtitle: "Alvos de toque e acessibilidade" },
  { slug: "demo-editorial", title: "Landing Editorial", subtitle: "Imagens e desempenho" },
] as const
export const AUDIT_STAGES = [
  "url_validated", "ssrf_checked", "desktop_loaded", "desktop_audited",
  "mobile_loaded", "mobile_audited", "patches_generated", "persisted",
] as const
export const ERROR_CODES = [
  "INVALID_URL", "SSRF_BLOCKED", "DNS_FAILED", "NAVIGATION_TIMEOUT",
  "BOT_CHALLENGE_DETECTED", "QUEUE_FULL", "RATE_LIMITED", "AUDIT_CANCELLED",
  "AUDIT_FAILED", "REPORT_NOT_FOUND",
] as const

export const viewportSchema = z.enum(["desktop", "mobile"])
export const categorySchema = z.enum(CATEGORIES)
export const severitySchema = z.enum(SEVERITIES)
export const stageSchema = z.enum(AUDIT_STAGES)
export const errorCodeSchema = z.enum(ERROR_CODES)

export const bboxSchema = z.object({
  x: z.number(), y: z.number(), width: z.number().nonnegative(), height: z.number().nonnegative(),
  pageWidth: z.number().positive(), pageHeight: z.number().positive(),
})

export const viewportMetricsSchema = z.object({
  lcpMs: z.number().nonnegative().nullable(),
  lcpElement: z.object({ selector: z.string().max(600), bbox: bboxSchema.nullable() }).nullable().optional(),
  cls: z.number().nonnegative().nullable(),
  fcpMs: z.number().nonnegative().nullable(),
  ttfbMs: z.number().nonnegative().nullable(),
  transferredBytes: z.number().int().nonnegative(),
  viewportWidth: z.number().int().positive(), viewportHeight: z.number().int().positive(),
  pageWidth: z.number().int().positive(), pageHeight: z.number().int().positive(),
})

export const findingSchema = z.object({
  id: z.string().min(1),
  viewport: viewportSchema,
  category: categorySchema,
  severity: severitySchema,
  ruleId: z.string().min(1).max(100),
  wcagCriteria: z.array(z.string().max(24)),
  title: z.string().min(1).max(160),
  description: z.string().max(1800),
  selector: z.string().max(600).nullable(),
  htmlSnippet: z.string().max(1000).nullable(),
  bbox: bboxSchema.nullable(),
  patchDiff: z.string().max(2500).nullable(),
  impactPoints: z.number().int().min(1).max(100),
  fingerprint: z.string().regex(/^[a-f\d]{64}$/),
})

const points = z.number().int().min(0).max(100)
export const scoreSchema = z.object({ overall: points, a11y: points, vitals: points, layout: points, assets: points, seo: points })
export const createAuditSchema = z.strictObject({ url: z.string().trim().min(1).max(2048), force: z.boolean().default(false) })
export const slugSchema = z.string().regex(/^[a-zA-Z0-9-]{1,80}$/)
export const auditEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stage"), id: z.number().int().positive(), stage: stageSchema, elapsedMs: z.number().int().nonnegative() }),
  z.object({ type: z.literal("failed"), id: z.number().int().positive(), code: errorCodeSchema, elapsedMs: z.number().int().nonnegative() }),
])

export type BoundingBox = z.infer<typeof bboxSchema>
export type ViewportMetrics = z.infer<typeof viewportMetricsSchema>
export type Viewport = z.infer<typeof viewportSchema>
export type Category = z.infer<typeof categorySchema>
export type Severity = z.infer<typeof severitySchema>
export type Finding = z.infer<typeof findingSchema>
export type Score = z.infer<typeof scoreSchema>
export type AuditStage = z.infer<typeof stageSchema>
export type AuditEvent = z.infer<typeof auditEventSchema>
export type ErrorCode = z.infer<typeof errorCodeSchema>

export interface HistoryPoint {
  slug: string
  score: number
  createdAt: string
}

export interface FindingDelta {
  resolved: Finding[]
  added: Finding[]
  persistent: Finding[]
}

export interface Report {
  slug: string
  targetUrl: string
  finalUrl: string
  createdAt: string
  isDemo: boolean
  durationMs: number
  engineVersion: string
  scores: Score
  metrics: Record<Viewport, ViewportMetrics>
  screenshots: Record<Viewport, string>
  findings: Finding[]
  history: HistoryPoint[]
  delta: (FindingDelta & { previousScore: number; previousSlug: string }) | null
}
