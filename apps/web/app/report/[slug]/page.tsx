import type { Metadata } from "next"
import { notFound } from "next/navigation"
import Header from "../../components/Header"
import { fetchReport } from "../../lib/api"
import Workbench from "./Workbench"

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const report = await fetchReport(slug).catch(() => null)
  if (!report) return { title: "Relatório de auditoria" }
  const domain = new URL(report.finalUrl).hostname
  const title = report.isDemo ? "Demonstração de auditoria" : `Auditoria de ${domain}`
  const description = `${report.findings.length} achados · Nota geral ${report.scores.overall}/100`
  return { title, description, alternates: { canonical: `/report/${slug}` }, openGraph: { title, description, type: "website", url: `/report/${slug}` }, twitter: { card: "summary_large_image", title, description, images: [`/report/${slug}/opengraph-image`] } }
}

export default async function ReportPage({ params }: Props) {
  const { slug } = await params
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(slug)) notFound()
  const report = await fetchReport(slug)
  if (!report) notFound()
  return <><Header /><main><Workbench report={report} /></main></>
}
