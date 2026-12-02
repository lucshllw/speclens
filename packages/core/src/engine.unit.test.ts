import { describe, expect, it } from "vitest"
import {
  compareFindings, contrastRatio, createAuditSchema, createFinding, elementSnippet,
  findingSchema, formatReview, formatSdd, generatePatch, redactRuntimeText, scoreAudit, suggestContrast,
} from "./index.js"
import type { FindingDraft } from "./scoring.js"

const sample: FindingDraft = {
  viewport: "desktop", category: "a11y", severity: "serious", ruleId: "color-contrast",
  wcagCriteria: ["1.4.3"], title: "Contraste insuficiente",
  description: "A descrição tem contraste de 2,08:1.",
  selector: ".produto__descricao", htmlSnippet: '<p class="produto__descricao">',
  bbox: { x: 16, y: 285, width: 230, height: 60, pageWidth: 1440, pageHeight: 1300 }, patchDiff: null,
}

describe("contrato de entrada e evidência", () => {
  it("aceita apenas parâmetros públicos conhecidos e não oferece allowLocal", () => {
    expect(createAuditSchema.parse({ url: " https://example.com " })).toEqual({ url: "https://example.com", force: false })
    expect(createAuditSchema.safeParse({ url: "https://example.com", allowLocal: true }).success).toBe(false)
    expect(findingSchema.parse(createFinding(sample))).toMatchObject({ ruleId: "color-contrast", severity: "serious" })
  })

  it("gera snippet a partir de atributos permitidos e escapa os dados da página", () => {
    expect(elementSnippet("button", { class: 'x"y', onclick: "hidden", "aria-label": "<Comprar>", href: "https://example.com" }))
      .toBe('<button aria-label="&lt;Comprar&gt;" class="x&quot;y">')
    expect(elementSnippet("invalid tag", {})).toBeNull()
  })
})

describe("mensagens externas de runtime", () => {
  it("preserva contexto e reduz credenciais rotuladas e URLs com parâmetros", () => {
    const message = redactRuntimeText('Falha https://sample:pass@example.com/file?x=private Authorization: Bearer fixture-secret api_key="fixture-key"')
    expect(message).toContain("Falha https://example.com")
    expect(message).toContain("credencial omitida")
    expect(message).not.toContain("private")
    expect(message).not.toContain("fixture-")
    expect(message).not.toContain("sample:pass")
  })
})

describe("score e regressão", () => {
  const contrast = createFinding(sample)
  const later = createFinding({ ...sample, severity: "critical", bbox: { ...sample.bbox!, y: 550 } })
  const mobile = createFinding({ ...sample, viewport: "mobile", category: "layout", ruleId: "overflow", severity: "moderate" })

  it("usa o pior viewport por pilar e ignora repetição de fingerprint", () => {
    expect(scoreAudit([createFinding({ ...sample, viewport: "mobile" }), contrast, contrast]).a11y).toBe(92)
    expect(scoreAudit([contrast, mobile])).toEqual({ overall: 97, a11y: 92, vitals: 100, layout: 96, assets: 100, seo: 100 })
    expect(scoreAudit(Array.from({ length: 20 }, (_, key) => createFinding({ ...sample, key: String(key) }))).a11y).toBe(0)
  })

  it("identifica achados por regra, elemento e viewport, independente da sua geometria ou gravidade", () => {
    expect(compareFindings([contrast], [later, mobile])).toEqual({ added: [mobile], resolved: [], persistent: [later] })
    expect(compareFindings([later, mobile], [mobile])).toEqual({ added: [], resolved: [later], persistent: [mobile] })
  })
})

describe("patches e formatos", () => {
  it("respeita os limiares de contraste para pares claros e escuros", () => {
    expect(contrastRatio("#000", "#fff")).toBe(21)
    expect(contrastRatio("rgb(0, 0, 0)", "#FFF")).toBe(21)
    expect(contrastRatio("rgba(0,0,0,.4)", "#fff")).toBeNull()
    for (const [fg, bg] of [["#B4A692", "#F4EFE7"], ["#242322", "#08090A"], ["#F02D5E", "#FFFFFF"]] as const) {
      const suggestion = suggestContrast(fg, bg)
      expect(suggestion).not.toBeNull()
      expect(contrastRatio(suggestion!, bg)).toBeGreaterThanOrEqual(4.5)
      expect(suggestContrast(fg, bg)).toBe(suggestion)
    }
    expect(suggestContrast("#FFFFFF", "#949494", 21)).toBeNull()
  })

  it("sugere mudanças localizadas com dados válidos e trata casos inconclusivos", () => {
    expect(generatePatch({ kind: "image-dimensions", width: 640, height: 480 })).toContain('width="640" height="480"')
    expect(generatePatch({ kind: "image-dimensions", width: 0, height: 480 })).toBeNull()
    expect(generatePatch({ kind: "overflow", selector: ".product-image", mode: "media" })).toContain("max-width: 100%")
    expect(generatePatch({ kind: "contrast", selector: ".produto__descricao", foreground: "#B4A692", background: "#F4EFE7" })).toContain("+++ suggested.css")
    expect(generatePatch({ kind: "color" } as never)).toBeUndefined()
    expect(generatePatch({ kind: "aria-label", tag: "button", label: '"Comprar" & prosseguir' })).toContain("aria-label=\"&quot;Comprar&quot; &amp; prosseguir\"")
  })

  it("mantém evidências separadas em Markdown e em prompt SDD", () => {
    const finding = createFinding({ ...sample, patchDiff: "diff de exemplo com ``` texto" })
    expect(formatReview(finding)).toContain("WCAG 1.4.3")
    expect(formatReview(finding)).toContain("````diff")
    expect(formatSdd(finding)).toContain('"rule": "color-contrast"')
    expect(formatSdd(finding)).toContain("Critérios de aceite")
  })
})
