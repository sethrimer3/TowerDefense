/** Recovery from lost canvases.
 *
 * Chrome on Android can throw away the GPU memory behind every accelerated
 * canvas while the app sits in the background (most often when the system
 * stops its GPU process). The canvases come back blank. The board, the
 * building bar and the other pages keep many layers and sprites painted once
 * and cached, so after a long absence the board returned black, with only the
 * parts that repaint every frame (or as the camera moves) coming back.
 *
 * Every cache cannot be told to repaint itself, so a loss reloads the page:
 * the save is stored whenever the page hides or unloads, so only a battle in
 * progress is lost, as it would be if the system had closed the tab.
 *
 * A loss is seen two ways: the `contextlost` event Chrome fires on each 2D
 * canvas (watched by wrapping `getContext`), and a large painted sentinel
 * canvas, read back each time the page shows again, in case no event fired. */
import { mayAutoReload } from "./boot-guard.ts";

const RELOAD_KEY = "towerdefense.canvasLossReload";
/** Big enough that Chrome keeps it on the GPU, like the game's cached layers. */
const SENTINEL_SIZE = 512;

type Doc = Pick<Document, "hidden" | "addEventListener" | "createElement">;

export interface CanvasLossWatch {
  /** Whether a loss was seen and is waiting for the page to show. */
  readonly lost: boolean;
  /** Reads the sentinel back now; reports a loss when it came back blank. */
  check(): void;
}

/** Calls `recover` once the page is visible after any 2D canvas lost its
 * contents. `install` wraps getContext so canvases made later are watched too. */
export function watchCanvasLoss(recover: () => void, doc: Doc = document, install = true): CanvasLossWatch {
  let lost = false;
  let recovering = false;
  const seen = new WeakSet<object>();
  const onLost = () => { lost = true; settle(); };
  const settle = () => {
    if (!lost || recovering || doc.hidden) return;
    recovering = true;
    console.warn("Canvas contents were lost; reloading");
    recover();
  };
  const watch = (canvas: EventTarget) => {
    if (seen.has(canvas)) return;
    seen.add(canvas);
    canvas.addEventListener("contextlost", onLost);
  };

  if (install) {
    for (const proto of [globalThis.HTMLCanvasElement?.prototype, globalThis.OffscreenCanvas?.prototype]) {
      if (!proto) continue;
      const original = proto.getContext as (this: EventTarget, id: string, options?: unknown) => unknown;
      (proto as { getContext: unknown }).getContext = function (this: EventTarget, id: string, options?: unknown) {
        const context = original.call(this, id, options);
        if (context && id === "2d") watch(this);
        return context;
      };
    }
  }

  let sentinel: CanvasRenderingContext2D | null = null;
  const paintSentinel = () => {
    const canvas = doc.createElement("canvas");
    canvas.width = canvas.height = SENTINEL_SIZE;
    sentinel = canvas.getContext("2d");
    if (!sentinel) return;
    sentinel.fillStyle = "#fff";
    sentinel.fillRect(0, 0, SENTINEL_SIZE, SENTINEL_SIZE);
  };
  const check = () => {
    if (doc.hidden || !sentinel) return;
    let blank = false;
    try { blank = sentinel.getImageData(SENTINEL_SIZE >> 1, SENTINEL_SIZE >> 1, 1, 1).data[3] === 0; } catch { /* no readback: rely on the event */ }
    if (blank) lost = true;
    // A read can move a canvas off the GPU, so the next check uses a fresh one.
    paintSentinel();
    settle();
  };
  paintSentinel();
  doc.addEventListener("visibilitychange", check);
  (globalThis as { addEventListener?: Window["addEventListener"] }).addEventListener?.("pageshow", check);

  return { get lost() { return lost; }, check };
}

/** Installs the watch for the game page: a loss reloads it, at most once a minute. */
export function reloadOnCanvasLoss(): void {
  if (typeof document === "undefined") return;
  watchCanvasLoss(() => {
    let storage: Storage | null = null;
    try { storage = sessionStorage; } catch { /* reload unguarded is worse than staying */ }
    if (mayAutoReload(storage, Date.now(), RELOAD_KEY)) location.reload();
  });
}
