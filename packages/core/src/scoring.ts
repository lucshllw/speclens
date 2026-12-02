import { createHash } from "node:crypto"
import { CATEGORIES, SEVERITIES } from "./contracts.js"
import type { Category, Finding, FindingDelta, Score, Severity, Viewport } from "./contracts.js"

const severityImpact = { critical: 15, serious: 8, moderate: 4, minor: 2 } satisfies Record<Severity, number>
const weights = { a11y: 0.30, vitals: 0.25, layout: 0.20, assets: 0.15, seo: 0.10 } satisfies Record<Category, number>

export type FindingDraft = Omit<Finding, "id" | "fingerprint" | "impactPoints"> & { key?: string }

export function createFinding(draft: FindingDraft): Finding {
  const { key, ...finding } = draft
  const fingerprint = createHash("sha256").update(JSON.stringify([
    finding.viewport, finding.category, finding.ruleId, finding.selector, key ?? "",
  ])).digest("hex")
  return { ...finding, id: fingerprint.slice(0, 20), fingerprint, impactPoints: severityImpact[finding.severity] }
}

export function rankFindings(findings: readonly Finding[]): Finding[] {
  const bestByFingerprint = new Map<string, Finding>()
  for (const finding of findings) {
    const current = bestByFingerprint.get(finding.fingerprint)
    if (!current || finding.impactPoints > current.impactPoints) bestByFingerprint.set(finding.fingerprint, finding)
  }
  return Array.from(bestByFingerprint.values()).sort((a, b) =>
    SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) ||
    a.viewport.localeCompare(b.viewport, "en") || a.ruleId.localeCompare(b.ruleId, "en") ||
    a.fingerprint.localeCompare(b.fingerprint, "en"),
  )
}

export function scoreAudit(findings: readonly Finding[]): Score {
  const totals = {
    desktop: { a11y: 0, vitals: 0, layout: 0, assets: 0, seo: 0 },
    mobile: { a11y: 0, vitals: 0, layout: 0, assets: 0, seo: 0 },
  } satisfies Record<Viewport, Record<Category, number>>
  for (const finding of rankFindings(findings)) totals[finding.viewport][finding.category] += finding.impactPoints
  const score: Score = { overall: 0, a11y: 100, vitals: 100, layout: 100, assets: 100, seo: 100 }
  for (const pillar of CATEGORIES) {
    score[pillar] = Math.max(0, 100 - Math.max(totals.desktop[pillar], totals.mobile[pillar]))
  }
  score.overall = Math.round(CATEGORIES.reduce((total, pillar) => total + score[pillar] * weights[pillar], 0))
  return score
}

export function compareFindings(previous: readonly Finding[], current: readonly Finding[]): FindingDelta {
  const previousRanked = rankFindings(previous)
  const currentRanked = rankFindings(current)
  const previousKeys = new Set(previousRanked.map((finding) => finding.fingerprint))
  const currentKeys = new Set(currentRanked.map((finding) => finding.fingerprint))
  return {
    resolved: previousRanked.filter((finding) => !currentKeys.has(finding.fingerprint)),
    added: currentRanked.filter((finding) => !previousKeys.has(finding.fingerprint)),
    persistent: currentRanked.filter((finding) => previousKeys.has(finding.fingerprint)),
  }
}
