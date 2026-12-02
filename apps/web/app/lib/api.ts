import type { Report } from "@speclens/core"

export function apiOrigin() {
  return process.env.SPECLENS_API_URL ?? "http://127.0.0.1:4310"
}

export async function fetchReport(slug: string): Promise<Report | null> {
  const response = await fetch(new URL(`/api/reports/${encodeURIComponent(slug)}`, apiOrigin()), {
    ...(slug.startsWith("demo-") ? { next: { revalidate: 60 } } : { cache: "no-store" as const }),
    signal: AbortSignal.timeout(5_000),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error("O serviço de auditoria está indisponível.")
  return response.json() as Promise<Report>
}

export interface Demo { slug: string; title: string; subtitle: string; reportUrl: string }

export async function fetchDemos(): Promise<Demo[]> {
  try {
    const response = await fetch(new URL("/api/demos", apiOrigin()), { next: { revalidate: 60 }, signal: AbortSignal.timeout(2_000) })
    return response.ok ? await response.json() as Demo[] : []
  } catch { return [] }
}
