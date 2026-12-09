import type { TimeOfDay } from "../daylight.ts";
import { HOUR_MS } from "../away.ts";
import { UNLOCK_WAVES, unlockWaves, waveReach } from "../defend/progress.ts";
import { DEV_OPTIONS, SETTINGS, type GridColor, type SettingKey } from "../settings.ts";
import type { AppContext } from "./app.ts";
import { el } from "./dom.ts";
import { LANGUAGES, isLanguage, t } from "../i18n/index.ts";
import { bindShop, shopHtml } from "./shop.ts";
import { clearSnapshot } from "../defend/battle-snapshot.ts";
import { bindSoundReview, soundReviewHtml, stopSoundPreview } from "./sound-review.ts";

/** The settings on the page, in order; each control comes from its row in SETTINGS. */
/** Gameplay settings, under their own heading first. */
const GAMEPLAY = ["showEmpty", "ringMenu", "extraTabs"] as const satisfies readonly SettingKey[];
const CONTROLS = ["dragRally", "dragCrosshair", "raiseDrag", "magnifier", "tripleTapFlag"] as const satisfies readonly SettingKey[];
const PAGE = ["pixelArt", "legacyGraphics", "legacyWalls", "dayNightCycle", "fasterSunCatchup", "reduceMotion", "effectsOff", "simpleEnemies", "simpleTroops", "mergedOutlines", "sceneryOutlines", "stillAir", "pixelPortals", "orthoBuildings", "orthoTroops", "orthoEnemies", "orthoBlight", "angleView", "flatTops", "crispZoom", "hdSand", "ultraGraphics", "highlightBuildings", "tileGrid", "soundOff", "ambienceOff", "pixelFont", "pixelWood"] as const satisfies readonly SettingKey[];
/** The dev options, under ALL ON. */
const DEV = ["devMode", "devTowers", "devJournal", "instantResearch", "devFrameTimes", "devNoLighting"] as const satisfies readonly SettingKey[];
/** All research unlocked: the Smithy's rows and each skill tree. */
const RESEARCH = ["devSmithy", "devCommand", "devStewardship", "devMine", "devLibrary"] as const satisfies readonly SettingKey[];
const ALL_DEV = DEV_OPTIONS;
/** Shown under Always highlight selectable buildings while it is on. */
const HIGHLIGHT = ["highlightWalls", "highlightRealm"] as const satisfies readonly SettingKey[];
type PageKey = (typeof CONTROLS)[number] | (typeof HIGHLIGHT)[number] | (typeof GAMEPLAY)[number] | (typeof PAGE)[number] | (typeof ALL_DEV)[number] | "developerMode";

/** One toggle's checkbox, showing its current value. */
function checkbox(key: PageKey, ctx: AppContext): string {
  const row = SETTINGS[key], value = ctx.save().settings[key];
  const checked = "invert" in row.page ? !value : value;
  const disabled = key === "fasterSunCatchup" && !ctx.save().settings.dayNightCycle;
  return `<input type="checkbox" id="${row.page.id}" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}>`;
}
/** One toggle, labelled. */
const control = (key: PageKey, ctx: AppContext) => `<label class="setting">${t(`setting.${key}`)}${checkbox(key, ctx)}</label>`;

/** The tile grid's opacity and colour, shown only while the grid is on. */
function gridControls(ctx: AppContext): string {
  const row = SETTINGS.gridOpacity, color = SETTINGS.gridColor, settings = ctx.save().settings;
  const hidden = settings.tileGrid ? "" : "hidden";
  return `<label class="setting setting-range setting-grid" id="grid-opacity-row" ${hidden}>${t("setting.gridOpacity")}` +
    `<span class="range-control"><input type="range" id="${row.page.id}" min="${row.min}" max="${row.max}" step="${row.step}" value="${settings.gridOpacity}" aria-label="${t("settings.opacityAria")}">` +
    `<output id="grid-opacity-value">${settings.gridOpacity}%</output></span></label>` +
    `<label class="setting setting-grid" id="grid-color-row" ${hidden}>${t("setting.gridColor")}<select id="${color.page.id}">` +
    color.choices.map(([value]) => `<option value="${value}" ${settings.gridColor === value ? "selected" : ""}>${t(`settings.gridColor.${value}`)}</option>`).join("") + `</select></label>`;
}

