/** The DIOG button's performance snapshot (`ui.ts`): a rolling history of
 * the last frames with each pass's time, long frames and long tasks, and
 * what the board, battle, settings and device were when it was taken. One
 * tap copies it as JSON, a double tap also downloads it. Presentation only:
 * nothing here feeds the battle. */

import type { FrameTimes } from "./performance.ts";

/** Frames kept: about twenty seconds at 60 FPS. */
const FRAMES = 1200;
/** A frame this long or longer is kept in the long-frame list. */
const LONG_MS = 50;
/** A gap this long is the tab or page sleeping, not a frame. */
const PAUSE_MS = 2000;
const PASSES = ["updateMs", "entityMs", "effectsMs", "terrainMs", "lightingMs", "uiMs"] as const satisfies readonly (keyof FrameTimes)[];
const PHASES = ["build", "sim", "over"] as const;
export type DiagPhase = typeof PHASES[number];

export type LongFrame = { atS: number; ms: number; phase: DiagPhase; wave: number; enemies: number; passes: Record<string, number> };

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Percentile `q` (0–1) of sorted values. */
function quantile(sorted: ArrayLike<number>, q: number) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

/** Frame times summarised: FPS, spread, drops. */
export function frameStats(ms: number[]) {
  if (!ms.length) return { frames: 0 };
  const sorted = Float64Array.from(ms).sort();
  const sum = ms.reduce((a, b) => a + b, 0);
  const worst = Math.max(1, Math.ceil(sorted.length / 100));
  let worstSum = 0;
  for (let i = sorted.length - worst; i < sorted.length; i++) worstSum += sorted[i];
  return {
    frames: ms.length,
    seconds: r1(sum / 1000),
    avgFps: r1(1000 * ms.length / sum),
    minFps: r1(1000 / sorted[sorted.length - 1]),
    maxFps: r1(1000 / sorted[0]),
    onePercentLowFps: r1(1000 * worst / worstSum),
    frameMs: { mean: r2(sum / ms.length), min: r2(sorted[0]), p50: r2(quantile(sorted, .5)), p95: r2(quantile(sorted, .95)), p99: r2(quantile(sorted, .99)), max: r2(sorted[sorted.length - 1]) },
    over: { "25ms": ms.filter((m) => m > 25).length, "33ms": ms.filter((m) => m > 1000 / 30).length, "50ms": ms.filter((m) => m > 50).length, "100ms": ms.filter((m) => m > 100).length },
  };
}

/** Bounded rolling history of frames, sampled every animation frame. */
export class FrameHistory {
  private readonly cols = PASSES.map(() => new Float32Array(FRAMES));
  private readonly frame = new Float32Array(FRAMES);
  private readonly phase = new Uint8Array(FRAMES);
  private next = 0;
  private filled = 0;
  pauses = 0;
  readonly longFrames: LongFrame[] = [];
  readonly longTasks: { atS: number; ms: number }[] = [];
  private observer: PerformanceObserver | null = null;

  constructor() {
    try {
      if (typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
        this.observer = new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            this.longTasks.push({ atS: r1(e.startTime / 1000), ms: Math.round(e.duration) });
            if (this.longTasks.length > 40) this.longTasks.shift();
          }
        });
        this.observer.observe({ type: "longtask", buffered: true });
      }
    } catch { this.observer = null; }
  }

  sample(row: FrameTimes, phase: DiagPhase, wave: number, enemies: number) {
    if (!(row.frameMs > 0)) return;
    if (row.frameMs >= PAUSE_MS) { this.pauses++; return; }
    const i = this.next;
    this.frame[i] = row.frameMs;
    this.phase[i] = PHASES.indexOf(phase);
    PASSES.forEach((key, k) => { this.cols[k][i] = row[key]; });
    this.next = (i + 1) % FRAMES;
    this.filled = Math.min(FRAMES, this.filled + 1);
    if (row.frameMs >= LONG_MS) {
      const passes: Record<string, number> = {};
      for (const key of PASSES) passes[key] = r1(row[key]);
      this.longFrames.push({ atS: r1(performance.now() / 1000), ms: r1(row.frameMs), phase, wave, enemies, passes });
      if (this.longFrames.length > 30) this.longFrames.shift();
    }
  }

  /** Indices oldest first, optionally only one phase. */
  private indices(phase?: DiagPhase) {
    const out: number[] = [];
    const start = (this.next - this.filled + FRAMES) % FRAMES, p = phase ? PHASES.indexOf(phase) : -1;
    for (let n = 0; n < this.filled; n++) {
      const i = (start + n) % FRAMES;
      if (p < 0 || this.phase[i] === p) out.push(i);
    }
    return out;
  }

  /** The rolling window summarised overall and per phase, with each pass. */
  report() {
    const all = this.indices();
    const passes = (idx: number[]) => {
      const out: Record<string, { mean: number; p95: number; max: number }> = {};
      PASSES.forEach((key, k) => {
        const v = idx.map((i) => this.cols[k][i]);
        const sorted = Float64Array.from(v).sort();
        out[key] = { mean: r2(v.reduce((a, b) => a + b, 0) / (v.length || 1)), p95: r2(quantile(sorted, .95)), max: r2(sorted[sorted.length - 1] ?? 0) };
      });
      return out;
    };
    const byPhase: Record<string, unknown> = {};
    for (const phase of PHASES) {
      const idx = this.indices(phase);
      if (idx.length) byPhase[phase] = { ...frameStats(idx.map((i) => this.frame[i])), passesMs: passes(idx) };
    }
    return {
      window: { ...frameStats(all.map((i) => this.frame[i])), passesMs: passes(all) },
      byPhase,
      pausesSkipped: this.pauses,
      // The last 240 frames, oldest first, for spotting spikes and rhythm.
      recentFrameMs: all.slice(-240).map((i) => r1(this.frame[i])),
      longFrames: this.longFrames.slice(),
      longTasks: this.longTasks.slice(),
    };
  }
}

