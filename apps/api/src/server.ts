import Fastify from "fastify"
import { performance } from "node:perf_hooks"
import { compareFindings, createAuditSchema, DEMOS, rankFindings, slugSchema, viewportSchema } from "@speclens/core"
import type { AuditEvent, ErrorCode, Finding, Report } from "@speclens/core"
import { normalizeUrl, resolveTarget } from "@speclens/core/network"
import { ApiError, AuditJobs, publicCode, runAudit } from "./jobs.js"
import type { AuditBrowser } from "./audit/index.js"
import type { AuditRepository, FindingRow } from "./db/index.js"
import type { ScreenshotStorage } from "./storage.js"

const publicMessages: Record<ErrorCode, { status: number; message: string }> = {
  INVALID_URL: { status: 400, message: "Informe uma URL pública válida com http ou https." },
  SSRF_BLOCKED: { status: 403, message: "Este destino está bloqueado para auditoria pela web." },
  DNS_FAILED: { status: 422, message: "O endereço informado não respondeu à consulta DNS." },
  NAVIGATION_TIMEOUT: { status: 504, message: "A página excedeu o tempo de carregamento." },
  BOT_CHALLENGE_DETECTED: { status: 422, message: "A página exigiu uma verificação de acesso." },
  QUEUE_FULL: { status: 503, message: "A fila está cheia. Tente em alguns instantes." },
  RATE_LIMITED: { status: 429, message: "Limite de auditorias atingido. Aguarde um minuto." },
  AUDIT_CANCELLED: { status: 409, message: "A auditoria foi cancelada." },
  AUDIT_FAILED: { status: 500, message: "A auditoria falhou antes de gerar um relatório." },
  REPORT_NOT_FOUND: { status: 404, message: "Relatório não encontrado." },
}
const idPattern = /^[0-9a-f-]{36}$/i

class SlidingLimit {
  private readonly entries = new Map<string, number[]>()

  accept(key: string, limit: number, timestamp: number): boolean {
    for (const [stored, hits] of this.entries) {
      if ((hits.at(-1) ?? 0) <= timestamp - 60_000) this.entries.delete(stored)
    }
    const hits = (this.entries.get(key) ?? []).filter((hit) => hit > timestamp - 60_000)
    if (hits.length >= limit || (!this.entries.has(key) && this.entries.size >= 20_000)) return false
    this.entries.set(key, [...hits, timestamp])
    return true
  }
}

function publicFinding(finding: FindingRow): Finding {
  const { id, viewport, category, severity, ruleId, wcagCriteria, title, description, selector,
    htmlSnippet, bbox, patchDiff, impactPoints, fingerprint } = finding
  return { id, viewport, category, severity, ruleId, wcagCriteria, title, description, selector,
    htmlSnippet, bbox, patchDiff, impactPoints, fingerprint }
}

export async function readReport(repository: AuditRepository, slug: string): Promise<Report | null> {
  const result = await repository.getReport(slug)
  if (!result || result.audit.status !== "completed") return null
  const { audit } = result
  if (audit.overallScore === null || audit.a11yScore === null || audit.vitalsScore === null ||
    audit.layoutScore === null || audit.assetsScore === null || audit.seoScore === null ||
    !audit.desktopMetrics || !audit.mobileMetrics || !audit.finalUrl || !audit.engineVersion || audit.durationMs === null) return null
  const [history, previous] = await Promise.all([repository.getHistory(audit.siteId), repository.getPreviousAudit(audit.id)])
  const findings = rankFindings(result.findings.map(publicFinding))
  return {
    slug: audit.slug, targetUrl: audit.targetUrl, finalUrl: audit.finalUrl, createdAt: audit.createdAt.toISOString(),
    isDemo: audit.isDemo, durationMs: audit.durationMs, engineVersion: audit.engineVersion,
    scores: { overall: audit.overallScore, a11y: audit.a11yScore, vitals: audit.vitalsScore,
      layout: audit.layoutScore, assets: audit.assetsScore, seo: audit.seoScore },
    metrics: { desktop: audit.desktopMetrics, mobile: audit.mobileMetrics },
    screenshots: {
      desktop: `/api/reports/${audit.slug}/screenshot/desktop`,
      mobile: `/api/reports/${audit.slug}/screenshot/mobile`,
    },
    findings,
    history: history.flatMap((entry) => entry.overallScore === null ? [] : [
      { slug: entry.slug, score: entry.overallScore, createdAt: entry.createdAt.toISOString() },
    ]).reverse(),
    delta: previous && previous.audit.overallScore !== null ? {
      ...compareFindings(previous.findings.map(publicFinding), findings),
      previousScore: previous.audit.overallScore, previousSlug: previous.audit.slug,
    } : null,
  }
}

export interface ApiOptions {
  repository: AuditRepository
  storage: ScreenshotStorage
  browser: AuditBrowser
  resolve?: typeof resolveTarget
  trustProxy?: string[]
  maxActive?: number
  maxQueue?: number
}

