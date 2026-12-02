"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { FormEvent, PointerEvent } from "react"
import Link from "next/link"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { ArrowRight, ArrowUpRight, Check, CircleAlert, Copy, FileText, LayoutDashboard, Link as LinkIcon, LoaderCircle, Minus, ShoppingBag } from "lucide-react"
import { gsap } from "gsap"
import type { AuditEvent, AuditStage, ErrorCode } from "@speclens/core"
import type { Demo } from "../lib/api"

const stageLabels = {
  url_validated: "URL validada", ssrf_checked: "Destino verificado",
  desktop_loaded: "Desktop carregado", desktop_audited: "Desktop auditado",
  mobile_loaded: "Mobile carregado", mobile_audited: "Mobile auditado",
  patches_generated: "Sugestões geradas", persisted: "Relatório salvo",
} satisfies Record<AuditStage, string>
const stages = Object.keys(stageLabels) as AuditStage[]
const failureMessages: Record<ErrorCode, string> = {
  INVALID_URL: "Informe uma URL pública válida com http ou https.",
  SSRF_BLOCKED: "Este destino está bloqueado para auditoria pela web.",
  DNS_FAILED: "Não foi possível resolver o endereço informado.",
  NAVIGATION_TIMEOUT: "A página excedeu o tempo de carregamento.",
  BOT_CHALLENGE_DETECTED: "A página exigiu uma verificação de acesso.",
  QUEUE_FULL: "A fila está cheia. Tente em alguns instantes.",
  RATE_LIMITED: "Limite de auditorias atingido. Aguarde um minuto.",
  AUDIT_CANCELLED: "Auditoria cancelada.",
  AUDIT_FAILED: "A auditoria falhou antes de gerar um relatório.",
  REPORT_NOT_FOUND: "Não foi possível recuperar a execução.",
}
const demoIcons = [ShoppingBag, LayoutDashboard, FileText]
const cliSample = "pnpm speclens https://seusite.com"

type Job = { auditId: string; slug: string; cached: boolean; streamUrl: string | null }
type Run = { target: string; events: AuditEvent[]; reconnecting: boolean }

function validatedUrl(value: string): URL | null {
  try {
    const url = new URL(value.trim())
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || !url.hostname) return null
    return url
  } catch { return null }
}

function Command({ command }: { command: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle")
  const output = useRef<HTMLElement>(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(command)
      setStatus("copied")
    } catch {
      const selection = window.getSelection()
      if (selection && output.current) selection.selectAllChildren(output.current)
      setStatus("manual")
    }
  }
  return <div className="cli-command">
    <code ref={output}>{command}</code>
    <button type="button" className="icon-button" aria-label="Copiar comando CLI" onClick={() => void copy()}>
      {status === "copied" ? <Check size={16} /> : <Copy size={16} />}
    </button>
    <span role="status" className="sr-only">{status === "copied" ? "Comando copiado." : status === "manual" ? "Comando selecionado para cópia manual." : ""}</span>
  </div>
}

