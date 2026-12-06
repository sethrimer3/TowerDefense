import {t} from "../i18n/index.ts";
/**
 * The starting wave picker: a parchment list of every wave a defense may
 * start on, each with its difficulty (the wave's enemy budget) and a bar
 * for how it compares with the furthest wave in reach.
 */
import { startingWave, waveReach, type DefendSave } from "./progress.ts";
import { waveDifficulty } from "./waves.ts";
import { isBossWave } from "./weather.ts";
import { areaForWave, areaStyle, WAVES_PER_AREA } from "./areas.ts";

/** A difficulty in a few characters: 950, 12.4k, 1.2M. */
export function difficultyLabel(n: number): string {
  if (n < 10_000) return n.toLocaleString("en-US");
  const units: [string, number][] = [["k", 1e3], ["M", 1e6], ["B", 1e9], ["T", 1e12]];
  let [unit, size] = units[0];
  for (const u of units) if (n >= u[1]) [unit, size] = u;
  const v = n / size;
  return `${v >= 100 ? Math.floor(v) : Math.floor(v * 10) / 10}${unit}`;
}

/** A zone's number as the old scribes wrote it: 1 → I, 14 → XIV. */
export function romanNumeral(n: number): string {
  const marks: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let out = "";
  for (const [v, m] of marks) while (n >= v) { out += m; n -= v; }
  return out;
}

/** Seals a row: at most six, the rows as even as they go (10 → 5 and 5). */
const zoneColumns = (n: number) => Math.ceil(n / Math.ceil(n / 6));

/** The dialog's markup: the waves in reach, the chosen one pressed. */
export function wavePickerHTML(save: DefendSave, developerMode = false, testerSelected = false): string {
  const reach = waveReach(save), chosen = startingWave(save);
  const top = Math.log(waveDifficulty(reach) + 1);
  const rows: string[] = [], zones: string[] = [];
  for (let wave = 1; wave <= reach; wave++) {
    const area = areaForWave(wave);
    if ((wave - 1) % WAVES_PER_AREA === 0) {
      const zone = (wave - 1) / WAVES_PER_AREA;
      zones.push(`<button class="wave-zone" style="${areaStyle(area)};--wall-at:${-(zone * 46) % 128}px" data-zone-jump="${zone}" title="${area.name}" aria-label="${area.name}">${romanNumeral(zone + 1)}</button>`);
      rows.push(`<h3 class="wave-area" data-zone="${zone}" style="${areaStyle(area)}">${area.name}<small>Waves ${wave}–${wave + WAVES_PER_AREA - 1}</small></h3>`);
    }
    const difficulty = waveDifficulty(wave), boss = isBossWave(wave);
    const share = top > 0 ? Math.max(4, Math.round((Math.log(difficulty + 1) / top) * 100)) : 100;
    rows.push(`<button class="wave-row${boss ? " boss" : ""}" style="${areaStyle(area)};--wall-at:${-((wave - 1) * 46) % 128}px" title="${area.name}" data-wave="${wave}" aria-pressed="${!testerSelected && wave === chosen}">` +
      `<span class="wave-name">${t("control.wave")} <b>${wave}</b>${boss ? `<em>Boss</em>` : ""}</span>` +
      `<span class="wave-bar" aria-hidden="true"><i style="width:${share}%"></i></span>` +
      `<span class="wave-difficulty" title="Difficulty ${difficulty.toLocaleString("en-US")}"><small>Difficulty</small>${difficultyLabel(difficulty)}</span></button>`);
  }
  return `<small>THE WATCH AWAITS ITS ORDERS</small><h2 id="defend-wave-title">${t("control.startingWave")}</h2>
    ${zones.length > 1 ? `<nav class="wave-zones" style="--zone-cols:${zoneColumns(zones.length)}">${zones.join("")}</nav>` : ""}
    <div class="wave-list">${developerMode ? `<button class="wave-row" data-unit-tester aria-pressed="${testerSelected}"><span class="wave-name">Unit tester</span><span>Summon enemies manually</span></button>` : ""}${rows.join("")}</div>
    <div class="dialog-actions"><button data-wave-close>${t("common.close")}</button></div>`;
}
