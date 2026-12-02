import type { BoundingBox } from '@speclens/core';

export interface ElementEvidence {
  tag: string;
  attributes: Record<string, string | null>;
  bbox: BoundingBox | null;
  foreground: string;
  background: string | null;
  fontSize: number;
  fontWeight: number;
  naturalWidth: number;
  naturalHeight: number;
}

/** Executed in the page realm by Playwright. Keep this function self-contained. */
export function measureElement(element: Element): ElementEvidence {
  const rect = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  let background: string | null = null;
  let current: Element | null = element;
  while (current) {
    const currentStyle = getComputedStyle(current);
    if (currentStyle.backgroundImage !== 'none' || Number(currentStyle.opacity) < 1) break;
    const color = currentStyle.backgroundColor;
    if (/^rgb\(/.test(color)) {
      background = color;
      break;
    }
    if (!/^rgba\([^)]*,\s*0\)$/.test(color)) break;
    current = current.parentElement;
  }
  return {
    tag: element.tagName.toLowerCase(),
    attributes: Object.fromEntries(['id', 'class', 'role', 'type', 'name', 'alt', 'lang', 'width', 'height', 'aria-label', 'aria-labelledby', 'fetchpriority']
      .map((name) => [name, element.getAttribute(name)])),
    bbox: rect.width > 0 && rect.height > 0 ? {
      x: rect.left + scrollX,
      y: rect.top + scrollY,
      width: rect.width,
      height: rect.height,
      pageWidth: Math.max(document.documentElement.scrollWidth, document.documentElement.clientWidth),
      pageHeight: Math.max(document.documentElement.scrollHeight, innerHeight),
    } : null,
    foreground: style.color,
    background,
    fontSize: Number.parseFloat(style.fontSize),
    fontWeight: Number.parseInt(style.fontWeight, 10) || 400,
    naturalWidth: element instanceof HTMLImageElement ? element.naturalWidth : 0,
    naturalHeight: element instanceof HTMLImageElement ? element.naturalHeight : 0,
  };
}

export interface GeometryIssue {
  kind: 'overflow' | 'small-text' | 'touch' | 'image-dimensions';
  selector: string;
  bbox: BoundingBox;
  tag: string;
  mode: 'media' | 'flex' | 'unbreakable';
  width: number;
  height: number;
}

export interface DomSnapshot {
  width: number;
  height: number;
  viewportMeta: boolean;
  lang: string;
  title: string;
  description: boolean;
  openGraph: boolean;
  headingSkips: { selector: string; level: number }[];
  issues: GeometryIssue[];
  images: { src: string; selector: string }[];
  titleText: string;
  challengeDetected: boolean;
  elementLimitReached: boolean;
}

