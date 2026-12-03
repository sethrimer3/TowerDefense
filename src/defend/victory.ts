/** The victory card: shown over the board when a new best wave is cleared,
 * after its settlers and reward package are already granted and saved
 * (`payWave`). It names the wave, the population it brought and every
 * reward with its pixel icon. The battle holds while it shows; a tap, a key
 * or its button puts it away (once only, however often it is pressed), and
 * the settlers' carriage and the city's celebration begin then. Nothing on
 * it changes the game. */
import { ITEM_NAMES } from "./catalog.ts";
import { paintIcon, type IconItem } from "./structure-art.ts";
import { iconCanvas, installCurrencyArt } from "../ui/currency-icons.ts";
import { sparksOver } from "../ui/flourish.ts";
import type { RewardLine } from "./wave-rewards.ts";

export type VictoryPay = { wave: number; population: number; rewards: RewardLine[] };

const METAL_NAMES = { copper: "Copper", silver: "Silver", gold: "Gold" } as const;

/** One reward's name, for its label. */
export function rewardName(r: RewardLine): string {
  if (r.kind === "item") return ITEM_NAMES[r.item];
  if (r.kind === "metal") return METAL_NAMES[r.metal];
  return r.kind === "knowledge" ? "Knowledge" : "Bombs";
}

/** The card's markup (icons painted after it is placed). */
export function victoryHTML(pay: VictoryPay): string {
  const rewards = pay.rewards.map((r, i) => {
    const icon = r.kind === "metal" ? iconCanvas(r.metal) : r.kind === "knowledge" ? iconCanvas("knowledge")
      : `<canvas class="victory-icon" width="48" height="48" data-icon="${r.kind === "item" ? r.item : "bomb"}" aria-hidden="true"></canvas>`;
    return `<li style="--i:${i + 1}">${icon}<b>+${r.count}</b><span>${rewardName(r)}</span></li>`;
  }).join("");
  return `<div class="victory-card" role="dialog" aria-modal="true" aria-label="Wave ${pay.wave} cleared">
    <i class="victory-rays" aria-hidden="true"></i>
    <h2><small>Wave</small> ${pay.wave}</h2>
    <p class="victory-pop" style="--i:0">${iconCanvas("population")}<b>+${pay.population}</b><span>Population</span></p>
    ${rewards ? `<ul class="victory-rewards">${rewards}</ul>` : ""}
    <button class="defend-go victory-next" type="button">Next wave ▶</button>
  </div>`;
}

export class VictoryCard {
  readonly el: HTMLElement;
  private closed = false;
  private readonly onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " " || e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      this.close();
    }
  };

  /** Shows the card in `host`; `done` runs once when it is put away. */
  constructor(host: HTMLElement, pay: VictoryPay, private done: () => void, reduceMotion = false) {
    this.el = document.createElement("div");
    this.el.className = `defend-victory${reduceMotion ? " still" : ""}`;
    this.el.innerHTML = victoryHTML(pay);
    installCurrencyArt(this.el);
    this.el.querySelectorAll<HTMLCanvasElement>("canvas[data-icon]").forEach((c) => paintIcon(c, c.dataset.icon as IconItem));
    // Any press on it puts it away; the board under it never sees the press.
    this.el.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.el.addEventListener("click", (e) => { e.stopPropagation(); this.close(); });
    host.append(this.el);
    window.addEventListener("keydown", this.onKey, true);
    this.el.querySelector<HTMLButtonElement>(".victory-next")?.focus({ preventScroll: true });
    if (!reduceMotion) requestAnimationFrame(() => sparksOver(this.el.querySelector(".victory-card h2"), "gold"));
  }

  get open() { return !this.closed; }

  /** Puts the card away (again does nothing). */
  close() {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener("keydown", this.onKey, true);
    this.el.remove();
    this.done();
  }
}
