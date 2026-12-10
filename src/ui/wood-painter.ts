// Paints every oak panel and button from one big board of pixel-art oak
// (`wood-art.ts`) rather than a small tile repeating: a wide board with the
// grain running across, and a tall one, turned, with it running up and down.
// Each element is cropped out of the board for its shape at an offset seeded
// by what it is, so it keeps the same grain however it grows or shrinks and
// whenever it is rebuilt; its orientation is chosen once, the first time it
// is seen, and kept. Panels are cut from stained (darker) oak so the light
// oak of the buttons and the other things on them stands out. Each element
// whose style uses `var(--wood)` gets `--wood` set on it: its board first,
// then theme.css's tile and the older noise-grained wood underneath, which
// show while it is painted and if it ever fails. Pseudo-elements keep the
// tile. Off under the Pixel-art wood setting off (`.classic-wood`), and in a
// page without a canvas.

import { drawWood, woodSeed, WOOD_PALETTE, STAINED_PALETTE, WOOD_SCALE } from "./wood-art.ts";

/** The boards, in art pixels: long side by short side. Both wrap, so a panel bigger still repeats seamlessly. */
export const BOARD_LONG = 720, BOARD_SHORT = 240;
/** Elements whose orientation is remembered, by identity. */
const SHAPES_LIMIT = 400;
/** How far past square an element must be, the other way, before its grain turns. */
const FLIP_RATIO = 1.5;
/** How long it must hold that shape first. */
const FLIP_DELAY_MS = 600;
/** Things on a panel, painted in light oak; everything else is a panel, in stained oak. */
const LIGHT = "button, a, label, summary, select, [role=button], [role=tab], [role=radio]";

const rgb = (palette: readonly string[]) => palette.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
const TONES = { light: rgb(WOOD_PALETTE), stained: rgb(STAINED_PALETTE) };
type Tone = keyof typeof TONES;
const boards = new Map<string, string>();
const grains = new Map<boolean, Uint8Array>();

/** The wide or tall board's grain, art pixels in wide order: both tones share it. */
function grain(tall: boolean): Uint8Array {
  let flat = grains.get(tall);
  if (!flat) grains.set(tall, flat = drawWood(BOARD_LONG, BOARD_SHORT, woodSeed(tall ? "tall" : "wide"), true));
  return flat;
}

/** One of the four boards (wide or tall, light or stained) as a PNG data URL, `scale` device pixels to an art pixel. */
function boardUrl(tall: boolean, tone: Tone, scale: number): string {
  const key = `${tall ? "tall" : "wide"}-${tone}@${scale}`;
  const hit = boards.get(key);
  if (hit) return hit;
  const w = tall ? BOARD_SHORT : BOARD_LONG, h = tall ? BOARD_LONG : BOARD_SHORT;
  const flat = grain(tall);
  const colours = TONES[tone];
  const canvas = document.createElement("canvas");
  canvas.width = w * scale;
  canvas.height = h * scale;
  const g = canvas.getContext("2d");
  if (!g) return "";
  const image = g.createImageData(canvas.width, canvas.height);
  // One art pixel's colour as a whole RGBA word, written `scale` times along
  // a row; each art row's device rows are copies of its first.
  const words = new Uint32Array(image.data.buffer);
  const big = new Uint8Array(new Uint32Array([1]).buffer)[0] === 0;
  const packed = colours.map(([r, gg, b]) => big ? ((r << 24) | (gg << 16) | (b << 8) | 255) >>> 0 : ((255 << 24) | (b << 16) | (gg << 8) | r) >>> 0);
  const rowWords = canvas.width;
  for (let ay = 0; ay < h; ay++) {
    const first = ay * scale * rowWords;
    for (let ax = 0; ax < w; ax++) {
      const word = packed[tall ? flat[ax * BOARD_LONG + ay] : flat[ay * BOARD_LONG + ax]];
      const at = first + ax * scale;
      for (let k = 0; k < scale; k++) words[at + k] = word;
    }
    for (let k = 1; k < scale; k++) words.copyWithin(first + k * rowWords, first, first + rowWords);
  }
  g.putImageData(image, 0, 0);
  const url = canvas.toDataURL("image/png");
  boards.set(key, url);
  return url;
}

/** What an element is, for its grain: the same after a rebuild, whatever its size, state or text. */
function identity(el: HTMLElement): string {
  const parent = el.parentElement;
  const index = parent ? Array.prototype.indexOf.call(parent.children, el) : 0;
  return `${el.tagName}|${el.id}|${el.classList[0] ?? ""}|${parent?.classList[0] ?? ""}|${index}`;
}

/** The comma-separated selectors of every style rule that uses `var(--wood)`, pseudo-elements left out. */
export function woodSelectors(rules: Iterable<{ selectorText: string; cssText: string }>): string[] {
  const out = new Set<string>();
  for (const rule of rules) {
    if (!rule.cssText.includes("var(--wood)")) continue;
    for (const part of rule.selectorText.split(",")) {
      const s = part.trim();
      if (!s || /::|:(before|after)\b/.test(s)) continue;
      out.add(s);
    }
  }
  return [...out];
}

