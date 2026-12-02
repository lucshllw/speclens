import { performance } from "node:perf_hooks"
import { AUDIT_STAGES, ENGINE_VERSION, errorCodeSchema } from "@speclens/core"
import type { AuditEvent, AuditStage, ErrorCode, Viewport } from "@speclens/core"
import type { resolveTarget } from "@speclens/core/network"
import type { AuditRepository, AuditRow } from "./db/index.js"
import type { ScreenshotStorage } from "./storage.js"
import { screenshotKey } from "./storage.js"
import { startEgress } from "./egress.js"
import type { AuditBrowser } from "./audit/index.js"

const views: Viewport[] = ["desktop", "mobile"]
const terminal = (event: AuditEvent) => event.type === "failed" || event.stage === "persisted"

export class ApiError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code)
  }
}

export function publicCode(error: unknown): ErrorCode {
  if (typeof error !== "object" || error === null || !("code" in error)) return "AUDIT_FAILED"
  const parsed = errorCodeSchema.safeParse(error.code)
  return parsed.success ? parsed.data : "AUDIT_FAILED"
}

export async function runAudit(
  repository: AuditRepository,
  storage: ScreenshotStorage,
  browser: AuditBrowser,
  row: AuditRow,
  options: {
    url: string
    finalUrl?: string
    signal: AbortSignal
    onStage: (stage: AuditStage) => void
    resolver?: typeof resolveTarget
  },
): Promise<void> {
  const keys = { desktop: screenshotKey(row.slug, "desktop"), mobile: screenshotKey(row.slug, "mobile") }
  await repository.markRunning(row.id)
  let networkFailure: Error | undefined
  const proxy = await startEgress({ resolve: options.resolver, signal: options.signal, onBlocked: (error) => { networkFailure = error } })
  let saved = false
  try {
    const audit = await browser.audit(options.url, {
      signal: options.signal, proxyServer: proxy.url, onStage: options.onStage,
    })
    if (options.signal.aborted) throw new ApiError("AUDIT_CANCELLED")
    const uploads = await Promise.allSettled(views.map((viewport) => storage.put(keys[viewport], audit.screenshots[viewport])))
    for (const result of uploads) if (result.status === "rejected") throw result.reason
    if (options.signal.aborted) throw new ApiError("AUDIT_CANCELLED")
    await repository.completeAudit(row.id, {
      finalUrl: options.finalUrl ?? audit.finalUrl,
      scores: audit.scores, durationMs: audit.durationMs, engineVersion: ENGINE_VERSION,
      desktopMetrics: audit.metrics.desktop, mobileMetrics: audit.metrics.mobile,
      desktopScreenshotKey: keys.desktop, mobileScreenshotKey: keys.mobile, findings: audit.findings,
    })
    saved = true
    options.onStage("persisted")
  } catch (error) {
    if (networkFailure && publicCode(error) === "AUDIT_FAILED") throw networkFailure
    throw error
  } finally {
    await proxy.close()
    if (!saved) await Promise.allSettled(views.map((viewport) => storage.delete(keys[viewport])))
  }
}

interface Job {
  row: AuditRow
  controller: AbortController
  events: AuditEvent[]
  listeners: Set<(event: AuditEvent) => void>
  started: number
  orphan?: ReturnType<typeof setTimeout>
  forget?: ReturnType<typeof setTimeout>
  done: boolean
}

export class AuditJobs {
  private readonly jobs = new Map<string, Job>()
  private readonly pending: Job[] = []
  private readonly executions = new Set<Promise<void>>()
  private active = 0
  private reservations = 0
  private closed = false

  constructor(
    private readonly execute: (audit: AuditRow, signal: AbortSignal, stage: (stage: AuditStage) => void) => Promise<void>,
    private readonly fail: (id: string, code: ErrorCode) => Promise<unknown>,
    private readonly maxActive = 2,
    private readonly maxQueue = 20,
  ) {}

