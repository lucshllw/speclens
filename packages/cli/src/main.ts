#!/usr/bin/env node

import { parseArgs } from "node:util"
import { AuditBrowser } from "@speclens/api/audit"
import type { BrowserAuditResult } from "@speclens/api/audit"
import { startEgress } from "@speclens/api/egress"
import { resolveTarget } from "@speclens/core/network"
import { ENGINE_VERSION, formatReview } from "@speclens/core"

const help = [
  "Uso: speclens <url> [--allow-local] [--min-score 0..100] [--format json|md|html]",
  "O comando usa o Chromium local. Instale-o com: npx playwright@1.64.1 install chromium",
  "Saídas: 0 sucesso, 1 nota abaixo do mínimo, 2 entrada inválida ou falha de auditoria.",
].join("\n")

type Format = "json" | "md" | "html"
const escapeHtml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;")

function render(result: BrowserAuditResult, format: Format) {
  const { screenshots, ...report } = result
  if (format === "json") return JSON.stringify({ ...report, engineVersion: ENGINE_VERSION }, null, 2)
  if (format === "md") return [
    "# SpecLens", "", `URL: \`${report.finalUrl.replaceAll(String.fromCharCode(96), "%60")}\``,
    "", `Nota geral: **${report.scores.overall}/100** · ${report.findings.length} achados`,
    "", "Medições sintéticas em Chromium local.", "",
    ...report.findings.map(formatReview),
  ].join("\n")
  const panes = (["desktop", "mobile"] as const).map((viewport) => {
    const metrics = report.metrics[viewport]
    const findings = report.findings.filter((finding) => finding.viewport === viewport)
    const pins = findings.flatMap((finding, index) => finding.bbox ? [
      `<span aria-hidden="true" class="pin" style="left:${Math.min(100, Math.max(0, finding.bbox.x / metrics.pageWidth * 100))}%;top:${Math.min(100, Math.max(0, finding.bbox.y / metrics.pageHeight * 100))}%">${index + 1}</span>`,
    ] : []).join("")
    return `<section><h2>${viewport} · ${metrics.viewportWidth} × ${metrics.viewportHeight}</h2><p>LCP ${metrics.lcpMs ?? "—"} ms · CLS ${metrics.cls ?? "—"} · FCP ${metrics.fcpMs ?? "—"} ms · TTFB ${metrics.ttfbMs ?? "—"} ms</p><figure><img alt="Captura ${viewport}" width="${metrics.pageWidth}" height="${metrics.pageHeight}" src="data:image/webp;base64,${screenshots[viewport].toString("base64")}">${pins}</figure><ol>${findings.map((finding) => `<li><h3>${escapeHtml(finding.title)}</h3><p>${escapeHtml(finding.description)}</p>${finding.patchDiff ? `<pre>${escapeHtml(finding.patchDiff)}</pre>` : ""}</li>`).join("")}</ol></section>`
  }).join("")
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Auditoria SpecLens</title><style>body{margin:24px auto;padding:0 16px;max-width:980px;background:#08090a;color:#fff;font:16px/1.6 system-ui}p{overflow-wrap:anywhere;color:#d0d6e0}section{margin:28px 0}figure{position:relative;margin:16px 0;width:fit-content;max-width:100%}img{display:block;max-width:100%;height:auto}pre{background:#161718;padding:12px;overflow:auto}.pin{position:absolute;background:#e11d48;color:#fff;border:1px solid #08090a;border-radius:99px;padding:0 5px;font:600 12px/18px monospace}</style></head><body><h1>SpecLens</h1><p>${escapeHtml(report.finalUrl)}</p><p>Nota geral ${report.scores.overall}/100 · ${report.findings.length} achados · Dados de laboratório</p>${panes}</body></html>`
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      "allow-local": { type: "boolean" },
      "min-score": { type: "string" },
      format: { type: "string", default: "md" },
    },
  })
  if (values.help) { console.log(help); return 0 }
  const format = values.format
  if (positionals.length !== 1 || !positionals[0] || (format !== "json" && format !== "md" && format !== "html")) {
    console.error(help)
    return 2
  }
  const minimum = values["min-score"] ?? "0"
  if (!/^\d{1,3}$/.test(minimum) || Number(minimum) > 100) throw new RangeError("Use --min-score com um inteiro entre 0 e 100.")
  const resolver: typeof resolveTarget = (input) => resolveTarget(input, { allowLocal: values["allow-local"] === true })
  const target = await resolver(positionals[0])
  const controller = new AbortController()
  const stop = () => controller.abort()
  process.once("SIGINT", stop)
  process.once("SIGTERM", stop)
  const browser = new AuditBrowser()
  try {
    const proxy = await startEgress({ resolve: resolver, signal: controller.signal })
    try {
      const result = await browser.audit(target.url.href, {
        proxyServer: proxy.url, signal: controller.signal, onStage() {},
      })
      console.log(render(result, format))
      return result.scores.overall < Number(minimum) ? 1 : 0
    } finally { await proxy.close() }
  } finally {
    process.removeListener("SIGINT", stop)
    process.removeListener("SIGTERM", stop)
    await browser.close().catch(() => {})
  }
}

try { process.exitCode = await main() }
catch (error) {
  if (error instanceof Error) {
    const code = "code" in error ? String(error.code) + " · " : ""
    console.error(code + error.message)
  }
  console.error("Verifique a URL e a instalação do Chromium. Use speclens --help para ver os requisitos.")
  process.exitCode = 2
}