export default function Scanner({ demos, initialUrl = "" }: { demos: Demo[]; initialUrl?: string }) {
  const [value, setValue] = useState(initialUrl)
  const [touched, setTouched] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [run, setRun] = useState<Run | null>(null)
  const [notice, setNotice] = useState<{ code: ErrorCode; message: string } | null>(null)
  const router = useRouter()
  const source = useRef<EventSource | null>(null)
  const submitRequest = useRef<AbortController | null>(null)
  const job = useRef<Job | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const activity = useRef<HTMLDivElement>(null)
  const activityHeading = useRef<HTMLHeadingElement>(null)
  const cursor = useRef(0)

  const disconnect = useCallback(() => {
    source.current?.close()
    source.current = null
    submitRequest.current?.abort()
    submitRequest.current = null
    job.current = null
  }, [])

  useEffect(() => {
    window.addEventListener("pagehide", disconnect)
    return () => { window.removeEventListener("pagehide", disconnect); disconnect() }
  }, [disconnect])

  const completed = run?.events.filter((event) => event.type === "stage").length ?? 0
  useEffect(() => {
    if (completed <= cursor.current) {
      cursor.current = completed
      return
    }
    const items = activity.current?.querySelectorAll("[data-stage-cell]")
    const targets = items ? Array.from(items).slice(cursor.current, completed) : []
    cursor.current = completed
    if (!targets.length || matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const context = gsap.context(() => {
      gsap.fromTo(targets, { y: 5, opacity: 0.58 }, { y: 0, opacity: 1, duration: 0.25, ease: "power2.out", stagger: 0.04, clearProps: "transform,opacity" })
    }, activity)
    return () => context.revert()
  }, [completed])

  const active = run !== null
  useEffect(() => { if (active) activityHeading.current?.focus() }, [active])

  function fail(code: ErrorCode, message = failureMessages[code]) {
    disconnect()
    setNotice({ code, message: message || failureMessages.AUDIT_FAILED })
    setRun(null)
  }

  function setLight(event: PointerEvent<HTMLFormElement>) {
    if (event.pointerType !== "mouse") return
    const box = event.currentTarget.getBoundingClientRect()
    event.currentTarget.style.setProperty("--lx", `${event.clientX - box.left}px`)
    event.currentTarget.style.setProperty("--ly", `${event.clientY - box.top}px`)
  }

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (run || submitRequest.current) return
    const url = validatedUrl(value)
    setSubmitted(true)
    if (!url) { setTouched(true); input.current?.focus(); return }
    setNotice(null)
    setRun({ target: url.href, events: [], reconnecting: false })
    const abort = new AbortController()
    submitRequest.current = abort
    try {
      const response = await fetch("/api/audits", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: abort.signal,
        body: JSON.stringify({ url: value.trim(), force: initialUrl.length > 0 }),
      })
      if (abort.signal.aborted) return
      const payload = await response.json() as Job & { code?: ErrorCode; message?: string }
      if (abort.signal.aborted) return
      if (!response.ok) { fail(payload.code ?? "AUDIT_FAILED", payload.message); return }
      if (payload.cached) { disconnect(); router.push(`/report/${payload.slug}`); return }
      job.current = payload
      if (!payload.streamUrl) { fail("AUDIT_FAILED"); return }
      const channel = new EventSource(payload.streamUrl)
      source.current = channel
      channel.addEventListener("stage", (message: MessageEvent<string>) => {
        const stage = JSON.parse(message.data) as AuditEvent
        if (stage.type !== "stage") return
        setRun((current) => current && !current.events.some((entry) => entry.id === stage.id)
          ? { ...current, reconnecting: false, events: [...current.events, stage] } : current)
        if (stage.stage === "persisted") {
          disconnect()
          router.push(`/report/${payload.slug}`)
        }
      })
      channel.addEventListener("failed", (message: MessageEvent<string>) => {
        const failure = JSON.parse(message.data) as AuditEvent
        if (failure.type === "failed") fail(failure.code)
      })
      channel.onopen = () => setRun((current) => current ? { ...current, reconnecting: false } : current)
      channel.onerror = () => {
        if (channel.readyState === EventSource.CLOSED) {
          fail("AUDIT_FAILED")
          return
        }
        setRun((current) => current ? { ...current, reconnecting: true } : current)
      }
    } catch {
      if (!abort.signal.aborted) fail("AUDIT_FAILED")
    } finally {
      if (submitRequest.current === abort) submitRequest.current = null
    }
  }

  function cancel() {
    const audit = job.current
    disconnect()
    if (audit) void fetch(`/api/audits/${audit.auditId}`, { method: "DELETE", keepalive: true }).catch(() => {})
    setRun(null)
    setNotice({ code: "AUDIT_CANCELLED", message: failureMessages.AUDIT_CANCELLED })
    requestAnimationFrame(() => input.current?.focus())
  }

  const invalid = (submitted || (touched && value.length > 0)) && !validatedUrl(value)
  if (run) {
    const last = run.events.at(-1)
    return <main className="shell telemetry">
      <div className="telemetry-heading">
        <div><h1 ref={activityHeading} tabIndex={-1}>Auditoria em andamento</h1><p>{run.target}</p></div>
        <button type="button" className="secondary" onClick={cancel}>Cancelar auditoria</button>
      </div>
      <div className="telemetry-grid" ref={activity}>
        {stages.map((stage, index) => {
          const done = completed > index
          const current = completed === index
          const Icon = done ? Check : current ? LoaderCircle : Minus
          return <div key={stage} className="telemetry-cell" data-stage-cell data-state={done ? "done" : current ? "current" : "waiting"}>
            <Icon size={17} aria-hidden="true" /><div><b>{stageLabels[stage]}</b><span>{done ? "Concluída" : current ? "Próxima etapa" : "Aguardando"}</span></div>
          </div>
        })}
      </div>
      <p role="status" className="telemetry-note">
        {run.reconnecting ? "Reconectando à auditoria…" :
          last?.type === "stage" ? `${stageLabels[last.stage]} · ${(last.elapsedMs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s` : "Conectando ao serviço de auditoria…"}
      </p>
    </main>
  }

  return <>
    <main className="shell scanner">
      <section className="scanner-hero" aria-labelledby="scanner-title">
        <div>
          <h1 id="scanner-title">Encontre o defeito.<br/><span>Veja onde corrigir.</span></h1>
          <span className="accent-rule" aria-hidden="true" />
          <p>Audite acessibilidade, desempenho e layout responsivo.<br className="desktop-break"/> Encontre cada problema na captura e copie uma correção.</p>
        </div>
        <aside className="specimen" aria-label="Exemplo de achado de contraste">
          <div className="specimen-body">
            <header><span>Exemplo de achado</span><span>WCAG 1.4.3</span></header>
            <div className="specimen-sheet" aria-hidden="true">
              <Image src="/contrast-specimen.webp" width={405} height={105} alt="" unoptimized />
            </div>
            <footer><strong>Contraste insuficiente</strong><span>Acessibilidade</span></footer>
          </div>
        </aside>
      </section>

      <form className="scanner-form" onSubmit={start} noValidate onPointerMove={setLight}>
        <label htmlFor="scan-url">URL pública</label>
        <div className="scanner-command">
          <div className="url-field">
            <LinkIcon size={17} aria-hidden="true" />
            <input required ref={input} id="scan-url" inputMode="url" type="url" autoComplete="url" spellCheck={false}
              value={value} placeholder="https://seusite.com" aria-invalid={invalid || undefined}
              aria-describedby={invalid ? "url-invalid" : undefined}
              onBlur={() => setTouched(true)} onChange={(event) => { setValue(event.target.value); setNotice(null); if (event.target.value) setTouched(true) }} />
          </div>
          <button type="submit" className="action"><ArrowRight size={17} aria-hidden="true" />Auditar URL</button>
        </div>
        {invalid && <p className="input-error" id="url-invalid">Use uma URL completa, como https://seusite.com.</p>}
      </form>
      {notice && <div className="scan-notice">
        <p role="alert"><CircleAlert size={17} aria-hidden="true" />{notice.message}</p>
        {notice.code !== "AUDIT_CANCELLED" && notice.code !== "RATE_LIMITED" && notice.code !== "QUEUE_FULL" &&
          <Command command={`pnpm speclens '${validatedUrl(value)?.href.replaceAll("'", "%27") ?? "https://seusite.com"}'`} />}
      </div>}
      <section className="demo-section" id="demonstracoes" aria-labelledby="demo-title">
        <header><h2 id="demo-title">Demonstrações</h2><p>Exemplos com páginas de teste próprias</p></header>
        {demos.length ? <ul className="demo-grid">
          {demos.map((demo, idx) => {
            const Icon = demoIcons[idx] ?? FileText
            return <li key={demo.slug}>
              <Link href={demo.reportUrl} prefetch className="demo-card">
                <span className="demo-icon" data-demo={demo.slug}><Icon size={19} strokeWidth={1.5} aria-hidden="true" /></span>
                <span><strong>{demo.title}</strong><small>{demo.subtitle}</small></span>
                <ArrowUpRight className="demo-arrow" size={17} aria-hidden="true" />
              </Link>
            </li>
          })}
        </ul> : <p className="demo-empty">Demonstrações indisponíveis no momento.</p>}
      </section>
      <section className="cli-section" id="cli" aria-labelledby="cli-title">
        <h2 id="cli-title">Audite pelo terminal</h2><Command command={cliSample} />
      </section>
    </main>
    <footer className="site-footer shell">SpecLens por Lucas Melo</footer>
  </>
}
