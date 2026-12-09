import { reportBattleSound } from "./battle-sound-events.ts";
import { restoreOrders } from "./building-controls.ts";
import { rangeScale } from "./building-orders.ts";
import { decodeOrders, orderKey, ordersOf, targetComparator, type BuildingOrders } from "./building-orders.ts";
import { inSquare } from "./square-range-art.ts";
import { isBlightWorm, wormTuning } from "./blight-worm-tuning.ts";
import { stepPlasma, type PlasmaShot, type PlasmaSphere } from "./blight-plasma.ts";
import { stepBlightLasers, type BlightLaser } from "./blight-fortress.ts";
import { BLIGHT_FLIERS, dartDirection, isBlightFlier, isBlightPrism } from "./blight-fliers.ts";
import { BlightTrail } from "./blight-trail.ts";
import { BLIGHT_WORM, initWorm, promoteWorm, cullShortWorms, wormOpenPoint, type WormState } from "./blight-worm.ts";
import { EnemyCrowd } from "./enemy-crowd.ts";
import { stepFlagBearer, friendlySafe } from "./flag-bearers.ts";
import type { ChronoState, DivineArrow, ReleasedArrow } from "./chrono.ts";
import { ageMageChill, type MageChill, type MageBolt } from "./mage-attunements.ts";
import { stepMines, type Mine } from "./mines.ts";
import { BASTIONS, keepRank } from "../keep-upgrades.ts";
import { buildingPaths } from "../specializations.ts";
import { DefenderIndex } from "./defender-index.ts";
import { Atmosphere, groundWeather } from "./atmosphere.ts";
import { areaForWave } from "./areas.ts";
import { TRAIL, trailCost, trailPlan, trailStyle, type TrailPlan } from "./trails.ts";
import { OUTPOST_KEEP_HP } from "./outpost.ts";
import { boulderPlan, hasForest } from "./forest.ts";
import { IceMotion } from "./ice-motion.ts";
import { icyCell } from "./boats.ts";
import { enemySize } from "./catalog.ts";
import { assembleFortress, syncFortress, finishFortressStep, refreshFortress, fortressAreaTargets } from "./fortress.ts";
import { damageModifier } from "./enemy-abilities.ts";
import { stepBlackHoles, stepPoison } from "./hostile-attacks.ts";
import { stepTears, type Tear } from "./dark-blade.ts";
import { isBlightSlime } from "./blight-slime.ts";
import { BLIGHT_SPIDER, isBlightSpider } from "./blight-spider.ts";
import { BLOB_SIM, CORES, blobEssence, expelCores, blastBlob, initBlob, isBlobKind, kindForMass as kindForPiece, mergeBlobs, pullBlob, refit, swallowBlobs, tetherBlobs, type BlobPiece } from "./blobs.ts";
import { stepSiegeShots, type SiegeAim, type SiegeShot } from "./siege.ts";
/** Real-time DEFEND simulation. Units move freely in continuous cell
 * coordinates (1 unit = 1 cell); the procedural city supplies the solid
 * obstacles. Enemies follow a flow field toward the keep in which buildings
 * and walls are passable at a cost (they must be smashed first), so enemies
 * prefer the streets but will break through when that is much shorter.
 *
 * A run starts from a freshly generated city and never resets between
 * waves: whatever is destroyed stays destroyed unless civilians rebuild it.
 *
 * `DefendSim` owns the world (buildings, crowds, waves, the enemy index)
 * and what happens to it (damage, rebuilding, blasts, movement). What each
 * kind of unit decides to do lives beside it: `enemies.ts`, `troops.ts`,
 * `mages.ts`, `valkyries.ts`, `dark-wizards.ts`, `civilians.ts` and
 * `towers.ts`, with grid pathing in `pathing.ts`. */
import { MAX_WAVE_ENEMIES, waveCap, buildWave, waveDifficulty } from "./waves.ts";
import { BattleStats } from "./battle-stats.ts";
export { buildWave } from "./waves.ts";
import { dist, sq } from "../exact.ts";
import { CELL_COUNT, CELLS_H, CELLS_W, cellIndex, cellX, cellY, sideCells, resumableRng } from "./grid.ts";
import {
  BOMB_DAMAGE,
  BOMB_RADIUS,
  ENEMIES,
  FRIENDLY_FIRE,
  HOUSE_HP_PER_CELL,
  STRUCTURES,
  GATE,
  BALLISTA,
  gateHpScale,
  SPIKES,
  keepHp,
  wallHp,
  watchRadius,
  NO_BONUSES,
  type Bonuses,
  type EnemyKind,
  type UpgradeId,
} from "./catalog.ts";
import { CellType, type Building, type CityMap } from "./citygen.ts";
import { atHome, escaped, Builders } from "./civilians.ts";
import { stepEnemy, prepareCrowdAttacks, transferCrowdAttacks } from "./enemies.ts";
import { blocked, cellAt, cellCenter, center, fillFlowField, nearest, nearestOpen, type FieldTerrain, type Point } from "./pathing.ts";
import { ignite, stepArrows, stepShells, Towers } from "./towers.ts";
import type { WispArrow, WispTowerState } from "./wisp-arrow.ts";
import type { WispTrail } from "./wisp-trail.ts";
import type { WispFireTrail } from "./wisp-fire.ts";
import { FORTIFY, SHATTER, SIGNAL, SPOTTERS, pathRank } from "../knowledge-paths.ts";
import { Barracks, stepArcher, stepSwordsman } from "./troops.ts";
import { stepCityWatch } from "./city-watch.ts";
import { cloaked, spreadVenom, stepVenom } from "./assassins.ts";
import { nanoDeath, stepNano, type Infection, type NanoBurst, type NanoCloud, type NanoShell } from "./nanobots.ts";
import { perched } from "./gun-sight.ts";
import { fence, type Rally } from "./deployment.ts";
import { hopliteGuard } from "./spears.ts";
import { heroRises, stepHero, stepSwings, type Swing } from "./hero.ts";
import { stepBlades, stepBleed, stepShade, type Blade } from "./shadow.ts";
import { stepBlazes, stepFireballs, stepMage, type Blaze, type Fireball } from "./mages.ts";
import { stepStabs, stepValkyrie, type Stab } from "./valkyries.ts";
import { launchPalaces, stepSkyPalaces, type SkyPalace } from "./sky-palace.ts";
import { Wizards, stepFlames, stepFrosts, type Flame, type Frost } from "./wizard.ts";
import { SigilTowers, stepIceFire, stepSigils, type Sigil } from "./sigils.ts";
import { DarkKeeps, stepBolts, stepDarkWizard, type Bolt } from "./dark-wizards.ts";
import { WarBanner, bannerInfluence, stepBannerLife } from "./war-banner.ts";
import { castMeteor, METEOR, stepMeteors, type Impact, type Meteor } from "./meteor.ts";
import { quench } from "./fire-ice.ts";
import { castFrostNova, FROST_NOVA, frostDeath, stepFrostNova, wardBuilding, wardDefender, type FrostBurst, type Rime } from "./frost-nova.ts";
import { calledFell, castReinforcements, REINFORCE, shieldWall, stepReinforcement, stepReinforcements, type Called, type Drop as Descent, type Landing } from "./reinforcements.ts";
import { ageGraves, bury, castNecromancy, NECRO, stepUndead, type Grave, type Raising, type Risen } from "./necromancy.ts";
import { sheltered, fizzles, stepFloods, type Flood, type Sinking } from "./boats.ts";
import { baitFell, baitStanding } from "./bait.ts";
import { stepGates } from "./gates.ts";
import { IRONBOUND, gateBarred, gateRank } from "../gate-upgrades.ts";
import { stepBallistaBolts, stepSpikes, trappedWallFell, type BallistaBolt, type SpikeThrust } from "./wall-defenses.ts";
import { STONEWORK, TOWN_WALLS, wallRank } from "../wall-upgrades.ts";
import { bossLuck, essenceFor } from "./essence.ts";

export type Levels = Record<UpgradeId, number>;

export type DamageOrigin = Point & { attacker?: number; building?: number; home?: number };
export type Enemy = {
  /** Excluded only from primary aim; area/chain/piercing damage still sees it. */
  untargetable?: true;
  /** Javelin carrying this enemy; absent outside an active impalement. */
  impaled?: number;
  /** Brief radial flight after a prism dies; absent for every other enemy. */
  dartBurst?: { x: number; y: number; left: number };
  /** Target adapter for an opposing native troop/building in a raid. Not a rendered monster. */
  raidProxy?: boolean;
  raidBuilding?: boolean;
  escaped?: boolean;
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  cd: number;
  /** Personal offset inside each cell so a crowd spreads across the street. */
  jx: number;
  jy: number;
  /** The trail cell a walker chose at a fork (`forkStep`), held until it
   * steps into it; absent off the trails. */
  forkTo?: number;
  distract: number;
  distractT: number;
  rollT: number;
  marked: boolean;
  markDamage?: number;
  flash: number;
  /** Seconds left chilled by a wizard's ice (slowed); absent when not, so
   * a run without ice keeps its state exactly as before. */
  chill?: number;
  mageChills?: MageChill[];
  /** Seconds left frozen solid by Rime's deep freeze (stopped); absent when not. */
  freeze?: number;
  /** Frozen by a Frost nova under Shatter: harder hit until it thaws; absent when not. */
  brittle?: true;
  /** Seconds left staggered by a Hammerfall landing (standing still); absent when not. */
  stagger?: number;
  /** Seconds left burning from a fire arrow, and the burn's damage a
   * second; absent when not burning. */
  burn?: number;
  burnDps?: number;
  burnOrigin?: DamageOrigin;
  /** Seconds left alight with a Sigil tower's blue ice-fire (burning and
   * slowed; ice doesn't put it out), its damage a second, and whose it is;
   * absent when not. */
  iceFire?: number;
  iceFireDps?: number;
  iceFireOrigin?: DamageOrigin;
  /** The share of its pace a signal fire leaves it while marked; absent otherwise. */
  slowed?: number;
  fortressPart?: { core: number; role: "turret" | "leg" | "armor"; dx: number; dy: number; side?: number; weapon?: "cannon" | "laser" | "plasma" };
  plasmaCharge?: { elapsed: number; x: number; y: number };
  plasmaFired?: number;
  fortressParts?: Enemy[];
  walker?: { phase: "raised" | "falling" | "grounded"; fall: number; walk: number; x: number; y: number; scrape: number };
  facing?: { x: number; y: number };
  /** Locked, axis-aligned destination for a sliding cube. */
  iceSlide?: { x: number; y: number; cell: number };
  burrow?: number;
  blink?: { x: number; y: number; t: number };
  abilityT?: number;
  raised?: number;
  raisedDamage?: number;
  reborn?: boolean;
  slash?: { dx: number; dy: number; t: number };
  /** A Dark Blade's sword (`dark-blade.ts`): seconds of wind-up left (0 when
   * not raised), the cut's aim and where it stood last step. */
  blade?: { wind: number; dx: number; dy: number; lx: number; ly: number };
  dive?: number;
  leader?: number;
  /** Transient, allocated only for Blight Worm segments. */
  worm?: WormState;
  shieldHp?: number;
  poisonT?: number;
  /** An assassin's venom: seconds left, the share more damage it takes,
   * its bite a second and whether it spreads on death; absent when not
   * poisoned, so runs without Venomblades keep their state as before. */
  venom?: { t: number; more: number; dps: number; spread?: true; origin?: DamageOrigin };
  /** A Hemorrhage knife's cut: damage a second and seconds left; absent
   * when not bleeding (`shadow.ts`). */
  bleed?: { dps: number; t: number; origin?: DamageOrigin };
  /** C4 nanobots in it: the blast it makes as it dies (`nanobots.ts`);
   * absent when not infected. */
  nano?: Infection;
  breath?: { dx: number; dy: number; t: number };
  /** What a siege engine is shooting at; absent while it rolls on. */
  aim?: SiegeAim;
  /** A Blight Blob (`blobs.ts`): when it last merged or split. Its health
   * is its mass. Absent on every other enemy. */
  blob?: { t: number; into?: number; /** Surface tension worn down by pressing against other blobs (`BLOB_SIM.tension`). */ press?: number; /** The way it last meant to move. */ ax?: number; ay?: number; /** A Blight Core burns in it, of this tier (`CORES`). */ core?: 1 | 2 | 3; /** Lesser Cores a Greater Core swallowed, their eyes floating inside it. */ inner?: number; /** The core reeling it in on a thread, and when it caught it. */ tether?: number; tetherT?: number };
};

