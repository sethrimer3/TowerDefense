import { LANGUAGE_CHOICES } from "./i18n/languages.ts";
import { RECORDED_PATHS } from "./sound-files.ts";

/** Fixed canvas colours; save files store only the names. */
export const GRID_COLORS = { white: "#ffffff", brown: "#8b5a2b", black: "#000000", gray: "#808080", gold: "#d8b572" } as const;
export type GridColor = keyof typeof GRID_COLORS;
/** A setting that is on or off. */
type Toggle = { kind: "toggle"; default: boolean; page?: { id: string; label: string; invert?: true } };
/** A setting that is one of a fixed list of values, each with its label. */
type Choice = { kind: "choice"; default: string | number; choices: readonly (readonly [string | number, string])[]; page?: { id: string; label: string } };
/** A number kept within `min`–`max`; saved values are clamped and snapped
 * to `step` increments, not rejected. */
type Range = { kind: "range"; default: number; min: number; max: number; step: number; page?: { id: string; label: string; aria: string } };
export type Setting = Toggle | Choice | Range;

/** Every player setting: its default, what a save may hold, and, when it has
 * a `page`, its control's id and label on the Settings page. The Settings
 * type, the defaults and the save decoder all come from this table, so a new
 * setting is one row here. Rows are in saved key order. */