/** Counts of everything in the battle with a length or size, and how many
 * units stand inside the visible board rectangle (in cells). */
export function entityCounts(sim: object | null, view: { x0: number; y0: number; x1: number; y1: number } | null) {
  if (!sim) return null;
  const total: Record<string, number> = {}, onScreen: Record<string, number> = {};
  let sumAll = 0, sumOn = 0;
  for (const [key, value] of Object.entries(sim)) {
    let n = -1;
    let items: Iterable<unknown> | null = null;
    if (Array.isArray(value)) { n = value.length; items = value; }
    else if (value instanceof Map) { n = value.size; items = value.values(); }
    else if (value instanceof Set) { n = value.size; items = value; }
    if (n <= 0 || key === "grid") continue;
    total[key] = n;
    if (!view || !items) continue;
    let on = 0, positioned = false;
    for (const item of items) {
      const p = item as { x?: unknown; y?: unknown };
      if (!p || typeof p.x !== "number" || typeof p.y !== "number") continue;
      positioned = true;
      if (p.x >= view.x0 && p.x <= view.x1 && p.y >= view.y0 && p.y <= view.y1) on++;
    }
    if (positioned) { onScreen[key] = on; sumOn += on; sumAll += n; }
  }
  return { total, onScreen, positionedTotal: sumAll, positionedOnScreen: sumOn };
}

/** The browser, screen and machine. */
export function deviceInfo() {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { effectiveType?: string; saveData?: boolean }; userAgentData?: { platform?: string; mobile?: boolean; brands?: { brand: string; version: string }[] } };
  const mem = (performance as Performance & { memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
  const mb = (n: number) => Math.round(n / 1048576);
  const vv = window.visualViewport;
  return {
    userAgent: nav.userAgent,
    userAgentData: nav.userAgentData ? { platform: nav.userAgentData.platform, mobile: nav.userAgentData.mobile, brands: nav.userAgentData.brands } : null,
    nativeApp: (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true,
    language: nav.language,
    cpuCores: nav.hardwareConcurrency ?? null,
    deviceMemoryGB: nav.deviceMemory ?? null,
    connection: nav.connection ? { effectiveType: nav.connection.effectiveType, saveData: nav.connection.saveData } : null,
    gpu: gpuInfo(),
    jsHeapMB: mem ? { used: mb(mem.usedJSHeapSize), total: mb(mem.totalJSHeapSize), limit: mb(mem.jsHeapSizeLimit) } : null,
    devicePixelRatio: window.devicePixelRatio,
    screen: { w: screen.width, h: screen.height, availW: screen.availWidth, availH: screen.availHeight, orientation: screen.orientation?.type ?? null },
    viewport: { w: innerWidth, h: innerHeight, visualW: vv ? r1(vv.width) : null, visualH: vv ? r1(vv.height) : null, visualScale: vv ? r2(vv.scale) : null },
    landscapeLayout: document.documentElement.classList.contains("landscape"),
    prefersReducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    domNodes: document.getElementsByTagName("*").length,
    canvases: document.getElementsByTagName("canvas").length,
    uptimeS: r1(performance.now() / 1000),
  };
}

let gpu: { vendor: string; renderer: string } | null | undefined;
/** The WebGL renderer string, read once from a throwaway context: tells a
 * software rasterizer (no GPU) from a real one. */
function gpuInfo() {
  if (gpu !== undefined) return gpu;
  gpu = null;
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    if (gl) {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      gpu = {
        vendor: String(gl.getParameter(ext ? ext.UNMASKED_VENDOR_WEBGL : gl.VENDOR)),
        renderer: String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
      };
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch { gpu = null; }
  return gpu;
}

/** Copies text, through the Clipboard API where allowed, else the old
 * hidden-textarea copy (Android WebView and insecure pages). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall back */ }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
  document.body.append(area);
  area.select();
  area.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  area.remove();
  return ok;
}

/** Saves text as a JSON file: the share sheet where files can be shared
 * (the Android app has no downloads), else a download link. */
export async function saveJson(text: string, name: string): Promise<boolean> {
  const blob = new Blob([text], { type: "application/json" });
  const native = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true;
  try {
    const file = new File([blob], name, { type: "application/json" });
    if (native && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return true; }
  } catch { /* fall back */ }
  if (native) return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.style.display = "none";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