export type Soldier = {
  /** Presentation marker for the opposing native army in Siege. */
  raidEnemy?: boolean;
  /** Ordinary Skyranger attacks; rain arrows never advance this counter. */
  skyShots?: number;
  id: number;
  /** Swordsmen chase and hack; archers roam and shoot; fire mages roam
   * and hurl fireballs; valkyries hunt and charge-stab; the dark wizard
   * hunts and casts chain lightning; the spearmen line's spearmen,
   * hoplites and lancers chase like swordsmen, its javelineers roam and
   * throw like archers; the Hero hunts the city with its sword combos; the Shadow's shade
   * hunts it with knives that loop out through crowds. */
  kind: "sword" | "archer" | "mage" | "valkyrie" | "darkWizard" | "undead" | "reinforcement" | "brawler" | "slinger" | "sniper" | "musketeer" | "gunner" | "machineGunner" | "gatlingGunner" | "rocketeer" | "railSniper" | "assassin"
    | "spearman" | "hoplite" | "javelineer" | "lancer" | "hero" | "shade" | "flagBearer" | "watchman";
  home: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  damage: number;
  cd: number;
  target: number;
  path: number[];
  thinkT: number;
  flash: number;
  /** Seconds left that nothing can hurt her (a valkyrie after a charge);
   * absent otherwise, so runs without valkyries keep their state as before. */
  guard?: number;
  bannerLife?: number;
  /** Strikes an assassin (or a Marksmen sniper, shots) has made, every few
   * critical; absent for everyone else. */
  strikes?: number;
  /** A Shadowcloak assassin's seconds until it is cloaked again (0: cloaked,
   * and no enemy picks it out); absent for everyone else. */
  cloak?: number;
  /** The enemy a lancer last struck: its next thrust at any other is a
   * charge; absent for everyone else. */
  lanced?: number;
  /** An Undying Hero that has already risen once; absent for everyone else. */
  rallied?: true;
  /** What a shade's next knife multiplies its damage by, gathered hit by
   * hit (`shadow.ts`); absent for everyone else. */
  edge?: number;
  /** A warrior the Necromancy spell raised (`home` -1); absent for everyone else. */
  risen?: Risen;
  /** A soldier the Reinforcements spell dropped (`home` -1); absent for everyone else. */
  called?: Called;
  /** A gunner's watch tower (building id): bound for it, or `up` in it
   * (`gun-sight.ts`); absent for everyone else. */
  perch?: { tower: number; up?: true };
};

export type Civilian = {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  job: number;
  /** Absent for ordinary rebuilding. Sand is always the lowest priority. */
  jobKind?: "sand";
  cleanupCheck?: number;
  /** Repair shop that owns this worker slot. */
  shop?: number;
  slot?: number;
  bowCd?: number;
  state: "toJob" | "working" | "home" | "flee";
  /** Off-board destination once a stranded builder panics. */
  exit?: Point;
  work: number;
  path: number[];
  home: number;
  thinkT: number;
  flash: number;
  /** The open cell beside its job it works from, when the job is walled in
   * (by its building's own rebuilt cells); absent otherwise, so runs where
   * every job can be stood in keep their state exactly as before. */
  stand?: number;
};

export type Arrow = {
  chronoReleased?: true;
  release?: ReleasedArrow;
  bowJavelin?: import("./archer-attunements.ts").BowJavelin;
  volleyIndex?: number;
  sky?: import("./archer-attunements.ts").SkyArrow;
  x: number; y: number; target: number; damage: number; tx: number; ty: number; life: number; origin?: Point & { attacker?: number; building?: number };
  /** A fire arrow's burn: damage a second, and for how long; absent otherwise. */
  burn?: number; burnFor?: number;
  /** What flies, when not an arrow: a thrown stone, a sniper's bullet or a
   * musketman's ball; absent for arrows. */
  shot?: "stone" | "bullet" | "ball" | "rocket" | "javelin" | "spear";
  /** An explosive ball's burst radius where it hits (sparing your own
   * people); absent otherwise. */
  blast?: number;
  /** A Grenadier's ball: the ground it leaves burning (for `life` seconds at
   * `dps`, clinging at III) and the bomblets it throws; absent otherwise. */
  grenade?: { life: number; dps: number; bomblets: number; cling?: true };
  /** Stopping power: how far each hit knocks its enemy straight back from
   * `origin`; absent otherwise. */
  knock?: number;
  /** A piercing bullet: it flies straight to (`tx`, `ty`) (its `target` is
   * -1), striking every enemy within `width` of its line once (`hits`);
   * absent otherwise. */
  pierce?: { width: number; hits: number[] };
  /** A Ricochet bullet: the glances it has left, the share of the damage
   * each keeps and the enemies already struck; absent otherwise. */
  glance?: { left: number; share: number; struck: number[] };
  /** Suppressing fire: how long a hit slows (and from II staggers) its
   * enemy; absent otherwise. */
  pin?: { chill: number; stagger?: number };
  /** A Revolutionary's bullet: the enemies (by id) it flies on to after this
   * one, and where this leg of its flight began; absent otherwise. */
  chain?: { next: number[]; from: Point };
};
export type Effect = { kind: "boom" | "dust" | "spark" | "firework" | "steam" | "splat"; x: number; y: number; t: number; r: number; seed?: number; /** A Sigil tower's blue ice-fire burst. */ blue?: true; /** A Blight Blob's splash: the mass flung, in health (`blob-liquid.ts`). */ blob?: number; /** Which way a blob splash's droplets fly, as an angle, and how far either side of it they spread; absent: all round. */ heading?: number; spread?: number; /** A blob worn too small, evaporating into black motes on the wind. */ evaporate?: true; /** A Blight Core guttering out: fiery embers instead. */ embers?: true };
/** A cannon shell in flight: lobbed from the tower to where the target was. */
export type Shell = {
  chronoReleased?: true;
  chronoAim?: number;
  x0: number; y0: number; x1: number; y1: number; t: number; dur: number; damage: number; r: number; origin?: Arrow["origin"];
  /** Gun crews (a Study path): bursting into grapeshot; absent otherwise. */
  grape?: boolean;
  mortar?: { dps: number; life: number };
  mine?: { smart: boolean };
};
/** Glowing cracks left where something exploded; they cool and fade. */
export type Scorch = { x: number; y: number; r: number; seed: number; t: number; life: number; plasma?: true };
export type SimEvent = { type: "waveStart" | "waveCleared" | "lost"; wave: number };

/** How a unit moves this step. Flying units ignore buildings. */
/** `own`: one of the city's people, whom its gates let through. */
export type Stride = { speed: number; dt: number; flying?: boolean; own?: boolean; radius?: number; separate?: boolean };
/** A blast's radius and centre damage (40% at the edge); with friendly fire
 * it also hurts your own people. */
export type Blast = { r: number; damage: number; friendlyFire: boolean; origin?: Arrow["origin"]; groundOnly?: boolean };

const STEP = 1 / 30;
const STEP_SOLDIER: Record<Soldier["kind"], (sim: DefendSim, s: Soldier, dt: number) => void> = {
  sword: stepSwordsman,
  archer: stepArcher,
  mage: stepMage,
  valkyrie: stepValkyrie,
  darkWizard: stepDarkWizard,
  undead: stepUndead,
  reinforcement: stepReinforcement,
  brawler: stepSwordsman,
  slinger: stepArcher,
  sniper: stepArcher,
  musketeer: stepArcher,
  gunner: stepArcher,
  machineGunner: stepArcher,
  gatlingGunner: stepArcher,
  railSniper: stepArcher,
  rocketeer: stepArcher,
  assassin: stepSwordsman,
  spearman: stepSwordsman,
  hoplite: stepSwordsman,
  lancer: stepSwordsman,
  javelineer: stepArcher,
  hero: stepHero,
  shade: stepShade,
  flagBearer: stepFlagBearer,
  watchman: stepSwordsman,
};
/** How long a struck building flashes, in seconds. */
export const BUILDING_FLASH = 0.14;
const BREAK_SECONDS = 3;
/** Where a Mother's young land around her, as fractions of her half-size:
 * the corners of a triangle (exact constants, so every engine agrees). */
const HATCH_SPOTS = [
  { x: 0, y: -1 },
  { x: -0.866, y: 0.5 },
  { x: 0.866, y: 0.5 },
];
/** Where a Blight Spider's six Darklings land: a hexagon round it. */
const SPIDER_BURST = [
  { x: 0, y: -1 }, { x: 0.866, y: -0.5 }, { x: 0.866, y: 0.5 },
  { x: 0, y: 1 }, { x: -0.866, y: 0.5 }, { x: -0.866, y: -0.5 },
];

/** Optional mode rules. Absent in ordinary Defend, including all replay fixtures. */
export type ScenarioSpell = "meteor" | "frostNova" | "necromancy" | "reinforcements";
export type ScenarioSpellGate = { canCast: (spell: ScenarioSpell) => boolean; spend: (spell: ScenarioSpell) => void };
export type ScenarioRules = {
  /** Native recruitment eligibility for scenario-only hidden staging homes. */
  recruits?: (building: Building) => boolean;
  spellGate?: ScenarioSpellGate;
  manualWaves?: boolean;
  passiveEnemies?: boolean;
  noCivilians?: boolean;
  unrestricted?: boolean;
  ignoreKeepLoss?: boolean;
  owns?: (building: Building) => boolean;
  routeEnemy?: (enemy: Enemy, dt: number) => boolean;
  died?: (enemy: Enemy) => void;
  soldierDt?: (soldier: Soldier, dt: number) => number;
  fieldFor?: (enemy: Point) => Float64Array | undefined;
  /** An extra price, a cell, on breaking through in the enemy's weighted
   * routes (a scenario's walls beside its gates), so they batter the gate. */
  toll?: Float32Array;
};

export class DefendSim {
  /** Optional scenario statistics; ordinary Defend allocates no attribution table. */
  tally?: (building: number, damage: number, killed: boolean) => void;
  tallyHomes?: Map<number, number>;
  tallyOrigin(origin?: DamageOrigin): DamageOrigin | undefined {
    if (!this.tally || !origin) return undefined;
    const attacker = origin.attacker,
      building =
        origin.building ??
        origin.home ??
        (attacker !== undefined ? (this.tallyHomes?.get(attacker) ?? this.soldiers.find((s) => s.id === attacker)?.home) : undefined);
    return building === undefined ? undefined : { x: origin.x, y: origin.y, building };
  }

  scenario?: ScenarioRules;
  readonly map: CityMap;
  readonly levels: Levels;
  /** Training and skill-tree multipliers (all 1 without them). */
  readonly bonuses: Readonly<Bonuses>;
  /** How many times the damage a marked enemy takes (Spotters raise it). */