export const SETTINGS = {
  /** When units and buildings wear their brick health bars (`defend/healthbars.ts`):
   * always, while attacking or hurt, on any change of health, or never. */
  healthbars: { kind: "choice", default: "action", choices: [["always", "Always"], ["action", "When attacking or taking damage"], ["change", "When health changes"], ["never", "Never"]], page: { id: "healthbars", label: "Health bars" } },
  dayNightCycle: { kind: "toggle", default: true, page: { id: "day-night-cycle", label: "Day/night cycle" } },
  fasterSunCatchup: { kind: "toggle", default: true, page: { id: "faster-sun-catchup", label: "Faster sun during catch-up" } },
  timeOfDay: { kind: "choice", default: "day", choices: [["day", "Day"], ["sunset", "Sunset"], ["dusk", "Dusk"], ["twilight", "Twilight"], ["night", "Night"], ["dawn", "Dawn"]], page: { id: "time-of-day", label: "Time of day" } },
  reduceMotion: { kind: "toggle", default: false, page: { id: "motion", label: "Reduce motion" } },
  /** The city's live dressing: wind-blown park grass, and drips, ripples
   * and reflections on the ponds. */
  effectsOff: { kind: "toggle", default: false, page: { id: "effects", label: "Grass and water effects", invert: true } },
  /** Enemies, and the player's troops, drawn in battle as plain squares
   * in their colours, quicker to draw than their sprites. */
  simpleEnemies: { kind: "toggle", default: false, page: { id: "simple-enemies", label: "Simple square enemies" } },
  simpleTroops: { kind: "toggle", default: false, page: { id: "simple-troops", label: "Simple square troops" } },
  /** Units in battle outlined together: touching units share one black
   * outline round their combined shape instead of each its own. */
  mergedOutlines: { kind: "toggle", default: true, page: { id: "merged-outlines", label: "Merged unit outlines" } },
  /** The Defend board's zoom steps so every art pixel covers the same
   * whole number of screen pixels: outlines keep one width at every zoom. */
  crispZoom: { kind: "toggle", default: true, page: { id: "crisp-zoom", label: "Crisp pixel zoom" } },
  /** The black outline round scenery: trees, bushes, stumps, rocks and
   * mountains (`scenery-looks.ts`); units and buildings keep theirs. */
  sceneryOutlines: { kind: "toggle", default: true, page: { id: "scenery-outlines", label: "Outlines on trees and scenery" } },
  /** Grass and trees stand still in the wind and stir only where enemies
   * are near (`scenery-looks.ts`). */
  stillAir: { kind: "toggle", default: false, page: { id: "still-air", label: "Grass and trees move only near enemies" } },
  /** The Amber Desert's detailed dunes: rippled, in dithered sand tones,
   * instead of one sand colour shaped only by light and shadow. */
  /** Portal contours (the Major Darkling's burning outline) drawn as pixel
   * art, half an art pixel a pixel, rather than smooth. */
  /** Darklings drawn as creeping blobs of dark slime instead of squares
   * (`blob-darklings.ts`). Presentation only. */
  pixelPortals: { kind: "toggle", default: false, page: { id: "pixel-portals", label: "Pixel art perlin noise outlines" } },
  hdSand: { kind: "toggle", default: false, page: { id: "hd-sand", label: "HD Sand" } },
  /** The most device pixels a CSS pixel the battle board draws at (0: the
   * screen's own); fewer pixels are cheaper to draw and are scaled up. */
  resolution: { kind: "choice", default: 0, choices: [[0, "Full"], [2, "2×"], [1.5, "1.5×"], [1, "1×"]], page: { id: "resolution", label: "Board resolution" } },
  /** The costliest effects, such as torchlight sheen on building and unit outlines. */
  ultraGraphics: { kind: "toggle", default: false, page: { id: "ultra-graphics", label: "Ultra graphics" } },
  /** The Defend palette lists items the player has none of (greyed); off, only those owned. */
  showEmpty: { kind: "toggle", default: false, page: { id: "show-empty", label: "Show items you have none of" } },
  /** Items dragged on the Defend board ride a few blocks above the pointer,
   * clear of the finger. Until the player sets it, on for touch screens and
   * off for a mouse (`touchFirst`). */
  dragRally: { kind: "toggle", default: true, page: { id: "drag-rally", label: "Drag from a troop building to place its rally flag" } },
  dragCrosshair: { kind: "toggle", default: true, page: { id: "drag-crosshair", label: "Drag from a tower to place its crosshairs" } },
  /** A picked building's controls stand in a square menu round it (the
   * older way) rather than in the side panel (`ui/building-panel.ts`). */
  ringMenu: { kind: "toggle", default: false, page: { id: "ring-menu", label: "Building controls around the building" } },
  /** How the building menu sizes as the board zooms: the camera frames the
   * picked building's range, the menu shrinks gently zoomed out, or it keeps
   * one size on screen (`MenuSizing` in `ui/building-menu.ts`). */
  menuSizing: { kind: "choice", default: "frame", choices: [["frame", "Camera frames the range"], ["grow", "Menu shrinks gently as you zoom out"], ["fixed", "Menu keeps one size"]], page: { id: "menu-sizing", label: "Building menu size" } },
  raiseDrag: { kind: "toggle", default: false, page: { id: "raise-drag", label: "Carry dragged items above the finger" } },
  /** While dragging on the Defend board (placing, aiming), a box above the
   * finger shows the board zoomed in round where the item would go. */
  magnifier: { kind: "toggle", default: false, page: { id: "magnifier", label: "Magnifying glass while placing" } },
  /** In battle, the rally flag takes a triple tap rather than a double, for
   * players who plant it by accident. */
  tripleTapFlag: { kind: "toggle", default: false, page: { id: "triple-tap-flag", label: "Triple tap to place the rally flag" } },
  /** Lines round the Defend board's tiles: strength in percent and colour. */
  tileGrid: { kind: "toggle", default: false, page: { id: "tile-grid", label: "Tile grid lines" } },
  gridOpacity: { kind: "range", default: 30, min: 0, max: 100, step: 5, page: { id: "grid-opacity", label: "Grid line opacity", aria: "Tile grid line opacity, percent" } },
  /** A steady gold outline round every building that can be selected, at
   * `highlightOpacity` percent, instead of the palette's shimmer; walls and
   * Realm pieces each may be left out. */
  highlightBuildings: { kind: "toggle", default: false, page: { id: "highlight-buildings", label: "Always highlight selectable buildings" } },
  highlightOpacity: { kind: "range", default: 50, min: 5, max: 100, step: 5, page: { id: "highlight-opacity", label: "Highlight opacity", aria: "Building highlight opacity, percent" } },
  highlightWalls: { kind: "toggle", default: true, page: { id: "highlight-walls", label: "Highlight placed walls" } },
  highlightRealm: { kind: "toggle", default: true, page: { id: "highlight-realm", label: "Highlight realm elements" } },
  gridColor: { kind: "choice", default: "gold", choices: [["white", "White"], ["brown", "Brown"], ["black", "Black"], ["gray", "Gray"], ["gold", "Gold"]], page: { id: "grid-color", label: "Grid line color" } },
  /** The synthesized knocks, chimes, horns and bells. */
  soundOff: { kind: "toggle", default: false, page: { id: "sound", label: "Sound", invert: true } },
  /** The world's background: rain, wind, thunder, birdsong, crickets. */
  ambienceOff: { kind: "toggle", default: false, page: { id: "ambience", label: "Ambient sound", invert: true } },
  /** Retained visual preference for procedural cloth, glazing and sampling.
   * The checkbox no longer enables any PNG sprite replacements. */
  pixelArt: { kind: "toggle", default: true, page: { id: "pixel-art", label: "Pixel Art" } },
  /** Use the selected legacy tab icons instead of the current navigation art. */
  legacyGraphics: { kind: "toggle", default: false, page: { id: "legacy-graphics", label: "Show legacy graphics" } },
  /** City walls with their brick south face hung below the stones (the
   * old slanted look); off, walls are drawn top-down only. */
  legacyWalls: { kind: "toggle", default: false, page: { id: "legacy-walls", label: "Legacy Walls" } },
  /** The castle, its walls and everything inside them seen at a slant from
   * the south, south faces showing (`setAngleView` in `city-layer.ts`);
   * off, straight down. Also the board's own checkbox. */
  /** Outlines without their diagonal corner pixels, edge to edge only:
   * buildings' rings, troops', other enemies' and the Blight's portal
   * contours (`outline-corners.ts`). Also the board's own checkboxes. */
  orthoBuildings: { kind: "toggle", default: false, page: { id: "ortho-buildings", label: "Orthogonal building outlines" } },
  orthoTroops: { kind: "toggle", default: false, page: { id: "ortho-troops", label: "Orthogonal infantry outlines" } },
  orthoEnemies: { kind: "toggle", default: false, page: { id: "ortho-enemies", label: "Orthogonal enemy outlines" } },
  orthoBlight: { kind: "toggle", default: false, page: { id: "ortho-blight", label: "Orthogonal Blight outlines" } },
  angleView: { kind: "toggle", default: false, page: { id: "angle-view", label: "Angle view" } },
  /** Every building that isn't a tower flat-roofed inside a low parapet,
   * its crest painted on the roof (`flat-roofs.ts`). Also the board's checkbox. */
  flatTops: { kind: "toggle", default: false, page: { id: "flat-tops", label: "Flat top buildings" } },
  /** Alembic, the game's own pixel font, for every word on the page; off, Cinzel. */
  pixelFont: { kind: "toggle", default: true, page: { id: "pixel-font", label: "Use Custom Font" } },
  /** Buttons and panels in pixel-art oak; off, the older noise-grained wood. */
  pixelWood: { kind: "toggle", default: true, page: { id: "pixel-wood", label: "Pixel-art wood" } },
  /** Master switch for developer controls, including the enemy tester. */
  developerMode: { kind: "toggle", default: false, page: { id: "developer-mode", label: "Developer mode" } },
  /** Dev: unlimited money. Every currency shows ∞, and every purchase
   * (Armory, Mine, Library, Smithy points, Knowledge) costs nothing. */
  devMode: { kind: "toggle", default: false, page: { id: "dev-mode", label: "Unlimited money" } },
  /** Dev: the palette holds at least one of every structure (granted when
   * turned on; turning it off takes nothing back). */
  devTowers: { kind: "toggle", default: false, page: { id: "dev-towers", label: "All towers unlocked" } },
  /** Dev: the enemy journal shows every species, discovered or not (the save's
   * discoveries are untouched, and show alone again once off). */
  devJournal: { kind: "toggle", default: false, page: { id: "dev-journal", label: "All journal entries unlocked" } },
  /** Dev: Smithy and Knowledge research completes when started, without workers. */
  instantResearch: { kind: "toggle", default: false, page: { id: "dev-instant", label: "Instantaneous research (Study only)" } },
  /** Dev: every rank of the Smithy's rows (or of one skill tree) counts as bought, while on
   * (the ranks actually bought are kept, and count again once off). */
  devSmithy: { kind: "toggle", default: false, page: { id: "dev-smithy", label: "Smithy" } },
  devCommand: { kind: "toggle", default: false, page: { id: "dev-command", label: "Command" } },
  devStewardship: { kind: "toggle", default: false, page: { id: "dev-stewardship", label: "Stewardship" } },
  devMine: { kind: "toggle", default: false, page: { id: "dev-mine", label: "Mine" } },
  devLibrary: { kind: "toggle", default: false, page: { id: "dev-library", label: "Library" } },
  /** Dev: the battle's frame timings overlay (FPS, and each pass's time). */
  devFrameTimes: { kind: "toggle", default: false, page: { id: "dev-frame-times", label: "Show frame timings" } },
  /** Dev: the battle's night lighting (darkness, torchlight, outline shine) left out, to measure what it costs. */
  devNoLighting: { kind: "toggle", default: false, page: { id: "dev-no-lighting", label: "Battle lighting off" } },
  language: { kind: "choice", default: "en", choices: LANGUAGE_CHOICES, page: { id: "language", label: "Language" } },
  /** Portrait: Siege and the Shop as tabs of their own (the buttons shrink to
   * fit seven); off, the Defend tab cycles to Siege and the Shop heads the
   * Settings page. Landscape always shows both tabs. */
  extraTabs: { kind: "toggle", default: false, page: { id: "extra-tabs", label: "Siege and Shop tabs" } },
  /** A red dot on the Shop (or Settings) tab while an ad is ready. */
  adNotify: { kind: "toggle", default: true, page: { id: "ad-notify", label: "Notify me when ad is ready" } },
  /** Which buildings wear their badges on the board (`badge-art.ts`): halls
   * always and towers only while the build menu is open, everything always,
   * halls but never towers, or none. */
  buildingBadges: { kind: "choice", default: "build", choices: [["build", "While building"], ["always", "Always"], ["never", "Never"]], page: { id: "building-badges", label: "Building icons" } },
} as const satisfies Record<string, Setting>;

