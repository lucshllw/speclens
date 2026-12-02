import type { Finding, Score, ViewportMetrics } from '@speclens/core';
export type { BoundingBox, Category, Finding, Score, Severity, Viewport, ViewportMetrics } from '@speclens/core';

export interface CompletedAudit {
  finalUrl: string;
  scores: Score;
  desktopMetrics: ViewportMetrics;
  mobileMetrics: ViewportMetrics;
  desktopScreenshotKey: string;
  mobileScreenshotKey: string;
  durationMs: number;
  engineVersion: string;
  findings: Finding[];
}
