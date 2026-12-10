import "./style.css";
import "./theme.css";
import "./loading.css";
import { LoadingScreen } from "./ui/loading-screen.ts";
import { within, mayAutoReload, bootErrorCode } from "./ui/boot-guard.ts";
import { COMMIT } from "./build-id.ts";
import { watchLandscape } from "./ui/landscape.ts";
import { reloadOnCanvasLoss } from "./ui/canvas-loss.ts";

// The layout follows the window's shape before anything else lays out.
watchLandscape();
// Watch canvases from the first one made, so a background GPU loss rebuilds the board.
reloadOnCanvasLoss();

// Read only the two visual preferences needed before the save module loads.
try {
  const settings = JSON.parse(localStorage.getItem("towerdefense.v1") ?? "null")?.settings;
  document.documentElement.classList.toggle("reduce-motion", settings?.reduceMotion === true);
  document.documentElement.classList.toggle("pixel-font", settings?.pixelFont !== false);
  document.documentElement.classList.toggle("classic-wood", settings?.pixelWood === false);
} catch { /* Loading the game handles unavailable storage and malformed saves. */ }

/** Fonts are cosmetic: start with fallbacks rather than wait on a stalled font request. */
const FONT_WAIT_MS = 3000;
/** A start this slow offers Try again while it keeps waiting. */
const SLOW_MS = 10_000;
/** A download of the game this slow is stalled: reload once by itself, then
 * leave it to the button. Only the download counts: once the game's code has
 * arrived, a slow phone starting a large realm is still working, not stalled. */
const STALL_MS = 25_000;

function session(): Storage | null {
  try { return sessionStorage; } catch { return null; }
}

async function boot() {
  // Keep the cached loading artwork local so it can be released after startup.
  const loading = new LoadingScreen(document.querySelector<HTMLElement>("#loading-screen")!,
    () => document.documentElement.classList.contains("reduce-motion") || matchMedia("(prefers-reduced-motion: reduce)").matches);
  let started = false;
  let phase: "download" | "start" = "download";
  /** The last uncaught error while the loading screen is up, for its error code. */
  let lastError: unknown = null;
  const onError = (event: ErrorEvent) => { lastError = event.error ?? event.message; };
  const onRejection = (event: PromiseRejectionEvent) => { lastError = event.reason; };
  addEventListener("error", onError);
  addEventListener("unhandledrejection", onRejection);
  const stop = () => {
    started = true;
    clearTimeout(slow);
    clearTimeout(stall);
    removeEventListener("error", onError);
    removeEventListener("unhandledrejection", onRejection);
  };
  const slow = setTimeout(() => { if (!started) loading.slow(); }, SLOW_MS);
  const stall = setTimeout(() => {
    if (started || phase !== "download") return;
    console.warn("Game startup stalled");
    if (mayAutoReload(session(), Date.now())) location.reload();
    else loading.fail(bootErrorCode("stall", lastError, COMMIT));
  }, STALL_MS);
  try {
    // Give the wall a painted frame before evaluating the game's larger modules.
    // A hidden tab runs no animation frames, so a timer stands in for them.
    await within(new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))), 200, undefined);
    const game = await import("./main.ts");
    phase = "start";
    await game.warmUp();
    await within(document.fonts.ready.then(() => undefined, () => undefined), FONT_WAIT_MS, undefined);
    await loading.complete();
    stop();
    game.startGame();
  } catch (error) {
    console.error("Game startup failed", error);
    if (started) return;
    stop();
    // A failed module fetch (often a stale page after a new deploy) usually clears on reload.
    if (mayAutoReload(session(), Date.now())) location.reload();
    else loading.fail(bootErrorCode(phase, error, COMMIT));
  }
}

void boot();