  /** Enemies slain this run, by kind: what the run pays out. Not part of
   * the replayed state. */
  /** The run's tally for the summary when the keep falls; not part of the
   * replayed state. */
  readonly stats = new BattleStats();
  /** Blight Essence the run's Dark One kills have left (`essence.ts`); the
   * page pays it out. Not part of the replayed state. */
  essence = 0;
  private readonly essenceSeed: number;
  /** Each boss worm segment's head at spawn, so all its pieces share one
   * luck (`bossLuck`). Not part of the replayed state. */
  private readonly wormRoot = new Map<number, number>();
  readonly slain: Record<EnemyKind, number> = { darkBlade: 0, lesserDarkBlade: 0, blightSlime: 0, blightSpider: 0, lesserBlightBlob: 0, blightBlob: 0, greaterBlightBlob: 0, vastBlightBlob: 0, lesserBlightCore: 0, blightCore: 0, greaterBlightCore: 0, smallBlightWorm: 0, mediumBlightWorm: 0, blightPlasmaFortress: 0, blightDinghy: 0, blightSailboat: 0, blightCutter: 0, blightCog: 0, blightSkiff: 0, blightSloop: 0, blightGalleon: 0, blightArk: 0, blightCannon: 0, blightLance: 0, blightFortress: 0, blightDart: 0, blightPrism: 0, greaterBlightPrism: 0, miniDarkling: 0, darkling: 0, largeDarkling: 0, majorDarkling: 0, significantDarkling: 0, blightWorm: 0, roach: 0, orc: 0, ogre: 0, bat: 0, warlord: 0, mother: 0, broodling: 0, snake: 0, dragon: 0, shieldBearer: 0, aegis: 0, darkKnight: 0, bombOrc: 0, bombBird: 0, voidSparrow: 0, shieldLesser: 0, shieldGreater: 0, poisonLesser: 0, poisonBearer: 0, poisonGreater: 0, poisonSovereign: 0, siegeBeetle: 0, burrowingMole: 0, necromancer: 0, skeleton: 0, bannerCaptain: 0, mirrorKnight: 0, leechSwarm: 0, ashPhoenix: 0, phoenixEgg: 0, blinkImp: 0, fortressHut: 0, fortressOutpost: 0, fortressTower: 0, fortressKeep: 0, fortressLesser: 0, fortress: 0, fortressGreater: 0, fortressSovereign: 0, rollingCannon: 0, ballista: 0, fireworkLauncher: 0, trebuchet: 0, bombard: 0, rocketBattery: 0, boatDinghy: 0, boatSailboat: 0, boatCutter: 0, boatCog: 0, boatLesser: 0, boat: 0, boatGreater: 0, boatSovereign: 0, iceGolem: 0, iceCube: 0, briarling: 0, mossBoar: 0, rootTreant: 0, duneScorpion: 0, sunScarab: 0, sandVulture: 0, sporeling: 0, fungalBrute: 0, sporeMoth: 0, shardling: 0, crystalSentinel: 0, prismRay: 0, starWisp: 0, cometHound: 0, astralWarden: 0, brineCrab: 0, lanternJelly: 0, coralGuardian: 0, fernMantis: 0, mossTroll: 0, lanternHornet: 0, glassJackal: 0, duneTortoise: 0, dustDjinn: 0, cinderImp: 0, slagGolem: 0, emberMoth: 0, kelpStalker: 0, capCrawler: 0, myceliumHulk: 0, rotMite: 0, geodeCrab: 0, prismMoth: 0, shardBrood: 0, cryptHound: 0, graveWisp: 0, novaMoth: 0 };
  /** 1 while a cell is part of a standing (built) building. */
  readonly solid: Uint8Array;
  /** What blocks the city's own people: `solid`, but for the standing city
   * gates, which open for them. The same array when there are no gates. */
  readonly ownSolid: Uint8Array;
  /** `solid` as the enemy walks it: open gates open. The same array when
   * there are no gates, or Portcullis bars them all. */
  readonly foeSolid: Uint8Array;
  readonly hp: Float32Array;
  readonly maxHp: Float32Array;
  /** Built cells per building; == cells.length when intact. */
  readonly built: Int32Array;
  readonly field = new Float64Array(CELL_COUNT);
  /** The flow field toward the nearest standing building that isn't wall,
   * gate or fence (`raidable`), which ordinary enemies on foot walk, so a
   * wave wrecks its way inward instead of making a straight line for the
   * keep. Filled only in Defend's own battles (no scenario). */
  readonly nearField = new Float64Array(CELL_COUNT);
  /** The monster bait on the board, and the flow field toward the nearest
   * standing stack (empty when there is none on the board). */
  readonly baits: Building[];
  readonly baitField: Float64Array;
  /** How often each stack of bait has fallen this run. */
  readonly baitFalls = new Map<number, number>();
  /** Seconds left on each building's hit flash. */
  readonly flash: Float32Array;
  /** Cells whose solidity changed since the renderer last drained this. */
  changed: number[] = [];
  /** 1 on the forest's boulders while the battle is in an area with a
   * forest (`syncBoulders`): solid like ponds, owned by no building. */
  readonly rocks = new Uint8Array(CELL_COUNT);
  private rocky = false;
  /** The worn trails of the area the battle is in (`syncTrails`), each
   * cell's wear 0..1; null where there are none (any map but a Defend city,
   * a scenario, an area without trails). */
  trails: TrailPlan | null = null;
  private trailKey = "";
  enemies: Enemy[] = [];
  /** Whether a Blight Blob has been made this run: the blob rules
   * (`blobs.ts`) run from then on. */
  blobs = false;
  /** Blob pieces a blast broke off, released at the next sweep. */
  readonly blobPieces: BlobPiece[] = [];
  /** Tethered blobs that reached their Blight Core this step. */
  readonly blobSwallowed = new Set<Enemy>();
  /** Presentation: blobs flowing into the blob that absorbed them, aged by
   * `tick` for `BLOB_SIM.flow` seconds. */
  blobFlows: { x: number; y: number; mass: number; into: number; t: number }[] = [];
  private blobMergeAt = 0;
  soldiers: Soldier[] = [];
  civilians: Civilian[] = [];
  arrows: Arrow[] = [];
  readonly chrono = new Map<number, ChronoState>();
  divineArrows: DivineArrow[] = [];
  wisps: WispArrow[] = [];
  wispFireTrails: WispFireTrail[] = [];
  wispLightningTrails: WispTrail[] = [];
  wispFireTime = 0;
  readonly wispOwners = new Map<number, WispTowerState>();
  shells: Shell[] = [];
  /** Proximity mines and directed aim, reset with each battle. */
  mines: Mine[] = [];
  readonly orders = new Map<number, BuildingOrders>();
  readonly crosshairs = new Map<number, {x:number;y:number}>();
  mineAims = new Map<number, { x: number; y: number }>();
  /** Troop buildings' rally points by building id, as the player aimed
   * them this battle (`deployment.ts`); not part of the replayed state. */
  readonly rallies = new Map<number, Rally>();
  /** Siege engines' balls, bolts, stones and rockets in flight. */
  siegeShots: SiegeShot[] = [];
  blightLasers: BlightLaser[] = [];
  plasmaShots: PlasmaShot[] = [];
  plasmaSpheres: PlasmaSphere[] = [];
  /** Wizard towers' fire and ice. */
  flames: Flame[] = [];
  frosts: Frost[] = [];
  /** Sigil towers' magic circles drawing themselves on the ground. */
  sigils: Sigil[] = [];
  /** Fire mages' fireballs in flight, and the ground they set burning. */
  fireballs: Fireball[] = [];
  mageBolts: MageBolt[] = [];
  blazes: Blaze[] = [];
  /** Valkyries' charge stabs, fading. */
  stabs: Stab[] = [];
  /** The Hero's slashes, spins and dashes, fading (presentation; not replayed). */
  swings: Swing[] = [];
  /** The shades' knives looping out and back (presentation; not replayed). */
  blades: Blade[] = [];
  /** C4 nanobots' shells in flight, their clouds, and infected enemies just
   * dead waiting to burst (`nanobots.ts`); empty without the tower. */
  nanoShells: NanoShell[] = [];
  nanoClouds: NanoCloud[] = [];
  nanoBursts: NanoBurst[] = [];
  /** Cloudborne Valkyrie palaces drifting across the sky (`sky-palace.ts`); empty without any. */
  skyPalaces: SkyPalace[] = [];
  /** Black lightning from dark keeps' turrets and dark wizards, fading. */
  bolts: Bolt[] = [];
  /** Wall ballistas' bolts in flight, and which way each ballista last
   * shot (a unit vector, by building id). */
  ballistaBolts: BallistaBolt[] = [];
  readonly ballistaAim = new Map<number, { x: number; y: number }>();
  /** Seconds until the wall spikes next cut whoever is against them. */
  spikeT = SPIKES.every;
  /** Seconds until spikes that went off are ready again, keyed by wall stone
   * (blasting stakes) or row (spring stakes); and the rows' thrusts being
   * drawn. Both empty without those Study paths. */
  readonly spikeArm = new Map<number, number>();
  spikeThrusts: SpikeThrust[] = [];
  /** The stones of the walls the player placed on their own (empty without
   * any), and whether the city's own people pass through them (Town walls'
   * posterns). */
  readonly pieces: Building[];
  /** The city's gates; and while one stands open to the enemy too (until
   * Portcullis bars it), the seconds until it shuts, by building id. */
  readonly gates: Building[];
  readonly gateOpen = new Map<number, number>();
  /** Gate upgrades (`gates.ts`): seconds until the murder holes next drop,
   * until each fallen gate rises again (Ironbound III), and until each gate
   * ballista may shoot again (keyed `gateTower`). All empty without them. */
  gateHoleT = 0;
  readonly gateRise = new Map<number, number>();
  readonly gateTowerT = new Map<number, number>();
  readonly posterns: boolean;
  scorches: Scorch[] = [];
  effects: Effect[] = [];
  fortressRubble: { x: number; y: number; r: number; life: number; seed: number }[] = [];
  /** The war banner the player planted, rallying the troops; null when none
   * stands (and so in every run without one). */
  warBanner: WarBanner | null = null;
  bannerReadyAt = 0;
  get bannerCooldown() { return this.bonuses.banner?.cooldown ?? 10; }
  get bannerRemaining() { return Math.max(0, this.bannerReadyAt - this.time); }
  /** Where enemies fell, which the Necromancy spell can raise (`necromancy.ts`),
   * the casts still flaring, and when it can be cast again. */
  graves: Grave[] = [];
  raisings: Raising[] = [];
  necroReadyAt = 0;
  get necroCooldown() { return NECRO.cooldown; }
  get necroRemaining() { return Math.max(0, this.necroReadyAt - this.time); }
  /** Meteors falling from a Meteor strike (`meteor.ts`), their landings'
   * rings, and when it can be cast again; both lists empty without a cast. */
  meteors: Meteor[] = [];
  impacts: Impact[] = [];
  meteorReadyAt = 0;
  get meteorCooldown() { return METEOR.cooldown; }
  get meteorRemaining() { return Math.max(0, this.meteorReadyAt - this.time); }
  /** The Frost nova's rime (`frost-nova.ts`), its bursts, the enemies Shatter
   * made brittle, and when it can be cast again; all empty without a cast. */
  rime: Rime[] = [];
  frostBursts: FrostBurst[] = [];
  brittle: Enemy[] = [];
  frostReadyAt = 0;
  get frostCooldown() { return FROST_NOVA.cooldown; }
  get frostRemaining() { return Math.max(0, this.frostReadyAt - this.time); }
  /** The Reinforcements (`reinforcements.ts`) on their way down, the rings
   * their landings and departures leave, how many squads have been called,
   * and when it can be cast again; all empty without a cast. */
  drops: Descent[] = [];
  landings: Landing[] = [];
  squads = 0;
  reinforceReadyAt = 0;
  get reinforceCooldown() { return REINFORCE.cooldown; }
  get reinforceRemaining() { return Math.max(0, this.reinforceReadyAt - this.time); }
  /** Magic boats' water, drying up behind them, and the buildings it sank
   * going under; both empty in every run without boats. */
  floods: Flood[] = [];
  /** Local, transient mist and sand. Allocated only in the affected areas. */
  atmosphere: Atmosphere | null = null;
  /** Explicit debug weather, otherwise the current area's climate. */
  snowOverride?: boolean;
  get cold() { return this.snowOverride ?? areaForWave(this.wave).climate === "cold"; }
  readonly iceMotion = new IceMotion();
  readonly thawedPonds = new Set<number>();
  iceBlast(x: number, y: number, r: number) { if (this.cold || this.floods.some(f => f.frozen)) this.iceMotion.blast(this, x, y, r); }
  sinkings: Sinking[] = [];
  events: SimEvent[] = [];
  wave = 0;
  /** Manual enemy testing: no automatic waves or wave-clear rewards. */
  private tester = false;
  get unitTester() { return this.tester; }
  time = 0;
  lost = false;
  breakT = 1.5;
  spawnQueue: EnemyKind[] = [];
  private spawnInterval = 0;
  blackHoles: { x: number; y: number; r: number; damage: number; life: number; pulse: number; seed: number }[] = [];
  /** Tears in space left by Dark Blade cuts; presentation only. */
  tears: Tear[] = [];
  corpses: { x: number; y: number; life: number; hp?: number; damage?: number }[] = [];
  bannerCarriers: Enemy[] = [];
  private waveSpawned = 0;
  private shieldGenerators: Enemy[] = [];
  private enemyLookup = new Map<number, Enemy>();
  private enemyLookupActive = false;
  private stationaryAttacks = false;
  private blastIndexReady = false;
  spawnT = 0;
  /** Bumped whenever a building is destroyed or rebuilt (static art changes). */
  mapVersion = 0;
  speed = 1;
  /** The run's random stream. Units draw from it in step order, so a run
   * replays exactly from its seed. */
  readonly rand: () => number;
  readonly keepId: number;
  /** Open city streets, for archers to wander between. */
  readonly streets: number[];
  private fieldDirty = true;
  private fieldT = 0;
  private acc = 0;
  private nextId = 1;
  private terrain: FieldTerrain;
  private towers = new Towers();
  /** Seconds until each tower may fire again; read only, for health bars. */
  get towerCooldowns(): ReadonlyMap<number, number> { return this.towers.cooldown; }
  private barracks = new Barracks();
  /** Wizard towers' turns and rests (the renderer reads their charge). */
  readonly wizards = new Wizards();
  /** Sigil towers' charge (the renderer reads it for their glow). */
  readonly sigilTowers = new SigilTowers();
  private darkKeeps = new DarkKeeps();
  private builders: Builders;
  private grid: Enemy[][] = Array.from({ length: CELL_COUNT }, () => []);
  private gridUsed: number[] = [];
  private defenders = new DefenderIndex();
  private defenderIndexActive = false;