export function createApi(options: ApiOptions) {
  const { repository, storage, browser } = options
  const resolver = options.resolve ?? resolveTarget
  const app = Fastify({ logger: false, trustProxy: options.trustProxy ?? false, bodyLimit: 4096 })
  const rates = new SlidingLimit()
  const jobs = new AuditJobs(
    (audit, signal, onStage) => runAudit(repository, storage, browser, audit, {
      url: audit.targetUrl, signal, onStage, resolver,
    }),
    (id, code) => repository.failAudit(id, code),
    options.maxActive,
    options.maxQueue,
  )

  app.setErrorHandler((error, _request, reply) => {
    let code = publicCode(error)
    if (code === "AUDIT_FAILED" && typeof error === "object" && error !== null && "statusCode" in error && error.statusCode === 400) code = "INVALID_URL"
    const { status, message } = publicMessages[code]
    if (code === "QUEUE_FULL" || code === "RATE_LIMITED") reply.header("Retry-After", code === "RATE_LIMITED" ? 60 : 5)
    return reply.code(status).send({ code, message })
  })

  app.setNotFoundHandler((_request, reply) => reply.code(404).send({
    code: "REPORT_NOT_FOUND", message: publicMessages.REPORT_NOT_FOUND.message,
  }))

  app.post("/api/audits", async (request, reply) => {
    const start = performance.now()
    const parsed = createAuditSchema.safeParse(request.body)
    if (!parsed.success) throw new ApiError("INVALID_URL")
    const now = Date.now()
    if (!rates.accept(request.ip, 12, now) || (parsed.data.force && !rates.accept(`force:${request.ip}`, 5, now))) {
      throw new ApiError("RATE_LIMITED")
    }
    const normalizedUrl = normalizeUrl(parsed.data.url)
    const release = jobs.reserve()
    try {
      await resolver(parsed.data.url)
      if (!parsed.data.force) {
        const cached = await repository.findCached(normalizedUrl)
        if (cached) return { auditId: cached.id, slug: cached.slug, cached: true, streamUrl: null }
      }
      const row = await repository.createAudit({ normalizedUrl })
      jobs.push(row, start)
      return reply.code(202).send({ auditId: row.id, slug: row.slug, cached: false, streamUrl: `/api/audits/${row.id}/stream` })
    } finally {
      release()
    }
  })

  app.get<{ Params: { id: string } }>("/api/audits/:id/stream", (request, reply) => {
    const { id } = request.params
    if (!idPattern.test(id) || !jobs.has(id)) throw new ApiError("REPORT_NOT_FOUND")
    const lastEvent = Number(request.headers["last-event-id"] ?? 0)
    const after = Number.isSafeInteger(lastEvent) && lastEvent > 0 ? lastEvent : 0
    const raw = reply.raw
    reply.hijack()
    raw.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no", Connection: "keep-alive",
    })
    raw.write(": connected\n\n")
    const heartbeat = setInterval(() => raw.write(": heartbeat\n\n"), 15_000).unref()
    const subscribe = jobs.subscribe(id, after, (event: AuditEvent) => {
      if (raw.destroyed || raw.writableEnded) return
      raw.write(`id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
      if (event.type === "failed" || event.stage === "persisted") raw.end()
    })
    raw.once("close", () => { clearInterval(heartbeat); subscribe?.() })
    return reply
  })

  app.delete<{ Params: { id: string } }>("/api/audits/:id", (request, reply) => {
    if (!idPattern.test(request.params.id) || !jobs.cancel(request.params.id)) throw new ApiError("REPORT_NOT_FOUND")
    return reply.code(204).send()
  })

  app.get<{ Params: { slug: string } }>("/api/reports/:slug", async (request, reply) => {
    const slug = slugSchema.safeParse(request.params.slug)
    if (!slug.success) throw new ApiError("REPORT_NOT_FOUND")
    const report = await readReport(repository, slug.data)
    if (!report) throw new ApiError("REPORT_NOT_FOUND")
    return reply.header("Cache-Control", "no-store").send(report)
  })

  app.get<{ Params: { slug: string; viewport: string } }>("/api/reports/:slug/screenshot/:viewport", async (request, reply) => {
    const slug = slugSchema.safeParse(request.params.slug)
    const viewport = viewportSchema.safeParse(request.params.viewport)
    if (!slug.success || !viewport.success) throw new ApiError("REPORT_NOT_FOUND")
    const result = await repository.getReport(slug.data)
    const key = viewport.data === "desktop" ? result?.audit.desktopScreenshotKey : result?.audit.mobileScreenshotKey
    if (result?.audit.status !== "completed" || !key) throw new ApiError("REPORT_NOT_FOUND")
    const image = await storage.get(key)
    if (!image) throw new ApiError("REPORT_NOT_FOUND")
    return reply.type("image/webp").header("X-Content-Type-Options", "nosniff")
      .header("Cache-Control", "public, max-age=300").send(image)
  })

  app.get("/api/demos", async (_request, reply) => {
    const ready = new Set((await repository.listDemos()).map((audit) => audit.slug))
    return reply.header("Cache-Control", "public, max-age=60").send(
      DEMOS.filter((demo) => ready.has(demo.slug)).map((demo) => ({ ...demo, reportUrl: `/report/${demo.slug}` })),
    )
  })

  app.get("/api/health", async (_request, reply) => {
    const [database, chromium] = await Promise.allSettled([repository.health(), browser.health()])
    const checks = {
      database: database.status === "fulfilled" && database.value,
      chromium: chromium.status === "fulfilled" && chromium.value,
    }
    return reply.code(checks.database && checks.chromium ? 200 : 503).send(checks)
  })

  app.addHook("preClose", () => jobs.close())
  app.addHook("onClose", () => browser.close())
  return app
}
