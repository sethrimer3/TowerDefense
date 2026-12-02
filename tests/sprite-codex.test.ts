import { test } from "node:test";
import assert from "node:assert/strict";
import { artPieces } from "../src/defend/art-export.ts";
import { CODEX_GROUPS, alphabetical, byGroup, codexFamilies, familyKey, familyLabel, interfaceSprites } from "../src/ui/sprite-codex-data.ts";

// The dev Sprite Codex lists every exported sprite and interface icon once,
// gathered into families that differ only in numbers and states.

test("family keys fold numbers, sizes, colours and states, never the folder", () => {
  assert.equal(familyKey("effects/explosion-12-3-4"), "effects/explosion-#-#-#");
  assert.equal(familyKey("structures/barracks-4x6-rubble"), "structures/barracks-#x#-rubble");
  assert.equal(familyKey("effects/puff-6-f6c75a"), "effects/puff-#-#");
  assert.equal(familyKey("units/hero-whirlwind-true-false-false-east"), "units/hero-whirlwind-#-#-#-#");
  assert.equal(familyLabel("units/cape-sword-base-#-#-plain"), "Cape sword base plain");
  assert.equal(familyLabel("structures/archerBarracks-#x#-rubble"), "Archer barracks rubble");
  assert.equal(familyLabel("enemies/aegis-body"), "Aegis");
});

test("every sprite appears in exactly one family, each a known group", () => {
  const families = codexFamilies();
  const names = families.flatMap((f) => f.sprites.map((s) => s.name));
  assert.equal(names.length, artPieces().length + interfaceSprites().length);
  assert.equal(new Set(names).size, names.length);
  assert.equal(new Set(families.map((f) => f.key)).size, families.length);
  for (const f of families) {
    assert.ok(CODEX_GROUPS.includes(f.group), f.key);
    assert.ok(f.label.length > 0, f.key);
  }
  assert.equal(byGroup(families).reduce((n, g) => n + g.families.length, 0), families.length);
  const sorted = alphabetical(families).map((f) => f.label);
  assert.deepEqual(sorted, [...sorted].sort((a, b) => a.localeCompare(b, "en")));
});

test("interface icons give w × h opaque-or-clear pixels", () => {
  for (const s of interfaceSprites()) {
    const px = s.pixels();
    assert.equal(px.length, s.w * s.h, s.name);
    assert.ok(px.some((v) => v >>> 24 === 0xff), `${s.name} is empty`);
    assert.ok(px.every((v) => v === 0 || v >>> 24 === 0xff), `${s.name} has part-clear pixels`);
  }
});
