import type { Save } from "../save.ts";
import { SKILLS, type SkillId } from "../skill-trees.ts";
import { COFFEE_STEP, NIGHT_SHIFT, NIGHT_SHIFT_MAX, SEAL_BASE, SEAL_STEP, SEAL_LEVEL, SMITHS_PER_LEVEL } from "../mine/sim.ts";
import { FIRST_LEVELS } from "../mine/buildings.ts";
import { accidentChance, enchantChance, fireDrill } from "../library/sim.ts";
import { BLAST_STAKES, SPRING_STAKES, RIME_STAKES, OIL, FORTIFY, AMALGAM, BLIZZARD, BONE_ARCHERS, FROST_COMET, HAMMERFALL, MOLTEN_CORE, MUSTER, OATH, RIME_WARD, SHATTER, SOUL_WEIGHT, STARFALL, type PathId } from "../knowledge-paths.ts";
import { FROST_NOVA } from "../defend/frost-nova.ts";
import { NECRO } from "../defend/necromancy.ts";
import { upgradeValues } from "./upgrade-values.ts";

const number = (value: number) => Number(value.toFixed(3));
const percent = (value: number) => `${number(value * 100)}%`;
const seconds = (value: number) => `${number(value)} s`;
const cells = (value: number) => `${number(value)} cells`;
const multiplier = (value: number) => `${number(value)}×`;
const enabled = (rank: number) => rank ? "On" : "Off";

const bonusLabels: Partial<Record<SkillId, string>> = {
  drillSergeant: "Barracks training speed",
  veterans: "Swordsman and archer health",
  bladework: "Swordsman and archer damage",
  fletchers: "Archer and cannon tower damage",
  ballistics: "Tower reload speed",
  gunpowder: "Bomb damage bonus",
  warBanner: "Swordsman and archer damage",
  bannerDefense: "Damage reduction within the banner's influence",
  bannerDamage: "Damage bonus within the banner's influence",
  bannerMarch: "Movement speed bonus while approaching the banner",
  bannerLife: "Maximum health bonus within the banner's influence",
  bannerRegen: "Maximum health restored per second within the banner's influence",
  masonry: "Wall health",
  bastions: "Keep health",
  guilds: "Mason rebuild speed",
  scholars: "Smithy work speed",
};

export function skillEffect(save: Save, id: SkillId, current: number, next = current): string {
  const compare = (label: string, value: (rank: number) => string) =>
    `${label} ${upgradeValues(value(current), value(next))}`;
  const levels = save.mine?.buildingLevels ?? FIRST_LEVELS;
  switch (id) {
    case "coffee":
      return compare("Share of the crew that works the night shift", rank => percent(Math.min(NIGHT_SHIFT_MAX, NIGHT_SHIFT + COFFEE_STEP * rank)));
    case "waterproofing":
      return compare("Rain runoff kept out of the shaft", rank => percent(Math.min(0.95, SEAL_BASE + SEAL_STEP * rank + SEAL_LEVEL * (levels.shaft - 1))));
    case "fireproofWood":
      return compare("Chance of a table fire per minute", rank => percent(accidentChance(rank)));
    case "fireTraining":
      return [
        compare("Librarians who fight fires", rank => percent(fireDrill(rank).fight)),
        compare("Firefighting speed", rank => multiplier(fireDrill(rank).speed)),
        compare("Water per throw", rank => multiplier(fireDrill(rank).water)),
        compare("Chance to douse flames per droplet", rank => percent(fireDrill(rank).douse)),
      ].join(" · ");
    case "nightWatch":
      return compare("Firefighting bonus at night", rank => percent(0.15 * rank));
    case "enchantedInk":
      return compare("Chance per book per minute to gain runes. Reading a runed book grants a minute of Knowledge production, with a minimum of one point", rank => percent(enchantChance(rank)));
    case "tactician":
      return compare("Smith capacity", rank => String(SMITHS_PER_LEVEL * levels.smithy + rank));
    case "bannerCooldown":
      return compare("Banner placement cooldown", rank => seconds(10 - SKILLS[id].effect.per * rank));
    case "bannerReach":
      return compare("Banner influence radius", rank => cells(5 + SKILLS[id].effect.per * rank));
    case "mineCarts":
    case "oreSense":
      return compare(SKILLS[id].text, enabled);
    default:
      return compare(bonusLabels[id]!, rank => `+${rank * SKILLS[id].effect.per}%`);
  }
}

