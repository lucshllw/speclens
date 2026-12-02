"use client"

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react"
import { gsap } from "gsap"
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Copy, Crosshair, Link2, List, Minus, Plus, RotateCcw, X } from "lucide-react"
import type { Category, Finding, Report, Severity, Viewport } from "@speclens/core"
import { formatReview, formatSdd } from "@speclens/core/patches"
import styles from "./workbench.module.css"

type ViewMode = Viewport | "split"
type Drawer = "findings" | "inspector" | null
const pillars: { id: Category; label: string }[] = [
  { id: "a11y", label: "Acessibilidade" }, { id: "vitals", label: "Vitals · lab" },
  { id: "layout", label: "Layout" }, { id: "assets", label: "Rede e recursos" }, { id: "seo", label: "Meta e estrutura" },
]
const severityNames: Record<Severity, string> = { critical: "Crítico", serious: "Sério", moderate: "Moderado", minor: "Menor" }
const severityColor: Record<Severity, string> = { critical: "var(--red)", serious: "var(--red)", moderate: "var(--amber)", minor: "var(--cyan)" }
const viewportNames: Record<Viewport, string> = { desktop: "Desktop 1440", mobile: "Mobile 390" }
const demoTitles: Record<string, string> = { "demo-ecommerce": "Forma Objetos", "demo-dashboard": "Vetor", "demo-editorial": "Caderno Norte" }

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function formatMs(value: number | null): string {
  return value === null ? "Indisponível" : Math.round(value).toLocaleString("pt-BR") + " ms"
}

interface ViewTransform { x: number; y: number; zoom: number }