  constructor(map: CityMap, levels: Levels, seed = 1, bonuses: Readonly<Bonuses> = NO_BONUSES, keepId?: number) {
    this.map = map;
    this.levels = levels;
    this.bonuses = bonuses;
    for (const b of map.buildings) {
      const o = decodeOrders(bonuses.buildingOrders?.[orderKey(b)]);
      if (Object.keys(o).length) this.orders.set(b.id, o);
      const c = center(b.rect);
      if (o.rally) this.rallies.set(b.id, {x:c.x+o.rally.x,y:c.y+o.rally.y});
      if (o.crosshair) { const p={x:c.x+o.crosshair.x,y:c.y+o.crosshair.y}; this.crosshairs.set(b.id,p); if(b.kind === "minelayerTower") this.mineAims.set(b.id,p); }
    }
    this.rand = resumableRng(seed);
    this.essenceSeed = seed;
    const n = map.buildings.length;
    this.solid = new Uint8Array(CELL_COUNT);
    this.hp = new Float32Array(n);
    this.maxHp = new Float32Array(n);
    this.built = new Int32Array(n);
    this.flash = new Float32Array(n);
    for (const b of map.buildings) {
      if (b.hidden) continue;
      this.hp[b.id] = this.maxHp[b.id] = maxHpOf(b, levels, bonuses, map);
      this.built[b.id] = b.cells.length;
      for (const c of b.cells) this.solid[c] = 1;
    }
    // Ponds block movement like buildings do, but belong to no building.
    for (let i = 0; i < CELL_COUNT; i++) if (map.type[i] === CellType.WATER) this.solid[i] = 1;
    this.pieces = map.buildings.filter((b) => b.piece);
    this.posterns = !!this.pieces.length && wallRank(bonuses.walls, "townWalls") >= TOWN_WALLS.posterns;
    const gates = map.buildings.filter((b) => b.kind === "gate" || (this.posterns && b.piece));
    this.ownSolid = gates.length ? this.solid.slice() : this.solid;
    for (const b of gates) for (const c of b.cells) this.ownSolid[c] = 0;
    this.gates = map.buildings.filter((b) => b.kind === "gate");
    this.foeSolid = this.gates.length && !gateBarred(bonuses.gate) ? this.solid.slice() : this.solid;
    this.keepId = keepId ?? map.buildings.find((b) => b.kind === "keep")!.id;
    this.baits = map.buildings.filter((b) => b.kind === "monsterBait");
    this.baitField = new Float64Array(this.baits.length ? CELL_COUNT : 0);
    this.builders = new Builders(levels);
    this.skyPalaces = launchPalaces(this);
    this.streets = streetCells(map);
    this.terrain = this.fieldTerrain();
    restoreOrders(this);
  }

  /** What the flow fields route over; its closures are rebuilt, not saved,
   * when a battle resumes from a snapshot (`battle-snapshot.ts`). */
  private fieldTerrain(): FieldTerrain {
    const map = this.map;
    return {
      solid: this.foeSolid,
      impassable: (i) => map.type[i] === CellType.WATER || this.rocks[i] === 1,
      cost: (i) => this.enterCost(i),
    };
  }

  /** Rebuilds what a snapshot can't hold after `decodeGraph` makes this sim
   * from one: the flow fields' closures and the enemies' spatial index. */
  revive() {
    this.terrain = this.fieldTerrain();
    this.grid = Array.from({ length: CELL_COUNT }, () => []);
    this.gridUsed = [];
    this.crowd.revive();
    this.indexEnemies();
  }

  /** Reconfigure a preallocated scenario lot using native HP, collision and art state. */
  configureLot(id: number, kind: Exclude<Building["kind"], "wall" | "gate" | "wallBallista">, rect: Building["rect"], active: boolean, health = 1) {
    const b = this.map.buildings[id];
    for (const cell of b.cells) if (this.map.owner[cell] === id) {
      this.map.owner[cell] = -1; this.map.type[cell] = CellType.PARK;
      this.solid[cell] = this.ownSolid[cell] = this.foeSolid[cell] = 0;
    }
    this.soldiers = this.soldiers.filter(s => s.home !== id);
    this.skyPalaces = this.skyPalaces.filter(p => p.id !== id);
    this.towers.cooldown.delete(id); this.towers.focus.delete(id); this.barracks.training.delete(id);
    this.wizards.forget(id); this.sigilTowers.forget(id);
    for(let corner=0;corner<4;corner++)this.darkKeeps.cooldown.delete(id*4+corner);
    this.rallies.delete(id);this.mineAims.delete(id);this.crosshairs.delete(id);this.orders.delete(id);
    this.chrono.delete(id); this.wispOwners.delete(id);
    b.kind = kind; b.rect = { ...rect }; b.hidden = !active;
    b.cells = [];
    for (let y=rect.y;y<rect.y+rect.h;y++) for (let x=rect.x;x<rect.x+rect.w;x++) b.cells.push(cellIndex(x,y));
    this.maxHp[id] = active ? maxHpOf(b, this.levels, this.bonuses, this.map) : 0;
    this.hp[id] = this.maxHp[id] * health;
    this.built[id] = active && health > 0 ? b.cells.length : 0;
    if (active) for (const cell of b.cells) {
      this.map.owner[cell] = id;
      this.map.type[cell] = kind === "house" ? CellType.HOUSE : CellType.STRUCT;
      this.solid[cell] = this.ownSolid[cell] = this.foeSolid[cell] = health > 0 ? 1 : 0;
    }
    const structure=this.map.structures.find(s=>s.uid===b.structureUid);
    if (structure && kind !== "house") {
      structure.kind = kind;
      structure.rect = { ...rect };
    }
    const old=this.skyPalaces;
    this.skyPalaces=launchPalaces(this).filter(p=>p.id===id && active || old.some(o=>o.id===p.id)).map(p=>old.find(o=>o.id===p.id)??p);
    this.changed.push(...b.cells); this.mapVersion++; this.fieldDirty=true; this.fieldT=0;
  }

  get keep(): Building {
    return this.map.buildings[this.keepId];
  }
  keepHp() {
    return this.hp[this.keepId];
  }
  keepMaxHp() {
    return this.maxHp[this.keepId];
  }
  /** Whether building `id` is a palace floating in the sky, out of reach. */
  aloft(id: number) {
    return this.skyPalaces.length > 0 && this.skyPalaces.some((p) => p.id === id);
  }
  ownsBuilding(b: Building) { return this.scenario?.owns?.(b) ?? true; }
  intact(b: Building) {
    return !b.hidden && this.ownsBuilding(b) && this.built[b.id] === b.cells.length;
  }
  newId() {
    return this.nextId++;
  }

  /** Advance by real elapsed seconds (fixed internal timestep). */
  update(seconds: number) {
    if (this.lost) return;
    this.acc += Math.min(seconds, 0.25) * this.speed;
    while (this.acc >= STEP && !this.lost) {
      this.acc -= STEP;
      this.step(STEP);
    }
  }

  readonly crowd = new EnemyCrowd();
  /** Run-local scenery history, independent of rendering and combat rules. */
  readonly blight = new BlightTrail();

  step(dt: number) {
    // Kill tallies credit a fallen troop's blows (arrows still flying) to its home.
    if (this.tallyHomes) for (const s of this.soldiers) this.tallyHomes.set(s.id, s.home);
    this.time += dt;
    if (this.wave > 0) this.stats.current.seconds += dt;
    this.fieldT -= dt;
    this.syncBoulders();
    this.syncTrails();
    if (this.fieldDirty && this.fieldT <= 0) this.computeField();
    this.runWaves(dt);
    if (this.skyPalaces.length) stepSkyPalaces(this, dt);
    if (!this.atmosphere && groundWeather(areaForWave(this.wave).id)) this.atmosphere = new Atmosphere();
    this.atmosphere?.step(this, dt);
    if (!this.scenario?.passiveEnemies) this.crowd.begin(this);
    this.indexEnemies();
    this.markEnemies();
    prepareCrowdAttacks(this);
    try { this.stepUnits(dt); } finally { this.crowd.end(); }
    stepBlackHoles(this, dt);
    stepTears(this, dt);
    stepPoison(this, dt);
    this.sweepAway();
    this.tick(dt);
    if (!this.scenario?.ignoreKeepLoss && this.hp[this.keepId] <= 0 && !this.lost) {
      this.lost = true;
      this.events.push({ type: "lost", wave: this.wave });
    }
  }

  /** Everyone acts, in a fixed order (it decides the random draws). */
  private stepUnits(dt: number) {
    this.bannerCarriers = this.enemies.filter(e => e.hp > 0 && e.kind === "bannerCaptain");
    ageGraves(this, dt);
    for (const corpse of this.corpses) corpse.life -= dt;
    this.corpses = this.corpses.filter(c => c.life > 0);
    // Defenders do not move or spawn until after all enemies have acted.
    // Outside this phase, direct callers retain the live linear lookup.
    this.defenderIndexActive = this.enemies.length >= 32 && this.soldiers.length + this.civilians.length >= 16;
    if (this.defenderIndexActive) this.defenders.rebuild(this.soldiers, this.civilians, this.enemies.some(e => isBlightWorm(e.kind)));
    try {
      this.enemyLookup.clear();
      this.enemyLookupActive = this.enemies.some(e => e.fortressPart || e.leader !== undefined);
      if (this.enemyLookupActive) for (const e of this.enemies) this.enemyLookup.set(e.id, e);
      if (!this.scenario?.passiveEnemies) for (const e of this.enemies) if (e.hp > 0) {
        const x = e.x, y = e.y;
        if (e.blob?.tether === undefined || !pullBlob(this, e, dt)) stepEnemy(this, e, dt);
        this.blight.travel(e, x, y);
        this.crowd.sync(e);
      }
      transferCrowdAttacks(this);
    } finally {
      this.defenderIndexActive = false;
      this.enemyLookupActive = false;
      this.enemyLookup.clear();
    }
    for (const e of this.enemies) if (e.fortressParts) finishFortressStep(this, e);
    // Projectiles and friendly attacks do not move/spawn enemies. Preserve
    // the first blast's reindex timing, then share that snapshot until
    // builders push enemies out or ice slides them at the end of the tick.
    this.stationaryAttacks = true;
    this.blastIndexReady = false;
    try {
      this.stepAttacks(dt);
    } finally {
      this.stationaryAttacks = false;
      this.blastIndexReady = false;
    }
    if (!this.scenario?.noCivilians) this.builders.step(this, dt);
    this.iceMotion.step(this, dt);
  }

  private stepAttacks(dt: number) {
    this.towers.step(this, dt);
    stepArrows(this, dt);
    stepBallistaBolts(this, dt);
    stepSpikes(this, dt);
    stepGates(this, dt);
    stepShells(this, dt);
    stepMines(this, dt);
    stepNano(this, dt);
    stepSiegeShots(this, dt);
    stepBlightLasers(this, dt);
    stepPlasma(this, dt);
    this.wizards.step(this, dt);
    stepFlames(this, this.wizards, dt);
    stepFrosts(this, dt);
    this.sigilTowers.step(this, dt);
    stepSigils(this, dt);
    this.darkKeeps.step(this, dt);
    this.barracks.step(this, dt);
    stepCityWatch(this, dt);
    this.warBanner?.refresh(this);
    for (const s of this.soldiers) {
      stepBannerLife(this, s, dt);
      const x0 = s.x, y0 = s.y;
      const soldierDt = this.scenario?.soldierDt?.(s, dt) ?? dt;
      if (soldierDt > 0) STEP_SOLDIER[s.kind](this, s, soldierDt);
      fence(this, s, x0, y0);
      stepBannerLife(this, s, 0);
    }
    stepMeteors(this, dt);
    stepFrostNova(this, dt);
    stepReinforcements(this, dt);
    stepFireballs(this, dt);
    stepBlazes(this, dt);
    quench(this);
    stepFloods(this, dt);
  }