/** The highlight's opacity and which pieces it covers, shown only while it is on. */
function highlightControls(ctx: AppContext): string {
  const row = SETTINGS.highlightOpacity, settings = ctx.save().settings;
  const hidden = settings.highlightBuildings ? "" : "hidden";
  return `<label class="setting setting-range setting-grid setting-highlight" id="highlight-opacity-row" ${hidden}>${t("setting.highlightOpacity")}` +
    `<span class="range-control"><input type="range" id="${row.page.id}" min="${row.min}" max="${row.max}" step="${row.step}" value="${settings.highlightOpacity}" aria-label="${t("settings.highlightAria")}">` +
    `<output id="highlight-opacity-value">${settings.highlightOpacity}%</output></span></label>` +
    HIGHLIGHT.map((key) => `<label class="setting setting-grid setting-highlight" ${hidden}>${t(`setting.${key}`)}${checkbox(key, ctx)}</label>`).join("");
}

/** The board's resolution cap, a choice of how many device pixels a CSS pixel. */
function resolutionControls(ctx: AppContext) {
  const row = SETTINGS.resolution, value = ctx.save().settings.resolution;
  return `<label class="setting setting-grid" id="resolution-row">${t("setting.resolution")}<select id="${row.page.id}">` +
    row.choices.map(([v]) => `<option value="${v}" ${value === v ? "selected" : ""}>${t(`settings.resolution.${v}`)}</option>`).join("") + `</select></label>`;
}

/** When units and buildings show their health bars. */
function healthbarControls(ctx: AppContext) {
  const row = SETTINGS.healthbars, value = ctx.save().settings.healthbars;
  return `<label class="setting setting-grid" id="healthbars-row">${t("setting.healthbars")}<select id="${row.page.id}">` +
    row.choices.map(([v]) => `<option value="${v}" ${value === v ? "selected" : ""}>${t(`settings.healthbars.${v}`)}</option>`).join("") + `</select></label>`;
}

/** Which buildings wear their badges on the board. */
function badgeControls(ctx: AppContext) {
  const row = SETTINGS.buildingBadges, value = ctx.save().settings.buildingBadges;
  return `<label class="setting setting-grid" id="building-badges-row">${t("setting.buildingBadges")}<select id="${row.page.id}">` +
    row.choices.map(([v]) => `<option value="${v}" ${value === v ? "selected" : ""}>${t(`settings.buildingBadges.${v}`)}</option>`).join("") + `</select></label>`;
}

/** How the building menu sizes as the board zooms. */
function menuSizingControls(ctx: AppContext) {
  const row = SETTINGS.menuSizing, value = ctx.save().settings.menuSizing;
  return `<label class="setting setting-grid" id="menu-sizing-row">${t("setting.menuSizing")}<select id="${row.page.id}">` +
    row.choices.map(([v]) => `<option value="${v}" ${value === v ? "selected" : ""}>${t(`settings.menuSizing.${v}`)}</option>`).join("") + `</select></label>`;
}

/** Disabling the cycle uses the selected, persistent time of day. */
function daylightControls(ctx: AppContext) {
  const settings = ctx.save().settings;
  return `<label class="setting setting-grid" id="time-of-day-row">${t("setting.timeOfDay")}<select id="time-of-day" ${settings.dayNightCycle ? "disabled" : ""}>` +
    SETTINGS.timeOfDay.choices.map(([value]) => `<option value="${value}" ${settings.timeOfDay === value ? "selected" : ""}>${t(`settings.time.${value}`)}</option>`).join("") + `</select></label>`;
}

/** Sections folded shut this session, by key; the page redraws with them still shut. */
const folded = new Set<string>();

/** A major section under a heading that folds it away: a brass-ruled toggle over a
    body whose height animates (a grid row easing between 0fr and 1fr). */
function section(key: string, title: string, body: string): string {
  const open = !folded.has(key);
  return `<section class="settings-section${open ? "" : " folded"}" data-section="${key}">` +
    `<h3 class="settings-group"><button class="settings-toggle" aria-expanded="${open}" aria-controls="settings-${key}">` +
    `<span>${title}</span><span class="settings-chevron" aria-hidden="true"></span></button></h3>` +
    `<div class="settings-body" id="settings-${key}" ${open ? "" : "inert"}><div class="settings-inner">${body}</div></div></section>`;
}

/** Folds a section open or shut, remembering it for redraws. */
function bindSections() {
  for (const button of Array.from(document.querySelectorAll("#settings .settings-toggle")) as HTMLButtonElement[]) {
    button.onclick = () => {
      const box = button.closest(".settings-section") as HTMLElement, key = box.dataset.section!;
      const open = box.classList.toggle("folded") === false;
      if (open) folded.delete(key); else folded.add(key);
      button.setAttribute("aria-expanded", String(open));
      (box.querySelector(".settings-body") as HTMLElement).inert = !open;
      // The scroll arrows recheck how far the page now runs.
      el("settings").dispatchEvent(new Event("scroll"));
    };
  }
}

