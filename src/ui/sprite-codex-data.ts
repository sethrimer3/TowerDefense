/** The Sprite Codex's catalogue (dev option, `ui/sprite-codex.ts`): every
 * piece of world art the artist export lists (`defend/art-export.ts`, bare of
 * its outline) and the interface's pixel icons, gathered into families. A
 * family is the pieces whose names differ only in numbers (frames, headings,
 * variants, sizes, colours), shown as one card. Pure; Node runs it in the tests. */
import { artPieces } from "../defend/art-export.ts";
import { RANKS } from "../campaign/siege-ranks.ts";
import { PATHS, type PathHue, type PathIcon } from "../knowledge-paths.ts";
import { MENU_ICONS, MENU_ICON_SIZE, menuIconPixels } from "./building-menu-icons.ts";
import { iconPixels, knotPixels, ropePixels, type CurrencyIcon, type Pixels } from "./currency-icons.ts";
import { MODE_ICON_SIZE, modeIconPixels, type ModeIcon } from "./mode-icons.ts";
import { HUES, ICON_ROWS, ICON_SIZE as PATH_ICON_SIZE } from "./path-icons.ts";
import { emblemPixels } from "./rank-emblems.ts";
import { SEAL, sealPixels } from "./seal-art.ts";
import { SKILL_ART, SKILL_ICON_SIZE } from "./skill-icons.ts";
import { TAB_ICON_NAMES, TAB_ICON_VARIANTS, tabIconPixels } from "./tab-icons.ts";

/** One sprite: `pixels()` is `w × h` canvas `ImageData` words (0xAABBGGRR). */
export type CodexSprite = { name: string; about: string; w: number; h: number; pixels: () => Uint32Array };

/** The kinds of sprite, in the order the codex shows them. */
export const CODEX_GROUPS = [
  "structures", "badges", "icons", "crests", "keep", "houses", "gates", "walls", "banners", "units", "enemies",
  "projectiles", "effects", "scenery", "interface",
] as const;
export type CodexGroup = (typeof CODEX_GROUPS)[number];

export type CodexFamily = { key: string; label: string; group: CodexGroup; sprites: CodexSprite[] };

/** `0xRRGGBB` as an opaque ImageData word. */
const word = (rgb: number) => (0xff000000 | ((rgb & 0xff) << 16) | (rgb & 0xff00) | ((rgb >> 16) & 0xff)) >>> 0;
const hex = (css: string) => word(parseInt(css.slice(1, 7), 16));

/** Pixels in rows of `w` (RGB or -1 clear) as ImageData words. */
const fromRgb = (px: readonly number[]) => Uint32Array.from(px, (v) => (v < 0 ? 0 : word(v)));
/** ARGB words (0 clear) as ImageData words. */
const fromArgb = (px: Uint32Array) => px.map((v) => (v ? word(v & 0xffffff) : 0));
/** Row-major CSS colours (missing cells clear) on an `n × n` grid. */
function fromMap(n: number, map: ReadonlyMap<number, string>) {
  const out = new Uint32Array(n * n);
  for (const [i, css] of map) out[i] = hex(css);
  return out;
}
/** Rows of palette letters, `.` and anything unlisted clear. */
function fromRows(rows: readonly string[], palette: Record<string, string>) {
  const w = rows[0].length, out = new Uint32Array(w * rows.length);
  rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) if (palette[row[x]]) out[y * w + x] = hex(palette[row[x]]);
  });
  return out;
}
const pixelsOf = (p: () => Pixels) => {
  const once = p();
  return { w: once.w, h: once.h, pixels: () => fromRgb(once.px) };
};