  /** The dead, and civilians who made it indoors, leave the board; a
   * Mother's brood bursts out where she fell. */
  private sweepAway() {
    const hatched: Enemy[] = [];
    // Worm collapse can itself trigger native death effects. Settle those
    // deaths once each before promoting any surviving pieces.
    const processed = this.enemies.some(e => isBlightWorm(e.kind)) ? new Set<number>() : undefined;
    let pending: boolean;
    do {
      pending = false;
      let processedDeath = false;
      if (processed) cullShortWorms(this.enemies);
      for (const e of this.enemies) {
        if (e.hp > 0 || processed?.has(e.id)) continue;
        if (e.escaped || e.raidBuilding) continue;
        processedDeath = true;
        processed?.add(e.id);
        this.scenario?.died?.(e);
        if (!e.fortressPart) {
          this.slain[e.kind]++;
          this.stats.current.slain++;
          const root = this.wormRoot.get(e.id);
          this.essence += e.blob ? blobEssence(e.maxHp) : essenceFor(e.kind, e.id, this.essenceSeed, root === undefined ? 1 : bossLuck(this.essenceSeed, root));
        }
        if (e.fortressParts) for (const part of e.fortressParts) part.hp = 0;
        bury(this, e);
        frostDeath(this, e);
        nanoDeath(this, e);
        if (!e.fortressPart && !ENEMIES[e.kind].fortress && !ENEMIES[e.kind].hatched && e.kind !== "ashPhoenix" && this.corpses.length < MAX_WAVE_ENEMIES) this.corpses.push({ x: e.x, y: e.y, life: 10, hp: Math.max(1, e.maxHp * .4), damage: ENEMIES[e.kind].damage * .4 });
        if (e.kind === "ashPhoenix" && !e.reborn) {
          const egg = this.spawnAuxiliary("phoenixEgg", e.x, e.y);
          if (egg) egg.abilityT = 5;
        }
        const splits = ENEMIES[e.kind].splits;
        if (splits && !e.blob) for (let n = 0; n < splits.count && this.waveSpawned < waveCap(this.wave); n++, this.waveSpawned++) hatched.push(this.hatch(splits.into, e, n, splits.count));
      }
      if (processed && processedDeath) {
        cullShortWorms(this.enemies);
        pending = this.enemies.some(e => e.hp <= 0 && !e.escaped && !e.raidBuilding && !processed.has(e.id));
      }
    } while (pending);
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    this.shieldGenerators = this.shieldGenerators.filter(e => e.hp > 0);
    this.enemies.push(...hatched);
    if (this.blobPieces.length || this.blobs) this.sweepBlobs();
    if (this.enemies.some(e => isBlightWorm(e.kind))) {
      const alive = new Set(this.enemies.map(e => e.id));
      for (const e of this.enemies) if (isBlightWorm(e.kind) && e.worm && e.leader !== undefined && !alive.has(e.leader)) promoteWorm(this, e);
    }
    for (const s of this.soldiers) if (s.hp <= 0 && s.called) calledFell(this, s);
    for (const s of this.soldiers) if (s.hp <= 0 && s.kind !== "flagBearer" && !s.risen && !s.called) this.stats.current.troopsLost++;
    for (const c of this.civilians) if (c.hp <= 0) this.stats.current.civiliansLost++;
    this.soldiers = this.soldiers.filter((s) => s.hp > 0);
    this.civilians = this.civilians.filter((c) => c.hp > 0 && !atHome(this, c) && !escaped(c));
  }

  /** Effects age, scorches cool, hit flashes fade. */
  private tick(dt: number) {
    if (this.blobFlows.length) {
      for (const f of this.blobFlows) f.t += dt;
      this.blobFlows = this.blobFlows.filter(f => f.t < BLOB_SIM.flow);
    }
    if (this.mageBolts.length) {
      for (const b of this.mageBolts) b.t += dt;
      this.mageBolts = this.mageBolts.filter(b => b.t < b.life);
    }
    for (const e of this.enemies) ageMageChill(e, dt);
    for (const rock of this.fortressRubble) rock.life -= dt;
    if (this.fortressRubble.length) this.fortressRubble = this.fortressRubble.filter(rock => rock.life > 0);
    for (const fx of this.effects) fx.t += dt;
    this.effects = this.effects.filter((fx) => fx.t < 0.6);
    for (const s of this.scorches) s.t += dt;
    this.scorches = this.scorches.filter((s) => s.t < s.life);
    for (const units of [this.enemies, this.soldiers, this.civilians]) for (const u of units) u.flash = Math.max(0, u.flash - dt);
    for (const e of this.enemies) if (e.slash && (e.slash.t -= dt) <= 0) delete e.slash;
    for (const e of this.enemies) if (e.breath && (e.breath.t -= dt) <= 0) delete e.breath;
    for (const e of this.enemies)
      if (e.chill !== undefined && (e.chill -= dt) <= 0) delete e.chill;
    for (const e of this.enemies)
      if (e.freeze !== undefined && (e.freeze -= dt) <= 0) delete e.freeze;
    for (const e of this.enemies)
      if (e.stagger !== undefined && (e.stagger -= dt) <= 0) delete e.stagger;
    for (const e of this.enemies) {
      if (e.burn === undefined) continue;
      if (e.hp > 0 && !sheltered(this, e.x, e.y)) this.hurtEnemy(e, e.burnDps! * Math.min(dt, e.burn), false, "ranged", undefined, false, "fire", 0, e.burnOrigin);
      if ((e.burn -= dt) <= 0) {
        delete e.burn;
        delete e.burnDps;
        delete e.burnOrigin;
      }
    }
    stepIceFire(this, dt);
    stepVenom(this, dt);
    stepBleed(this, dt);
    for (const s of this.soldiers)
      if (s.guard !== undefined && (s.guard -= dt) <= 0) delete s.guard;
    stepStabs(this, dt);
    stepSwings(this, dt);
    stepBlades(this, dt);
    stepBolts(this, dt);
    for (let i = 0; i < this.flash.length; i++) if (this.flash[i] > 0) this.flash[i] = Math.max(0, this.flash[i] - dt);
  }

  // ── Waves ─────────────────────────────────────────────────────────────
  /** Starts the defense on `wave` rather than the first, before the first
   * step. The opening break is shorter than a wave's, so the wave before is
   * never counted as cleared. */
  startAt(wave: number) {
    if (this.time === 0 && this.wave === 0) this.wave = Math.max(1, Math.floor(wave)) - 1;
  }

  startUnitTester() {
    if (this.time !== 0 || this.wave !== 0) return;
    this.tester = true;
    this.wave = 1;
    this.stats.begin(1, 0, 0);
  }

  /** Uses ordinary enemy assembly, including chain segments and fortress parts. */
  summonEnemy(kind: EnemyKind): boolean {
    if (!this.tester || this.lost || !ENEMIES[kind]) return false;
    this.waveSpawned = this.enemies.length;
    const def = ENEMIES[kind], fort = def.fortress;
    const slots = fort ? 1 + fort.turrets + fort.legs + fort.armor : def.chainLength ?? 1;
    if (this.waveSpawned + slots > waveCap(this.wave)) return false;
    const before = this.enemies.length;
    this.spawnEnemy(kind);
    if (this.enemies.length === before) return false;
    this.stats.current.spawned++;
    return true;
  }

  private runWaves(dt: number) {
    if (this.scenario?.manualWaves) return;
    if (this.tester) { this.waveSpawned = this.enemies.length; return; }
    if (this.spawnQueue.length) {
      this.spawnT -= dt;
      while (this.spawnT <= 0 && this.spawnQueue.length) {
        if (this.waveSpawned >= waveCap(this.wave)) { this.spawnQueue = []; break; }
        // Release every wave over five seconds, including at the fixed 30 Hz step.
        if (!this.spawnInterval) this.spawnInterval = 5 / this.spawnQueue.length;
        this.spawnT += this.spawnInterval;
        this.spawnEnemy(this.spawnQueue.pop()!);
      }
      return;
    }
    if (this.enemies.length) return;
    if (this.wave > 0 && this.breakT === BREAK_SECONDS) this.events.push({ type: "waveCleared", wave: this.wave });
    this.breakT -= dt;
    if (this.breakT <= 0) {
      this.wave++;
      this.breakT = BREAK_SECONDS;
      this.spawnQueue = buildWave(this.wave, this.rand);
      this.spawnInterval = 0;
      this.waveSpawned = 0;
      this.spawnT = 0;
      this.stats.begin(this.wave, waveDifficulty(this.wave), this.spawnQueue.length);
      this.events.push({ type: "waveStart", wave: this.wave });
    }
  }

  /** A scenario wave shares native spawning limits and battle statistics. */
  beginManualWave(wave: number, budget: number, count: number) {
    this.wave = wave;
    this.waveSpawned = 0;
    this.stats.begin(wave, budget, count);
  }

  releaseEnemy(kind: EnemyKind, at: Point) { const before=this.enemies.length; this.spawnEnemy(kind,at); return this.enemies.length>before; }

  private spawnEnemy(kind: EnemyKind, at?: Point) {
    const fort = ENEMIES[kind].fortress;
    if (this.waveSpawned + (fort ? 1 + fort.turrets + fort.legs + fort.armor : 1) > waveCap(this.wave)) return;
    for (let tries = 0; tries < 20; tries++) {
      const margin = fort ? ENEMIES[kind].size / 2 + 1 : 1;
      const side = !at && this.map.outpost && !fort && !isBlightWorm(kind) ? this.sideEntry(kind) : null;
      const heads = side ? null : this.trailheads(kind);
      // A walker enters at one of the trailheads, where there are trails.
      const x = at?.x ?? side?.x ?? (heads ? heads[Math.floor(this.rand() * heads.length)] + (this.rand() * 2 - 1) * TRAIL.spread : margin + this.rand() * (CELLS_W - 2 * margin));
      const y = at?.y ?? side?.y ?? (isBlightWorm(kind) ? wormTuning(kind).entryY : (fort ? fort.height / 2 + .5 : .5) + this.rand() * 2);
      if (blocked(this.solid, x, y)) continue;
      this.enemies.push(this.newEnemy(kind, x, y));
      this.waveSpawned++;
      // The Dark One's hordes tear through from the burning dimension.
      if (!at && ENEMIES[kind].faction === "darkOne" && !isBlightWorm(kind)) reportBattleSound(this, "portalArrival");
      let leader = this.enemies[this.enemies.length - 1];
      const worm = isBlightWorm(kind) ? [leader] : undefined;
      if (fort) assembleFortress(this, leader);
      const length = ENEMIES[kind].chainLength ?? 1;
      for (let n = 1; n < length && this.waveSpawned < waveCap(this.wave); n++) {
        const segment = this.newEnemy(kind, x, worm ? y - n * wormTuning(kind).spacing : Math.max(0.25, y - n * 0.3));
        segment.leader = leader.id;
        this.enemies.push(segment);
        this.waveSpawned++;
        leader = segment;
        worm?.push(segment);
      }
      if (worm) initWorm(this, worm);
      if (kind === "blightWorm" && worm) for (const segment of worm) this.wormRoot.set(segment.id, worm[0].id);
      return;
    }
  }

  /** Where a new enemy of `kind` comes onto the Ember Forge outpost's
   * board: a walker at one of the trails' ways in, from whichever side it
   * comes, anything else (fliers, boats) anywhere along a side picked at
   * random. Fortresses and Blight worms still come from the top. */
  private sideEntry(kind: EnemyKind): Point {
    const def = ENEMIES[kind], entries = !def.flying && !def.boat ? this.trails?.entries : undefined;
    const depth = 0.5 + this.rand() * 2;
    if (entries?.length) {
      const e = entries[Math.floor(this.rand() * entries.length)], off = (this.rand() * 2 - 1) * TRAIL.spread;
      return { x: e.x - e.dy * off + e.dx * depth, y: e.y + e.dx * off + e.dy * depth };
    }
    const side = Math.floor(this.rand() * 4), along = 1 + this.rand() * (CELLS_W - 2);
    return side === 0 ? { x: along, y: depth } : side === 1 ? { x: along, y: CELLS_H - depth } : side === 2 ? { x: depth, y: along } : { x: CELLS_W - depth, y: along };
  }

  /** The trailheads a new enemy of `kind` enters at: those of the area's
   * trails for anything that walks or slithers in, none for fliers, boats
   * and fortresses (or without trails). */
  private trailheads(kind: EnemyKind): readonly number[] | null {
    const def = ENEMIES[kind];
    if (!this.trails?.heads.length || def.flying || def.boat || def.fortress) return null;
    return this.trails.heads;
  }

  /** The `n`th of `count` young of `kind` bursting from `mother`: spread
   * evenly around where she fell, or on the spot if that is inside a wall. */
  private hatch(kind: EnemyKind, mother: Enemy, n: number, count: number): Enemy {
    if (isBlightPrism(mother.kind)) {
      const direction = dartDirection(mother.facing, n);
      // Fliers can emerge over the building their parent was attacking.
      const r = enemySize(mother) * .5;
      const young = this.newEnemy(kind, mother.x + direction.x * r, mother.y + direction.y * r);
      young.dartBurst = { ...direction, left: BLIGHT_FLIERS.scatterSeconds };
      young.facing = direction;
      young.cd = BLIGHT_FLIERS.scatterSeconds;
      return young;
    }
    const spider = isBlightSpider(mother.kind);
    // A spider's brood bursts out in a ring; other broods land in a triangle.
    const k = spider ? SPIDER_BURST[n % SPIDER_BURST.length] : HATCH_SPOTS[n % HATCH_SPOTS.length];
    const r = enemySize(mother) * 0.5 * (spider ? BLIGHT_SPIDER.burst : 1);
    const x = mother.x + k.x * r,
      y = mother.y + k.y * r;
    const free = x > 0 && y > 0 && x < CELLS_W && y < CELLS_H && !blocked(this.solid, x, y);
    const point = isBlightWorm(mother.kind) && mother.burrow ? wormOpenPoint(this, { x, y }, mother.kind) : free ? { x, y } : mother;
    const young = this.newEnemy(kind, point.x, point.y);
    // They burst out at a run, then scatter before they think to fight.
    young.cd = 0.4 + (n / count) * 0.2;
    return young;
  }