  reserve() {
    if (this.closed || this.active + this.pending.length + this.reservations >= this.maxActive + this.maxQueue) {
      throw new ApiError("QUEUE_FULL")
    }
    this.reservations++
    let released = false
    return () => {
      if (!released) { this.reservations--; released = true }
    }
  }

  push(row: AuditRow, started: number) {
    const job: Job = { row, controller: new AbortController(), events: [], listeners: new Set(), started, done: false }
    this.jobs.set(row.id, job)
    this.recordStage(job, "url_validated")
    this.recordStage(job, "ssrf_checked")
    this.pending.push(job)
    job.orphan = this.orphanTimer(job, 15_000)
    this.drain()
  }

  subscribe(id: string, after: number, listener: (event: AuditEvent) => void): (() => void) | null {
    const job = this.jobs.get(id)
    if (!job) return null
    clearTimeout(job.orphan)
    job.listeners.add(listener)
    for (const event of job.events) if (event.id > after || terminal(event)) listener(event)
    return () => {
      job.listeners.delete(listener)
      if (!job.done && !job.listeners.size) job.orphan = this.orphanTimer(job, 500)
    }
  }

  has(id: string): boolean { return this.jobs.has(id) }

  cancel(id: string): boolean {
    const job = this.jobs.get(id)
    if (!job) return false
    if (!job.done) job.controller.abort(new ApiError("AUDIT_CANCELLED"))
    return true
  }

  private orphanTimer(job: Job, ms: number) {
    return setTimeout(() => {
      if (!job.listeners.size) this.cancel(job.row.id)
    }, ms).unref()
  }

  private recordStage(job: Job, stage: AuditStage) {
    const previous = job.events.at(-1)
    if (previous?.type === "failed" || stage !== AUDIT_STAGES[job.events.length]) throw new Error("Ordem de auditoria inválida.")
    this.emit(job, { type: "stage", stage, id: job.events.length + 1, elapsedMs: this.elapsed(job) })
  }

  private elapsed(job: Job): number {
    return Math.max(0, Math.round(performance.now() - job.started))
  }

  private emit(job: Job, event: AuditEvent) {
    job.events.push(event)
    if (terminal(event)) {
      job.done = true
      clearTimeout(job.orphan)
      job.forget = setTimeout(() => this.jobs.delete(job.row.id), 20 * 60_000).unref()
      if (this.jobs.size > 2_000) {
        const oldest = [...this.jobs.values()].find((candidate) => candidate.done)
        if (oldest) {
          clearTimeout(oldest.forget)
          this.jobs.delete(oldest.row.id)
        }
      }
    }
    for (const listen of job.listeners) listen(event)
  }

  private drain() {
    while (this.active < this.maxActive && this.pending.length) {
      const job = this.pending.shift()!
      this.active++
      const execution = this.run(job).finally(() => {
        this.active--
        this.executions.delete(execution)
        this.drain()
      })
      this.executions.add(execution)
    }
  }

  private async run(job: Job) {
    try {
      if (job.controller.signal.aborted) throw new ApiError("AUDIT_CANCELLED")
      await this.execute(job.row, job.controller.signal, (stage) => this.recordStage(job, stage))
    } catch (error) {
      const code = job.controller.signal.aborted ? "AUDIT_CANCELLED" : publicCode(error)
      try { await this.fail(job.row.id, code) } catch { /* Report the original typed failure to the current connection. */ }
      if (!job.done) this.emit(job, { type: "failed", code, id: job.events.length + 1, elapsedMs: this.elapsed(job) })
    }
  }

  async close() {
    this.closed = true
    for (const job of this.jobs.values()) {
      clearTimeout(job.orphan)
      this.cancel(job.row.id)
    }
    while (this.executions.size) await Promise.allSettled([...this.executions])
    for (const job of this.jobs.values()) clearTimeout(job.forget)
    this.jobs.clear()
  }
}
