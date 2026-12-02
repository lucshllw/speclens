import { ImageResponse } from "next/og"
import { fetchReport } from "../../lib/api"

export const alt = "Resumo da auditoria visual do SpecLens"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const report = await fetchReport((await params).slug).catch(() => null)
  const domain = report ? new URL(report.finalUrl).host : "Relatório indisponível"
  const fields = report ? [
    ["Acessibilidade", report.scores.a11y], ["Vitals · lab", report.scores.vitals], ["Layout", report.scores.layout],
    ["Rede e recursos", report.scores.assets], ["Meta e estrutura", report.scores.seo],
  ] as const : []
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", backgroundColor: "#08090a", color: "white", padding: 70 }}>
      <div style={{ display: "flex", fontSize: 29, marginBottom: 38, color: "#d0d6e0" }}>SpecLens</div>
      <div style={{ display: "flex", fontSize: domain.length > 28 ? 42 : 68, fontWeight: 500, letterSpacing: -3 }}>{domain.slice(0, 64)}</div>
      <div style={{ display: "flex", width: 76, height: 4, backgroundColor: "#f02d5e", marginTop: 24, marginBottom: 32 }} />
      {report && <div style={{ display: "flex", fontSize: 28, color: "#d0d6e0" }}>Nota geral {report.scores.overall}/100 · {report.findings.length} achados</div>}
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 42 }}>
        {fields.map(([label, value]) => <div key={label} style={{ display: "flex", flexDirection: "column", width: 199, padding: "19px 16px", border: "1px solid #383b3f", borderRadius: 16, backgroundColor: "#161718" }}>
          <div style={{ display: "flex", fontSize: 17, color: "#d0d6e0" }}>{label}</div>
          <div style={{ display: "flex", fontSize: 33, marginTop: 6 }}>{value}</div>
        </div>)}
      </div>
    </div>, size,
  )
}