export type SettingKey = keyof typeof SETTINGS;
export const DEV_OPTIONS = ["devMode", "devTowers", "devJournal", "instantResearch", "devSmithy", "devCommand", "devStewardship", "devMine", "devLibrary", "devFrameTimes", "devNoLighting"] as const satisfies readonly SettingKey[];
type ValueOf<S> = S extends { kind: "toggle" } ? boolean
  : S extends { choices: readonly (readonly [infer V, string])[] } ? V
  : number;
export type Settings = { -readonly [K in SettingKey]: ValueOf<(typeof SETTINGS)[K]> } & {
  approvedSounds: string[];
};

const KEYS = Object.keys(SETTINGS) as SettingKey[];

export function defaultSettings(): Settings {
  const out = Object.fromEntries(KEYS.map((k) => [k, SETTINGS[k].default])) as Omit<Settings, "approvedSounds">;
  return { ...out, raiseDrag: touchFirst(), approvedSounds: [] };
}

/** Whether the device's main pointer is a finger: a phone or tablet. */
function touchFirst(): boolean {
  return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
}

/** A saved value for `setting` if the save may hold it, otherwise undefined. */
export function settingValue(setting: Setting, v: unknown): boolean | string | number | undefined {
  switch (setting.kind) {
    case "toggle": return typeof v === "boolean" ? v : undefined;
    case "choice": return setting.choices.some(([c]) => c === v) ? v as string | number : undefined;
    case "range": {
      if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
      const clamped = Math.min(setting.max, Math.max(setting.min, v));
      return Math.min(setting.max, setting.min + Math.round((clamped - setting.min) / setting.step) * setting.step);
    }
  }
}

/** Settings from a save: each value it may hold, the rest defaulted. */
export function decodeSettings(raw: any): Settings {
  const s = raw ?? {}, settings = defaultSettings(), out = settings as Record<SettingKey, unknown>;
  for (const k of KEYS) out[k] = settingValue(SETTINGS[k], s[k]) ?? out[k];
  // The older toggle (tough enemies' bars) turned off keeps bars hidden.
  if (s.healthbars === undefined && s.showHealthbars === false) out.healthbars = "never";
  // Existing saves with enabled cheats keep them when acquiring the master switch.
  if (typeof s.developerMode !== "boolean") out.developerMode = DEV_OPTIONS.some(k => out[k] === true);
  if (!out.developerMode) for (const k of DEV_OPTIONS) out[k] = false;
  if (Array.isArray(s.approvedSounds)) {
    const approved = new Set<unknown>(s.approvedSounds);
    settings.approvedSounds = RECORDED_PATHS.filter((path) => approved.has(path));
  }
  return settings;
}
