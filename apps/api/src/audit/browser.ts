import { createRequire } from 'node:module';
import axe from 'axe-core';
import { chromium, errors, type Browser, type BrowserContext, type Page, type Response } from 'playwright';
import sharp from 'sharp';
import { normalizeUrl } from '@speclens/core/network';
import {
  contrastRatio, createFinding, elementSnippet, generatePatch, rankFindings, redactRuntimeText, safeText, scoreAudit, VIEWPORTS,
  type AuditStage, type ErrorCode, type Finding, type FindingDraft, type Score, type Severity, type Viewport, type ViewportMetrics,
} from '@speclens/core';
import { collectDom, measureElement, observePerformance, readPerformance, type ElementEvidence } from './dom.js';

export class AuditRunError extends Error {
  constructor(readonly code: ErrorCode, message: string) {
    super(message);
    this.name = 'AuditRunError';
  }
}

export interface AuditBrowserOptions {
  signal: AbortSignal;
  proxyServer: string;
  onStage: (stage: AuditStage) => void;
}

export interface BrowserAuditResult {
  finalUrl: string;
  findings: Finding[];
  metrics: Record<Viewport, ViewportMetrics>;
  screenshots: Record<Viewport, Buffer>;
  scores: Score;
  durationMs: number;
}

const axeLocale = createRequire(import.meta.url)('axe-core/locales/pt_BR.json') as axe.Locale;

interface Resource {
  url: string;
  type: string;
  status: number;
  bytes: number;
}

const MAX_CAPTURE_PIXELS = 24_000_000;

async function captureViewport(page: Page, metrics: ViewportMetrics): Promise<Buffer> {
  const current = await page.evaluate(() => ({
    width: Math.max(document.documentElement.scrollWidth, document.documentElement.clientWidth),
    height: Math.max(document.documentElement.scrollHeight, innerHeight),
  }));
  if (current.width !== metrics.pageWidth || current.height !== metrics.pageHeight) {
    throw new AuditRunError('AUDIT_FAILED', 'O tamanho da página mudou durante a coleta. Refaça a auditoria.');
  }
  const client = await page.context().newCDPSession(page);
  try {
    const { data } = await client.send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: metrics.pageWidth, height: metrics.pageHeight, scale: 1 },
    });
    return await sharp(Buffer.from(data, 'base64'), { limitInputPixels: MAX_CAPTURE_PIXELS }).webp({ quality: 85 }).toBuffer();
  } finally { await client.detach().catch(() => {}); }
}

function publicResource(url: string): string {
  try {
    const parsed = new URL(url);
    return safeText(parsed.hostname + parsed.pathname, 180);
  } catch {
    return 'Recurso da página';
  }
}

async function evidence(page: Page, selector: string | null): Promise<ElementEvidence | null> {
  if (!selector) return null;
  try {
    return await page.locator(selector).first().evaluate(measureElement, undefined, { timeout: 600 });
  } catch {
    return null;
  }
}

function makeFinding(viewport: Viewport, data: Omit<FindingDraft, 'viewport' | 'htmlSnippet' | 'bbox'> & {
  htmlSnippet?: string | null;
  bbox?: Finding['bbox'];
}, element?: ElementEvidence | null): Finding {
  return createFinding({
    ...data,
    viewport,
    title: safeText(data.title, 160),
    description: safeText(data.description, 1800),
    selector: data.selector ? safeText(data.selector, 600) : null,
    htmlSnippet: element ? elementSnippet(element.tag, element.attributes) : data.htmlSnippet ?? null,
    bbox: data.bbox ?? element?.bbox ?? null,
  });
}