/** The interface's pixel icons: currencies, tabs, games, menus, skills, Study paths, ranks and the seal. */
export function interfaceSprites(): CodexSprite[] {
  const out: CodexSprite[] = [];
  const currencies: CurrencyIcon[] = ["copper", "silver", "gold", "knowledge", "population", "essence"];
  for (const c of currencies) out.push({ name: `interface/currency-${c}`, about: `${c} currency icon`, ...pixelsOf(() => iconPixels(c)) });
  out.push({ name: "interface/rope", about: "Currency sign's rope", ...pixelsOf(ropePixels) });
  out.push({ name: "interface/rope-knot", about: "Currency sign's rope knot", ...pixelsOf(knotPixels) });
  for (const tab of TAB_ICON_NAMES)
    for (const v of TAB_ICON_VARIANTS)
      out.push({ name: `interface/tab-${tab}-${v}`, about: `${tab} tab icon, look ${v}`, w: 16, h: 16, pixels: () => fromMap(16, tabIconPixels(tab, v)) });
  const modes: ModeIcon[] = ["defend", "ambush", "siege", "settings", "shop"];
  for (const m of modes)
    out.push({ name: `interface/game-${m}`, about: `${m} game icon`, w: MODE_ICON_SIZE, h: MODE_ICON_SIZE, pixels: () => fromArgb(modeIconPixels(m)) });
  for (const icon of MENU_ICONS)
    out.push({ name: `interface/menu-${icon}`, about: `Building menu icon: ${icon}`, w: MENU_ICON_SIZE, h: MENU_ICON_SIZE, pixels: () => fromArgb(menuIconPixels(icon)) });
  for (const [id, art] of Object.entries(SKILL_ART))
    if (art) out.push({ name: `interface/skill-${id}`, about: `Skill icon: ${id}`, w: SKILL_ICON_SIZE, h: SKILL_ICON_SIZE, pixels: () => fromRows(art.rows, art.palette) });
  const hueOf = new Map<PathIcon, PathHue>();
  for (const path of PATHS) for (const rank of path.ranks) if (!hueOf.has(rank.icon)) hueOf.set(rank.icon, path.hue);
  for (const [icon, rows] of Object.entries(ICON_ROWS) as [PathIcon, readonly string[]][]) {
    const [d, m, l, w] = HUES[hueOf.get(icon) ?? "gold"];
    out.push({ name: `interface/study-${icon}`, about: `Study path icon: ${icon}`, w: PATH_ICON_SIZE, h: PATH_ICON_SIZE, pixels: () => fromRows(rows, { o: "#140c08", d, m, l, w }) });
  }
  for (const rank of RANKS)
    out.push({ name: `interface/rank-${rank}`, about: `Siege rank emblem: ${rank}`, w: 24, h: 24, pixels: () => fromMap(24, emblemPixels(rank, "I")) });
  out.push({ name: "interface/seal", about: "Unread seal", w: SEAL + 2, h: SEAL + 2, pixels: () => fromRgb(sealPixels()) });
  return out;
}

/** Every sprite the codex shows. */
export const codexSprites = (): CodexSprite[] => [...artPieces(), ...interfaceSprites()];

/** Name parts that only pick a sprite's state: a side or facing, a hit flash, wounds, flags. */
const STATES = new Set(["n", "s", "e", "w", "north", "south", "east", "west", "plain", "struck", "whole", "hurt", "true", "false"]);

/** A name's family: numbers, sizes (`4x6`), hex colours and states become `#`. */
export function familyKey(name: string): string {
  const part = (s: string) => (/^\d+$/.test(s) || /^[0-9a-f]{6}$/.test(s) || STATES.has(s) ? "#" : /^\d+x\d+$/.test(s) ? "#x#" : s);
  return name
    .split("/")
    .map((p, i) => (i ? p.split("-").map(part).join("-") : p))
    .join("/");
}

/** A family key read aloud: "units/cape-sword-base-#-#-plain" → "Cape sword base plain". */
export function familyLabel(key: string): string {
  const words = key
    .slice(key.lastIndexOf("/") + 1)
    .split("-")
    .filter((s) => s && s !== "#" && s !== "#x#" && s !== "body")
    .flatMap((s) => s.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(" "));
  const text = words.join(" ") || key;
  return text[0].toUpperCase() + text.slice(1);
}

const groupOf = (name: string): CodexGroup => {
  const top = name.slice(0, name.indexOf("/"));
  return (CODEX_GROUPS as readonly string[]).includes(top) ? (top as CodexGroup) : "scenery";
};

/** The sprites gathered into families, in the order first met. */
export function codexFamilies(sprites: readonly CodexSprite[] = codexSprites()): CodexFamily[] {
  const byKey = new Map<string, CodexFamily>();
  for (const sprite of sprites) {
    const key = familyKey(sprite.name);
    let family = byKey.get(key);
    if (!family) byKey.set(key, (family = { key, label: familyLabel(key), group: groupOf(sprite.name), sprites: [] }));
    family.sprites.push(sprite);
  }
  return [...byKey.values()];
}

const byLabel = (a: CodexFamily, b: CodexFamily) => a.label.localeCompare(b.label, "en") || a.key.localeCompare(b.key, "en");

/** Families A to Z by name. */
export const alphabetical = (families: readonly CodexFamily[]) => [...families].sort(byLabel);

/** Families by kind, each kind A to Z, empty kinds left out. */
export function byGroup(families: readonly CodexFamily[]): { group: CodexGroup; families: CodexFamily[] }[] {
  return CODEX_GROUPS.map((group) => ({ group, families: families.filter((f) => f.group === group).sort(byLabel) })).filter((g) => g.families.length);
}
