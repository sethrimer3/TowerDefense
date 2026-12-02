/** The Sprite Codex (Settings → Dev options): every sprite in the game on one
 * stone page, a card for each family (`sprite-codex-data.ts`) with its name
 * under it, grouped by kind or listed A to Z. A family of several sprites
 * (frames, headings, variants) opens to show each one by its file name.
 * Loaded on demand, so the art catalogue never weighs on start-up. Canvases
 * are painted only as they scroll near the view. */
import { t } from "../i18n/index.ts";
import {
  alphabetical,
  byGroup,
  codexFamilies,
  type CodexFamily,
  type CodexSprite,
} from "./sprite-codex-data.ts";

type Sort = "type" | "name";

/** The sprite well's inner size in CSS pixels (style.css's `.codex-well`
 * less 8), narrower on phones; sprites scale by whole steps to fit. */
const well = () => (matchMedia("(max-width: 480px)").matches ? 96 : 112);
const MAX_SCALE = 6;

let families: CodexFamily[] | null = null;
let sort: Sort = "type";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** A sprite's on-screen size: whole multiples while it fits, shrunk past that. */
function shown(w: number, h: number): [number, number] {
  const room = well(), big = Math.max(w, h), k = big > room ? room / big : Math.min(MAX_SCALE, Math.floor(room / big));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

function card(sprite: CodexSprite, name: string, index: number, count = 1): string {
  const [w, h] = shown(sprite.w, sprite.h);
  // Not <button>s: the oak painter would cut a board for each of hundreds of cards.
  const opens = count > 1 ? ` role="button" tabindex="0"` : "";
  return `<div class="codex-card${count > 1 ? " codex-opens" : ""}"${opens} data-i="${index}" title="${esc(`${sprite.name} · ${sprite.about} · ${sprite.w} x ${sprite.h}`)}">` +
    `<span class="codex-well"><canvas width="1" height="1" style="width:${w}px;height:${h}px" aria-hidden="true"></canvas></span>` +
    `<span class="codex-name">${esc(name)}</span>` +
    (count > 1 ? `<span class="codex-count">${count}</span>` : "") +
    `</div>`;
}

function paint(canvas: HTMLCanvasElement, sprite: CodexSprite) {
  canvas.width = sprite.w;
  canvas.height = sprite.h;
  const c = canvas.getContext("2d");
  if (!c) return;
  const img = c.createImageData(sprite.w, sprite.h);
  new Uint32Array(img.data.buffer).set(sprite.pixels());
  c.putImageData(img, 0, 0);
}

/** Opens the codex over the page. */
export function openSpriteCodex() {
  document.getElementById("sprite-codex")?.remove();
  const root = document.createElement("div");
  root.id = "sprite-codex";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "codex-title");
  root.innerHTML =
    `<header class="codex-bar">` +
    `<button class="codex-back" hidden>${t("codex.back")}</button>` +
    `<h2 id="codex-title"></h2><span class="codex-total"></span>` +
    `<span class="codex-sort" role="group"><button data-sort="type">${t("codex.byType")}</button><button data-sort="name">${t("codex.byName")}</button></span>` +
    `<button class="codex-close">${t("common.close")}</button>` +
    `</header><div class="codex-scroll"><div class="codex-body"></div></div>`;
  document.body.append(root);

  const q = <T extends Element>(s: string) => root.querySelector<T>(s)!;
  const scroll = q<HTMLElement>(".codex-scroll"), body = q<HTMLElement>(".codex-body");
  const title = q<HTMLElement>("#codex-title"), total = q<HTMLElement>(".codex-total");
  const back = q<HTMLButtonElement>(".codex-back"), sorts = q<HTMLElement>(".codex-sort");
  let shownSprites: CodexSprite[] = [];
  let open: CodexFamily | null = null, listTop = 0;

  const painter = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const canvas = entry.target as HTMLCanvasElement;
      painter.unobserve(canvas);
      const i = Number(canvas.closest<HTMLElement>(".codex-card")!.dataset.i);
      paint(canvas, shownSprites[i]);
    }
  }, { root: scroll, rootMargin: "600px 0px" });

  const fill = (html: string, sprites: CodexSprite[]) => {
    painter.disconnect();
    shownSprites = sprites;
    body.innerHTML = html;
    body.querySelectorAll("canvas").forEach((c) => painter.observe(c));
  };

  const list = (all: CodexFamily[]) => {
    open = null;
    back.hidden = true;
    sorts.hidden = false;
    title.textContent = t("settings.spriteCodex");
    total.textContent = String(all.reduce((n, f) => n + f.sprites.length, 0));
    sorts.querySelectorAll<HTMLButtonElement>("[data-sort]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sort === sort)));
    const order: CodexFamily[] = [];
    const grid = (fs: CodexFamily[]) => `<div class="codex-grid">${fs.map((f) => card(f.sprites[0], f.label, order.push(f) - 1, f.sprites.length)).join("")}</div>`;
    const section = (name: string, fs: CodexFamily[]) =>
      `<section class="codex-group"><h3><span>${esc(name)}</span><small>${fs.length}</small></h3>${grid(fs)}</section>`;
    let html = "";
    if (sort === "type") for (const g of byGroup(all)) html += section(t(`codex.group.${g.group}`), g.families);
    else {
      const letters = new Map<string, CodexFamily[]>();
      for (const f of alphabetical(all)) {
        const letter = /[a-z]/i.test(f.label[0]) ? f.label[0].toUpperCase() : "#";
        letters.set(letter, [...(letters.get(letter) ?? []), f]);
      }
      for (const [letter, fs] of letters) html += section(letter, fs);
    }
    fill(html, order.map((f) => f.sprites[0]));
    body.querySelectorAll<HTMLElement>(".codex-opens").forEach((b) => {
      b.onclick = () => family(order[Number(b.dataset.i)]);
      b.onkeydown = (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        family(order[Number(b.dataset.i)]);
      };
    });
  };

  const family = (f: CodexFamily) => {
    open = f;
    listTop = scroll.scrollTop;
    back.hidden = false;
    sorts.hidden = true;
    title.textContent = f.label;
    total.textContent = String(f.sprites.length);
    fill(`<div class="codex-grid">${f.sprites.map((s, i) => card(s, s.name.slice(s.name.lastIndexOf("/") + 1), i)).join("")}</div>`, f.sprites);
    scroll.scrollTop = 0;
    back.focus({ preventScroll: true });
  };

  const showList = () => {
    list(families!);
    scroll.scrollTop = listTop;
  };
  const close = () => {
    painter.disconnect();
    document.removeEventListener("keydown", key, true);
    root.remove();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    if (open) showList();
    else close();
  };
  document.addEventListener("keydown", key, true);
  q<HTMLButtonElement>(".codex-close").onclick = close;
  back.onclick = showList;
  sorts.querySelectorAll<HTMLButtonElement>("[data-sort]").forEach((b) => (b.onclick = () => {
    if (sort === b.dataset.sort) return;
    sort = b.dataset.sort as Sort;
    listTop = 0;
    showList();
  }));

  title.textContent = t("settings.spriteCodex");
  q<HTMLButtonElement>(".codex-close").focus({ preventScroll: true });
  if (families) list(families);
  else {
    // Let the stone page show before the catalogue is gathered (a second or two).
    root.classList.add("loading");
    requestAnimationFrame(() => setTimeout(() => {
      if (!root.isConnected) return;
      families = codexFamilies();
      root.classList.remove("loading");
      list(families);
    }, 30));
  }
}
