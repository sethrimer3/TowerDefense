import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { blendLoop, RECORDED_PATHS, recordingUrl } from "../src/sound-files.ts";
import { reviewPlaybackRate } from "../src/sound-review.ts";

const ROOT = fileURLToPath(new URL("../public/assets/sounds/", import.meta.url));

test("every listed sound has its file, and every file is listed", () => {
  const listed = new Set(RECORDED_PATHS.map((p) => `${p}.ogg`));
  assert.equal(listed.size, RECORDED_PATHS.length, "each recording appears once");
  for (const path of RECORDED_PATHS) assert.ok(recordingUrl(path).endsWith(`/assets/sounds/${path}.ogg`));
  for (const path of listed) assert.ok(existsSync(join(ROOT, path)), `missing ${path}`);
  const files = readdirSync(ROOT, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && /\.(?:mp3|ogg|wav)$/i.test(d.name))
    .map((d) => relative(ROOT, join(d.parentPath, d.name)).split(sep).join("/"));
  for (const f of files) assert.ok(listed.has(f), `unused ${f}`);
});

test("review samples can be pitched down and up around their original rate", () => {
  assert.equal(reviewPlaybackRate(0), 0.94);
  assert.equal(reviewPlaybackRate(0.5), 1);
  assert.equal(reviewPlaybackRate(1), 1.06);
});

test("a cross-faded loop runs from its end into its start without a jump", () => {
  // A wave whose pitch drifts, so its end doesn't line up with its start.
  const n = 5000, f = 400, src = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) src[i] = Math.sin((phase += 0.05 + i * 1e-6));
  const len = n - f, dst = src.slice(0, len);
  blendLoop(dst, src, len, f);
  const step = (a: number, b: number) => Math.abs(a - b);
  let worst = 0;
  for (let i = 1; i < len; i++) worst = Math.max(worst, step(dst[i], dst[i - 1]));
  // The wrap from the last sample to the first is no bigger than any other step.
  assert.ok(step(dst[0], dst[len - 1]) <= worst + 1e-3, `seam ${step(dst[0], dst[len - 1])} vs ${worst}`);
  // Past the fade, the loop is the recording untouched.
  assert.equal(dst[f + 10], src[f + 10]);
  // Without the blend the cut would jump.
  assert.ok(step(src[0], src[len - 1]) > worst * 2);
});