/** Read-only geometry collection, capped to keep hostile DOMs within a fixed budget. */
export function collectDom(): DomSnapshot {
  function selector(element: Element): string {
    const parts: string[] = [];
    let current: Element | null = element;
    while (current && parts.length < 8) {
      if (current.id) {
        const id = '#' + CSS.escape(current.id);
        if (document.querySelectorAll(id).length === 1) {
          parts.unshift(id);
          break;
        }
      }
      const tag = current.tagName.toLowerCase();
      const siblings: Element[] = current.parentElement
        ? Array.from(current.parentElement.children).filter((item) => item.tagName === current!.tagName) : [];
      parts.unshift(tag + (siblings.length > 1 ? ':nth-of-type(' + (siblings.indexOf(current) + 1) + ')' : ''));
      current = current.parentElement;
    }
    return parts.join(' > ');
  }

  const viewportWidth = document.documentElement.clientWidth;
  const width = Math.max(document.documentElement.scrollWidth, viewportWidth);
  const height = Math.max(document.documentElement.scrollHeight, innerHeight);
  const issues: GeometryIssue[] = [];
  const elements = Array.from(document.querySelectorAll('body *'));
  const visible = elements.slice(0, 2_500).filter((element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== 'none' && style.visibility === 'visible' && rect.width > 0 && rect.height > 0;
  });
  const targets = visible.filter((element) => element.matches('a[href],button,input:not([type="hidden"]),select,textarea,[role="button"],[role="link"]'));
  for (const element of visible) {
    if (issues.length >= 160) break;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const parentStyle = element.parentElement ? getComputedStyle(element.parentElement) : null;
    const bbox = { x: rect.left + scrollX, y: rect.top + scrollY, width: rect.width, height: rect.height, pageWidth: width, pageHeight: height };
    const base = {
      selector: selector(element), bbox, tag: element.tagName.toLowerCase(),
      mode: element.matches('img,video,canvas,svg') ? 'media' as const
        : parentStyle?.display.includes('flex') || parentStyle?.display.includes('grid') ? 'flex' as const : 'unbreakable' as const,
      width: element instanceof HTMLImageElement ? element.naturalWidth : 0,
      height: element instanceof HTMLImageElement ? element.naturalHeight : 0,
    };
    if (rect.right > viewportWidth + 1 && style.position !== 'fixed') {
      let ancestor = element.parentElement;
      let clipped = false;
      while (ancestor && ancestor !== document.body) {
        const overflow = getComputedStyle(ancestor).overflowX;
        if (['hidden', 'clip', 'scroll', 'auto'].includes(overflow)) { clipped = true; break; }
        ancestor = ancestor.parentElement;
      }
      if (!clipped) issues.push({ ...base, kind: 'overflow' });
    }
    const hasText = Array.from(element.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
    if (hasText && Number.parseFloat(style.fontSize) < 12) issues.push({ ...base, kind: 'small-text' });
    if (element instanceof HTMLImageElement && (!element.hasAttribute('width') || !element.hasAttribute('height'))) {
      issues.push({ ...base, kind: 'image-dimensions' });
    }
    if (viewportWidth > 500 || !targets.includes(element) || rect.width >= 24 && rect.height >= 24) continue;
    // Inline text targets and native controls need manual exception review.
    if (style.display === 'inline' || element.matches('input,select,textarea') || element.closest('p,li,figcaption')) continue;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const collisions = targets.some((other) => {
      if (other === element || element.contains(other) || other.contains(element)) return false;
      const box = other.getBoundingClientRect();
      if (box.width < 24 || box.height < 24) {
        return Math.hypot(cx - (box.left + box.width / 2), cy - (box.top + box.height / 2)) < 24;
      }
      const nearestX = Math.max(box.left, Math.min(cx, box.right));
      const nearestY = Math.max(box.top, Math.min(cy, box.bottom));
      return Math.hypot(cx - nearestX, cy - nearestY) < 12;
    });
    if (collisions) issues.push({ ...base, kind: 'touch' });
  }
  let lastHeading = 0;
  const headingSkips: { selector: string; level: number }[] = [];
  for (const heading of document.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    const level = Number(heading.tagName[1]);
    if (level > lastHeading + 1) headingSkips.push({ selector: selector(heading), level });
    lastHeading = level;
  }
  const titleText = document.title.slice(0, 300);
  const challengeDetected = Boolean(document.querySelector('#challenge-running, #cf-challenge-running, form#challenge-form'))
    && /just a moment|attention required|verify.*human|security check/i.test(titleText + ' ' + document.body.innerText.slice(0, 400));
  return {
    width, height,
    viewportMeta: Boolean(document.querySelector('meta[name="viewport"]')?.getAttribute('content')?.includes('width=device-width')),
    lang: document.documentElement.lang,
    title: titleText.trim(),
    description: Boolean(document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim()),
    openGraph: ['og:title', 'og:description', 'og:image'].every((name) => Boolean(document.querySelector('meta[property="' + name + '"]')?.getAttribute('content')?.trim())),
    headingSkips: headingSkips.slice(0, 40),
    issues,
    images: Array.from(document.images).slice(0, 300).map((image) => ({ src: image.currentSrc, selector: selector(image) })),
    titleText,
    challengeDetected,
    elementLimitReached: elements.length > 2_500,
  };
}

export interface PerformanceSnapshot {
  lcpMs: number | null;
  cls: number | null;
  lcpSelector: string | null;
  shiftedSelectors: string[];
  fcpMs: number | null;
  ttfbMs: number | null;
}

/** Runs before the target's scripts, so early paints and shifts are captured. */
export function observePerformance(): void {
  type LayoutEntry = PerformanceEntry & { hadRecentInput: boolean; value: number; sources?: { node: Element | null }[] };
  type PaintEntry = PerformanceEntry & { element?: Element };
  const state: PerformanceSnapshot & { sessionValue: number; sessionStart: number; sessionLast: number } = {
    lcpMs: null, cls: null, lcpSelector: null, shiftedSelectors: [], fcpMs: null, ttfbMs: null,
    sessionValue: 0, sessionStart: 0, sessionLast: 0,
  };
  const getSelector = (element: Element): string => {
    if (element.id && document.querySelectorAll('#' + CSS.escape(element.id)).length === 1) return '#' + CSS.escape(element.id);
    const parts: string[] = [];
    let current: Element | null = element;
    while (current && parts.length < 8) {
      const siblings: Element[] = current.parentElement
        ? Array.from(current.parentElement.children).filter((item) => item.tagName === current!.tagName) : [];
      parts.unshift(current.tagName.toLowerCase() + (siblings.length > 1 ? ':nth-of-type(' + (siblings.indexOf(current) + 1) + ')' : ''));
      current = current.parentElement;
    }
    return parts.join(' > ');
  };
  (globalThis as unknown as { __speclensPerformance: typeof state }).__speclensPerformance = state;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as PaintEntry[]) {
      state.lcpMs = entry.startTime;
      state.lcpSelector = entry.element ? getSelector(entry.element) : null;
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  state.cls = 0;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as LayoutEntry[]) {
      if (entry.hadRecentInput) continue;
      if (state.sessionLast === 0 || entry.startTime - state.sessionLast > 1_000 || entry.startTime - state.sessionStart > 5_000) {
        state.sessionStart = entry.startTime;
        state.sessionValue = 0;
      }
      state.sessionValue += entry.value;
      state.sessionLast = entry.startTime;
      state.cls = Math.max(state.cls ?? 0, state.sessionValue);
      for (const source of entry.sources ?? []) {
        if (source.node && state.shiftedSelectors.length < 20) state.shiftedSelectors.push(getSelector(source.node));
      }
    }
  }).observe({ type: 'layout-shift', buffered: true });
}

export function readPerformance(): PerformanceSnapshot {
  const state = (globalThis as unknown as { __speclensPerformance?: PerformanceSnapshot }).__speclensPerformance;
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  return {
    lcpMs: state?.lcpMs ?? null,
    cls: state?.cls ?? null,
    lcpSelector: state?.lcpSelector ?? null,
    shiftedSelectors: state?.shiftedSelectors ?? [],
    fcpMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
    ttfbMs: navigation ? Math.max(0, navigation.responseStart - navigation.startTime) : null,
  };
}