type Metric = [label: string, value: (rank: number) => string];
const pathEffects: Partial<Record<PathId, Metric[]>> = {
  oilSoaked: [
    ["Burn duration", r => seconds(OIL.burn[r])],
    ["Burn damage per second", r => String(OIL.dps[r])],
  ],
  fortified: [
    ["Bait health", r => multiplier(FORTIFY.hp[r])],
    ["Reflected bite damage", r => multiplier(r >= 3 ? FORTIFY.thorns : 0)],
  ],
  blastStakes: [
    ["Blast radius", r => cells(BLAST_STAKES.radius[r])],
    ["Blast damage relative to a cut", r => multiplier(BLAST_STAKES.damage[r])],
    ["Rearm time", r => r ? seconds(BLAST_STAKES.rearm[r]) : "Off"],
  ],
  springStakes: [
    ["Thrust reach", r => cells(SPRING_STAKES.reach[r])],
    ["Thrust damage relative to a cut", r => multiplier(SPRING_STAKES.damage[r])],
    ["Rearm time", r => r ? seconds(SPRING_STAKES.rearm[r]) : "Off"],
  ],
  rimeStakes: [
    ["Chill duration", r => seconds(RIME_STAKES.chill[r])],
    ["Damage against chilled targets", r => multiplier(r >= 2 ? RIME_STAKES.bite : 1)],
    ["Chill aura radius", r => cells(r >= 3 ? RIME_STAKES.aura : 0)],
  ],
  boneArchers: [
    ["Bone arrow range", r => cells(BONE_ARCHERS.range[r])],
    ["Arrow damage", r => multiplier(r >= 2 ? BONE_ARCHERS.damage : 1)],
    ["Arrows per volley", r => String(r >= 3 ? 2 : r > 0 ? 1 : 0)],
  ],
  soulWeighing: [
    ["Strength cap from fallen enemies", r => multiplier(SOUL_WEIGHT.cap[r] || 1)],
    ["Warrior strength bonus", r => percent(SOUL_WEIGHT.boost[r] - 1)],
  ],
  amalgam: [
    ["Share of fallen strength fused into one warrior", r => percent(AMALGAM.share[r])],
    ["Cleaving blows", r => enabled(r >= 2 ? 1 : 0)],
    ["Risen lifetime", r => r >= 3 ? "Until defeated" : seconds(NECRO.life)],
  ],
  starfall: [
    ["Impacts", r => String(STARFALL.count[r])],
    ["Damage per impact", r => percent(STARFALL.damage[r])],
  ],
  moltenCore: [
    ["Crater burn duration", r => seconds(MOLTEN_CORE.life[r])],
    ["Crater damage per second", r => String(MOLTEN_CORE.dps[r])],
    ["Share of blast radius that burns", r => percent(MOLTEN_CORE.share[r])],
    ["Clinging fire", r => enabled(r >= 3 ? 1 : 0)],
  ],
  frostComet: [
    ["Chill duration", r => seconds(FROST_COMET.chill[r])],
    ["Blast radius", r => multiplier(FROST_COMET.reach[r])],
    ["Freeze duration", r => seconds(r >= 3 ? FROST_COMET.freeze : 0)],
  ],
  shatter: [
    ["Damage taken while frozen", r => multiplier(SHATTER.brittle[r])],
    ["Shard damage", r => String(SHATTER.damage[r])],
    ["Shard burst radius", r => cells(SHATTER.radius[r])],
    ["Shard freeze duration", r => seconds(r >= 3 ? SHATTER.freeze : 0)],
  ],
  blizzard: [
    ["Rime duration", r => seconds(BLIZZARD.life[r] || FROST_NOVA.life)],
    ["Drift speed", r => `${BLIZZARD.speed[r]} cells/s`],
    ["Rime radius", r => multiplier(r >= 2 ? BLIZZARD.grow : 1)],
    ["Refreeze interval", r => r >= 2 ? seconds(BLIZZARD.pulse) : "Off"],
    ["Rime damage per second", r => String(FROST_NOVA.dps * (r >= 3 ? BLIZZARD.bite : 1))],
  ],
  rimeWard: [
    ["Friendly damage reduction in rime", r => percent(r >= 1 ? RIME_WARD.guard : 0)],
    ["Building damage reduction in rime", r => percent(r >= 2 ? RIME_WARD.walls : 0)],
    ["Troop health restored per second in rime", r => percent(r >= 3 ? RIME_WARD.heal : 0)],
  ],
  hammerfall: [
    ["Landing damage", r => String(HAMMERFALL.damage[r])],
    ["Landing blast radius", r => cells(HAMMERFALL.radius[r])],
    ["Stagger duration", r => seconds(r >= 2 ? HAMMERFALL.stagger : 0)],
    ["Champion quake damage", r => String(r >= 3 ? HAMMERFALL.quake : 0)],
    ["Champion quake radius", r => cells(r >= 3 ? HAMMERFALL.quakeRadius : 0)],
  ],
  muster: [
    ["Squad size", r => String(MUSTER.count[r])],
    ["Archers in the squad", r => String(r >= 2 ? Math.floor(MUSTER.count[r] / MUSTER.archerEvery) : 0)],
    ["Replacements per soldier", r => String(r >= 3 ? 1 : 0)],
  ],
  oathsworn: [
    ["Shield wall damage reduction per squadmate within " + cells(OATH.near), r => percent(r >= 1 ? OATH.wall : 0)],
    ["Shield wall damage reduction cap", r => percent(r >= 1 ? OATH.wallMax : 0)],
    ["Extra deployment time per kill", r => seconds(r >= 2 ? OATH.time : 0)],
    ["Health restored per kill", r => percent(r >= 2 ? OATH.heal : 0)],
    ["Last stand duration", r => seconds(r >= 3 ? OATH.stand : 0)],
  ],
};

export function pathEffect(id: PathId, current: number, next = current): string | undefined {
  const metrics = pathEffects[id];
  if (!metrics) return;
  const changed = metrics.filter(([, value]) => value(current) !== value(next));
  const visible = current === next ? metrics.filter(([, value]) => value(current) !== value(0)) : changed;
  return (visible.length ? visible : metrics)
    .map(([label, value]) => `${label} ${upgradeValues(value(current), value(next))}`).join(" · ");
}