function Capture({ report, viewport, findings, selected, focusVersion, comparison, onSelect }: {
  report: Report; viewport: Viewport; findings: Finding[]; selected: Finding | null; focusVersion: number;
  comparison: boolean;
  onSelect: (finding: Finding, trigger: HTMLElement) => void;
}) {
  const stage = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const horizontalRuler = useRef<HTMLDivElement>(null)
  const verticalRuler = useRef<HTMLDivElement>(null)
  const transform = useRef<ViewTransform>({ x: 20, y: 20, zoom: 0.4 })
  const dimensions = useRef({ width: 1, height: 1 })
  const drag = useRef<{ pointerId: number; x: number; y: number; originX: number; originY: number } | null>(null)
  const motion = useRef<gsap.core.Tween | null>(null)
  const cursorFrame = useRef<number | null>(null)
  const [zoomLabel, setZoomLabel] = useState(40)
  const [coordinates, setCoordinates] = useState({ x: 0, y: 0 })
  const [imageFailed, setImageFailed] = useState(false)
  const instructionsId = useId()
  const metrics = report.metrics[viewport]
  const width = metrics.pageWidth
  const height = metrics.pageHeight
  const selectedHere = selected?.viewport === viewport ? selected : null
  const initialSelected = useRef(selectedHere)

  function apply() {
    const value = transform.current
    if (page.current) {
      page.current.style.transform = `translate3d(${value.x}px, ${value.y}px, 0) scale(${value.zoom})`
      page.current.style.setProperty("--capture-zoom", String(value.zoom))
    }
    if (horizontalRuler.current) {
      horizontalRuler.current.style.transform = `translateX(${value.x}px) scaleX(${value.zoom})`
      horizontalRuler.current.style.setProperty("--ruler-zoom", String(value.zoom))
    }
    if (verticalRuler.current) {
      verticalRuler.current.style.transform = `translateY(${value.y}px) scaleY(${value.zoom})`
      verticalRuler.current.style.setProperty("--ruler-zoom", String(value.zoom))
    }
  }

  function moveTo(next: ViewTransform, animate: boolean) {
    motion.current?.kill()
    if (!animate || reducedMotion()) {
      Object.assign(transform.current, next)
      apply()
      setZoomLabel(Math.round(next.zoom * 100))
      return
    }
    motion.current = gsap.to(transform.current, {
      ...next, duration: 0.32, ease: "power2.out", onUpdate: apply,
      onComplete: () => setZoomLabel(Math.round(transform.current.zoom * 100)),
    })
  }

  function fitted(): ViewTransform {
    const size = dimensions.current
    const zoom = Math.min(size.width * (comparison ? 0.88 : 0.72) / width, (size.height - 40) / Math.min(metrics.viewportHeight, viewport === "mobile" ? 700 : 900), 1)
    return { x: (size.width - width * zoom) / 2, y: 20, zoom: Math.max(0.08, zoom) }
  }

  function fit(animate = true) { moveTo(fitted(), animate) }

  function focusFinding(finding: Finding | null) {
    const box = finding?.bbox
    if (!box) return
    const size = dimensions.current
    const zoom = transform.current.zoom
    const clamp = (value: number, span: number, content: number) => Math.min(20, Math.max(Math.min(20, span - content - 20), value))
    moveTo({
      zoom,
      x: clamp(size.width / 2 - (box.x + box.width / 2) * zoom, size.width, width * zoom),
      y: clamp(size.height / 2 - (box.y + box.height / 2) * zoom, size.height, height * zoom),
    }, true)
    setCoordinates({ x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) })
  }

  useEffect(() => {
    const element = stage.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      dimensions.current = { width: entry.contentRect.width, height: entry.contentRect.height }
      fit(false)
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      motion.current?.kill()
      if (cursorFrame.current !== null) cancelAnimationFrame(cursorFrame.current)
    }
    // The capture owns its transform for this screenshot and viewport.
  }, [width, height, viewport, comparison])

  useEffect(() => {
    if (selectedHere?.id === initialSelected.current?.id && focusVersion === 0) return
    focusFinding(selectedHere)
    const highlight = page.current?.querySelector<HTMLElement>("[data-finding-bounds]")
    if (!highlight) return
    const tween = gsap.fromTo(highlight, { scale: reducedMotion() ? 1 : 0.985, opacity: 0.45 }, {
      scale: 1, opacity: 1, duration: reducedMotion() ? 0.1 : 0.22, ease: "back.out(1.2)",
    })
    return () => { tween.kill() }
  }, [selectedHere?.id, focusVersion])

  function zoomBy(factor: number) {
    const previous = transform.current
    const zoom = Math.min(2, Math.max(0.08, previous.zoom * factor))
    const centerX = dimensions.current.width / 2
    const centerY = dimensions.current.height / 2
    moveTo({ zoom, x: centerX - (centerX - previous.x) * zoom / previous.zoom, y: centerY - (centerY - previous.y) * zoom / previous.zoom }, true)
  }

  function pan(x: number, y: number) {
    moveTo({ ...transform.current, x: transform.current.x + x, y: transform.current.y + y }, false)
  }

  function pointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.target as HTMLElement).closest("button")) return
    motion.current?.kill()
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, originX: transform.current.x, originY: transform.current.y }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function pointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const dragging = drag.current
    if (dragging) {
      transform.current.x = dragging.originX + event.clientX - dragging.x
      transform.current.y = dragging.originY + event.clientY - dragging.y
      apply()
    }
    if (cursorFrame.current !== null) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.left - transform.current.x) / transform.current.zoom
    const y = (event.clientY - rect.top - transform.current.y) / transform.current.zoom
    cursorFrame.current = requestAnimationFrame(() => {
      setCoordinates({ x: Math.max(0, Math.min(width, Math.round(x))), y: Math.max(0, Math.min(height, Math.round(y))) })
      cursorFrame.current = null
    })
  }

  function pointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    drag.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  return <section className={styles.capture} aria-label={`Captura ${viewportNames[viewport]}`} data-viewport={viewport}>
    <p id={instructionsId} className={styles.srOnly}>Arraste a prancha para mover. Use as setas do teclado para mover, mais e menos para zoom e zero para ajustar.</p>
    <div className={styles.rulerCorner} aria-hidden="true">px</div>
    <div className={styles.rulerHorizontal} aria-hidden="true"><div ref={horizontalRuler} className={styles.horizontalTrack}>
      {Array.from({ length: Math.ceil(width / 200) + 1 }, (_, index) => <span key={index} style={{ left: index * 200 }}>{index * 200}</span>)}
    </div></div>
    <div className={styles.rulerVertical} aria-hidden="true"><div ref={verticalRuler} className={styles.verticalTrack}>
      {Array.from({ length: Math.ceil(height / 200) + 1 }, (_, index) => <span key={index} style={{ top: index * 200 }}>{index * 200}</span>)}
    </div></div>
    <div ref={stage} className={styles.stage} role="region" tabIndex={0} aria-label={`Prancha ${viewportNames[viewport]}`} aria-describedby={instructionsId}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        const directions: Record<string, [number, number]> = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }
        const direction = directions[event.key]
        if (direction) { event.preventDefault(); pan(...direction) }
        else if (event.key === "+" || event.key === "=") { event.preventDefault(); zoomBy(1.2) }
        else if (event.key === "-") { event.preventDefault(); zoomBy(1 / 1.2) }
        else if (event.key === "0") { event.preventDefault(); fit() }
      }}>
      {imageFailed ? <div className={styles.imageError}>A captura está indisponível. Você pode consultar os achados na lista.</div> : <div ref={page} className={styles.page} style={{ width, height }}>
        {/* Full-page evidence must preserve the audit's original CSS dimensions. */}
        <img src={report.screenshots[viewport]} width={width} height={height} alt={`Captura auditada de ${report.finalUrl} em ${viewportNames[viewport]}`} draggable={false} onError={() => setImageFailed(true)} />
        {findings.filter((finding) => finding.viewport === viewport && finding.bbox).map((finding) => {
          const box = finding.bbox!
          const number = report.findings.findIndex((item) => item.id === finding.id) + 1
          const isActive = selectedHere?.id === finding.id
          return <div key={finding.id} className={styles.annotation} style={{ left: box.x, top: box.y, width: box.width, height: box.height, "--pin-color": severityColor[finding.severity] } as CSSProperties}>
            {isActive && <div className={styles.boundingBox} data-finding-bounds={finding.id} />}
            <button type="button" className={`${styles.pin} ${isActive ? styles.pinActive : ""}`} aria-label={`Achado ${number}, ${finding.title}`} aria-pressed={isActive}
              data-finding-id={finding.id} onClick={(event) => onSelect(finding, event.currentTarget)}><span>{number}</span></button>
          </div>
        })}
      </div>}
    </div>
    <div className={styles.canvasControls}>
      <button type="button" aria-label={`Diminuir zoom ${viewport}`} onClick={() => zoomBy(1 / 1.2)}><Minus size={15} /></button>
      <output aria-label={`Zoom ${viewport}`}>{zoomLabel}%</output>
      <button type="button" aria-label={`Aumentar zoom ${viewport}`} onClick={() => zoomBy(1.2)}><Plus size={15} /></button>
      <button type="button" aria-label={`Ajustar captura ${viewport}`} onClick={() => fit()}><Crosshair size={15} /></button>
      <span className={styles.coordinates} aria-hidden="true">X {coordinates.x} &nbsp; Y {coordinates.y}</span>
      <span className={styles.captureSize}>{metrics.viewportWidth} × {metrics.viewportHeight} px</span>
      <div className={styles.panButtons}>
        <button type="button" aria-label={`Mover prancha ${viewport} à esquerda`} onClick={() => pan(40, 0)}><ArrowLeft size={14} /></button>
        <button type="button" aria-label={`Mover prancha ${viewport} acima`} onClick={() => pan(0, 40)}><ArrowUp size={14} /></button>
        <button type="button" aria-label={`Mover prancha ${viewport} abaixo`} onClick={() => pan(0, -40)}><ArrowDown size={14} /></button>
        <button type="button" aria-label={`Mover prancha ${viewport} à direita`} onClick={() => pan(-40, 0)}><ArrowRight size={14} /></button>
      </div>
    </div>
  </section>
}