/** The Settings page: display and dev options, and erasing progress. */
export function renderSettingsPage(ctx: AppContext) {
  stopSoundPreview();
  const reviewOpen = (document.getElementById("sound-review") as HTMLDetailsElement | null)?.open ?? false;
  const settings = ctx.save().settings, allOn = ALL_DEV.every((k) => settings[k]);
  el("settings").innerHTML =
    `<div class="page-title"><small>${t("settings.tagline")}</small><h2>${t("nav.settings")}</h2></div>` +
    (ctx.shopInSettings() ? shopHtml(ctx.save(), ctx.clock()) : "") +
    `<div class="setting language-setting"><span>${t("settings.language")}</span><button id="language" class="language-current" aria-haspopup="dialog" aria-label="${t("settings.chooseLanguage")}">${LANGUAGES.find(l => l.code === settings.language)!.name} ▾</button></div>` +
    section("gameplay", t("settings.gameplay"), healthbarControls(ctx) + badgeControls(ctx) + GAMEPLAY.map((key) => control(key, ctx)).join("")) +
    section("controls", t("settings.controls"), menuSizingControls(ctx) + CONTROLS.map((key) => control(key,ctx)).join("")) +
    section("display", t("settings.display"),
      PAGE.map((key) => control(key, ctx) + (key === "tileGrid" ? gridControls(ctx) : key === "highlightBuildings" ? highlightControls(ctx) : key === "dayNightCycle" ? daylightControls(ctx) : key === "crispZoom" ? resolutionControls(ctx) : "")).join("") +
      control("developerMode", ctx)) +
    soundReviewHtml(settings.approvedSounds) +
    (settings.developerMode ? section("dev", t("settings.dev"),
      `<label class="setting setting-all">${t("settings.allOn")}<input type="checkbox" id="dev-all" ${allOn ? "checked" : ""}></label>` +
      DEV.map((key) => control(key, ctx)).join("") +
      `<div class="setting setting-research"><span>${t("settings.allResearch")}</span><span class="research-checks">${RESEARCH.map((key) => `<label>${t(`setting.${key}`)}${checkbox(key, ctx)}</label>`).join("")}</span></div>` +
      `<button class="wide" id="dev-idle">${t("settings.idleHour")}</button>` +
      `<button class="wide" id="dev-idle-day">${t("settings.idleDay")}</button>` +
      `<button class="wide" id="dev-waves">${t("settings.unlockWaves", {count: UNLOCK_WAVES})}</button>` +
      `<p class="hint" id="dev-waves-reach">${t("settings.waveHint", {wave: waveReach(ctx.save().defend)})}</p>` +
      `<button class="wide" id="dev-codex">${t("settings.spriteCodex")}</button>`) : "") +
    `<button class="wide" id="choose-game">${t("settings.chooseGame")}</button>` +
    `<button class="wide" id="replay-tutorial">${t("settings.replayTutorial")}</button>` +
    `<button class="wide danger" id="erase">${t("settings.erase")}</button>`;
  bindSections();
  const review = el("sound-review") as HTMLDetailsElement;
  review.open = reviewOpen;
  bindSoundReview(review, ctx);
  bindShop(el("settings"), ctx.shop);
  el("language").onclick = () => languageMenu(ctx);
  el("choose-game").onclick = () => ctx.chooseGame();
  el("developer-mode").onchange = (event) => {
    settings.developerMode = (event.target as HTMLInputElement).checked;
    if (!settings.developerMode) for (const key of ALL_DEV) settings[key] = false;
    ctx.devChanged();
    renderSettingsPage(ctx);
  };
  for (const key of [...GAMEPLAY, ...CONTROLS, ...PAGE, ...HIGHLIGHT, ...(settings.developerMode ? ALL_DEV : [])]) {
    const row = SETTINGS[key], input = el(row.page.id) as HTMLInputElement;
    input.onchange = () => {
      settings[key] = "invert" in row.page ? !input.checked : input.checked;
      if ((ALL_DEV as readonly SettingKey[]).includes(key)) ctx.devChanged();
      else ctx.update();
      if (key === "dayNightCycle") {
        (el("time-of-day") as HTMLSelectElement).disabled = input.checked;
        (el("faster-sun-catchup") as HTMLInputElement).disabled = !input.checked;
      }
      if (key === "highlightBuildings")
        for (const row of Array.from(document.querySelectorAll<HTMLElement>(".setting-highlight"))) row.hidden = !input.checked;
      if (key === "tileGrid") {
        el("grid-opacity-row").hidden = !input.checked;
        el("grid-color-row").hidden = !input.checked;
      }
      const all = document.getElementById("dev-all") as HTMLInputElement | null;
      if (all) all.checked = ALL_DEV.every((k) => settings[k]);
    };
  }
  (el("time-of-day") as HTMLSelectElement).onchange = event => {
    settings.timeOfDay = (event.target as HTMLSelectElement).value as TimeOfDay;
    ctx.update();
  };
  const opacity = el(SETTINGS.gridOpacity.page.id) as HTMLInputElement;
  opacity.oninput = () => {
    settings.gridOpacity = Number(opacity.value);
    el("grid-opacity-value").textContent = `${opacity.value}%`;
  };
  opacity.onchange = () => ctx.update();
  const highlight = el(SETTINGS.highlightOpacity.page.id) as HTMLInputElement;
  highlight.oninput = () => {
    settings.highlightOpacity = Number(highlight.value);
    el("highlight-opacity-value").textContent = `${highlight.value}%`;
    ctx.update();
  };
  const color = el(SETTINGS.gridColor.page.id) as HTMLSelectElement;
  color.onchange = () => {
    settings.gridColor = color.value as GridColor;
    ctx.update();
  };
  const resolution = el(SETTINGS.resolution.page.id) as HTMLSelectElement;
  resolution.onchange = () => {
    settings.resolution = Number(resolution.value) as typeof settings.resolution;
    ctx.update();
  };
  const sizing = el(SETTINGS.menuSizing.page.id) as HTMLSelectElement;
  sizing.onchange = () => {
    settings.menuSizing = sizing.value as typeof settings.menuSizing;
    ctx.update();
  };
  const bars = el(SETTINGS.healthbars.page.id) as HTMLSelectElement;
  bars.onchange = () => {
    settings.healthbars = bars.value as typeof settings.healthbars;
    ctx.update();
  };
  const badges = el(SETTINGS.buildingBadges.page.id) as HTMLSelectElement;
  badges.onchange = () => {
    settings.buildingBadges = badges.value as typeof settings.buildingBadges;
    ctx.update();
  };
  el("replay-tutorial").onclick = () => ctx.replayTutorial();
  el("erase").onclick = () => confirmErase(ctx);
  if (!settings.developerMode) return;
  const all = el("dev-all") as HTMLInputElement;
  all.onchange = () => {
    for (const key of ALL_DEV) {
      settings[key] = all.checked;
      (el(SETTINGS[key].page.id) as HTMLInputElement).checked = all.checked;
    }
    ctx.devChanged();
  };
  el("dev-idle").onclick = () => ctx.addIdle(HOUR_MS);
  el("dev-idle-day").onclick = () => ctx.addIdle(24 * HOUR_MS);
  el("dev-codex").onclick = () => void import("./sprite-codex.ts").then((m) => m.openSpriteCodex());
  el("dev-waves").onclick = () => {
    const defend = ctx.save().defend;
    unlockWaves(defend);
    el("dev-waves-reach").textContent = t("settings.waveHint", {wave: waveReach(defend)});
    ctx.update();
  };
}

