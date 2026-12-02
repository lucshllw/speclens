import { DEMOS } from "@speclens/core"
import { NetworkError, resolveTarget } from "@speclens/core/network"
import type { AuditBrowser } from "./audit/index.js"
import type { AuditRepository } from "./db/index.js"
import { startFixtures } from "./fixtures.js"
import { publicCode, runAudit } from "./jobs.js"
import type { ScreenshotStorage } from "./storage.js"

const paths = ["/ecommerce/", "/dashboard/", "/editorial/"] as const

export async function seedDemos(repository: AuditRepository, storage: ScreenshotStorage, browser: AuditBrowser) {
  const fixture = await startFixtures()
  const fixtureOrigin = new URL(fixture.origin)
  const fixtureResolver: typeof resolveTarget = async (input) => {
    const url = new URL(input)
    if (url.origin !== fixtureOrigin.origin) throw new NetworkError("SSRF_BLOCKED", "Origem fora das páginas próprias.")
    return resolveTarget(url.href, { allowLocal: true })
  }
  try {
    for (const [index, demo] of DEMOS.entries()) {
      const existing = await repository.getReport(demo.slug)
      if (existing?.audit.status === "completed") continue
      if (existing) await repository.deleteAudit(existing.audit.id)
      const path = paths[index]!
      const publicUrl = new URL(path, "https://fixtures.speclens.example").href
      const audit = await repository.createAudit({ normalizedUrl: publicUrl, slug: demo.slug, isDemo: true })
      try {
        await runAudit(repository, storage, browser, audit, {
          url: new URL(path, fixture.origin).href, finalUrl: publicUrl, signal: new AbortController().signal,
          resolver: fixtureResolver, onStage: () => {},
        })
      } catch (error) {
        await repository.failAudit(audit.id, publicCode(error))
        throw error
      }
    }
  } finally {
    await fixture.close()
  }
}