  /** Releases the blob pieces blasts broke off, then lets touching blobs
   * merge (`blobs.ts`). */
  private sweepBlobs() {
    for (const p of this.blobPieces) {
      const open = p.x > 0 && p.y > 0 && p.x < CELLS_W && p.y < CELLS_H && !blocked(this.solid, p.x, p.y);
      const at = open ? p : p.from;
      const piece = this.waveSpawned < waveCap(this.wave) ? this.newEnemy(p.core ? CORES[p.core].kind : kindForPiece(p.hp), at.x, at.y) : null;
      if (piece && p.core) { piece.cd = 0.4; this.enemies.push(piece); this.waveSpawned++; continue; }
      if (!piece) {
        if (p.core) continue;
        // No room in the wave: the piece stays in its blob, if it lives.
        if (p.from.hp > 0) { p.from.hp += p.hp; p.from.maxHp += p.maxHp; refit(p.from); }
        continue;
      }
      piece.hp = p.hp; piece.maxHp = p.maxHp; piece.blob = { t: this.time }; piece.cd = 0.4;
      this.enemies.push(piece);
      this.waveSpawned++;
    }
    this.blobPieces.length = 0;
    if (!this.blobs) return;
    // Cores swallow what their threads brought in as it arrives.
    const gone = this.blobSwallowed.size ? swallowBlobs(this) : new Set<Enemy>();
    if (this.time >= this.blobMergeAt) {
      this.blobMergeAt = this.time + BLOB_SIM.mergePeriod;
      for (const e of mergeBlobs(this)) gone.add(e);
      tetherBlobs(this);
    }
    if (!gone.size) return;
    reportBattleSound(this, "blobMerge");
    this.enemies = this.enemies.filter(e => !gone.has(e));
    // Absorbed, not killed: no kill, Essence, corpse or brood.
    for (const e of gone) { this.blobFlows.push({ x: e.x, y: e.y, mass: e.hp, into: e.blob!.into!, t: 0 }); e.hp = 0; }
  }

  spawnAuxiliary(kind: EnemyKind, x: number, y: number): Enemy | null {
    if (this.waveSpawned >= waveCap(this.wave)) return null;
    const enemy = this.newEnemy(kind, x, y);
    this.enemies.push(enemy);
    this.waveSpawned++;
    return enemy;
  }

  private newEnemy(kind: EnemyKind, x: number, y: number): Enemy {
    const hp = ENEMIES[kind].hp;
    const enemy: Enemy = {
      id: this.newId(),
      kind,
      x,
      y,
      hp,
      maxHp: hp,
      cd: 0,
      jx: (this.rand() - 0.5) * 0.5,
      jy: (this.rand() - 0.5) * 0.5,
      distract: -1,
      distractT: 0,
      rollT: this.rand() * 0.5,
      marked: false,
      flash: 0,
      ...(kind === "burrowingMole" ? { burrow: 1 } : {}),
      ...(ENEMIES[kind].shield ? { shieldHp: ENEMIES[kind].shield!.hp } : {}),
    };
    if (kind === "burrowingMole") reportBattleSound(this, "burrowRumble");
    if (isBlightFlier(kind)) reportBattleSound(this, "flierScreech");
    if (ENEMIES[kind].shield) this.shieldGenerators.push(enemy);
    if (isBlobKind(kind)) { this.blobs = true; initBlob(enemy, this.time); }
    if (this.enemyLookupActive) this.enemyLookup.set(enemy.id, enemy);
    return enemy;
  }

  // ── Flow field ────────────────────────────────────────────────────────
  /** Cost of stepping out of a cell for a ground enemy. */
  private enterCost(i: number): number {
    if (this.foeSolid[i]) {
      const b = this.map.owner[i];
      return 3 + this.hp[b] / 6 + (this.scenario?.toll?.[i] ?? 0);
    }
    if (this.map.type[i] === CellType.ROAD) return 1;
    const wear = this.trails?.wear[i];
    return wear ? trailCost(wear) : 1.25;
  }

  computeField() {
    this.fieldDirty = false;
    this.fieldT = 0.25;
    fillFlowField(this.field, this.keep.cells, this.terrain);
    if (this.baits.length) fillFlowField(this.baitField, this.baits.filter((b) => this.intact(b)).flatMap((b) => b.cells), this.terrain);
    if (!this.scenario) fillFlowField(this.nearField, this.raidTargets(), this.terrain);
  }

  /** Every cell of every building an ordinary enemy goes for: standing,
   * within reach, and not a wall stone, gate or fence, which it only breaks
   * when they are the cheapest way to something else. The keep is one. */
  private raidTargets(): number[] {
    const out: number[] = [];
    for (const b of this.map.buildings)
      if (b.kind !== "wall" && b.kind !== "gate" && !b.fence && this.intact(b) && !this.aloft(b.id)) out.push(...b.cells);
    return out;
  }

  /** The field enemies on foot walk: toward the nearest standing bait while
   * any stands, else the keep. */
  marchField(enemy?: Point): Float64Array {
    const scenario = enemy && this.scenario?.fieldFor?.(enemy);
    if (scenario) return scenario;
    return this.baits.length && baitStanding(this) ? this.baitField : this.field;
  }
  /** Native weighted routing toward a scenario's current objective. */
  targetField(goals: readonly number[]) {
    const field = new Float64Array(CELL_COUNT);
    fillFlowField(field, goals, this.terrain);
    return field;
  }

  // ── Enemy index ───────────────────────────────────────────────────────
  /** During enemy movement, IDs are stable but positions are not. Direct
   * callers outside that phase still see the current enemy array. */
  livingEnemy(id: number): Enemy | undefined {
    const e = this.enemyLookupActive ? this.enemyLookup.get(id) : this.enemies.find(e => e.id === id);
    return e && e.hp > 0 ? e : undefined;
  }