function languageMenu(ctx: AppContext) {
  const {modal} = ctx;
  if (modal.open) return;
  modal.classList.add("language-dialog");
  modal.setAttribute("aria-labelledby", "language-title");
  modal.innerHTML = `<small>${t("nav.settings")}</small><h2 id="language-title">${t("settings.chooseLanguage")}</h2>
    <div class="language-grid" role="group" aria-label="${t("settings.language")}">${LANGUAGES.map(l => `<button class="language-option" data-language="${l.code}" lang="${l.code}" aria-pressed="${l.code === ctx.save().settings.language}">${l.name}</button>`).join("")}</div>
    <div class="dialog-actions"><button data-language-close>${t("common.close")}</button></div>`;
  modal.querySelectorAll<HTMLButtonElement>("[data-language]").forEach(button => button.onclick = () => {
    const language = button.dataset.language;
    if (!isLanguage(language)) return;
    modal.close();
    ctx.changeLanguage(language);
  });
  modal.querySelector<HTMLButtonElement>("[data-language-close]")!.onclick = () => modal.close();
  modal.addEventListener("close", () => {
    modal.classList.remove("language-dialog");
    modal.removeAttribute("aria-labelledby"); modal.removeAttribute("aria-describedby");
    document.getElementById("language")?.focus({preventScroll: true});
  }, {once: true});
  modal.showModal();
  modal.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({preventScroll: true});
}

function confirmErase(ctx: AppContext) {
  const { modal } = ctx;
  modal.innerHTML = `<small>${t("nav.settings")}</small><h2>${t("settings.eraseTitle")}</h2><p>${t("settings.eraseWarning")}</p>
    <div class="dialog-actions"><button id="cancel">${t("settings.keepEverything")}</button><button id="confirm" class="danger">${t("settings.eraseEverything")}</button></div>`;
  modal.showModal();
  el("cancel").onclick = () => modal.close();
  el("confirm").onclick = () => {
    modal.close();
    void clearSnapshot();
    ctx.eraseAll();
    ctx.navigate("defend");
  };
}
