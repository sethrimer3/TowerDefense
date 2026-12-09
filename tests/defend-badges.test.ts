import { test } from "node:test";
import assert from "node:assert/strict";
import { PALETTE_ITEMS, BASIC_BUILDINGS } from "../src/defend/catalog.ts";
import { BADGE_IDS, BADGE_PX, badgeId, badgePixels } from "../src/defend/badge-art.ts";
import { buildingPathsOf } from "../src/specializations.ts";

const SPELLS = new Set(["cityTile", "bomb", "banner", "necromancy", "meteor", "frostNova", "reinforcements"]);

test("every placeable building but city tiles has a badge, and each a different one", () => {
  const kinds = PALETTE_ITEMS.filter((k) => !SPELLS.has(k));
  for (const k of kinds) assert.ok(badgeId(k), `${k} has a badge`);
  const art = BADGE_IDS.map((id) => badgePixels(id).join());
  assert.equal(new Set(art).size, art.length, "no two badges alike");
  assert.ok(BASIC_BUILDINGS.length);
});

test("a building with several branches wears each branch's own badge", () => {
  for (const k of PALETTE_ITEMS) {
    const paths = SPELLS.has(k) ? [] : buildingPathsOf(k as never);
    if (paths.length < 2) continue;
    const ids = paths.map((p) => badgeId(k, p.id));
    assert.equal(new Set(ids).size, ids.length, `${k}'s branches differ`);
  }
});

test("each rank changes the badge, and badges sit centred on any lot", () => {
  assert.equal(BADGE_PX % 4, 0, "even in art pixels, so centred on lots of whole cells");
  for (const id of BADGE_IDS) {
    const ranks = [0, 1, 2, 3].map((r) => badgePixels(id, r).join());
    assert.equal(new Set(ranks).size, 4, `${id}'s ranks differ`);
  }
});