async function collectViewport(page: Page, viewport: Viewport, resources: Resource[], runtimeErrors: string[]) {
  const findings: Finding[] = [];
  const dom = await page.evaluate(collectDom);
  if (dom.width > 6_000 || dom.height > 12_000 || dom.width * dom.height > MAX_CAPTURE_PIXELS) {
    throw new AuditRunError('AUDIT_FAILED', 'A página excede o limite de captura em largura, altura ou área.');
  }
  if (dom.challengeDetected) {
    throw new AuditRunError('BOT_CHALLENGE_DETECTED', 'A página apresentou um desafio de segurança para o navegador.');
  }
  const performance = await page.evaluate(readPerformance);
  await page.evaluate(axe.source);
  const axeResults = await page.evaluate(async (locale) => {
    const engine = (globalThis as unknown as { axe: typeof axe }).axe;
    engine.configure({ locale });
    return engine.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      resultTypes: ['violations'],
    });
  }, axeLocale);
  for (const violation of axeResults.violations) {
    for (const node of violation.nodes.slice(0, 20)) {
      if (findings.length >= 100) break;
      const selector = node.target.length === 1 && typeof node.target[0] === 'string' ? node.target[0] : null;
      const element = await evidence(page, selector);
      const impact: Severity = violation.impact ?? 'moderate';
      let patchDiff: string | null = null;
      let description = node.failureSummary ?? violation.description;
      if (violation.id === 'color-contrast' && element?.background && selector) {
        const large = element.fontSize >= 24 || element.fontWeight >= 700 && element.fontSize >= 18.66;
        const target = large ? 3 : 4.5;
        const ratio = contrastRatio(element.foreground, element.background);
        if (ratio !== null) {
          const observed = ratio.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
          description = 'O texto mede ' + observed + ':1. Para este tamanho, o mínimo é ' + target.toLocaleString('pt-BR') + ':1.';
        }
        patchDiff = generatePatch({ kind: 'contrast', selector, foreground: element.foreground, background: element.background, target });
      }
      const wcagCriteria = violation.tags.flatMap((tag) => {
        const match = /^wcag(\d)(\d)(\d)$/.exec(tag);
        return match ? [match.slice(1).join('.')] : [];
      });
      findings.push(makeFinding(viewport, {
        category: 'a11y', severity: impact, ruleId: violation.id, wcagCriteria,
        title: violation.id === 'color-contrast' ? 'Contraste insuficiente' : violation.help,
        description,
        selector, patchDiff,
        key: selector ? undefined : JSON.stringify(node.target),
      }, element));
    }
  }
  for (const issue of dom.issues) {
    const element = await evidence(page, issue.selector);
    if (issue.kind === 'overflow') {
      findings.push(makeFinding(viewport, {
        category: 'layout', severity: 'serious', ruleId: 'horizontal-overflow', wcagCriteria: [],
        title: 'Conteúdo excede a largura', description: `O limite direito do elemento excede a viewport de ${VIEWPORTS[viewport].width} CSS px.`,
        selector: issue.selector, patchDiff: generatePatch({ kind: 'overflow', selector: issue.selector, mode: issue.mode }), bbox: issue.bbox,
      }, element));
    } else if (issue.kind === 'small-text') {
      findings.push(makeFinding(viewport, {
        category: 'layout', severity: 'moderate', ruleId: 'text-under-12px', wcagCriteria: [],
        title: 'Texto abaixo de 12 px', description: 'O tamanho calculado do texto é inferior a 12 CSS px. Verifique a legibilidade na interface.',
        selector: issue.selector, patchDiff: null, bbox: issue.bbox,
      }, element));
    } else if (issue.kind === 'touch') {
      findings.push(makeFinding(viewport, {
        category: 'layout', severity: 'moderate', ruleId: 'touch-target-review', wcagCriteria: ['2.5.8'],
        title: 'Revisar alvo de toque',
        description: 'O alvo mede menos de 24 × 24 CSS px e há colisão no teste de espaçamento. Revise as exceções de equivalente e apresentação essencial antes de classificar a conformidade.',
        selector: issue.selector, patchDiff: generatePatch({ kind: 'touch', selector: issue.selector }), bbox: issue.bbox,
      }, element));
    } else {
      findings.push(makeFinding(viewport, {
        category: 'vitals', severity: 'moderate', ruleId: 'image-missing-dimensions', wcagCriteria: [],
        title: 'Imagem sem dimensões explícitas', description: 'A imagem não declara width e height. Reserve a proporção no layout para reduzir o risco de deslocamento.',
        selector: issue.selector, patchDiff: generatePatch({ kind: 'image-dimensions', width: issue.width, height: issue.height }), bbox: issue.bbox,
      }, element));
    }
  }
  const documentRules = [
    { failed: !dom.viewportMeta, ruleId: 'meta-viewport', title: 'Meta viewport ausente ou incompleta', category: 'layout' as const, selector: 'html', patch: generatePatch({ kind: 'viewport' }) },
    { failed: !dom.lang, ruleId: 'document-lang', title: 'Idioma do documento ausente', category: 'seo' as const, selector: 'html', patch: null },
    { failed: !dom.title, ruleId: 'document-title', title: 'Título da página ausente', category: 'seo' as const, selector: 'html', patch: null },
    { failed: !dom.description, ruleId: 'meta-description', title: 'Meta description ausente', category: 'seo' as const, selector: 'html', patch: null },
    { failed: !dom.openGraph, ruleId: 'open-graph', title: 'OpenGraph incompleto', category: 'seo' as const, selector: 'html', patch: null },
  ];
  for (const rule of documentRules) {
    if (rule.failed) findings.push(makeFinding(viewport, {
      category: rule.category, severity: 'moderate', ruleId: rule.ruleId, wcagCriteria: [],
      title: rule.title, description: rule.title + '. Revise o elemento correspondente no documento.',
      selector: rule.selector, patchDiff: rule.patch,
    }));
  }
  for (const heading of dom.headingSkips) {
    findings.push(makeFinding(viewport, {
      category: 'seo', severity: 'minor', ruleId: 'heading-order', wcagCriteria: [],
      title: 'Salto na hierarquia de títulos', description: `O heading h${heading.level} aparece após um nível que não o antecede na hierarquia.`,
      selector: heading.selector, patchDiff: null,
    }, await evidence(page, heading.selector)));
  }
  const lcpElement = await evidence(page, performance.lcpSelector);
  if (performance.lcpMs !== null && performance.lcpMs > 2_500) {
    const element = lcpElement;
    findings.push(makeFinding(viewport, {
      category: 'vitals', severity: performance.lcpMs > 4_000 ? 'serious' : 'moderate', ruleId: 'lcp-lab', wcagCriteria: [],
      title: 'LCP elevado na medição de laboratório', description: `O maior conteúdo foi pintado em ${Math.round(performance.lcpMs)} ms nesta janela sintética de observação.`,
      selector: performance.lcpSelector, patchDiff: element?.tag === 'img' ? generatePatch({ kind: 'fetchpriority' }) : null,
    }, element));
  }
  if (performance.cls !== null && performance.cls > 0.1) {
    const selectors = [...new Set(performance.shiftedSelectors)].slice(0, 10);
    for (const selector of selectors.length ? selectors : [null]) {
      findings.push(makeFinding(viewport, {
        category: 'vitals', severity: performance.cls > 0.25 ? 'serious' : 'moderate', ruleId: 'cls-lab', wcagCriteria: [],
        title: 'Deslocamento de layout observado', description: `CLS de ${performance.cls.toFixed(3)} nesta janela sintética de observação. O elemento participou de um deslocamento sem interação recente.`,
        selector, patchDiff: null,
      }, await evidence(page, selector)));
    }
  }
  if (performance.ttfbMs !== null && performance.ttfbMs > 800) {
    findings.push(makeFinding(viewport, {
      category: 'vitals', severity: 'moderate', ruleId: 'ttfb-lab', wcagCriteria: [],
      title: 'Resposta inicial acima de 800 ms', description: `TTFB de ${Math.round(performance.ttfbMs)} ms na navegação de laboratório.`,
      selector: null, patchDiff: null,
    }));
  }
  for (const resource of resources) {
    const image = dom.images.find((item) => item.src === resource.url);
    const selector = image?.selector ?? null;
    const heavy = resource.type.startsWith('image/') && resource.bytes > 250_000;
    const oldFormat = resource.type.startsWith('image/') && !/image\/(webp|avif|svg\+xml)/.test(resource.type);
    if (heavy || oldFormat) {
      const element = await evidence(page, selector);
      findings.push(makeFinding(viewport, {
        category: 'assets', severity: heavy ? 'moderate' : 'minor', ruleId: heavy ? 'heavy-image' : 'image-format', wcagCriteria: [],
        title: heavy ? 'Imagem acima de 250 KB' : 'Revisar formato da imagem',
        description: `${publicResource(resource.url)} transferiu ${resource.bytes.toLocaleString('en-US')} bytes (${resource.type}). Avalie WebP ou AVIF mantendo a qualidade necessária.`,
        selector, patchDiff: null, key: publicResource(resource.url),
      }, element));
    }
    if (resource.status >= 400) {
      findings.push(makeFinding(viewport, {
        category: 'assets', severity: resource.status >= 500 ? 'serious' : 'moderate', ruleId: 'http-error', wcagCriteria: [],
        title: `Recurso retornou HTTP ${resource.status}`, description: publicResource(resource.url),
        selector, patchDiff: null, key: publicResource(resource.url),
      }, await evidence(page, selector)));
    }
  }
  for (const message of runtimeErrors) {
    findings.push(makeFinding(viewport, {
      category: 'assets', severity: 'moderate', ruleId: 'runtime-error', wcagCriteria: [],
      title: 'Erro em runtime', description: message,
      selector: null, patchDiff: null, key: message,
    }));
  }
  if (dom.elementLimitReached) {
    findings.push(makeFinding(viewport, {
      category: 'layout', severity: 'minor', ruleId: 'geometry-coverage-limit', wcagCriteria: [],
      title: 'Limite de cobertura geométrica', description: 'A coleta geométrica considerou os primeiros 2.500 elementos. Elementos posteriores precisam de revisão adicional.',
      selector: null, patchDiff: null,
    }));
  }
  return {
    findings,
    metrics: {
      lcpMs: performance.lcpMs, lcpElement: performance.lcpSelector ? { selector: safeText(performance.lcpSelector, 600), bbox: lcpElement?.bbox ?? null } : null, cls: performance.cls, fcpMs: performance.fcpMs, ttfbMs: performance.ttfbMs,
      transferredBytes: resources.reduce((sum, resource) => sum + resource.bytes, 0),
      viewportWidth: VIEWPORTS[viewport].width, viewportHeight: VIEWPORTS[viewport].height,
      pageWidth: dom.width, pageHeight: dom.height,
    } satisfies ViewportMetrics,
  };
}

