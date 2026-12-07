import { test } from "node:test";
import assert from "node:assert/strict";
import { watchCanvasLoss } from "../src/ui/canvas-loss.ts";

/** A page whose canvases all read back blank once `wiped` is set, as after a GPU loss. */
function fakePage() {
  const listeners = new Map<string, () => void>();
  const page = {
    hidden: false,
    wiped: false,
    addEventListener: (type: string, fn: () => void) => void listeners.set(type, fn),
    createElement: () => {
      const made = page.wiped;
      return { width: 0, height: 0, getContext: () => ({
        fillStyle: "", fillRect() {},
        getImageData: () => ({ data: [0, 0, 0, page.wiped && !made ? 0 : 255] }),
      }) };
    },
    fire: (type: string) => listeners.get(type)?.(),
  };
  return page;
}

test("a blank sentinel after the page shows again recovers once", () => {
  const page = fakePage();
  let recovered = 0;
  const watch = watchCanvasLoss(() => recovered++, page as unknown as Document, false);
  page.fire("visibilitychange");
  assert.equal(recovered, 0, "an untouched sentinel is no loss");
  page.hidden = true;
  page.wiped = true;
  page.fire("visibilitychange");
  assert.equal(recovered, 0, "nothing is checked while hidden");
  page.hidden = false;
  page.fire("visibilitychange");
  assert.equal(watch.lost, true);
  assert.equal(recovered, 1);
  watch.check();
  assert.equal(recovered, 1, "recovery runs only once");
});