function History({ report }: { report: Report }) {
  const history = [...report.history].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const hasDelta = report.delta !== null
  const delta = report.delta ? report.scores.overall - report.delta.previousScore : 0
  const chartPoints = history.map((point, index) => `${12 + index * 176 / Math.max(1, history.length - 1)},${66 - point.score * 0.5}`).join(" ")
  return <section className={styles.history} aria-label="Histórico de regressão">
    <h2>Histórico de regressão</h2>
    {hasDelta ? <>
      <p>Nota geral</p>
      <div className={styles.deltaScore}><span>{report.delta!.previousScore} → {report.scores.overall}</span><span style={{ color: delta >= 0 ? "var(--green)" : "var(--red)" }}>{delta > 0 ? "+" : ""}{delta}</span></div>
    </> : <p>Primeira execução registrada.</p>}
    {history.length > 1 && <svg className={styles.chart} viewBox="0 0 200 80" role="img" aria-label={`Evolução do score em ${history.length} execuções. De ${history[0]!.score} para ${history.at(-1)!.score}.`}>
      <polyline points={chartPoints} fill="none" stroke="currentColor" strokeWidth="1.5" />
      {history.map((point, index) => <circle key={point.slug} cx={12 + index * 176 / Math.max(1, history.length - 1)} cy={66 - point.score * 0.5} r="2.5" fill="currentColor" />)}
    </svg>}
    {report.delta && <p className={styles.deltaSummary}>{report.delta.resolved.length} resolvidos · {report.delta.added.length} novos · {report.delta.persistent.length} persistentes</p>}
    {history.length > 0 && <details><summary>Ver histórico <ArrowRight size={14} /></summary><ol className={styles.historyList}>
      {[...history].reverse().map((point) => <li key={point.slug}><a href={`/report/${point.slug}`}><time dateTime={point.createdAt}>{new Date(point.createdAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" })}</time><span>{point.score}/100</span></a></li>)}
    </ol></details>}
  </section>
}

function Inspector({ finding, number, onClose }: { finding: Finding | null; number: number; onClose: () => void }) {
  const headingId = useId()
  const [feedback, setFeedback] = useState("")
  const [fallback, setFallback] = useState<string | null>(null)
  const fallbackField = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (fallback) { fallbackField.current?.focus(); fallbackField.current?.select() }
  }, [fallback])

  async function copy(value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value)
      setFeedback(message)
      setFallback(null)
    } catch {
      setFallback(value)
      setFeedback("Selecione e copie o conteúdo abaixo.")
    }
  }

  return <section className={styles.inspectorContent} aria-labelledby={headingId}>
    <div className={styles.inspectorTop}><span>INSPECTOR{finding ? ` / ${String(number).padStart(2, "0")}` : ""}</span><button type="button" aria-label="Fechar inspector" onClick={onClose}><X size={17} /></button></div>
    <h2 id={headingId}>{finding?.title ?? "Selecione um achado"}</h2>
    {finding ? <>
      <div className={styles.inspectorEvidence} role="region" aria-label="Evidência do achado" tabIndex={0}><div className={styles.tags}><span style={{ color: severityColor[finding.severity] }} className={styles.severityTag}>{severityNames[finding.severity]}</span>
        {finding.wcagCriteria.length > 0 && <span>WCAG {finding.wcagCriteria.join(", ")}</span>}
        <span>{finding.viewport === "desktop" ? "Desktop" : "Mobile"}</span>
      </div>
      <p className={styles.cause}>{finding.description}</p>
      <div className={styles.evidenceBlock}><h3>Seletor</h3><pre role="region" aria-label="Seletor do achado" tabIndex={0}>{finding.selector ?? "Achado do documento"}</pre></div>
      {finding.htmlSnippet && <div className={styles.evidenceBlock}><h3>Trecho capturado</h3><pre role="region" aria-label="Trecho capturado" tabIndex={0}>{finding.htmlSnippet}</pre></div>}
      <div className={styles.patchBlock}><h3>Patch sugerido</h3>
        {finding.patchDiff ? <pre className={styles.patch} role="region" aria-label="Diff sugerido" tabIndex={0}>{finding.patchDiff.split("\n").map((line, index) => <span key={index} className={line.startsWith("+") && !line.startsWith("+++") ? styles.added : line.startsWith("-") && !line.startsWith("---") ? styles.removed : undefined}>{line}{"\n"}</span>)}</pre>
          : <p className={styles.manualPatch}>Este achado exige revisão no código-fonte. O Review PR e o Prompt SDD incluem a evidência para orientar o ajuste.</p>}
      </div>
      </div>
      <div className={styles.copyActions}>
        <button type="button" className={styles.primaryAction} disabled={!finding.patchDiff} onClick={() => copy(finding.patchDiff!, "Patch copiado")}><Copy size={15} />Copiar Patch</button>
        <button type="button" aria-label="Copiar Review PR (Markdown)" onClick={() => copy(formatReview(finding), "Review copiado")}>Copiar Review PR <span className={styles.markdownLabel}>(Markdown)</span></button>
        <button type="button" onClick={() => copy(formatSdd(finding), "Prompt copiado")}>Copiar Prompt SDD</button>
      </div>
      <p role="status" className={styles.copyFeedback}>{feedback || "Revise a sugestão no seu código."}</p>
      {fallback !== null && <label className={styles.clipboardFallback}>Conteúdo para copiar<textarea ref={fallbackField} readOnly value={fallback} rows={5} /></label>}
    </> : <p className={styles.cause}>Escolha um item da lista ou um pino na captura para inspecionar sua evidência.</p>}
  </section>
}