export class AuditBrowser {
  private browserPromise: Promise<Browser> | null = null;

  private launch(): Promise<Browser> {
    if (!this.browserPromise) {
      this.browserPromise = chromium.launch({
        headless: true,
        chromiumSandbox: process.env.CHROMIUM_SANDBOX === '1',
        timeout: 12_000,
        proxy: { server: 'http://127.0.0.1:9' },
        args: [
          '--proxy-bypass-list=<-loopback>', '--disable-quic', '--disable-background-networking',
          '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
          '--disable-features=DnsOverHttps,MediaRouter,OptimizationHints',
        ],
      }).then((browser) => {
        browser.on('disconnected', () => { this.browserPromise = null; });
        return browser;
      }).catch((error: unknown) => {
        this.browserPromise = null;
        throw error;
      });
    }
    return this.browserPromise;
  }

  async audit(url: string, options: AuditBrowserOptions): Promise<BrowserAuditResult> {
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(options.proxyServer)) {
      throw new AuditRunError('AUDIT_FAILED', 'O worker exige um proxy de egress local validado.');
    }
    const startedAt = Date.now();
    const controller = new AbortController();
    let activeContext: BrowserContext | null = null;
    let timedOut = false;
    const abort = () => {
      controller.abort();
      void activeContext?.close().catch(() => {});
    };
    options.signal.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(() => { timedOut = true; abort(); }, 25_000);
    try {
      if (options.signal.aborted) abort();
      if (controller.signal.aborted) throw new AuditRunError('AUDIT_CANCELLED', 'Auditoria cancelada.');
      const browser = await this.launch();
      const allFindings: Finding[] = [];
      const metrics = {} as Record<Viewport, ViewportMetrics>;
      const screenshots = {} as Record<Viewport, Buffer>;
      let finalUrl = url;
      for (const viewport of ['desktop', 'mobile'] as const) {
        if (controller.signal.aborted) throw new AuditRunError('AUDIT_CANCELLED', 'Auditoria cancelada.');
        const context = await browser.newContext({
          viewport: VIEWPORTS[viewport], deviceScaleFactor: 1,
          isMobile: viewport === 'mobile', hasTouch: viewport === 'mobile',
          proxy: { server: options.proxyServer, bypass: '<-loopback>' },
          serviceWorkers: 'block', acceptDownloads: false,
          locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
        });
        activeContext = context;
        try {
          if (controller.signal.aborted) throw new AuditRunError('AUDIT_CANCELLED', 'Auditoria cancelada.');
          await context.route('**/*', async (route) => {
            try { normalizeUrl(route.request().url()); }
            catch { await route.abort('blockedbyclient'); return; }
            await route.continue();
          });
          await context.routeWebSocket(/.*/, (socket) => socket.close());
          await context.addInitScript(observePerformance);
          const page = await context.newPage();
          page.setDefaultTimeout(1_000);
          const resources: Resource[] = [];
          const runtimeErrors: string[] = [];
          const pending = new Set<Promise<void>>();
          page.on('console', (message) => {
            if (message.type() === 'error' && runtimeErrors.length < 20) runtimeErrors.push(redactRuntimeText(message.text()));
          });
          page.on('pageerror', (error) => {
            if (runtimeErrors.length < 20) runtimeErrors.push(redactRuntimeText(error.message));
          });
          page.on('response', (response: Response) => {
            if (pending.size + resources.length >= 400) return;
            const task = (async () => {
              await response.finished();
              const sizes = await response.request().sizes();
              resources.push({
                url: response.url(), type: response.headers()['content-type']?.split(';')[0] ?? '',
                status: response.status(), bytes: Math.max(0, sizes.responseBodySize) + Math.max(0, sizes.responseHeadersSize),
              });
            })().catch(() => {});
            pending.add(task);
            void task.finally(() => pending.delete(task));
          });
          const navigation = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 12_000 });
          if (!navigation) throw new AuditRunError('AUDIT_FAILED', 'A navegação não retornou uma página HTTP.');
          if (navigation.status() >= 400) {
            const blockedPage = await page.evaluate(collectDom);
            if (blockedPage.challengeDetected) {
              throw new AuditRunError('BOT_CHALLENGE_DETECTED', 'A página apresentou um desafio de segurança para o navegador.');
            }
            throw new AuditRunError('AUDIT_FAILED', `A navegação retornou HTTP ${navigation.status()}.`);
          }
          options.onStage(viewport === 'desktop' ? 'desktop_loaded' : 'mobile_loaded');
          await page.evaluate(async () => {
            await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 500))]);
          });
          await page.waitForTimeout(700);
          await Promise.race([Promise.allSettled([...pending]), new Promise((resolve) => setTimeout(resolve, 150))]);
          const collected = await collectViewport(page, viewport, resources, runtimeErrors);
          screenshots[viewport] = await captureViewport(page, collected.metrics);
          if (controller.signal.aborted) throw new AuditRunError('AUDIT_CANCELLED', 'Auditoria cancelada.');
          metrics[viewport] = collected.metrics;
          allFindings.push(...collected.findings);
          finalUrl = normalizeUrl(page.url());
          options.onStage(viewport === 'desktop' ? 'desktop_audited' : 'mobile_audited');
        } finally {
          await context.close().catch(() => {});
          activeContext = null;
        }
      }
      const findings = rankFindings(allFindings);
      options.onStage('patches_generated');
      return { finalUrl, findings, metrics, screenshots, scores: scoreAudit(findings), durationMs: Date.now() - startedAt };
    } catch (error) {
      if (timedOut) throw new AuditRunError('NAVIGATION_TIMEOUT', 'A auditoria excedeu o limite total de 25 segundos.');
      if (options.signal.aborted) throw new AuditRunError('AUDIT_CANCELLED', 'Auditoria cancelada.');
      if (error instanceof AuditRunError) throw error;
      if (error instanceof errors.TimeoutError) throw new AuditRunError('NAVIGATION_TIMEOUT', 'A página excedeu o tempo de carregamento.');
      throw new AuditRunError('AUDIT_FAILED', 'O navegador não conseguiu concluir a auditoria desta página.');
    } finally {
      clearTimeout(timeout);
      options.signal.removeEventListener('abort', abort);
    }
  }

  async health(): Promise<boolean> {
    try { return (await this.launch()).isConnected(); } catch { return false; }
  }

  async close(): Promise<void> {
    const pending = this.browserPromise;
    this.browserPromise = null;
    if (pending) await (await pending).close();
  }
}