  /** Same cell-order ties as enemiesNear, without a candidate array per
   * lightning hop. Only test the struck set for improving candidates. */
  chainTarget(x: number, y: number, r: number, struck: Set<number>): Enemy | null {
    let best: Enemy | null = null, bd = r * r;
    const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(CELLS_W - 1, Math.floor(x + r));
    const y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(CELLS_H - 1, Math.floor(y + r));
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++)
      for (const e of this.grid[cellIndex(cx, cy)]) {
        if (e.hp <= 0 || (e.walker || e.fortressPart?.role === "armor") && e.untargetable) continue;
        const d = sq(e.x - x) + sq(e.y - y);
        if ((d < bd || (d === bd && !best)) && !struck.has(e.id)) { best = e; bd = d; }
      }
    return best;
  }

  private indexEnemies() {
    for (const i of this.gridUsed) this.grid[i].length = 0;
    this.gridUsed.length = 0;
    for (const e of this.enemies) {
      const i = cellAt(e.x, e.y);
      if (!this.grid[i].length) this.gridUsed.push(i);
      this.grid[i].push(e);
    }
  }

  /** Friendly projectiles that move enemies invalidate the shared blast snapshot. */
  reindexAfterDisplacement() {
    this.crowd.syncMoved();
    this.indexEnemies();
    this.blastIndexReady = this.stationaryAttacks;
  }

  /** nearest(enemiesNear(...)) in one pass. Cell/list order and inclusive
   * range edges match that shortlist; callers choose which tied target wins. */
  nearestEnemy(x: number, y: number, r: number, lastWins = true): Enemy | null {
    let best: Enemy | null = null, bd = r * r;
    const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(CELLS_W - 1, Math.floor(x + r));
    const y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(CELLS_H - 1, Math.floor(y + r));
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++)
      for (const e of this.grid[cellIndex(cx, cy)]) {
        if (!(e.hp > 0) || e.fortressPart?.role === "armor" || e.untargetable) continue;
        const d = sq(e.x - x) + sq(e.y - y);
        if (d <= bd && (lastWins || d < (best ? bd : Infinity))) { best = e; bd = d; }
      }
    return best;
  }

  /** Native cell/list order, inclusive square edges. Blast queries remain circular. */
  enemiesInSquare(x: number, y: number, r: number): Enemy[] {
    const out: Enemy[] = [];
    const x0=Math.max(0,Math.floor(x-r)),x1=Math.min(CELLS_W-1,Math.floor(x+r));
    const y0=Math.max(0,Math.floor(y-r)),y1=Math.min(CELLS_H-1,Math.floor(y+r));
    const square={x,y,r};
    for(let cy=y0;cy<=y1;cy++) for(let cx=x0;cx<=x1;cx++)
      for(const e of this.grid[cellIndex(cx,cy)]) if(e.hp>0 && e.fortressPart?.role!=="armor" && !(e.walker&&e.untargetable) && inSquare(square,e.x,e.y)) out.push(e);
    return out;
  }

  nearestEnemyInSquare(x:number,y:number,r:number,lastWins=true): Enemy|null {
    let best:Enemy|null=null,bd=Infinity;
    for(const e of this.enemiesInSquare(x,y,r)) {
      if(e.untargetable)continue;
      const d=sq(e.x-x)+sq(e.y-y);
      if(d<bd || lastWins&&d===bd){best=e;bd=d;}
    }
    return best;
  }

  /** Crosshair priority is evaluated after weapon eligibility, so an
   * ineligible nearby flier cannot suppress a cannon's ordinary targets. */
  buildingCandidates(b: Building, r: number, eligible: (e:Enemy)=>boolean = ()=>true): Enemy[] {
    const c=center(b.rect), all=this.enemiesInSquare(c.x,c.y,r).filter(e=>!e.untargetable&&eligible(e));
    const aim=this.crosshairs.get(b.id) ?? (b.kind==="minelayerTower"?this.mineAims.get(b.id):undefined);
    const near=aim?all.filter(e=>inSquare({...aim,r:2},e.x,e.y)):[];
    const pool=near.length?near:all;
    const mode=ordersOf(this,b).targetMode??"closest";
    // Stable sort preserves the native first-wins order of Closest.
    if(mode==="closest") {
      const origin=near.length?aim!:c;
      return pool.sort((a,b)=>sq(a.x-origin.x)+sq(a.y-origin.y)-sq(b.x-origin.x)-sq(b.y-origin.y));
    }
    return pool.sort(targetComparator(this,mode,near.length?aim!:c,pool));
  }

  buildingTarget(b:Building,r:number,eligible?:(e:Enemy)=>boolean):Enemy|null {
    if(ordersOf(this,b).targetMode)return this.buildingCandidates(b,r,eligible)[0]??null;
    // The default single-target path stays allocation-free and keeps the
    // original native first-wins tie rule, including crosshair fallback.
    const c=center(b.rect),square={...c,r},aim=this.crosshairs.get(b.id)??(b.kind==="minelayerTower"?this.mineAims.get(b.id):undefined);
    const nearby=aim?{...aim,r:2}:null;
    let best:Enemy|null=null,near:Enemy|null=null,bd=Infinity,nd=Infinity;
    const x0=Math.max(0,Math.floor(c.x-r)),x1=Math.min(CELLS_W-1,Math.floor(c.x+r));
    const y0=Math.max(0,Math.floor(c.y-r)),y1=Math.min(CELLS_H-1,Math.floor(c.y+r));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)for(const e of this.grid[cellIndex(x,y)]) {
      if(!(e.hp>0)||e.untargetable||e.fortressPart?.role==="armor"||!inSquare(square,e.x,e.y)||eligible&&!eligible(e))continue;
      const d=sq(e.x-c.x)+sq(e.y-c.y);
      if(d<bd){best=e;bd=d;}
      if(nearby&&inSquare(nearby,e.x,e.y)) {const d=sq(e.x-nearby.x)+sq(e.y-nearby.y);if(d<nd){near=e;nd=d;}}
    }
    return near??best;
  }

  troopTarget(s:Soldier,r:number,eligible:(e:Enemy)=>boolean=()=>true,candidates?:Enemy[]):Enemy|null {
    const home=this.map.buildings[s.home],o=home?ordersOf(this,home):{};
    // Reach, not the deployment square: troops shoot or strike whatever is in
    // reach, even past their range; only walking keeps inside it.
    const pool=(candidates??this.enemiesNear(s.x,s.y,r)).filter(e=>!e.untargetable&&eligible(e));
    if(!o.targetMode) return nearest(pool,s,r*r,true);
    return pool.sort(targetComparator(this,o.targetMode,s,pool))[0]??null;
  }

  /** Enemies within `r` of a point (uses the cell index). */
  enemiesNear(x: number, y: number, r: number): Enemy[] {
    const out: Enemy[] = [];
    const x0 = Math.max(0, Math.floor(x - r)),
      x1 = Math.min(CELLS_W - 1, Math.floor(x + r));
    const y0 = Math.max(0, Math.floor(y - r)),
      y1 = Math.min(CELLS_H - 1, Math.floor(y + r));
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++)
        for (const e of this.grid[cellIndex(cx, cy)]) if (e.hp > 0 && e.fortressPart?.role !== "armor" && !(e.walker && e.untargetable) && sq(e.x - x) + sq(e.y - y) <= r * r) out.push(e);
    return out;
  }

  private markEnemies() {
    for (const e of this.enemies) { e.marked = false; delete e.slowed; delete e.markDamage; }
    for (const b of this.map.buildings) {
      if (b.kind !== "watchTower" || !this.intact(b)) continue;
      const p = buildingPaths(this, b), signal = pathRank(p, "watchTower", "signalFires"), spot = pathRank(p, "watchTower", "spotters");
      const c = center(b.rect), r = watchReach(this, b);
      for (const e of this.enemiesInSquare(c.x, c.y, r)) {
        e.marked = true;
        if (this.bonuses.structurePaths) e.markDamage = Math.max(e.markDamage ?? 2, SPOTTERS.mark[spot]);
        if (!signal) continue;
        e.slowed = Math.min(e.slowed ?? 1, SIGNAL.slow[signal]);
        if (signal >= 3) ignite(e, SIGNAL.burn, 0.5);
      }
    }
  }

  /** The living soldier or civilian nearest (x, y) within `r`. */
  nearestDefender(x: number, y: number, r: number): Soldier | Civilian | null {
    if (this.defenderIndexActive && Number.isFinite(x + y + r)) return this.defenders.nearest(x, y, r);
    let best: Soldier | Civilian | null = null, bd = r * r;
    // Keep the original last-wins tie order without allocating a list per enemy.
    for (let team = 0; team < 2; team++) {
      const units = team === 0 ? this.soldiers : this.civilians;
      for (const u of units) {
        if (u.hp <= 0 || cloaked(u) || perched(u)) continue;
        const d = sq(u.x - x) + sq(u.y - y);
        if (d <= bd) { best = u; bd = d; }
      }
    }
    return best;
  }

  /** Body contacts include cloaked/perched people, matching worm trampling.
   * Positions stay fixed during the enemy phase; direct calls remain live. */
  contactDefenders(x: number, y: number, margin: number): readonly (Soldier | Civilian)[] {
    if (this.defenderIndexActive && Number.isFinite(x + y + margin)) {
      const near = this.defenders.contacts(x, y, margin);
      if (near) return near;
    }
    return [...this.soldiers, ...this.civilians];
  }

  // ── Damage and rebuilding ─────────────────────────────────────────────
  /** Hurts `e` (double when marked); a steady burn hurts it without the
   * flash of a blow. Optional credit is statistics-only; it never changes
   * the physical origin used for shields, reflection or directional armor. */
  hurtEnemy(e: Enemy, amount: number, flash = true, source: "ranged" | "melee" = "ranged", origin?: DamageOrigin, projectile = false, element: "physical" | "fire" | "explosion" = "physical", pierce = 0, credit?: DamageOrigin, viaBody = false): boolean {
    if (e.hp <= 0 || !Number.isFinite(amount) || amount <= 0) return false;
    if (e.walker) {
      if (e.walker.phase !== "grounded") return false;
      let landed = false;
      for (const part of e.fortressParts!) if (part.hp > 0 && part.fortressPart?.role === "turret")
        landed = this.hurtEnemy(part, amount, flash, source, origin, projectile, element, pierce, credit, true) || landed;
      if (landed && flash) e.flash = .12;
      return landed;
    }
    if (e.fortressPart?.role === "armor") return false;
    const equipmentBuilding = origin?.building ?? (origin && "home" in origin ? (origin as Soldier).home : undefined);
    const equipmentUid = equipmentBuilding === undefined ? undefined : this.map.buildings[equipmentBuilding]?.structureUid;
    if(equipmentUid !== undefined) amount *= this.bonuses.equipment?.[equipmentUid]?.power ?? 1;
    if (e.fortressPart?.role === "turret" && source === "melee" && !viaBody && (origin as Partial<Soldier> | undefined)?.kind !== "valkyrie") return false;
    if (isBlightWorm(e.kind) && (e.burrow || e.untargetable)) return false;
    if (source === "ranged") {
      let shield: Enemy | undefined;
      for (const g of this.shieldGenerators) {
        if (g.hp <= 0 || !((g.shieldHp ?? 0) > 0) ||
          sq(g.x - e.x) + sq(g.y - e.y) > sq(ENEMIES[g.kind].shield!.radius)) continue;
        if (!shield || g.shieldHp === Infinity) shield = g;
        if (g.shieldHp === Infinity) break;
      }
      if (shield) {
        if (shield.shieldHp !== Infinity) shield.shieldHp = Math.max(0, shield.shieldHp! - amount);
        return false;
      }
    }
    if (e.kind === "mirrorKnight" && projectile && source === "ranged" && origin) {
      const reflected = amount * .4;
      if (origin.attacker !== undefined) {
        const shooter = this.soldiers.find(s => s.id === origin.attacker && s.hp > 0) ?? this.civilians.find(c => c.id === origin.attacker && c.hp > 0);
        if (shooter && !("guard" in shooter && shooter.guard)) { this.hurtDefender(shooter, reflected); shooter.flash = .12; }
      } else if (origin.building !== undefined) this.damageBuilding(origin.building, reflected);
    }
    // Armor piercing cuts through `pierce` of whatever armor holds a blow
    // back (never a burrowed mole's ground).
    const through = (m: number) => (pierce && m < 1 ? m + (1 - m) * pierce : m);
    const guard = damageModifier(this, e, origin, source, projectile);
    amount *= e.kind === "burrowingMole" || isBlightWorm(e.kind) ? guard : through(guard);
    if (isBlightWorm(e.kind) && e.leader === undefined) amount *= BLIGHT_WORM.headMultiplier;
    if (e.kind === "iceGolem" && element !== "physical") amount *= 2;
    amount *= through(ENEMIES[e.kind].damageScale?.[element] ?? 1);
    if (e.brittle && e.freeze) amount *= SHATTER.brittle[1];
    if (e.venom) amount *= e.venom.more;
    // A Blight Core's blob loses only part of each blow.
    if (e.blob?.core) amount *= CORES[e.blob.core].guard;
    if (amount <= 0) return false;
    const hit = e.marked ? amount * (e.markDamage ?? SPOTTERS.mark[pathRank(this.bonuses.paths, "watchTower", "spotters")]) : amount;
    this.stats.current.dealt += Math.min(e.hp, hit);
    if (this.tally) {
      const from = this.tallyOrigin(credit ?? origin);
      if (from?.building !== undefined) this.tally(from.building, Math.min(e.hp, hit), e.hp - hit <= 0 && (!e.fortressPart || e.fortressPart.role === "turret" && !this.livingEnemy(e.fortressPart.core)?.fortressParts?.some(p => p !== e && p.hp > 0 && p.fortressPart?.role === "turret")));
    }
    const massBefore = e.hp;
    e.hp -= hit;
    // Worn below the least a blob may hold, it evaporates.
    const evaporated = !!e.blob && e.hp > 0 && e.hp < BLOB_SIM.minMass;
    if (evaporated) e.hp = 0;
    if (e.blob) {
      if (element === "explosion") blastBlob(this, e, hit); else refit(e);
      // Every blow sprays droplets (presentation): back towards a sword or
      // shot, out away from a blast.
      if (e.hp > 0 && (flash || hit >= massBefore * BLOB_SIM.splashShare) && this.effects.length < BLOB_SIM.maxSplashes) {
        const blast = element === "explosion", dx = origin ? origin.x - e.x : 0, dy = origin ? origin.y - e.y : 0;
        const aim = dx * dx + dy * dy > 1e-6 ? { heading: blast ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx), spread: blast ? 1.9 : 1.15 } : {};
        this.effects.push({ kind: "splat", x: e.x, y: e.y, t: 0, r: enemySize(e), blob: hit * (blast ? 2 : 1), seed: (e.id * 977 + Math.round(this.time * 60)) | 0, ...aim });
      }
    }
    // Worn too thin to hold its eye, a Blight Core gutters out in embers.
    if (e.blob?.core && e.hp > 0 && e.hp < CORES[e.blob.core].hold) {
      expelCores(this, e);
      delete e.blob.core;
      refit(e);
      this.effects.push({ kind: "splat", x: e.x, y: e.y, t: 0, r: enemySize(e), seed: e.id * 31 + 7, evaporate: true, embers: true });
    }
    if (flash) e.flash = 0.12;
    if (e.fortressPart) { const core = this.livingEnemy(e.fortressPart.core); if (core) refreshFortress(this, core); }
    if (e.hp <= 0) {
      const spider = isBlightSpider(e.kind);
      this.effects.push(evaporated
        ? { kind: "splat", x: e.x, y: e.y, t: 0, r: enemySize(e), seed: e.id, evaporate: true }
        : { kind: isBlightSlime(e.kind) || spider || e.blob ? "splat" : "spark", x: e.x, y: e.y, t: 0, r: enemySize(e) * (spider ? 1.6 : 1), ...(e.blob ? { blob: massBefore, seed: e.id } : {}) });
      if (e.venom) spreadVenom(this, e);
      if (e.blob?.inner) expelCores(this, e);
    }
    return true;
  }

  hurtDefender(unit: Soldier | Civilian, amount: number) {
    if (unit.hp <= 0 || ("guard" in unit && unit.guard)) return 0;
    if ("kind" in unit) stepBannerLife(this, unit, 0);
    const damage = amount * (this.bonuses.banner?.defense && "kind" in unit && bannerInfluence(this, unit) ? 1 - this.bonuses.banner.defense : 1) * wardDefender(this, unit) * shieldWall(this, unit) * hopliteGuard(this, unit);
    const dealt = Math.min(unit.hp, damage);
    unit.hp -= damage;
    if (unit.hp <= 0 && "kind" in unit && unit.kind === "hero") heroRises(this, unit);
    return dealt;
  }

  damageBuilding(id: number, amount: number) {
    if (this.hp[id] <= 0 || this.aloft(id)) return;
    amount *= wardBuilding(this, id);
    if (Number.isFinite(amount) && amount > 0) this.stats.current[id === this.keepId ? "keep" : "city"] += Math.min(this.hp[id], amount);
    const before = this.hp[id];
    this.hp[id] -= amount;
    this.flash[id] = BUILDING_FLASH;
    const b = this.map.buildings[id];
    if (this.hp[id] <= 0) this.collapse(b);
    else if (amount > 0) reportBattleSound(this, b.kind === "house" || b.kind === "gate" || b.fence ? "houseHit" : "wallHit");
    if (this.hp[id] > 0 && this.hp[id] <= this.maxHp[id] * .5 && before > this.maxHp[id] * .5) {
      if (b.kind === "gate") reportBattleSound(this, "gateTimberSplit");
      else if (!b.fence && (b.kind === "wall" || b.kind === "wallBallista" || b.kind === "keep"))
        reportBattleSound(this, "masonryCrack");
    }
  }

  /** A magic boat's water sinks building `id` whole: it goes under and
   * leaves its rubble when the water dries. */
  sink(id: number) {
    if (this.aloft(id)) return;
    this.sinkings.push({ building: id, t: 0 });
    this.collapse(this.map.buildings[id], false);
  }

  private collapse(b: Building, dust = true) {
    const whole = this.intact(b);
    if (this.built[b.id] > 0) this.stats.current.fell++;
    this.hp[b.id] = 0;
    this.built[b.id] = 0;
    for (const c of b.cells) this.solid[c] = this.ownSolid[c] = this.foeSolid[c] = 0;
    if (this.gateOpen.delete(b.id)) this.fieldDirty = true;
    this.changed.push(...b.cells);
    const p = center(b.rect);
    if (dust) this.effects.push({ kind: "dust", x: p.x, y: p.y, t: 0, r: Math.max(b.rect.w, b.rect.h) * 0.7 });
    this.fieldDirty = true;
    this.mapVersion++;
    if (b.kind === "monsterBait" && whole) {
      // Every enemy turns at once for the next stack (or the keep).
      this.fieldT = 0;
      baitFell(this, b, dust);
    }
    // A trapped wall stone bursts as it breaks (not as it sinks).
    if (b.piece && whole && dust) trappedWallFell(this, b);
  }

  /** Civilians restore a building one cell at a time; it regains its
   * function once the last cell is back. */
  rebuildCell(cell: number) {
    const id = this.map.owner[cell];
    if (id < 0 || this.solid[cell] || icyCell(this, cell) || this.aloft(id)) return;
    const b = this.map.buildings[id];
    this.solid[cell] = 1;
    if (b.kind !== "gate" && !(b.piece && this.posterns)) this.ownSolid[cell] = 1;
    this.foeSolid[cell] = 1;
    this.changed.push(cell);
    this.built[id]++;
    // Scaffolding goes up with the first stone back; the last one finishes it.
    if (this.built[id] === 1 && b.cells.length > 1) reportBattleSound(this, "scaffold");
    else if (this.built[id] >= b.cells.length) reportBattleSound(this, "rebuilt");
    this.hp[id] = Math.min(this.maxHp[id], this.hp[id] + this.maxHp[id] / b.cells.length);
    this.pushOut(cell);
    this.fieldDirty = true;
    if (b.kind === "monsterBait" && this.intact(b)) this.fieldT = 0;
    this.mapVersion++;
  }

  /** Raises the forest's boulders on entering an area with a forest and
   * clears them on leaving it: they block everyone on foot, like ponds. */
  private syncBoulders() {
    const rocky = hasForest(areaForWave(this.wave).id);
    if (rocky === this.rocky) return;
    this.rocky = rocky;
    for (const b of boulderPlan(this.map))
      for (const c of b.cells) {
        if (rocky && this.solid[c]) continue;
        if (!rocky && !this.rocks[c]) continue;
        const v = rocky ? 1 : 0;
        this.rocks[c] = this.solid[c] = this.ownSolid[c] = this.foeSolid[c] = v;
        if (rocky) this.pushOut(c);
      }
    this.fieldDirty = true;
    this.fieldT = 0;
    this.mapVersion++;
  }

  /** Wears the area's trails into the ground on entering it (cheaper to
   * walk, so the flow field takes them) and lifts them on leaving it. */
  private syncTrails() {
    const style = this.scenario || !this.map.trails ? null : trailStyle(areaForWave(this.wave).id);
    const key = style ?? "";
    if (key === this.trailKey) return;
    this.trailKey = key;
    this.trails = style ? trailPlan(this.map, style) : null;
    this.fieldDirty = true;
    this.fieldT = 0;
  }

  /** Nudge any unit on foot standing in a cell that just became solid. */
  private pushOut(cell: number) {
    const cx = cellX(cell),
      cy = cellY(cell);
    const units: Point[] = [...this.enemies.filter((e) => !e.fortressPart && !ENEMIES[e.kind].flying), ...this.soldiers, ...this.civilians];
    for (const u of units) {
      if (Math.floor(u.x) !== cx || Math.floor(u.y) !== cy) continue;
      const to = nearestOpen(this.solid, cx, cy, u);
      if (to) [u.x, u.y] = to;
    }
  }

  /** A blast: full damage at the centre falling to 40% at the edge. Returns
   * the seed its fireball and scorch are drawn from. */
  explode(x: number, y: number, { r, damage, friendlyFire, origin, groundOnly = false }: Blast): number {
    this.atmosphere?.disturb(x, y, r * 1.6 + .5, 0, 0, true);
    // A blast in a magic boat's water fizzles.
    if (fizzles(this, x, y, r)) return 0;
    if (!this.stationaryAttacks || !this.blastIndexReady) {
      this.indexEnemies();
      this.blastIndexReady = this.stationaryAttacks;
    }
    const hit = (d: number) => damage * (1 - 0.6 * Math.min(1, d / r));
    for (const e of fortressAreaTargets(this.enemiesNear(x, y, r), groundOnly)) if (!sheltered(this, e.x, e.y)) this.hurtEnemy(e, hit(dist(e.x - x, e.y - y)), true, "ranged", origin ?? { x, y }, !!origin, "explosion");
    if (friendlyFire)
      for (const u of [...this.soldiers, ...this.civilians]) {
        if ("kind" in u && friendlySafe(u)) continue;
        const d = dist(u.x - x, u.y - y);
        if (d > r || u.hp <= 0 || ("guard" in u && u.guard) || sheltered(this, u.x, u.y)) continue;
        this.hurtDefender(u, hit(d) * FRIENDLY_FIRE);
        u.flash = 0.12;
      }
    const seed = (this.rand() * 1e9) | 0;
    this.effects.push({ kind: "boom", x, y, t: 0, r, seed });
    this.scorches.push({ x, y, r, seed, t: 0, life: 1 + Math.min(2, r * 0.45) + this.rand() * 0.5 });
    return seed;
  }

  // ── Movement ──────────────────────────────────────────────────────────
  /** An open cell beside a building, preferring streets. */
  /** Opens gate `b` to the enemy as well (or shuts it again), for the
   * gates' own step (`gates.ts`) to call. */
  openToFoes(b: Building, open: boolean) {
    for (const c of b.cells) this.foeSolid[c] = open ? 0 : this.solid[c];
    this.fieldDirty = true;
  }

  doorOf(b: Building): number {
    const sides = sideCells(b.rect).filter((i) => !this.solid[i]);
    return sides.find((i) => this.map.type[i] === CellType.ROAD) ?? sides[0] ?? -1;
  }

  /** Steer a unit toward a point with light crowd separation; returns false
   * if it made no headway (stuck against something). */
  moveToward(u: Point, to: Point, { speed, dt, flying = false, own = false, radius = .18, separate = true }: Stride): boolean {
    let dx = to.x - u.x,
      dy = to.y - u.y;
    const len = dist(dx, dy);
    if (len === 0 || separate && len < 0.02) return true;
    dx /= len;
    dy /= len;
    const [sx, sy] = !separate || this.crowd.has(u as Enemy) || "kind" in u && ENEMIES[(u as Enemy).kind]?.unyielding ? [0, 0] : this.separation(u);
    if ("kind" in u && ((u as Enemy).kind === "siegeBeetle" || ENEMIES[(u as Enemy).kind]?.siege)) (u as Enemy).facing = { x: dx, y: dy };
    // Where a blob means to go, for merging (`blobs.ts`), even when blocked.
    const blob = (u as Enemy).blob;
    if (blob) { blob.ax = dx; blob.ay = dy; }
    const step = Math.min(len, speed * dt);
    const mx = dx * step + sx * 0.5 * speed * dt * 4;
    const my = dy * step + sy * 0.5 * speed * dt * 4;
    if (flying) {
      u.x += mx;
      u.y += my;
      return true;
    }
    const ox = u.x,
      oy = u.y;
    const [ix, iy] = this.iceMotion.move(this, u, mx, my, dt, own);
    this.iceMotion.slide(this, u, ix, iy, own, radius);
    return Math.abs(u.x - ox) + Math.abs(u.y - oy) > step * 0.1;
  }

  /** A push away from enemies crowding within 0.45 cells. */
  private separation(u: Point): [number, number] {
    let sx = 0,
      sy = 0;
    const x0 = Math.max(0, Math.floor(u.x - .45)), x1 = Math.min(CELLS_W - 1, Math.floor(u.x + .45));
    const y0 = Math.max(0, Math.floor(u.y - .45)), y1 = Math.min(CELLS_H - 1, Math.floor(u.y + .45));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const list = this.grid[cellIndex(x, y)];
      // Dense crowds use at most 8 representatives per cell. Ordinary crowds
      // keep exact separation; bounded work avoids quadratic pile-ups at walls.
      const stride = Math.max(1, Math.ceil(list.length / 8));
      const offset = ('id' in u ? (u.id as number) : 0) % stride;
      for (let i = offset; i < list.length; i += stride) {
        const o = list[i];
        if (o === u) continue;
        const ox = u.x - o.x,
          oy = u.y - o.y;
        if (o.hp <= 0 || sq(ox) + sq(oy) > .45 * .45) continue;
        const d = dist(ox, oy) || 0.01;
        sx += (ox / d) * (0.45 - d);
        sy += (oy / d) * (0.45 - d);
      }
    }
    return [sx, sy];
  }

  /** Walk a planned route cell by cell, dropping it when something was
   * (re)built across it or the unit is wedged; with no route, head straight
   * for `chase` if given. */
  followPath(u: Point & { path: number[] }, chase: Point | null, speed: number, dt: number) {
    while (u.path.length) {
      const c = u.path[0];
      const p = cellCenter(c);
      if (dist(p.x - u.x, p.y - u.y) < 0.3) {
        u.path.shift();
        continue;
      }
      if (this.ownSolid[c] || !this.moveToward(u, p, { speed, dt, own: true })) u.path = [];
      return;
    }
    if (chase) this.moveToward(u, chase, { speed, dt, own: true });
  }

  // ── Consumables ───────────────────────────────────────────────────────
  dropBomb(x: number, y: number) {
    this.explode(x, y, { r: BOMB_RADIUS, damage: BOMB_DAMAGE * this.bonuses.bombDamage, friendlyFire: !this.levels.bombSafe });
  }

  /** Casts the Meteor strike at `at`: how many meteors fall, or 0 while it cools down. */
  castMeteor(at: Point) {
    return castMeteor(this, at);
  }

  /** Casts the Frost nova at `at`; false while it cools down. */
  castFrostNova(at: Point) {
    return castFrostNova(this, at);
  }

  /** Casts the Reinforcements at `at`; false while it cools down. */
  castReinforcements(at: Point) {
    return castReinforcements(this, at);
  }

  /** Casts the Necromancy spell at `at`: how many warriors rose, or -1 while it cools down. */
  castNecromancy(at: Point) {
    return castNecromancy(this, at);
  }

  /** Plants the war banner at (x, y), taking down any other, or with null
   * takes it down. Every troop rethinks at once. */
  plantBanner(at: Point | null) {
    if (at && this.bannerRemaining > 0) return false;
    if (at) this.bannerReadyAt = this.time + this.bannerCooldown;
    this.warBanner = at ? new WarBanner(at.x, at.y) : null;
    this.rethink();
    return true;
  }

  /** Plants a rally flag at `at`, free and with no cooldown, in place of the
   * war banner or any other flag: troops march to it as to the banner, but
   * it lends them nothing. */
  plantFlag(at: Point) {
    this.warBanner = new WarBanner(at.x, at.y, true);
    this.rethink();
  }

  /** Takes the rally flag away, leaving troops to their own reach. True
   * when there was one; the war banner stays where it stands. */
  liftFlag(): boolean {
    if (!this.warBanner?.flag) return false;
    this.warBanner = null;
    this.rethink();
    return true;
  }

  /** Sets troop building `id`'s rally point (`deployment.ts`'s `rallyAim`),
   * or with null clears it; its troops rethink at once. */
  setRally(id: number, at: Rally | null) {
    if (at) this.rallies.set(id, at);
    else this.rallies.delete(id);
    for (const s of this.soldiers) {
      if (s.home !== id) continue;
      s.thinkT = 0;
      s.path = [];
      s.target = -1;
    }
  }

  /** Every troop rethinks at once, after the banner moves. */
  private rethink() {
    for (const s of this.soldiers) {
      stepBannerLife(this, s, 0);
      s.thinkT = 0;
      s.path = [];
      s.target = -1;
    }
  }
}