export default function Workbench({ report }: { report: Report }) {
  const [mode, setMode] = useState<ViewMode>("desktop")
  const [category, setCategory] = useState<Category | "all">("all")
  const [severity, setSeverity] = useState<Severity | "all">("all")
  const [selectedId, setSelectedId] = useState<string | null>((report.findings.find((finding) => finding.patchDiff) ?? report.findings[0])?.id ?? null)
  const [focusVersion, setFocusVersion] = useState(0)
  const [drawer, setDrawer] = useState<Drawer>(null)
  const [shared, setShared] = useState(false)
  const [shareFallback, setShareFallback] = useState<string | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const rail = useRef<HTMLDivElement>(null)
  const switchRef = useRef<HTMLDivElement>(null)
  const selected = report.findings.find((finding) => finding.id === selectedId) ?? null
  const filtered = useMemo(() => report.findings.filter((finding) => (category === "all" || finding.category === category) && (severity === "all" || finding.severity === severity)), [report.findings, category, severity])
  const host = new URL(report.finalUrl).host
  const title = demoTitles[report.slug] ?? host
  const dialogHeading = useId()
  const categoryId = useId()
  const severityId = useId()

  useEffect(() => {
    const viewport = window.matchMedia("(max-width: 767px)").matches ? "mobile" : "desktop"
    setMode(viewport)
    const first = report.findings.find((finding) => finding.viewport === viewport && finding.patchDiff)
      ?? report.findings.find((finding) => finding.viewport === viewport)
    setSelectedId(first?.id ?? null)
    setCategory("all")
    setSeverity("all")
    setDrawer(null)
    setShared(false)
    setShareFallback(null)
    const controls = switchRef.current
    return () => { if (controls) gsap.killTweensOf(controls.querySelectorAll("button")) }
  }, [report.findings])

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (drawer) {
      if (!element.open) element.showModal()
      element.querySelector<HTMLElement>("button,select,[tabindex='0']")?.focus({ preventScroll: true })
      const panel = element.querySelector<HTMLElement>("[data-drawer-panel]")
      if (panel) {
        const tween = gsap.fromTo(panel, { opacity: 0, y: reducedMotion() ? 0 : 12 }, { opacity: 1, y: 0, duration: reducedMotion() ? 0.1 : 0.18, ease: "power2.out" })
        return () => { tween.kill() }
      }
    } else if (element.open) {
      element.close()
      returnFocus.current?.focus({ preventScroll: true })
    }
  }, [drawer])

  useEffect(() => {
    rail.current?.querySelector<HTMLElement>("[data-active='true']")?.scrollIntoView({ block: "nearest" })
  }, [selectedId])

  function openDrawer(next: Drawer, trigger: HTMLElement) {
    if (!dialog.current?.open) returnFocus.current = trigger
    setDrawer(next)
  }

  function selectFinding(finding: Finding, trigger: HTMLElement) {
    setSelectedId(finding.id)
    setFocusVersion((value) => value + 1)
    if (mode !== "split") setMode(finding.viewport)
    if (window.innerWidth < 1280) openDrawer("inspector", trigger)
  }

  function changeFilter(nextCategory: Category | "all", nextSeverity: Severity | "all") {
    setCategory(nextCategory)
    setSeverity(nextSeverity)
    const next = report.findings.find((finding) => (nextCategory === "all" || finding.category === nextCategory) && (nextSeverity === "all" || finding.severity === nextSeverity))
    setSelectedId(next?.id ?? null)
  }

  async function share() {
    try { await navigator.clipboard.writeText(window.location.href); setShared(true) }
    catch { setShareFallback(window.location.href) }
  }

  function switchMode(next: ViewMode, button: HTMLButtonElement) {
    setMode(next)
    if (reducedMotion()) return
    gsap.fromTo(button, { scale: 0.96 }, { scale: 1, duration: 0.18, ease: "back.out(1.4)", overwrite: true })
  }

  const listContent = (mobile = false) => <div className={styles.railContent}>
    <div className={styles.railHeading}><h2>Achados</h2><span>{filtered.length.toString().padStart(2, "0")}</span>{mobile && <button type="button" onClick={() => setDrawer(null)} aria-label="Fechar achados"><X size={17} /></button>}</div>
    <div className={styles.filters}>
      <label htmlFor={categoryId + (mobile ? "-dialog" : "") } className={styles.srOnly}>Filtrar por pilar</label>
      <select id={categoryId + (mobile ? "-dialog" : "")} value={category} onChange={(event) => changeFilter(event.target.value as Category | "all", severity)}><option value="all">Pilar</option>{pillars.map((pillar) => <option key={pillar.id} value={pillar.id}>{pillar.label}</option>)}</select>
      <label htmlFor={severityId + (mobile ? "-dialog" : "")} className={styles.srOnly}>Filtrar por severidade</label>
      <select id={severityId + (mobile ? "-dialog" : "")} value={severity} onChange={(event) => changeFilter(category, event.target.value as Severity | "all")}><option value="all">Severidade</option>{Object.entries(severityNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
    </div>
    <div className={styles.findingList} ref={mobile ? undefined : rail}>
      {filtered.map((finding) => {
        const number = report.findings.findIndex((item) => item.id === finding.id) + 1
        return <button type="button" key={finding.id} className={styles.findingRow} data-active={finding.id === selectedId} aria-pressed={finding.id === selectedId} onClick={(event) => selectFinding(finding, event.currentTarget)}>
          <span className={styles.findingNumber} style={{ color: severityColor[finding.severity] }}>{String(number).padStart(2, "0")}</span>
          <span><strong>{finding.title}</strong><small>{pillars.find((pillar) => pillar.id === finding.category)?.label} · {severityNames[finding.severity]}</small><span className={styles.rowViewport}>{finding.viewport === "desktop" ? "Desktop" : "Mobile"}</span></span>
        </button>
      })}
      {filtered.length === 0 && <div className={styles.emptyFindings}><p>Nenhum achado neste filtro.</p><button type="button" onClick={() => changeFilter("all", "all")}>Limpar filtros</button></div>}
    </div>
    <History report={report} />
  </div>

  return <div className={styles.workbench}>
    <div className={styles.reportHeading}>
      <p className={styles.breadcrumb}>{report.isDemo ? "DEMONSTRAÇÕES / " + (report.slug === "demo-ecommerce" ? "E-COMMERCE" : report.slug === "demo-dashboard" ? "DASHBOARD SAAS" : "LANDING EDITORIAL") : "RELATÓRIO / " + host}</p>
      <div className={styles.titleRow}><h1>{title}</h1><span className={styles.reportBadge}><Check size={12} />{report.isDemo ? "Página de teste própria" : "Auditoria concluída"}</span></div>
      <p className={styles.reportMeta}><time dateTime={report.createdAt}>{new Date(report.createdAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}</time> · {(report.durationMs / 1000).toFixed(1)} s · Motor {report.engineVersion}</p>
      <div className={styles.headingActions}><a href={report.isDemo ? "/" : `/?url=${encodeURIComponent(report.targetUrl)}`} aria-label="Auditar novamente"><RotateCcw size={14} /><span>Auditar novamente</span></a><button type="button" onClick={share} aria-label={shared ? "Link copiado" : "Compartilhar"}><Link2 size={14} />{shared ? "Link copiado" : "Compartilhar"}</button></div>
      {shareFallback && <label className={styles.shareFallback}>Link público<input readOnly value={shareFallback} onFocus={(event) => event.currentTarget.select()} /></label>}
    </div>
    <section className={styles.scores} aria-label="Scores da auditoria">
      <div className={styles.overallScore}><span>Nota geral</span><strong>{report.scores.overall}</strong></div>
      {pillars.map((pillar) => <div key={pillar.id} data-pillar={pillar.id}><span>{pillar.label}</span><strong>{report.scores[pillar.id]}</strong></div>)}
      <details className={styles.moreScores}><summary>5 pilares</summary><dl>{pillars.map((pillar) => <div key={pillar.id}><dt>{pillar.label}</dt><dd>{report.scores[pillar.id]}/100</dd></div>)}</dl></details>
    </section>
    <div className={styles.desk}>
      <aside className={styles.rail} aria-label="Lista de achados">{listContent()}</aside>
      <section className={styles.canvasPanel} aria-label="Mesa de inspeção">
        <div className={styles.canvasToolbar}>
          <div ref={switchRef} className={styles.viewportSwitch} role="group" aria-label="Viewport da captura">
            {(["desktop", "mobile", "split"] as const).map((value) => <button key={value} type="button" aria-pressed={mode === value} onClick={(event) => switchMode(value, event.currentTarget)}>{value === "split" ? "Split" : viewportNames[value]}</button>)}
          </div>
          <span className={styles.labLabel}>Medição sintética</span>
        </div>
        <div className={`${styles.captureArea} ${mode === "split" ? styles.split : ""}`}>
          {(mode === "split" ? ["desktop", "mobile"] as const : [mode]).map((viewport) => <Capture key={viewport} report={report} viewport={viewport} findings={filtered} selected={selected} focusVersion={focusVersion} comparison={mode === "split"} onSelect={selectFinding} />)}
        </div>
        <div className={styles.mobileActions}><button type="button" onClick={(event) => openDrawer("findings", event.currentTarget)}><List size={15} />{filtered.length} achados</button><button type="button" onClick={(event) => openDrawer("inspector", event.currentTarget)}>Abrir inspector <ArrowRight size={15} /></button></div>
      </section>
      <aside className={styles.inspector} aria-label="Inspector do achado"><Inspector key={selected?.id ?? "empty"} finding={selected} number={report.findings.findIndex((item) => item.id === selected?.id) + 1} onClose={() => setSelectedId(null)} /></aside>
    </div>
    <details className={styles.measurement}><summary>Sobre esta medição de laboratório</summary>
      <p>Medição sintética em Chromium, em contextos independentes para desktop e mobile. A observação aguarda o DOM inicial, as fontes por até 500 ms e uma janela adicional de 700 ms. Os resultados cobrem a sessão observada e as regras automatizadas do motor.</p>
      <div className={styles.metricsTable} role="region" aria-label="Tabela de medições de laboratório" tabIndex={0}><table><caption>Métricas observadas por viewport</caption><thead><tr><th scope="col">Métrica</th><th scope="col">Desktop</th><th scope="col">Mobile</th></tr></thead><tbody>
        {(["lcpMs", "fcpMs", "ttfbMs"] as const).map((key) => <tr key={key}><th scope="row">{key.slice(0, -2).toUpperCase()}</th><td>{formatMs(report.metrics.desktop[key])}</td><td>{formatMs(report.metrics.mobile[key])}</td></tr>)}
        <tr><th scope="row">CLS</th><td>{report.metrics.desktop.cls?.toFixed(3) ?? "Indisponível"}</td><td>{report.metrics.mobile.cls?.toFixed(3) ?? "Indisponível"}</td></tr>
        <tr><th scope="row">Transferido</th><td>{(report.metrics.desktop.transferredBytes / 1024).toFixed(1)} KB</td><td>{(report.metrics.mobile.transferredBytes / 1024).toFixed(1)} KB</td></tr>
      </tbody></table></div>
      <p>O score pondera acessibilidade em 30%, vitals em 25%, layout em 20%, recursos em 15% e estrutura em 10%. Cada pilar usa o resultado mais baixo entre desktop e mobile. A revisão manual de acessibilidade completa a cobertura automatizada.</p>
    </details>
    <span role="status" className={styles.srOnly}>{shared ? "Link público copiado" : ""}</span>
    <dialog ref={dialog} className={styles.drawer} aria-labelledby={dialogHeading} onCancel={(event) => { event.preventDefault(); setDrawer(null) }} onClick={(event) => { if (event.target === event.currentTarget) setDrawer(null) }}>
      <div className={styles.drawerPanel} data-drawer-panel><h2 id={dialogHeading} className={styles.srOnly}>{drawer === "findings" ? "Achados da auditoria" : "Inspector do achado"}</h2><div className={styles.drawerHandle} aria-hidden="true" />
        {drawer === "findings" ? listContent(true) : <Inspector key={selected?.id ?? "empty"} finding={selected} number={report.findings.findIndex((item) => item.id === selected?.id) + 1} onClose={() => setDrawer(null)} />}
      </div>
    </dialog>
  </div>
}