function styleRules(): { selectorText: string; cssText: string }[] {
  const found: { selectorText: string; cssText: string }[] = [];
  const walk = (list: CSSRuleList) => {
    for (const rule of Array.from(list)) {
      if (rule instanceof CSSStyleRule) found.push(rule);
      else if ("cssRules" in rule) walk((rule as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try { walk(sheet.cssRules); } catch { /* A sheet from another origin can't be read. */ }
  }
  return found;
}

/** Starts painting; safe to call once at start-up. */
export function installWoodPainter(): void {
  if (typeof ResizeObserver === "undefined" || !document.createElement("canvas").getContext) return;
  const root = document.documentElement;
  const painted = new Set<HTMLElement>();
  const watched = new WeakSet<Element>();
  let selector = "";
  let fallback = "";

  const classic = () => root.classList.contains("classic-wood");

  const shapes = new Map<string, boolean>();
  const flips = new Map<HTMLElement, number>();
  /** What each element was last given, so an unchanged board isn't set again. */
  const applied = new WeakMap<HTMLElement, string>();
  const paint = (el: HTMLElement) => {
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!w || !h || classic()) return;
    const id = identity(el);
    let tall = shapes.get(id);
    if (tall === undefined) {
      tall = h > w;
      shapes.set(id, tall);
      if (shapes.size > SHAPES_LIMIT) shapes.delete(shapes.keys().next().value!);
    } else if (tall ? w > h * FLIP_RATIO : h > w * FLIP_RATIO) {
      // Seen first in the wrong shape (still laying out, say): turn the grain
      // only once the element has held its new shape a while, never mid-animation.
      if (!flips.has(el)) {
        flips.set(el, window.setTimeout(() => {
          flips.delete(el);
          const ww = el.offsetWidth, hh = el.offsetHeight;
          if (!el.isConnected || !(tall ? ww > hh * FLIP_RATIO : hh > ww * FLIP_RATIO)) return;
          shapes.set(id, !tall);
          paint(el);
        }, FLIP_DELAY_MS));
      }
    } else if (flips.has(el)) {
      clearTimeout(flips.get(el));
      flips.delete(el);
    }
    const tone: Tone = el.matches(LIGHT) ? "light" : "stained";
    const scale = Math.max(WOOD_SCALE, Math.round(WOOD_SCALE * (window.devicePixelRatio || 1)));
    const url = boardUrl(tall, tone, scale);
    if (!url) return;
    const seed = woodSeed(id);
    const bw = (tall ? BOARD_SHORT : BOARD_LONG) * WOOD_SCALE, bh = (tall ? BOARD_LONG : BOARD_SHORT) * WOOD_SCALE;
    const ox = (seed % (bw / WOOD_SCALE)) * WOOD_SCALE, oy = ((seed >>> 12) % (bh / WOOD_SCALE)) * WOOD_SCALE;
    // The same board at the same offset again (a resize that kept the
    // shape): setting it anew would only make the browser parse it again.
    const set = `${url.length}:${tall}:${tone}:${scale}:${ox}:${oy}:${fallback}`;
    if (applied.get(el) === set && el.style.getPropertyValue("--wood")) { painted.add(el); return; }
    applied.set(el, set);
    el.style.setProperty("--wood", `url("${url}") ${-ox}px ${-oy}px / ${bw}px ${bh}px, ${fallback}`);
    painted.add(el);
  };

  const resized = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const el = entry.target as HTMLElement;
      if (!el.isConnected) {
        resized.unobserve(el);
        painted.delete(el);
        continue;
      }
      paint(el);
    }
  });

  const scan = () => {
    if (!selector) {
      const list = woodSelectors(styleRules());
      if (!list.length) return;
      // Drop any selector the browser can't match on its own (`:hover` and the like still match).
      selector = list.filter((s) => { try { document.querySelector(s); return true; } catch { return false; } }).join(",");
      fallback = getComputedStyle(root).getPropertyValue("--wood").trim();
      if (!selector || !fallback) return;
    }
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) watch(el);
    for (const el of painted) if (!el.isConnected) { resized.unobserve(el); painted.delete(el); }
  };

  // New elements are watched as they arrive, in the same task, so the
  // ResizeObserver paints them before the next frame: no flash of the tile.
  const watch = (el: HTMLElement) => {
    if (watched.has(el)) return;
    watched.add(el);
    resized.observe(el);
    paint(el);
  };
  new MutationObserver((records) => {
    if (!selector) { scan(); return; }
    for (const record of records) {
      for (const node of Array.from(record.addedNodes)) {
        if (!(node instanceof HTMLElement)) continue;
        if (node.matches(selector)) watch(node);
        for (const el of Array.from(node.querySelectorAll<HTMLElement>(selector))) watch(el);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
  new MutationObserver(() => {
    if (classic()) {
      for (const el of painted) el.style.removeProperty("--wood");
      painted.clear();
    } else {
      for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector || ":not(*)"))) paint(el);
    }
  }).observe(root, { attributes: true, attributeFilter: ["class"] });
  scan();
}