/** How far a watch tower marks enemies. */
export function watchReach(sim: Pick<DefendSim, "levels" | "bonuses">, b?: Building) {
  const p = buildingPaths(sim, b);
  const spot = pathRank(p, "watchTower", "spotters"), signal = pathRank(p, "watchTower", "signalFires");
  return (watchRadius(sim.levels.watchRadius) + (spot >= 2 ? SPOTTERS.radius : 0) + (signal >= 2 ? SIGNAL.radius : 0)) * rangeScale(sim,b);
}

function maxHpOf(b: Building, levels: Levels, bonuses: Readonly<Bonuses>, map?: CityMap) {
  if (b.kind === "wall" && b.piece) return wallHp(levels.wallStrength) * bonuses.wallHp * STONEWORK.hp[wallRank(bonuses.walls, "stonework")];
  if (b.kind === "wall") return wallHp(levels.wallStrength) * bonuses.wallHp;
  if (b.kind === "gate") return wallHp(levels.wallStrength) * bonuses.wallHp * GATE.hpPerCell * b.cells.length * gateHpScale(levels.gateStrength ?? 0) * IRONBOUND.hp[gateRank(bonuses.gate, "ironbound")];
  if (b.kind === "wallBallista") return wallHp(levels.wallStrength) * bonuses.wallHp * BALLISTA.hpPerCell * b.cells.length * bonuses.towerHp;
  if (b.kind === "house") return HOUSE_HP_PER_CELL * b.cells.length;
  if (b.kind === "keep") return keepHp(levels.keepStrength) * bonuses.keepHp * BASTIONS.hp[keepRank(bonuses.keep, "bastions")] * (map?.outpost ? OUTPOST_KEEP_HP : 1);
  if (b.kind === "monsterBait") return STRUCTURES[b.kind].maxHp * FORTIFY.hp[pathRank(buildingPaths({ bonuses }, b), "bait", "fortified")];
  return STRUCTURES[b.kind].maxHp * (b.kind.endsWith("Tower") ? bonuses.towerHp : bonuses.buildingHp) * (b.structureUid === undefined ? 1 : bonuses.equipment?.[b.structureUid]?.hp ?? 1);
}

/** Road cells inside the city. */
function streetCells(map: CityMap) {
  const out: number[] = [];
  for (let i = 0; i < CELL_COUNT; i++) if (map.city[i] && map.type[i] === CellType.ROAD) out.push(i);
  return out;
}
