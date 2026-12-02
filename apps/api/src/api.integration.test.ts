import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { AUDIT_STAGES } from "@speclens/core"
import type { AuditEvent, Report } from "@speclens/core"
import { resolveTarget } from "@speclens/core/network"
import { AuditBrowser } from "./audit/index.js"
import { AuditRepository, createPgliteDatabase, migrateDatabase } from "./db/index.js"
import { seedDemos } from "./demos.js"
import { startFixtures } from "./fixtures.js"
import { createApi } from "./server.js"
import { fileStorage } from "./storage.js"

describe.sequential("Fastify com Chromium, eventos e PostgreSQL local", () => {
  const connection = createPgliteDatabase()
  const repository = new AuditRepository(connection.db)
  const browser = new AuditBrowser()
  let fixtures: Awaited<ReturnType<typeof startFixtures>>
  let app: ReturnType<typeof createApi>
  let base: string
  let fixtureUrl: string
  let temporary: string

  beforeAll(async () => {
    await migrateDatabase(connection)
    fixtures = await startFixtures()
    temporary = await mkdtemp(join(tmpdir(), "speclens-integration-"))
    const fixturePort = new URL(fixtures.origin).port
    const testHost = `fixture.speclens.test:${fixturePort}`
    fixtureUrl = `http://${testHost}/ecommerce/`
    const resolver: typeof resolveTarget = async (input) => {
      if (new URL(input).host !== testHost || new URL(input).protocol !== "http:") return resolveTarget(input)
      return { url: new URL(input), addresses: [{ address: "127.0.0.1", family: 4 }] }
    }
    app = createApi({ repository, storage: fileStorage(temporary), browser, resolve: resolver, maxActive: 1, maxQueue: 0 })
    base = await app.listen({ host: "127.0.0.1", port: 0 })
  }, 20_000)

  afterAll(async () => {
    try { await app?.close() }
    finally { await Promise.allSettled([fixtures?.close(), connection.close(), temporary && rm(temporary, { recursive: true, force: true })]) }
  })

  async function submit(force = false, url = fixtureUrl) {
    return fetch(`${base}/api/audits`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, force }),
    })
  }

  interface AuditStart { auditId: string; slug: string; cached: boolean; streamUrl: string }
  const streamEvents = (value: string): AuditEvent[] => value.split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => JSON.parse(line.slice(6)) as AuditEvent)

  it("reproduz todos os eventos, persiste dois WebPs e devolve cache pelo mesmo slug", async () => {
    const accepted = await submit()
    expect(accepted.status).toBe(202)
    const job = await accepted.json() as AuditStart
    const busy = await submit()
    expect(busy.status).toBe(503)
    expect((await busy.json()).code).toBe("QUEUE_FULL")
    const stream = await fetch(base + job.streamUrl)
    expect(stream.headers.get("content-type")).toContain("text/event-stream")
    const stages = streamEvents(await stream.text())
    expect(stages.map((event) => event.type === "stage" ? event.stage : event.code)).toEqual(AUDIT_STAGES)
    expect(stages.map((event) => event.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    const replay = await fetch(base + job.streamUrl, { headers: { "Last-Event-ID": "6" } })
    expect(streamEvents(await replay.text()).map((event) => event.id)).toEqual([7, 8])
    const response = await fetch(`${base}/api/reports/${job.slug}`)
    const report = await response.json() as Report
    expect(response.status).toBe(200)
    expect(report.slug).toBe(job.slug)
    expect(report.metrics.mobile.viewportWidth).toBe(390)
    expect(report.findings.some((finding) => finding.bbox && finding.bbox.x >= 0)).toBe(true)
    expect(report.findings.some((finding) => finding.ruleId === "color-contrast")).toBe(true)
    expect(report).not.toHaveProperty("desktopScreenshotKey")
    for (const path of Object.values(report.screenshots)) {
      const screenshot = await fetch(base + path)
      expect(screenshot.headers.get("content-type")).toContain("image/webp")
      expect(Buffer.from(await screenshot.arrayBuffer()).subarray(8, 12).toString()).toBe("WEBP")
    }
    const cached = await submit()
    expect(await cached.json()).toMatchObject({ slug: job.slug, cached: true, streamUrl: null })
  }, 45_000)

  it("mede regressão positiva para a mesma URL depois da correção", async () => {
    fixtures.setRestored(true)
    const accepted = await submit(true)
    expect(accepted.status).toBe(202)
    const job = await accepted.json() as AuditStart
    const stream = await fetch(base + job.streamUrl)
    expect(streamEvents(await stream.text()).at(-1)).toMatchObject({ stage: "persisted" })
    const report = await (await fetch(`${base}/api/reports/${job.slug}`)).json() as Report
    expect(report.delta?.resolved.some((finding) => finding.ruleId === "color-contrast")).toBe(true)
    expect(report.scores.overall).toBeGreaterThan(report.delta?.previousScore ?? Infinity)
    fixtures.setRestored(false)
  }, 45_000)

  it("persiste cancelamento e rejeita explicitamente destino interno e DNS inexistente", async () => {
    const accepted = await submit(true)
    expect(accepted.status).toBe(202)
    const job = await accepted.json() as AuditStart
    const connection = new AbortController()
    const stream = await fetch(base + job.streamUrl, { signal: connection.signal })
    await stream.body!.getReader().read()
    connection.abort()
    await expect.poll(async () => (await repository.getReport(job.slug))?.audit.errorCode, { timeout: 8000 }).toBe("AUDIT_CANCELLED")
    const blocked = await submit(false, "http://127.0.0.1")
    expect(blocked.status).toBe(403)
    expect((await blocked.json()).code).toBe("SSRF_BLOCKED")
    const missing = await submit(false, "https://speclens-unregistered.invalid")
    expect(missing.status).toBe(422)
    expect((await missing.json()).code).toBe("DNS_FAILED")
    const noOptIn = await app.inject({ method: "POST", url: "/api/audits", payload: { url: fixtures.origin, allowLocal: true } })
    expect(noOptIn.statusCode).toBe(400)
  }, 20_000)

  it("semeia as três páginas com o worker e limita requisições repetidas", async () => {
    await seedDemos(repository, fileStorage(temporary), browser)
    const demos = await (await fetch(`${base}/api/demos`)).json() as Array<{ slug: string }>
    expect(demos.map((demo) => demo.slug)).toEqual(["demo-ecommerce", "demo-dashboard", "demo-editorial"])
    const editorial = await (await fetch(`${base}/api/reports/demo-editorial`)).json() as Report
    expect(editorial.isDemo).toBe(true)
    expect(editorial.findings.some((finding) => finding.category === "assets")).toBe(true)
    expect(editorial.targetUrl).toBe("https://fixtures.speclens.example/editorial/")
    const results = []
    for (let i = 0; i < 13; i++) results.push(await submit(false, "http://127.0.0.1"))
    expect(results.at(-1)?.status).toBe(429)
    expect(await (await fetch(`${base}/api/health`)).json()).toEqual({ database: true, chromium: true })
  }, 60_000)
})
