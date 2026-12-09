import type { BuildingOrders } from "./building-orders.ts";
import { SUB } from "./grid.ts";
import type { RepairRanks } from "../repair-upgrades.ts";
import { BLIGHT_WORM, SMALL_BLIGHT_WORM, MEDIUM_BLIGHT_WORM } from "./blight-worm-tuning.ts";
import type { ChronoRanks } from "../chrono-upgrades.ts";
import type { CityWatch, KeepRanks } from "../keep-upgrades.ts";
import type { WallRanks } from "../wall-upgrades.ts";
import type { GateRanks } from "../gate-upgrades.ts";
import type { BallistaRanks } from "../ballista-upgrades.ts";
import type { RevolutionaryRanks } from "../revolutionary-upgrades.ts";
import type { ShadowRanks } from "../shadow-upgrades.ts";
import type { NanoRanks } from "../nanobot-upgrades.ts";
import { intPow } from "../exact.ts";
import { ECONOMY, quadraticCost } from "../economy.ts";
import type { BattlePaths, PathId } from "../knowledge-paths.ts";

/** Data tables for DEFEND: what the player can place, what it costs in
 * copper, silver and Gold, the universal upgrades, the bonuses the Smithy and the
 * skill trees add, and the enemy roster. */

export type StructureKind = "mine" | "library" | "repairShop" | "keep" | "meleeGuild" | "rangedGuild" | "assassinDen" | "bloodHall" | "veilHouse" | "poisonDen" | "spearHall" | "phalanx" | "javelinCamp" | "lancerStable" | "barracks" | "chapterHouse" | "berserkerLodge" | "halberdYard" | "heroHall" | "shadow" | "archerBarracks" | "rangerLodge" | "skirmishCamp" | "skyrangerLodge" | "sniperLodge" | "gunHall" | "musketHall" | "gunNest" | "gatlingNest" | "rocketBattery" | "revolutionary" | "archerTower" | "brazierTower" | "hawkTower" | "wispTower" | "chronoTower" | "cannonTower" | "batteryTower" | "mortarTower" | "minelayerTower" | "nanoTower" | "watchTower" | "wizardTower" | "pyreTower" | "frostTower" | "stormTower" | "sigilTower" | "mageGuild" | "infernoHall" | "cinderHall" | "stormHall" | "valkyriePalace" | "darkKeep" | "monsterBait";
/** Everything that appears in the build palette (the keep is placed from the
 * start and can only be moved, so it is not a palette item). */
export type PaletteItem = "cityTile" | "cityGate" | "wallSpikes" | "wallBallista" | "wallBlock" | Exclude<StructureKind, "keep">;
export const PALETTE_ITEMS: PaletteItem[] = ["cityTile", "mine", "library", "repairShop", "meleeGuild", "rangedGuild", "barracks", "chapterHouse", "berserkerLodge", "halberdYard", "heroHall", "assassinDen", "bloodHall", "veilHouse", "poisonDen", "shadow", "spearHall", "phalanx", "javelinCamp", "lancerStable", "archerBarracks", "rangerLodge", "skirmishCamp", "skyrangerLodge", "gunHall", "musketHall", "sniperLodge", "gunNest", "gatlingNest", "rocketBattery", "revolutionary", "watchTower", "archerTower", "brazierTower", "hawkTower", "wispTower", "chronoTower", "cannonTower", "batteryTower", "mortarTower", "minelayerTower", "nanoTower", "wizardTower", "pyreTower", "frostTower", "stormTower", "sigilTower", "mageGuild", "infernoHall", "cinderHall", "stormHall", "valkyriePalace", "darkKeep", "monsterBait", "wallBlock", "cityGate", "wallSpikes", "wallBallista"];
/** The only buildings the shop sells: every other tower or troop building
 * is one of these upgraded, a building at a time, with Knowledge
 * (`building-upgrades.ts`). */
export const BASIC_BUILDINGS: PaletteItem[] = ["watchTower", "meleeGuild", "rangedGuild", "repairShop"];

/** The build palette's categories: what each shows (All shows everything). */
export type PaletteCategory = "all" | "towers" | "units" | "city";
export const PALETTE_CATEGORIES: { id: PaletteCategory; name: string }[] = [
  { id: "all", name: "All" },
  { id: "towers", name: "Towers" },
  { id: "units", name: "Infantry" },
  { id: "city", name: "Realm" },
];
/** Which category each palette item belongs to: towers shoot, unit
 * buildings train troops, and the city's own pieces are the rest. */
export const ITEM_CATEGORY: Record<PaletteItem, Exclude<PaletteCategory, "all">> = {
  mine: "city", library: "city",
  repairShop: "city",
  cityTile: "city",
  cityGate: "city",
  wallSpikes: "city",
  wallBallista: "city",
  wallBlock: "city",
  monsterBait: "city",
  brazierTower: "towers",
  hawkTower: "towers",
  wispTower: "towers",
  chronoTower: "towers",
  archerTower: "towers",
  batteryTower: "towers",
  mortarTower: "towers",
  minelayerTower: "towers",
  cannonTower: "towers",
  nanoTower: "towers",
  watchTower: "towers",
  wizardTower: "towers",
  pyreTower: "towers",
  frostTower: "towers",
  stormTower: "towers",
  sigilTower: "towers",
  meleeGuild: "units",
  rangedGuild: "units",
  barracks: "units",
  chapterHouse: "units",
  berserkerLodge: "units",
  halberdYard: "units",
  heroHall: "units",
  shadow: "units",
  assassinDen: "units",
  bloodHall: "units",
  veilHouse: "units",
  poisonDen: "units",
  spearHall: "units",
  phalanx: "units",
  javelinCamp: "units",
  lancerStable: "units",
  rangerLodge: "units",
  skirmishCamp: "units",
  skyrangerLodge: "units",
  archerBarracks: "units",
  sniperLodge: "units",
  gunHall: "units",
  musketHall: "units",
  gunNest: "units",
  gatlingNest: "units",
  rocketBattery: "units",
  revolutionary: "units",
  infernoHall: "units",
  cinderHall: "units",
  stormHall: "units",
  mageGuild: "units",
  valkyriePalace: "units",
  darkKeep: "units",
};
export const inCategory = (item: PaletteItem, category: PaletteCategory) => category === "all" || ITEM_CATEGORY[item] === category;
/** The wizard tower and the towers its branches make of it, which all cast
 * through `wizard.ts`. */
export const WIZARD_TOWERS: readonly StructureKind[] = ["wizardTower", "pyreTower", "frostTower", "stormTower", "sigilTower"];
export const isWizardTower = (kind: string) => (WIZARD_TOWERS as readonly string[]).includes(kind);
/** The barracks and the halls its branches make of it, which all train
 * swordsmen. */
export const SWORD_HALLS: readonly StructureKind[] = ["barracks", "chapterHouse", "berserkerLodge", "halberdYard"];
export const isSwordHall = (kind: string) => (SWORD_HALLS as readonly string[]).includes(kind);
/** The Assassins' den and the dens its branches make of it, which all
 * train assassins. */
export const ASSASSIN_DENS: readonly StructureKind[] = ["assassinDen", "bloodHall", "veilHouse", "poisonDen"];
export const isAssassinDen = (kind: string) => (ASSASSIN_DENS as readonly string[]).includes(kind);
/** The archer tower and the towers its branches make of it, which all loose
 * arrows through `towers.ts`; the cannon tower and its likewise. */
export const ARCHER_TOWERS: readonly StructureKind[] = ["archerTower", "brazierTower", "hawkTower", "wispTower"];
export const isArcherTower = (kind: string) => (ARCHER_TOWERS as readonly string[]).includes(kind);
export const CANNON_TOWERS: readonly StructureKind[] = ["cannonTower", "batteryTower", "mortarTower", "minelayerTower"];
export const isCannonTower = (kind: string) => (CANNON_TOWERS as readonly string[]).includes(kind);
/** The archer barracks and the halls its branches make of it, which all
 * train archers; the Mage Guild and its likewise, which train fire mages. */
export const ARCHER_HALLS: readonly StructureKind[] = ["archerBarracks", "rangerLodge", "skirmishCamp", "skyrangerLodge"];
export const isArcherHall = (kind: string) => (ARCHER_HALLS as readonly string[]).includes(kind);
export const MAGE_HALLS: readonly StructureKind[] = ["mageGuild", "infernoHall", "cinderHall", "stormHall"];
export const isMageHall = (kind: string) => (MAGE_HALLS as readonly string[]).includes(kind);

/** The city gate: 3 cells along the wall and its 2 cells deep, worth the
 * wall stones it stands in for, and some. It swings open while any of the
 * city's people are within `reach` cells of it and shuts `shut` seconds
 * after the last has passed; while open, enemies may slip through too. */
export const GATE = { long: 4, deep: 2, hpPerCell: 1.5, reach: 1.6, shut: 1.5 };
/** A wall section, placed on its own. */
export const WALL_BLOCK_DESCRIPTION =
  "A section of stone wall a quarter of a tile across, placed on a finer grid anywhere outside the city to funnel and stall the enemy, who must break through it. Its upgrade tree toughens, barbs and opens every wall you place.";
export const GATE_DESCRIPTION =
  "A gatehouse set into the city wall on the edge of a city tile. It swings open to let your soldiers, archers, mages and townsfolk out and in, and stays barred against the enemy, who must batter it down.";

/** Wall spikes: a row of iron-shod stakes along the outer face of one
 * tile's stretch of wall, pointing out of the city. Every `every` seconds
 * each ground enemy touching a standing stone's stakes takes `damage`. */
export const SPIKES = { damage: 4, every: 0.5 };
export const SPIKES_DESCRIPTION =
  "A row of iron-shod stakes set along the outside of one city tile's stretch of wall, pointing out of the city. Every enemy on foot that presses against them is cut, again and again, while the stones behind them stand.";

/** The wall ballista: a bastion of `size` × `size` cells on a corner of the
 * wall, standing in for its stones, with a great crossbow on top. Its bolt
 * flies `range` cells at `speed`, piercing up to `pierce` enemies. */
export const BALLISTA = { size: 2, hpPerCell: 2, range: 13, cooldown: 2.6, damage: 24, speed: 22, pierce: 4, width: 0.45 };
export const BALLISTA_DESCRIPTION =
  "A great crossbow on a bastion at a corner of the city wall, where the wall turns at a right angle. Its long bolts fly far and pierce a whole file of enemies, and it turns to shoot whatever comes nearest.";

export type StructureDef = {
  kind: StructureKind;
  name: string;
  /** Footprint in cells, a whole number of quarter tiles (2 cells) each
   * way: the player sets it on a tile's 4 × 4 grid of quarters as it is
   * (structures never turn). */
  w: number;
  h: number;
  /** How many tiles across (and down) it spans: 2 for a structure that
   * fills a 2 × 2 block of tiles (taking all of each), else 1 (unset). */
  span?: TileSpan;
  /** The smaller footprint and share a building-specific upgrade gives it. */
  compact?: { upgrade: UpgradeId; w: number; h: number; span?: TileSpan };
  maxHp: number;
  /** Can be placed on ground outside the city limits. */
  outsideOk: boolean;
  /** Reserves a whole city tile; the body leaves a one-cell street rim. */
  wholeTile?: boolean;
  description: string;
};

/** Tiles across a structure's block. */
export type TileSpan = 1 | 2;

export const STRUCTURES: Record<StructureKind, StructureDef> = {
  mine: { kind: "mine", name: "Mine", w: 6, h: 6, wholeTile: true, maxHp: 250, outsideOk: false, description: "Place in the city to open the Mine and Smithy and put the miners to work." },
  library: { kind: "library", name: "Library", w: 6, h: 6, wholeTile: true, maxHp: 250, outsideOk: false, description: "Place in the city to open the Library and Study and put the librarians to work." },
  repairShop: { kind: "repairShop", name: "Repair shop", w: 4, h: 2, maxHp: 160, outsideOk: false, description: "Two masons come out of this workshop to repair and rebuild every building and tower. Its tree teaches Wall masonry for walls and gates, larger crews, critical repair priorities and a retreating bow. Repairs restore a percentage of maximum HP." },
  keep: {
    kind: "keep",
    name: "Keep",
    w: 4,
    h: 4,
    maxHp: 600,
    outsideOk: false,
    description: "The heart of the city. Enemies march on it; if it falls, the defense is over.",
  },
  meleeGuild: {
    kind: "meleeGuild",
    name: "Melee Guild",
    w: 4,
    h: 4,
    maxHp: 140,
    outsideOk: false,
    description: "Trains brawlers: townsfolk with bare fists who rush out and punch whatever breaches the walls. Upgrade it with Knowledge into a barracks of swordsmen, an assassins' den, or a spearmen hall, and from there on to a phalanx, javelins or lancers, whose winged riders become valkyries.",
  },
  rangedGuild: {
    kind: "rangedGuild",
    name: "Ranged Guild",
    w: 4,
    h: 4,
    maxHp: 130,
    outsideOk: false,
    description: "Trains stone throwers who wander the streets lobbing rocks at anything near. Upgrade it with Knowledge into archers, fire mages or a gunner hall, and from there on to muskets, machine guns or rockets.",
  },
  spearHall: {
    kind: "spearHall",
    name: "Spearmen hall",
    w: 4,
    h: 4,
    maxHp: 150,
    outsideOk: false,
    description: "Trains spearmen, who keep enemies at a spear's length. Upgrade it with Knowledge into a phalanx of shielded hoplites, a javelin camp or a lancer stable.",
  },
  phalanx: {
    kind: "phalanx",
    name: "Phalanx",
    w: 4,
    h: 4,
    maxHp: 190,
    outsideOk: false,
    description: "Trains hoplites behind great round shields: slow, but they shrug off much of every blow and hold the streets.",
  },
  javelinCamp: {
    kind: "javelinCamp",
    name: "Javelin camp",
    w: 4,
    h: 4,
    maxHp: 140,
    outsideOk: false,
    description: "Trains javelineers who roam the streets hurling heavy javelins: slow to throw, but each hits hard.",
  },
  lancerStable: {
    kind: "lancerStable",
    name: "Lancer stable",
    w: 4,
    h: 4,
    maxHp: 170,
    outsideOk: false,
    description: "Trains mounted lancers who ride down enemies across the city, their first thrust at each a charge. Its Winged lancers become valkyries.",
  },
  assassinDen: {
    kind: "assassinDen",
    name: "Assassins' den",
    w: 4,
    h: 4,
    maxHp: 120,
    outsideOk: false,
    description: "Trains assassins: quick, frail killers in black whose every fourth strike is critical. Upgrade it with Knowledge into bloodletters with enormous criticals, cloaked ambushers, poisoners whose venom makes enemies take more damage from everything, or headhunters who go for the toughest enemy they can reach.",
  },
  bloodHall: {
    kind: "bloodHall",
    name: "Blood hall",
    w: 4,
    h: 4,
    maxHp: 110,
    outsideOk: false,
    description: "An Assassins' den sworn to the killing blow: its bloodletters' criticals hit 3× instead of 2×, though they are a little frailer.",
  },
  veilHouse: {
    kind: "veilHouse",
    name: "Veil house",
    w: 4,
    h: 4,
    maxHp: 120,
    outsideOk: false,
    description: "An Assassins' den that trains in the dark: its assassins are cloaked, so no enemy picks them out until they strike, and they vanish 4 seconds after. A strike from the cloak hits half again as hard.",
  },
  poisonDen: {
    kind: "poisonDen",
    name: "Poison den",
    w: 4,
    h: 4,
    maxHp: 120,
    outsideOk: false,
    description: "An Assassins' den of poisoners: every strike envenoms for 3 seconds, and a poisoned enemy takes 10% more damage from everything while the venom bites.",
  },
  sniperLodge: {
    kind: "sniperLodge",
    name: "Sniper lodge",
    w: 4,
    h: 4,
    maxHp: 140,
    outsideOk: false,
    description: "Trains snipers with long rifles: slow to reload, but they pick off enemies from far across the city with shots that hit very hard. The archers' ultimate, merged from archer barracks maxed on each branch.",
  },
  gunHall: {
    kind: "gunHall",
    name: "Gunner hall",
    w: 4,
    h: 4,
    maxHp: 140,
    outsideOk: false,
    description: "Trains gunners with pistols: quick, short-ranged shots. Guns shoot flat, so gunners need a clear line of sight (no wall or building in the way) unless they climb a watch tower. Upgrade it with Knowledge into a musket hall, a machine-gun nest or a rocket battery.",
  },
  musketHall: {
    kind: "musketHall",
    name: "Musket hall",
    w: 6,
    h: 4,
    maxHp: 150,
    outsideOk: false,
    description: "Trains musketmen: slow to reload, but their heavy balls hit hard from further off. The Gunner hall's Volley fire branch.",
  },
  gunNest: {
    kind: "gunNest",
    name: "Machine-gun nest",
    w: 4,
    h: 4,
    maxHp: 160,
    outsideOk: false,
    description: "Trains machine gunners who spray light bullets at a rapid clip. The Gunner hall's Belt feed branch.",
  },
  gatlingNest: {
    kind: "gatlingNest",
    name: "Gatling emplacement",
    w: 4,
    h: 4,
    maxHp: 200,
    outsideOk: false,
    description: "Trains Gatling gunners: their guns pour out bullets at an enormous rate, but are so heavy they barely walk. The gunners' ultimate, merged from a maxed musket hall, machine-gun nest and rocket battery.",
  },
  revolutionary: {
    kind: "revolutionary",
    name: "Revolutionary",
    w: 4,
    h: 4,
    maxHp: 260,
    outsideOk: false,
    description: "Beyond the Sniper lodge: a high-tech hall of laser-sighted snipers. Their thin lasers lock on, brightening, before each shot. Its upgrades climb side by side, shared by every Revolutionary: more snipers, a laser that zigzags from enemy to enemy with the bullet following it, critical hits and what they do, and a burst where the bullet stops. A Sniper lodge becomes one.",
  },
  shadow: {
    kind: "shadow",
    name: "Shadow",
    w: 4,
    h: 4,
    maxHp: 200,
    outsideOk: false,
    description: "The assassins' ultimate, merged from three dens maxed on different branches: a black shrine for one shade, a see-through figure in a billowing black cloak with knives whirling round it. When enemies come near, the knives fly out in wide arcs and slice through every enemy in their way. Each enemy hit makes every later hit 0.1% harder, compounding. Its upgrades climb side by side, shared by every Shadow: more knives, armor piercing, bleeding and faster compounding.",
  },
  heroHall: {
    kind: "heroHall",
    name: "Hero",
    w: 4,
    h: 6,
    maxHp: 280,
    outsideOk: false,
    description: "The swordsmen's ultimate, merged from three barracks maxed on different branches: a gilded hall for one hero, who hunts the whole city and cuts through crowds of small enemies with sword combos: two sweeping slashes, then a spin that strikes everything round it. Slow to rise again if it falls. Its paths: Whirlwind (more and wider spins), Blade dance (slashes that dash from enemy to enemy) and Legend (a hero who will not stay down). A Barracks becomes one.",
  },
  rocketBattery: {
    kind: "rocketBattery",
    name: "Rocket battery",
    w: 4,
    h: 4,
    maxHp: 140,
    outsideOk: false,
    description: "Trains rocketeers: very slow to reload, but every rocket bursts where it lands, hurting everything round it (never your own people).",
  },
  barracks: {
    kind: "barracks",
    name: "Barracks",
    w: 4,
    h: 6,
    maxHp: 160,
    outsideOk: false,
    description: "Trains swordsmen who sally out against anything that breaches the walls. Three, each maxed on a different branch, merge into the Hero, the swordsmen's ultimate.",
  },
  chapterHouse: {
    kind: "chapterHouse",
    name: "Chapterhouse",
    w: 4,
    h: 6,
    maxHp: 170,
    outsideOk: false,
    description: "A barracks sworn to a holy order: its crusaders have a quarter more HP, and walk a little slower.",
  },
  berserkerLodge: {
    kind: "berserkerLodge",
    name: "Berserker lodge",
    w: 4,
    h: 6,
    maxHp: 160,
    outsideOk: false,
    description: "A barracks given over to fury: its berserkers strike 15% faster.",
  },
  halberdYard: {
    kind: "halberdYard",
    name: "Halberd yard",
    w: 4,
    h: 6,
    maxHp: 160,
    outsideOk: false,
    description: "A barracks drilling with the halberd: its halberdiers reach 0.3 cells further.",
  },
  archerBarracks: {
    kind: "archerBarracks",
    name: "Archer barracks",
    w: 4,
    h: 4,
    maxHp: 150,
    outsideOk: false,
    description: "Trains archers who wander the city streets, loosing arrows at anything that comes near.",
  },
  rangerLodge: {
    kind: "rangerLodge",
    name: "Javelin bow lodge",
    w: 4,
    h: 4,
    maxHp: 150,
    outsideOk: false,
    description: "Trains Javelin Bowmen: slow, massive arrows impale a file of enemies and carry them backwards.",
  },
  skyrangerLodge: {
    kind: "skyrangerLodge", name: "Skyranger lodge", w: 4, h: 4, maxHp: 150, outsideOk: false,
    description: "Trains Skyrangers whose arrows rise out of sight and descend on enemies anywhere on the battlefield. Knowledge adds arrow rain.",
  },
  skirmishCamp: {
    kind: "skirmishCamp",
    name: "Skirmish camp",
    w: 4,
    h: 4,
    maxHp: 140,
    outsideOk: false,
    description: "An archer barracks drilling quick draws: its skirmishers shoot 15% faster than archers.",
  },
  archerTower: {
    kind: "archerTower",
    name: "Archer tower",
    w: 2,
    h: 2,
    maxHp: 120,
    outsideOk: true,
    description: "Looses arrows at the nearest enemy in range. Can stand inside or outside the walls.",
  },
  brazierTower: {
    kind: "brazierTower",
    name: "Brazier tower",
    w: 2,
    h: 2,
    maxHp: 120,
    outsideOk: true,
    description: "An archer tower with braziers on its walls: every arrow is lit, setting what it hits burning for 2 seconds.",
  },
  hawkTower: {
    kind: "hawkTower",
    name: "Hawk tower",
    w: 2,
    h: 2,
    maxHp: 120,
    outsideOk: true,
    description: "Locks onto the enemy with the most current HP, at 30% shorter range. Focus upgrades build damage and speed against the same enemy.",
  },
  wispTower: {
    kind: "wispTower", name: "Wisp Tower", w: 2, h: 2, maxHp: 120, outsideOk: true,
    description: "Gathers an ordinary arrow every second, up to 30, which wander round the tower like electrons round an atom. When an enemy comes in range it looses every stored arrow at once in a 30-degree spray.",
  },
  cannonTower: {
    kind: "cannonTower",
    name: "Cannon tower",
    w: 2,
    h: 2,
    maxHp: 150,
    outsideOk: true,
    description: "Slow, heavy guns lobbing explosive shells that burst among the enemy. Careful — the blast hurts your own people too.",
  },
  batteryTower: {
    kind: "batteryTower",
    name: "Gun battery",
    w: 2,
    h: 2,
    maxHp: 150,
    outsideOk: true,
    description: "Grapeshot shells burst into four smaller explosions around their impact.",
  },
  mortarTower: {
    kind: "mortarTower",
    name: "Mortar tower",
    w: 2,
    h: 2,
    maxHp: 160,
    outsideOk: true,
    description: "Incendiary shells leave burning ground for 4 seconds. Reloads 25% slower than an ordinary cannon.",
  },
  minelayerTower: {
    kind: "minelayerTower", name: "Minelayer", w: 2, h: 2, maxHp: 150, outsideOk: true,
    description: "Constantly lobs proximity mines at random ground positions, even without enemies. Half cannon range; up to 15 mines. Upgrade to direct its aim and unlock walking Smart charges.",
  },
  chronoTower: { kind: "chronoTower", name: "Ultimate Archer Tower", w: 2, h: 2, maxHp: 350, outsideOk: true, description: "The Archer Tower ultimate, merged from fully upgraded Fire, Hawk and Wisp towers. Idle allies feed its time field: up to 30 physical shots orbit until enemies enter range, then release in a rapid 45-degree fan. Independent branches expand storage, focus the fan, unlock a piercing Divine Arrow charged by incompatible hits, and amplify its stored damage." },
  nanoTower: {
    kind: "nanoTower",
    name: "C4 nanobots",
    w: 6,
    h: 6,
    maxHp: 320,
    outsideOk: true,
    description: "The cannon tower's ultimate, merged from cannon towers maxed on different branches: a squat lab-bunker, 3 × 3 quarter tiles, with one enormous mortar. Very slowly, from very far away, it fires a harmless shell that bursts into a cloud of tiny nanobots. Every enemy in the cloud is infected, and an infected enemy explodes when it dies, hurting everything round it. Its upgrades climb side by side, shared by every C4 nanobots: a bigger blast, a bigger cloud, and a chance that a dying enemy sets free a new cloud.",
  },
  watchTower: {
    kind: "watchTower",
    name: "Watch tower",
    w: 2,
    h: 2,
    maxHp: 100,
    outsideOk: true,
    description: "Marks every enemy in its radius with a golden outline — marked enemies take double damage. Up to two gunners can climb in and shoot over every wall and building from the top.",
  },
  wizardTower: {
    kind: "wizardTower",
    name: "Wizard tower",
    w: 2,
    h: 2,
    maxHp: 130,
    outsideOk: true,
    description: "Alternates between a roaring flamethrower and a wave of ice shards that chills everything it crosses.",
  },
  pyreTower: {
    kind: "pyreTower",
    name: "Pyre tower",
    w: 2,
    h: 2,
    maxHp: 130,
    outsideOk: true,
    description: "A wizard tower given over to fire: it gives up its ice and only breathes its flamethrower.",
  },
  frostTower: {
    kind: "frostTower",
    name: "Frost tower",
    w: 2,
    h: 2,
    maxHp: 130,
    outsideOk: true,
    description: "A wizard tower given over to ice: it gives up its flames, and its waves of ice shards come twice as often.",
  },
  stormTower: {
    kind: "stormTower",
    name: "Storm tower",
    w: 2,
    h: 2,
    maxHp: 130,
    outsideOk: true,
    description: "A wizard tower that calls lightning in place of flames: each bolt leaps through 2 enemies, alternating with its ice.",
  },
  sigilTower: {
    kind: "sigilTower",
    name: "Sigil tower",
    w: 2,
    h: 2,
    maxHp: 130,
    outsideOk: true,
    description: "A wizard tower that charges, then draws a magic circle on the ground where an enemy stood; finished, it bursts over everything inside, fliers too.",
  },
  mageGuild: {
    kind: "mageGuild",
    name: "Mage Guild",
    w: 4,
    h: 6,
    maxHp: 140,
    outsideOk: false,
    description: "Trains red fire mages who roam the streets hurling explosive fireballs. Each blast leaves the ground burning, scorching whatever walks through.",
  },
  infernoHall: {
    kind: "infernoHall",
    name: "Inferno hall",
    w: 4,
    h: 6,
    maxHp: 140,
    outsideOk: false,
    description: "Trains Pyromancers: larger fire blasts leave the whole impact area burning, and fire clings to their victims.",
  },
  cinderHall: {
    kind: "cinderHall",
    name: "Frost hall",
    w: 4,
    h: 6,
    maxHp: 140,
    outsideOk: false,
    description: "Trains Cryomancers: icy blasts briefly freeze enemies and slow them after thawing.",
  },
  stormHall: {
    kind: "stormHall", name: "Storm hall", w: 4, h: 6, maxHp: 140, outsideOk: false,
    description: "Trains Stormcallers: long-range lightning chains through 3 enemies, with a 10% chance per hit to deal double damage.",
  },
  valkyriePalace: {
    kind: "valkyriePalace",
    name: "Valkyrie palace",
    w: 6,
    h: 6,
    compact: { upgrade: "palaceCompact", w: 4, h: 6 },
    maxHp: 260,
    outsideOk: false,
    description: "A heavenly marble palace, 3 × 3 quarter tiles. Trains armoured valkyries whose golden spear charges through every enemy in a line: the spearmen's ultimate, merged from a maxed phalanx, javelin camp and lancer stable.",
  },
  darkKeep: {
    kind: "darkKeep",
    name: "Dark wizard keep",
    w: 12,
    h: 12,
    span: 2,
    compact: { upgrade: "darkKeepCompact", w: 6, h: 6, span: 1 },
    maxHp: 900,
    outsideOk: false,
    description: "A vast keep of black obsidian and rubies filling a 2 × 2 block of tiles. Its four corner turrets hurl black lightning that leaps from foe to foe, and it summons a dark wizard whose bolts chain through whole crowds.",
  },
  monsterBait: {
    kind: "monsterBait",
    name: "Monster bait",
    w: 2,
    h: 2,
    maxHp: 300,
    outsideOk: true,
    description: "A stack of crates reeking of monster bait. While any stands, every enemy goes for the nearest one before the keep.",
  },
};

/** A structure's footprint and share of its tile, smaller once its
 * building-specific upgrade is owned (`compact`). */
export function footprint(kind: StructureKind, compact: boolean): { w: number; h: number; span: TileSpan } {
  const def = STRUCTURES[kind];
  if(def.wholeTile)return {w:SUB,h:SUB,span:1};
  const f = compact && def.compact ? def.compact : def;
  return { w: f.w, h: f.h, span: f.span ?? 1 };
}

/** A footprint in words, in quarter tiles across by down. */
export const footprintName = (f: { w: number; h: number }) => `${f.w / 2} × ${f.h / 2} quarter tiles`;

/** Keep quarters, the Smithy's keep upgrade (forged like War drums, its
 * ranks saved as `DefendSave.keepQuarters`): each rank houses one fewer of
 * the keep's people (`population.ts`), down to none. DEFEND's alone, so it
 * is no Armory level (Siege's castles never see it). Provisional prices. */
export const KEEP_QUARTERS = {
  name: "Keep quarters", base: 5, ranks: 5,
  price: (l: number): Price => ({ copper: 4 + 6 * l * l, silver: l >= 2 ? l : 0, gold: l >= 4 ? 1 : 0 }),
  describe: (l: number) => `The keep houses ${Math.max(0, 5 - l)} people`,
};

/** What a new DEFEND game starts with: a lonely keep, its gate (placed),
 * and a few buildings and tiles to found the city with; the waves bring the
 * rest (`wave-rewards.ts`). A save never holds fewer than these. */
export const NEW_GAME_OWNED: Record<PaletteItem, number> = (() => {
  const o = Object.fromEntries(PALETTE_ITEMS.map((i) => [i, 0])) as Record<PaletteItem, number>;
  return Object.assign(o, { cityTile: 4, cityGate: 1, wallBlock: 8, meleeGuild: 1, rangedGuild: 1, watchTower: 1, mine: 1, library: 1 });
})();

/** Palette items the player owned at the start before the lonely keep: the
 * baseline the Forge's prices grow from (`purchasePrice`). */
export const STARTING_OWNED: Record<PaletteItem, number> = {
  cityTile: 8,
  cityGate: 0,
  wallSpikes: 0,
  wallBallista: 0,
  wallBlock: 8,
  meleeGuild: 1,
  rangedGuild: 1,
  barracks: 0,
  chapterHouse: 0,
  berserkerLodge: 0,
  halberdYard: 0,
  heroHall: 0,
  shadow: 0,
  assassinDen: 0,
  bloodHall: 0,
  veilHouse: 0,
  poisonDen: 0,
  spearHall: 0,
  phalanx: 0,
  javelinCamp: 0,
  lancerStable: 0,
  archerBarracks: 0,
  rangerLodge: 0,
  skirmishCamp: 0,
  skyrangerLodge: 0,
  sniperLodge: 0,
  gunHall: 0,
  musketHall: 0,
  gunNest: 0,
  gatlingNest: 0,
  rocketBattery: 0,
  revolutionary: 0,
  archerTower: 0,
  brazierTower: 0,
  hawkTower: 0,
  wispTower: 0,
  chronoTower: 0,
  cannonTower: 0,
  batteryTower: 0,
  mortarTower: 0,
  minelayerTower: 0,
  nanoTower: 0,
  watchTower: 1,
  wizardTower: 0,
  pyreTower: 0,
  frostTower: 0,
  stormTower: 0,
  sigilTower: 0,
  mageGuild: 0,
  infernoHall: 0,
  cinderHall: 0,
  stormHall: 0,
  valkyriePalace: 0,
  darkKeep: 0,
  mine: 1, library: 1,
  repairShop: 0,
  monsterBait: 0,
};

/** A Forge price in the mine's metal: copper, silver and gold points (the
 * smithy makes one of a metal from every `BARS_PER_POINT` bars). */
export type Price = { copper?: number; silver?: number; gold?: number };

/** Price of buying one more of a palette item, given how many are owned. */
export function purchasePrice(item: PaletteItem, owned: number): Price {
  const extra = Math.max(0, owned - STARTING_OWNED[item]);
  const base: Record<PaletteItem, Price> = {
    cityTile: { copper: 2 },
    cityGate: { copper: 4 },
    wallSpikes: { copper: 3 },
    wallBallista: { copper: 6 },
    wallBlock: { copper: 1 },
    meleeGuild: { copper: 4 },
    rangedGuild: { copper: 4 },
    barracks: { copper: 4 },
    chapterHouse: { copper: 5 },
    berserkerLodge: { copper: 5 },
    halberdYard: { copper: 5 },
    heroHall: { copper: 20, silver: 4, gold: 1 },
    shadow: { copper: 20, silver: 4, gold: 1 },
    assassinDen: { copper: 5 },
    bloodHall: { copper: 6 },
    veilHouse: { copper: 6 },
    poisonDen: { copper: 6 },
    spearHall: { copper: 5 },
    phalanx: { copper: 7 },
    javelinCamp: { copper: 6 },
    lancerStable: { copper: 8 },
    archerBarracks: { copper: 5 },
    rangerLodge: { copper: 6 },
    skirmishCamp: { copper: 6 },
    skyrangerLodge: { copper: 6 },
    sniperLodge: { copper: 6 },
    gunHall: { copper: 5 },
    musketHall: { copper: 7 },
    gunNest: { copper: 7 },
    gatlingNest: { copper: 10, silver: 1 },
    rocketBattery: { copper: 8 },
    revolutionary: { copper: 20, silver: 4, gold: 1 },
    archerTower: { copper: 3 },
    brazierTower: { copper: 4 },
    hawkTower: { copper: 4 },
    wispTower: { copper: 4 },
    chronoTower: { copper: 25, silver: 6, gold: 2 },
    cannonTower: { copper: 6 },
    batteryTower: { copper: 7 },
    mortarTower: { copper: 7 },
    minelayerTower: { copper: 7 },
    nanoTower: { copper: 25, silver: 6, gold: 2 },
    watchTower: { copper: 3 },
    wizardTower: { copper: 8 },
    pyreTower: { copper: 9 },
    frostTower: { copper: 9 },
    stormTower: { copper: 10 },
    sigilTower: { copper: 10 },
    mageGuild: { copper: 9 },
    infernoHall: { copper: 10 },
    cinderHall: { copper: 10 },
    stormHall: { copper: 10 },
    valkyriePalace: { copper: 12, silver: 2 },
    darkKeep: { copper: 25, silver: 8, gold: 2 },
    mine: { copper: 10 }, library: { copper: 10 },
    repairShop: { copper: 3 },
    monsterBait: { copper: 3 },
  };
  // Walls are laid by the dozen, so their price climbs slowly.
  const b = base[item], up = (n = 0) => quadraticCost(n, extra, n * (item === "wallBlock" ? 0.02 : 0.25));
  const price: Price = { copper: up(b.copper) };
  if (b.silver) price.silver = up(b.silver);
  if (b.gold) price.gold = up(b.gold);
  return price;
}

/** What each palette item is called on the page. */
export const ITEM_NAMES: Record<PaletteItem, string> = {
  mine: "Mine", library: "Library",
  repairShop: STRUCTURES.repairShop.name,
  cityTile: "City tile",
  cityGate: "City gate",
  wallSpikes: "Wall spikes",
  wallBallista: "Wall ballista",
  wallBlock: "Wall",
  meleeGuild: STRUCTURES.meleeGuild.name,
  rangedGuild: STRUCTURES.rangedGuild.name,
  barracks: STRUCTURES.barracks.name,
  chapterHouse: STRUCTURES.chapterHouse.name,
  berserkerLodge: STRUCTURES.berserkerLodge.name,
  halberdYard: STRUCTURES.halberdYard.name,
  heroHall: STRUCTURES.heroHall.name,
  shadow: STRUCTURES.shadow.name,
  assassinDen: STRUCTURES.assassinDen.name,
  bloodHall: STRUCTURES.bloodHall.name,
  veilHouse: STRUCTURES.veilHouse.name,
  poisonDen: STRUCTURES.poisonDen.name,
  spearHall: STRUCTURES.spearHall.name,
  phalanx: STRUCTURES.phalanx.name,
  javelinCamp: STRUCTURES.javelinCamp.name,
  lancerStable: STRUCTURES.lancerStable.name,
  archerBarracks: STRUCTURES.archerBarracks.name,
  rangerLodge: STRUCTURES.rangerLodge.name,
  skirmishCamp: STRUCTURES.skirmishCamp.name,
  skyrangerLodge: STRUCTURES.skyrangerLodge.name,
  sniperLodge: STRUCTURES.sniperLodge.name,
  gunHall: STRUCTURES.gunHall.name,
  musketHall: STRUCTURES.musketHall.name,
  gunNest: STRUCTURES.gunNest.name,
  gatlingNest: STRUCTURES.gatlingNest.name,
  rocketBattery: STRUCTURES.rocketBattery.name,
  revolutionary: STRUCTURES.revolutionary.name,
  archerTower: STRUCTURES.archerTower.name,
  brazierTower: STRUCTURES.brazierTower.name,
  hawkTower: STRUCTURES.hawkTower.name,
  wispTower: STRUCTURES.wispTower.name,
  chronoTower: STRUCTURES.chronoTower.name,
  cannonTower: STRUCTURES.cannonTower.name,
  batteryTower: STRUCTURES.batteryTower.name,
  mortarTower: STRUCTURES.mortarTower.name,
  minelayerTower: STRUCTURES.minelayerTower.name,
  nanoTower: STRUCTURES.nanoTower.name,
  watchTower: STRUCTURES.watchTower.name,
  wizardTower: STRUCTURES.wizardTower.name,
  pyreTower: STRUCTURES.pyreTower.name,
  frostTower: STRUCTURES.frostTower.name,
  stormTower: STRUCTURES.stormTower.name,
  sigilTower: STRUCTURES.sigilTower.name,
  mageGuild: STRUCTURES.mageGuild.name,
  infernoHall: STRUCTURES.infernoHall.name,
  cinderHall: STRUCTURES.cinderHall.name,
  stormHall: STRUCTURES.stormHall.name,
  valkyriePalace: STRUCTURES.valkyriePalace.name,
  darkKeep: STRUCTURES.darkKeep.name,
  monsterBait: STRUCTURES.monsterBait.name,
};

export type UpgradeId =
  | "barracksCapacity"
  | "barracksTraining"
  | "soldierArms"
  | "soldierReach"
  | "archerSight"
  | "archerHunt"
  | "archerDamage"
  | "archerRange"
  | "archerRate"
  | "cannonDamage"
  | "cannonRate"
  | "cannonSafe"
  | "bombSafe"
  | "watchRadius"
  | "wizardFlame"
  | "wizardIce"
  | "mageFireball"
  | "mageEmbers"
  | "palaceCompact"
  | "valkyrieReach"
  | "darkKeepCompact"
  | "chainReach"
  | "chainCount"
  | "baitRestock"
  | "baitBlast"
  | "spikeDamage"
  | "spikeRate"
  | "gateStrength"
  | "gateHinges"
  | "ballistaDamage"
  | "ballistaRate"
  | "ballistaRange"
  | "wallStrength"
  | "keepStrength"
  | "civilianCount"
  | "civilianHealth"
  | "rebuildSpeed";

export type UpgradeDef = {
  id: UpgradeId;
  group: string;
  name: string;
  maxLevel: number;
  describe: (level: number) => string;
  /** Overrides the usual escalating price (for special one-offs). */
  price?: (level: number) => Price;
};

/** Conduit of night's top level: the dark wizard's bolts reach 250 enemies. */
const CHAIN_COUNT_MAX = 20;

/** At the top level of Patrol routes, swordsmen answer anywhere in the city. */
const SOLDIER_REACH_MAX = 4;

export const UPGRADES: UpgradeDef[] = [
  { id: "barracksCapacity", group: "Barracks", name: "Garrison", maxLevel: 4, describe: (l) => `${2 + l} troops per barracks, guild or palace (swordsmen, archers, mages and valkyries)` },
  { id: "barracksTraining", group: "Barracks", name: "Drill yard", maxLevel: 5, describe: (l) => `Train one every ${trainSeconds(l).toFixed(1)}s` },
  { id: "soldierArms", group: "Barracks", name: "Arms & armour", maxLevel: 6, describe: (l) => `+${l * 25}% troop HP and damage` },
  {
    id: "soldierReach",
    group: "Barracks",
    name: "Patrol routes",
    maxLevel: SOLDIER_REACH_MAX,
    describe: (l) => (l >= SOLDIER_REACH_MAX ? "Swordsmen hunt anywhere in the city" : `Swordsmen hunt within ${soldierLeash(l)} cells`),
  },
  { id: "archerSight", group: "Archer barracks", name: "Keen eyes", maxLevel: 4, describe: (l) => `Archers shoot within ${archerUnitRange(l)} cells` },
  {
    id: "archerHunt",
    group: "Archer barracks",
    name: "Hunter's instinct",
    maxLevel: 1,
    describe: (l) => (l ? "Archers track enemies through the streets" : "Archers wander the streets at random"),
    price: () => ({ copper: 12, silver: 4 }),
  },
  { id: "archerDamage", group: "Archer tower", name: "Bodkin points", maxLevel: 6, describe: (l) => `${archerDamage(l)} damage per arrow` },
  { id: "archerRange", group: "Archer tower", name: "Longbows", maxLevel: 4, describe: (l) => `${archerRange(l)} cell range` },
  { id: "archerRate", group: "Archer tower", name: "Quick nock", maxLevel: 5, describe: (l) => `An arrow every ${archerCooldown(l).toFixed(2)}s` },
  { id: "cannonDamage", group: "Cannon tower", name: "Heavy shot", maxLevel: 5, describe: (l) => `${cannonDamage(l)} blast damage, ${cannonSplash(l).toFixed(1)} cell burst` },
  { id: "cannonRate", group: "Cannon tower", name: "Powder monkeys", maxLevel: 4, describe: (l) => `A shell every ${cannonCooldown(l).toFixed(1)}s` },
  { id: "cannonSafe", group: "Cannon tower", name: "Gunnery drills", maxLevel: 1, describe: (l) => (l ? "Shells spare your own people" : "Shells hurt your own people too") },
  { id: "bombSafe", group: "Skills", name: "Shaped charges", maxLevel: 1, describe: (l) => (l ? "Bombs spare your own people" : "Bombs hurt your own people too") },
  { id: "watchRadius", group: "Watch tower", name: "Lookouts", maxLevel: 4, describe: (l) => `${watchRadius(l)} cell marking radius` },
  { id: "wizardFlame", group: "Wizard tower", name: "Flamethrower", maxLevel: 5, describe: (l) => `${flameDps(l)} flame damage a second, ${flameRange(l).toFixed(1)} cell reach` },
  { id: "wizardIce", group: "Wizard tower", name: "Ice wave", maxLevel: 5, describe: (l) => `${iceDamage(l)} ice damage, chills for ${iceChill(l).toFixed(1)}s` },
  { id: "mageFireball", group: "Mage Guild", name: "Spellpower", maxLevel: 5, describe: (l) => `${fireballDamage(l)} mage spell damage, ${fireballSplash(l).toFixed(1)} cell fire/frost burst` },
  { id: "mageEmbers", group: "Mage Guild", name: "Lingering embers", maxLevel: 5, describe: (l) => `The ground burns for ${emberSeconds(l).toFixed(1)}s, ${emberDps(l)} damage a second` },
  {
    id: "palaceCompact",
    group: "Valkyrie palace",
    name: "Folded halls",
    maxLevel: 1,
    describe: (l) => `The palace takes ${footprintName(l ? STRUCTURES.valkyriePalace.compact! : STRUCTURES.valkyriePalace)}`,
    price: () => ({ copper: 10, silver: 3 }),
  },
  { id: "valkyrieReach", group: "Valkyrie palace", name: "Long spears", maxLevel: 5, describe: (l) => `Valkyries charge ${stabLength(l).toFixed(1)} cells` },
  {
    id: "darkKeepCompact",
    group: "Dark wizard keep",
    name: "Folded sanctum",
    maxLevel: 1,
    describe: (l) => (l ? "The keep takes a single tile" : "The keep takes a 2 × 2 block of tiles"),
    price: () => ({ copper: 45, silver: 20, gold: 3 }),
  },
  { id: "chainReach", group: "Dark wizard keep", name: "Arc span", maxLevel: 5, describe: (l) => `Black lightning leaps ${chainJump(l).toFixed(2)} cells between enemies` },
  {
    id: "chainCount",
    group: "Dark wizard keep",
    name: "Conduit of night",
    maxLevel: CHAIN_COUNT_MAX,
    describe: (l) => `The dark wizard's bolts chain to ${wizardChain(l)} enemies, the turrets' to ${turretChain(l)}`,
    price: (l) => ({ copper: quadraticCost(4, l, 4), silver: quadraticCost(1, l, 1 / 3),
      gold: l >= 7 ? quadraticCost(0, l - 6, ECONOMY.conduitGold) : 0 }),
  },
  {
    id: "baitRestock",
    group: "Monster bait",
    name: "Restocking",
    maxLevel: 5,
    describe: (l) => (l ? `Civilians restock fallen bait ${l === 1 ? "once" : `${l} times`} a defense` : "Fallen bait stays fallen"),
  },
  {
    id: "baitBlast",
    group: "Monster bait",
    name: "Powder kegs",
    maxLevel: 5,
    describe: (l) =>
      l ? `Fallen bait bursts for ${baitBlastDamage(l)} damage over ${baitBlastRadius(l).toFixed(1)} cells, the ground burning ${baitFireSeconds(l).toFixed(1)}s` : "Fallen bait just falls",
  },
  { id: "spikeDamage", group: "Wall spikes", name: "Iron-shod stakes", maxLevel: 6, describe: (l) => `The stakes cut for ${spikeDamage(l)} damage` },
  { id: "spikeRate", group: "Wall spikes", name: "Barbed edges", maxLevel: 4, describe: (l) => `The stakes cut every ${spikeEvery(l).toFixed(2)}s` },
  { id: "gateStrength", group: "City gate", name: "Ironbound doors", maxLevel: 6, describe: (l) => `The gate has ${Math.round(gateHpScale(l) * 100)}% of its usual HP` },
  { id: "gateHinges", group: "City gate", name: "Greased hinges", maxLevel: 4, describe: (l) => `The gate swings shut ${gateShut(l).toFixed(2)}s after your people pass` },
  { id: "ballistaDamage", group: "Wall ballista", name: "Steel bolts", maxLevel: 6, describe: (l) => `${ballistaDamage(l)} damage per bolt` },
  { id: "ballistaRate", group: "Wall ballista", name: "Torsion skeins", maxLevel: 5, describe: (l) => `A bolt every ${ballistaCooldown(l).toFixed(2)}s` },
  { id: "ballistaRange", group: "Wall ballista", name: "Long stocks", maxLevel: 4, describe: (l) => `${ballistaRange(l)} cell range` },
  { id: "wallStrength", group: "City", name: "Masonry", maxLevel: 6, describe: (l) => `${wallHp(l)} HP per wall stone` },
  { id: "keepStrength", group: "City", name: "Keep bastions", maxLevel: 6, describe: (l) => `${keepHp(l)} keep HP` },
  { id: "civilianCount", group: "Repair shop", name: "Spare tools", maxLevel: 5, describe: (l) => `Masons work ${l * 10}% faster` },
  { id: "civilianHealth", group: "Repair shop", name: "Hardy masons", maxLevel: 5, describe: (l) => `${civilianHp(l)} mason HP` },
  { id: "rebuildSpeed", group: "Repair shop", name: "Master masons", maxLevel: 5, describe: (l) => `${(100 / (rebuildSeconds(l) * 10)).toFixed(1)}% maximum HP repaired per second` },
];

/** A level's usual Forge price: copper, then silver from the fourth level
 * and gold from the sixth. */
export function upgradePrice(level: number): Price {
  return {
    copper: quadraticCost(2, level, ECONOMY.forgeCopper),
    silver: level >= 3 ? (level - 2) ** 2 : 0,
    gold: level >= 5 ? 250 * (level - 4) ** 2 : 0,
  };
}

/** A bomb is a consumable bought with the Mine's Copper. */
export const BOMB_PRICE: Price = { copper: 1 };
/** One-off unlock of the 3× battle speed. */
export const SPEED3_PRICE: Price = { copper: 4 };
export const BOMB_RADIUS = 3.2;
export const BOMB_DAMAGE = 45;

// Stat curves, keyed by upgrade level.
export const soldierCap = (l: number) => 2 + l;
export const trainSeconds = (l: number) => 5 * intPow(0.85, l);
export const soldierScale = (l: number) => 1 + l * 0.25;
/** How far from their barracks swordsmen go after enemies (cells). */
export const soldierLeash = (l: number) => (l >= SOLDIER_REACH_MAX ? Infinity : SOLDIER.leash + l * 7);
export const archerDamage = (l: number) => 6 + l * 3;
export const archerRange = (l: number) => 10 + l * 2;
export const archerCooldown = (l: number) => 1.1 * intPow(0.85, l);
export const watchRadius = (l: number) => 8 + l * 2;
/** What wall spikes cut for, and how often they cut. */
export const spikeDamage = (l: number) => SPIKES.damage + l * 3;
export const spikeEvery = (l: number) => SPIKES.every * intPow(0.85, l);
/** The gate's HP, as a share of its usual, and how soon it swings shut. */
export const gateHpScale = (l: number) => 1 + l * 0.25;
export const gateShut = (l: number) => GATE.shut * intPow(0.75, l);
/** A wall ballista's bolt damage, reload and reach. */
export const ballistaDamage = (l: number) => BALLISTA.damage + l * 10;
export const ballistaCooldown = (l: number) => BALLISTA.cooldown * intPow(0.87, l);
export const ballistaRange = (l: number) => BALLISTA.range + l * 1.5;
export const archerUnitRange = (l: number) => 3 + l;
export const cannonDamage = (l: number) => 20 + l * 9;
export const cannonSplash = (l: number) => 1.7 + l * 0.15;
export const cannonCooldown = (l: number) => 2.8 * intPow(0.86, l);
export const CANNON_RANGE = 11;
/** C4 nanobots, the cannon tower's ultimate: a shell every `cooldown`
 * seconds (sped by the cannon's Powder monkeys like a cannon's) at an enemy
 * up to `range` cells off and no nearer than `min`, flying at `speed` cells
 * a second; it does no harm, bursting into a cloud that infects every enemy
 * in it for `life` seconds. An infected enemy dying blasts for `blast` times
 * a cannon shell's damage. At most `clouds` hang at once. */
export const NANO_TOWER = { range: 30, min: 3, cooldown: 16, speed: 9, life: 4, blast: 3, clouds: 24 };
/** Share of blast damage your own units take when friendly fire is on. */
export const FRIENDLY_FIRE = 0.6;
/** The wizard tower's flamethrower: damage a second to everything in its
 * cone, its reach (cells), how long a burst lasts and the cone's half-angle. */
export const flameDps = (l: number) => 16 + l * 6;
export const flameRange = (l: number) => 4.5 + l * 0.3;
export const FLAME_SECONDS = 1.6;
/** The cone's half-width as a slope (the tangent of its half-angle, about
 * 22°), so the battle tests it with exact arithmetic. */
export const FLAME_SPREAD = 0.4;
/** The ice wave: damage to everything the front crosses, how long they stay
 * chilled (moving at `CHILL_SPEED` of their pace), its reach, speed (cells a
 * second) and spread. */
export const iceDamage = (l: number) => 14 + l * 6;
export const iceChill = (l: number) => 2 + l * 0.4;
export const CHILL_SPEED = 0.5;
export const ICE_RANGE = 6.5;
export const ICE_SPEED = 7;
/** The ice fan's half-width as a slope (about 36°). */
export const ICE_SPREAD = 0.72;
/** Seconds the tower rests after each attack before the other one. */
export const WIZARD_REST = 1.3;
/** The fire mage's fireball: its damage at the centre of the burst (40% at
 * the edge), the burst's radius, how far a mage throws and how often. It
 * spares your own people. */
export const fireballDamage = (l: number) => 16 + l * 6;
export const fireballSplash = (l: number) => 1.3 + l * 0.12;
export const FIREBALL_RANGE = 4.5;
export const FIREBALL_SPEED = 8;
/** The fire a fireball leaves on the ground: damage a second to every
 * ground enemy inside it, how long it burns, and its radius as a share of
 * the burst's. */
export const emberDps = (l: number) => 6 + l * 3;
export const emberSeconds = (l: number) => 3 + l * 0.6;
export const EMBER_SHARE = 0.85;
/** The valkyrie's charge stab: how far she charges (cells), the damage to
 * every enemy along the line, how wide the line is, and how long she can't
 * be hurt after it. */
export const stabLength = (l: number) => 3 + l * 0.8;
export const STAB_WIDTH = 0.45;
export const STAB_GUARD = 1;
/** Black lightning, from the dark wizard keep's corner turrets and its dark
 * wizard: each bolt strikes its target, then leaps to the nearest enemy not
 * yet struck within `chainJump` cells (enemies must be packed close), and so
 * on, up to its chain's length. Every enemy struck takes the bolt's damage. */
export const chainJump = (l: number) => 0.7 + l * 0.2;
export const wizardChain = (l: number) => 50 + l * 10;
export const turretChain = (l: number) => 5 + l;
/** The dark keep's corner turrets: range (cells), damage and seconds
 * between bolts. */
export const TURRET = { range: 7.5, damage: 12, cooldown: 1.2 };
/** How far in from the dark keep's sides its corner turrets stand, as a
 * share of its width; `turretSpots` gives their centres. */
export const TURRET_INSET = 0.14;
export function turretSpots(r: { x: number; y: number; w: number; h: number }) {
  const ix = r.w * TURRET_INSET, iy = r.h * TURRET_INSET;
  return [
    { x: r.x + ix, y: r.y + iy },
    { x: r.x + r.w - ix, y: r.y + iy },
    { x: r.x + ix, y: r.y + r.h - iy },
    { x: r.x + r.w - ix, y: r.y + r.h - iy },
  ];
}
/** Monster bait's powder kegs: the burst when a stack falls (spares your
 * own people), its radius, and the burning ground it leaves: damage a
 * second to ground enemies, and how long it burns. */
export const baitBlastDamage = (l: number) => 30 + l * 15;
export const baitBlastRadius = (l: number) => 1.8 + l * 0.2;
export const baitFireDps = (l: number) => 8 + l * 4;
export const baitFireSeconds = (l: number) => 3 + l;
export const wallHp = (l: number) => Math.round(100 * (1 + l * 0.35));
export const keepHp = (l: number) => Math.round(STRUCTURES.keep.maxHp * (1 + l * 0.3));
export const civilianCount = (l: number) => 2 + l;
export const civilianHp = (l: number) => 8 + l * 5;
export const rebuildSeconds = (l: number) => 3 * intPow(0.82, l);
export const HOUSE_HP_PER_CELL = 22;

export type ZoneReinforcementKind = "fernMantis" | "mossTroll" | "lanternHornet" | "glassJackal" | "duneTortoise" | "dustDjinn" | "cinderImp" | "slagGolem" | "emberMoth" | "kelpStalker" | "capCrawler" | "myceliumHulk" | "rotMite" | "geodeCrab" | "prismMoth" | "shardBrood" | "cryptHound" | "graveWisp" | "novaMoth";
export type ZoneEnemyKind = ZoneReinforcementKind | "briarling" | "mossBoar" | "rootTreant" | "duneScorpion" | "sunScarab" | "sandVulture" | "brineCrab" | "lanternJelly" | "coralGuardian" | "sporeling" | "fungalBrute" | "sporeMoth" | "shardling" | "crystalSentinel" | "prismRay" | "starWisp" | "cometHound" | "astralWarden";
/** Blight counterparts use the same hulls, statistics and water rules. */
export const BLIGHT_SHIPS = {
  blightDinghy: "boatDinghy", blightSailboat: "boatSailboat", blightCutter: "boatCutter", blightCog: "boatCog",
  blightSkiff: "boatLesser", blightSloop: "boat", blightGalleon: "boatGreater", blightArk: "boatSovereign",
} as const;
export type BlightShipKind = keyof typeof BLIGHT_SHIPS;
export type EnemyKind = "darkBlade" | "lesserDarkBlade" | "blightSlime" | "blightSpider" | "lesserBlightBlob" | "blightBlob" | "greaterBlightBlob" | "vastBlightBlob" | "lesserBlightCore" | "blightCore" | "greaterBlightCore" | "blightPlasmaFortress" | BlightShipKind | "blightCannon" | "blightLance" | "blightFortress" | "blightDart" | "blightPrism" | "greaterBlightPrism" | "miniDarkling" | "darkling" | "largeDarkling" | "majorDarkling" | "significantDarkling" | "blightWorm" | "smallBlightWorm" | "mediumBlightWorm" | ZoneEnemyKind | "iceGolem" | "iceCube" | "roach" | "orc" | "ogre" | "bat" | "warlord" | "mother" | "broodling" | "snake" | "dragon" | "shieldBearer" | "aegis" | "darkKnight" | "bombOrc" | "bombBird" | "voidSparrow" | "shieldLesser" | "shieldGreater" | "poisonLesser" | "poisonBearer" | "poisonGreater" | "poisonSovereign" | "siegeBeetle" | "burrowingMole" | "necromancer" | "skeleton" | "bannerCaptain" | "mirrorKnight" | "leechSwarm" | "ashPhoenix" | "phoenixEgg" | "blinkImp" | "fortressHut" | "fortressOutpost" | "fortressTower" | "fortressKeep" | "fortressLesser" | "fortress" | "fortressGreater" | "fortressSovereign" | "rollingCannon" | "ballista" | "fireworkLauncher" | "trebuchet" | "bombard" | "rocketBattery" | "boatDinghy" | "boatSailboat" | "boatCutter" | "boatCog" | "boatLesser" | "boat" | "boatGreater" | "boatSovereign";
export type EnemyDef = {
  kind: EnemyKind;
  /** Allegiance controls the crowd color drain, never inferred from sprite color. */
  faction?: "darkOne";
  /** Introduced by an authored wave; keep out of legacy procedural rosters. */
  scriptedOnly?: boolean;
  /** A solid black body on the eight-art-pixels-per-cell lattice. */
  darkPixels?: 1 | 2 | 3 | 4 | 5;
  /** Opt other factions into the fiery portal contour. Dark One enemies use it by faction. */
  portalOutline?: boolean;
  name: string;
  hp: number;
  /** Species-specific behavior and counterplay shown in the journal. */
  description?: string;
  /** HP restored per battle second while alive; never exceeds maximum HP. */
  regeneration?: number;
  /** Incoming health damage by explicit element, after ranged shields. */
  damageScale?: Partial<Record<"physical" | "fire" | "explosion", number>>;
  speed: number;
  damage: number;
  cooldown: number;
  /** Rendered edge length, in cells. */
  size: number;
  color: string;
  /** 0–1: how easily nearby houses lure it off the road to smash them,
   * while it walks for the keep (`smartEnemy`; the rest already go for the
   * nearest building). */
  distraction: number;
  flying: boolean;
  /** Boss appearance; spawning is determined solely by difficulty cost. */
  boss?: boolean;
  /** A cunning leader that marches straight for the keep instead of
   * wrecking the nearest buildings like the rest (`smartEnemy`). */
  smart?: boolean;
  /** Only ever hatched from another enemy's death, never in a wave's mix. */
  hatched?: boolean;
  /** On death it splits into `count` of `into`, spread around where it fell. */
  splits?: { into: EnemyKind; count: number };
  /** How much of the wave budget one of these costs. */
  cost: number;
  /** Body width and height in the city art's eight-pixels-per-cell grid. */
  bodyPixels?: number;
  summonSlots?: number;
  /** Black walking fortress; dual mounts carry one of each weapon. */
  blightFortress?: "cannon" | "laser" | "dual" | "plasma";
  fortress?: { tier: number; turrets: number; legs: number; armor: number; height: number; partHp: number; partScale?: number };
  poison?: { radius: number; damage: number; lethal?: boolean; color: string };
  unyielding?: boolean;
  chainLength?: number;
  shield?: { radius: number; hp: number };
  /** A self-driving siege engine (`siege.ts`): it rolls toward the keep and
   * stops to bombard whatever stands in its way from `range` cells. */
  siege?: SiegeDef;
  /** A magic boat (`boats.ts`): it sails straight through the ground toward
   * the keep in a pool of its own water. Small boats' water is decorative. */
  boat?: BoatDef;
};

/** Enemies that go straight for the keep rather than the nearest building:
 * bosses, leaders marked `smart`, and the walking fortresses. (Fliers,
 * boats, siege engines, Blight worms and Dark Blades steer by their own
 * rules.) */
export function smartEnemy(def: EnemyDef) {
  return !!(def.smart || def.boss || def.fortress || def.blightFortress);
}

/** A magic boat's water: its radius in cells around the hull, and what it
 * sinks besides houses and structures: wall stones (`walls`) and the keep
 * (`keep`). Small boats use `decorativeWater` for a purely visual wake.
 * Whatever it can't sink, it rams with its own damage. */
export type BoatDef = { tier: number; water: number; walls?: boolean; keep?: boolean; decorativeWater?: boolean };

/** How a siege engine shoots. `ball`: a lobbed iron ball, `stone`: a high
 * lobbed boulder, both bursting in `radius`; `bolt`: a straight bolt that
 * runs through every defender on its line; `rocket`: a volley of `volley`
 * fireworks scattered up to `spread` cells round the target, each bursting
 * in `radius`. `people` engines shoot defenders before buildings. `damage`
 * and `cooldown` are the enemy's own (per rocket, per volley). */
export type SiegeDef = { shot: "ball" | "stone" | "bolt" | "rocket"; range: number; radius: number; volley?: number; spread?: number; people?: boolean };

const BOAT_ENEMIES: Record<(typeof BLIGHT_SHIPS)[BlightShipKind], EnemyDef> = {
  boatDinghy: { kind: "boatDinghy", name: "Runed Dinghy", hp: 20, speed: 1.3, damage: 3, cooldown: 1.2, size: .6, color: "#6d4a2c", distraction: 0, flying: false, boat: { tier: 1, water: .8, decorativeWater: true }, cost: 5 },
  boatSailboat: { kind: "boatSailboat", name: "Charmbound Sailboat", hp: 35, speed: 1.15, damage: 5, cooldown: 1.2, size: .8, color: "#5a3e28", distraction: 0, flying: false, boat: { tier: 2, water: 1, decorativeWater: true }, cost: 10 },
  boatCutter: { kind: "boatCutter", name: "Mystic Cutter", hp: 110, speed: 1, damage: 10, cooldown: 1.2, size: 1, color: "#46302a", distraction: 0, flying: false, boat: { tier: 3, water: 1.2, decorativeWater: true }, cost: 50 },
  boatCog: { kind: "boatCog", name: "Arcane Cog", hp: 210, speed: .9, damage: 16, cooldown: 1.2, size: 1.2, color: "#2a2230", distraction: 0, flying: false, boat: { tier: 4, water: 1.4, decorativeWater: true }, cost: 100 },
  boatLesser: { kind: "boatLesser", name: "Enchanted Skiff", hp: 1500, speed: 0.75, damage: 40, cooldown: 1.2, size: 1.4, color: "#6d4a2c", distraction: 0, flying: false, boat: { tier: 1, water: 1.6 }, cost: 1000 },
  boat: { kind: "boat", name: "Spellbound Sloop", hp: 7000, speed: 0.7, damage: 120, cooldown: 1.2, size: 2, color: "#5a3e28", distraction: 0, flying: false, boat: { tier: 2, water: 2.4 }, cost: 10000 },
  boatGreater: { kind: "boatGreater", name: "Arcane Galleon", hp: 35000, speed: 0.62, damage: 300, cooldown: 1.2, size: 2.8, color: "#46302a", distraction: 0, flying: false, boat: { tier: 3, water: 3.3, walls: true }, cost: 100000 },
  boatSovereign: { kind: "boatSovereign", name: "Deluge Ark", hp: 160000, speed: 0.55, damage: 800, cooldown: 1.2, size: 3.8, color: "#2a2230", distraction: 0, flying: false, boat: { tier: 4, water: 4.4, walls: true, keep: true }, cost: 1000000 },
};

function blightShip(kind: BlightShipKind, name: string): EnemyDef {
  const source = BOAT_ENEMIES[BLIGHT_SHIPS[kind]];
  return { ...source, kind, name, faction: "darkOne", scriptedOnly: true, color: "#000000", boat: { ...source.boat! },
    description: `A Blight counterpart of the ${source.name}: a black hull with orange sails, red rails, runes and a red bow crystal, edged by the burning dimension. Retains its original ship's size, strength, movement and water effects.` };
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  fernMantis: { kind: "fernMantis", name: "Fern Mantis", hp: 28, speed: 2.4, damage: 4, cooldown: .45, size: .5, color: "#7caf6d", distraction: .1, flying: false, cost: 3, description: "A fragile leaf hunter with rapid scythe strikes. Stop it with ranged fire before it reaches your soldiers." },
  mossTroll: { kind: "mossTroll", name: "Moss Troll", hp: 100, speed: .9, damage: 14, cooldown: 1.5, size: .8, color: "#688866", distraction: .15, flying: false, cost: 18, regeneration: 3, description: "A moss-covered troll that knits its wounds shut. Concentrate damage instead of spreading attacks across the crowd." },
  lanternHornet: { kind: "lanternHornet", name: "Lantern Hornet", hp: 22, speed: 3, damage: 4, cooldown: .8, size: .45, color: "#d2bb68", distraction: 0, flying: true, cost: 9, poison: { radius: .6, damage: .2, color: "#c8d382" }, description: "A glowing woodland hornet with a short venom haze. Keep archers behind the troops to intercept it." },
  glassJackal: { kind: "glassJackal", name: "Glass Jackal", hp: 50, speed: 3.1, damage: 8, cooldown: .8, size: .6, color: "#d6b18c", distraction: 0, flying: false, cost: 10, description: "A swift desert hunter with glassy teeth. Layer soldiers and slowing attacks to stop its rush." },
  duneTortoise: { kind: "duneTortoise", name: "Dune Tortoise", hp: 180, speed: .65, damage: 12, cooldown: 1.6, size: .85, color: "#a99261", distraction: 0, flying: false, cost: 40, damageScale: { physical: .5, explosion: 1.5 }, description: "Its shell halves physical damage, including arrows, blades and lightning. Fire deals normal damage; explosions deal 50% more. Bring mages or cannons." },
  dustDjinn: { kind: "dustDjinn", name: "Dust Djinn", hp: 70, speed: 1.9, damage: 8, cooldown: 1.2, size: .7, color: "#d8c08c", distraction: 0, flying: true, cost: 45, shield: { radius: 1.5, hp: 100 }, description: "A hovering sand spirit that shields nearby raiders. Burst its small shield before the swarm reaches the walls." },
  cinderImp: { kind: "cinderImp", name: "Cinder Imp", hp: 26, speed: 2.3, damage: 5, cooldown: .8, size: .4, color: "#db774e", distraction: 0, flying: false, cost: 8, damageScale: { fire: .25 }, description: "A small furnace imp that takes only a quarter of fire damage. Blades, arrows, lightning and explosions hit normally." },
  slagGolem: { kind: "slagGolem", name: "Slag Golem", hp: 260, speed: .6, damage: 22, cooldown: 1.6, size: 1, color: "#736c6b", distraction: 0, flying: false, cost: 60, damageScale: { fire: 0, explosion: 1.5 }, description: "A walking lump of furnace slag, immune to fire. Explosions fracture it for 50% more damage; arrows, blades and lightning also work." },
  emberMoth: { kind: "emberMoth", name: "Ember Moth", hp: 35, speed: 2.9, damage: 7, cooldown: .9, size: .6, color: "#dc9155", distraction: 0, flying: true, cost: 12, damageScale: { fire: .5 }, description: "Flies over walls and takes half damage from fire. Cover the keep with archers or lightning." },
  kelpStalker: { kind: "kelpStalker", name: "Kelp Stalker", hp: 130, speed: 1.8, damage: 12, cooldown: 1, size: .7, color: "#6b9d8b", distraction: 0, flying: false, cost: 80, regeneration: 3, description: "A weed-draped temple stalker that regrows wounded fronds. Use focused attacks before it can recover." },
  capCrawler: { kind: "capCrawler", name: "Cap Crawler", hp: 90, speed: 1.1, damage: 8, cooldown: 1.1, size: .7, color: "#c18865", distraction: 0, flying: false, cost: 50, poison: { radius: 1.4, damage: .3, color: "#b9a36e" }, description: "A low mushroom crawler with a wider spore cloud. Pick it off from beyond the haze." },
  myceliumHulk: { kind: "myceliumHulk", name: "Mycelium Hulk", hp: 500, speed: .65, damage: 28, cooldown: 1.6, size: 1.1, color: "#998b9e", distraction: 0, flying: false, cost: 400, regeneration: 6, description: "A hulking knot of living mycelium that repairs its wounds. Concentrate your strongest attacks on one hulk at a time." },
  rotMite: { kind: "rotMite", name: "Rot Mite", hp: 20, speed: 3.1, damage: 3, cooldown: .6, size: .35, color: "#ac9656", distraction: 0, flying: false, cost: 10, poison: { radius: .5, damage: .2, color: "#b5bd69" }, description: "A fragile, fast mite leaking close-range venom. Area attacks clear clusters before they surround the troops." },
  geodeCrab: { kind: "geodeCrab", name: "Geode Crab", hp: 300, speed: .85, damage: 18, cooldown: 1.3, size: .85, color: "#917da9", distraction: 0, flying: false, cost: 300, damageScale: { physical: .5, explosion: 2 }, description: "Its geode shell halves physical damage, including lightning, but explosions deal double damage. Fire bypasses the shell." },
  prismMoth: { kind: "prismMoth", name: "Prism Moth", hp: 70, speed: 3.1, damage: 9, cooldown: .8, size: .65, color: "#a9b6e6", distraction: 0, flying: true, cost: 100, description: "A swift crystal-winged moth that slips over walls. Intercept it with archers before it reaches the keep." },
  shardBrood: { kind: "shardBrood", name: "Shard Brood", hp: 260, speed: .9, damage: 16, cooldown: 1.3, size: .9, color: "#bc85ce", distraction: 0, flying: false, cost: 450, splits: { into: "shardling", count: 3 }, description: "A crystal cluster that breaks into three swift shardlings when destroyed. Keep an area attack ready for the fragments." },
  cryptHound: { kind: "cryptHound", faction: "darkOne", name: "Crypt Hound", hp: 240, speed: 2.8, damage: 20, cooldown: .9, size: .75, color: "#877b9c", distraction: 0, flying: false, cost: 350, description: "A fast graveyard hunter. Use layered garrisons and slowing attacks to prevent a rush through breaches." },
  graveWisp: { kind: "graveWisp", faction: "darkOne", name: "Grave Wisp", hp: 160, speed: 1.8, damage: 12, cooldown: 1.1, size: .65, color: "#9eadc3", distraction: 0, flying: true, cost: 500, regeneration: 4, description: "A floating grave spirit that reforms after scattered hits. Concentrate anti-air damage to extinguish it." },
  novaMoth: { kind: "novaMoth", name: "Nova Moth", hp: 220, speed: 2.2, damage: 18, cooldown: 1, size: .85, color: "#deb5d8", distraction: 0, flying: true, cost: 800, splits: { into: "starWisp", count: 2 }, description: "A luminous sky moth that releases two flying star wisps on death. Keep anti-air coverage ready for the smaller spirits." },
  briarling: { kind: "briarling", name: "Briarling", hp: 16, speed: 2.5, damage: 3, cooldown: .7, size: .4, color: "#74a34d", distraction: .15, flying: false, cost: 2, description: "A quick thorn-covered sprout. Fragile alone; use area attacks when a treant releases a cluster." },
  mossBoar: { kind: "mossBoar", name: "Moss Boar", hp: 65, speed: 2.1, damage: 10, cooldown: 1.2, size: .65, color: "#887343", distraction: .3, flying: false, cost: 6, description: "A sturdy, fast tusked raider. Meet it with soldiers before it reaches the keep." },
  rootTreant: { kind: "rootTreant", name: "Root Treant", hp: 150, speed: .7, damage: 18, cooldown: 1.6, size: 1, color: "#64814a", distraction: .1, flying: false, splits: { into: "briarling", count: 3 }, cost: 18, description: "A slow walking tree that releases three briarlings when felled. Keep area damage ready for the sprouts." },
  duneScorpion: { kind: "duneScorpion", name: "Dune Scorpion", hp: 32, speed: 1.8, damage: 5, cooldown: 1, size: .6, color: "#c39454", distraction: 0, flying: false, poison: { radius: .65, damage: .2, color: "#b8bf59" }, cost: 6, description: "Venom harms nearby troops, but its short reach leaves archers safe at a distance." },
  sunScarab: { kind: "sunScarab", name: "Sun Scarab", hp: 24, speed: 1.2, damage: 4, cooldown: 1.1, size: .5, color: "#dab65f", distraction: 0, flying: false, shield: { radius: 1, hp: 50 }, cost: 12, description: "Its golden shell projects a small ranged shield over the swarm. Blades bypass it; concentrated fire breaks it." },
  sandVulture: { kind: "sandVulture", name: "Sand Vulture", hp: 28, speed: 2.6, damage: 6, cooldown: .9, size: .55, color: "#b99473", distraction: 0, flying: true, cost: 5, description: "Flies past the desert walls. Use archers or other defenses that can hit flying enemies." },
  brineCrab: { kind: "brineCrab", name: "Brine Crab", hp: 180, speed: 1, damage: 16, cooldown: 1.3, size: .7, color: "#598d92", distraction: .1, flying: false, cost: 60, description: "A tough clawed temple crawler. Slow it and concentrate damage before it breaks through the walls." },
  lanternJelly: { kind: "lanternJelly", name: "Lantern Jelly", hp: 70, speed: 1.7, damage: 6, cooldown: 1.1, size: .65, color: "#82c7c5", distraction: 0, flying: true, poison: { radius: 1, damage: .3, color: "#92d3b4" }, cost: 40, description: "Floats over walls with a stinging cloud beneath its bell. Intercept it with archers before it reaches the troops." },
  coralGuardian: { kind: "coralGuardian", name: "Coral Guardian", hp: 320, speed: .7, damage: 18, cooldown: 1.4, size: .9, color: "#c18f97", distraction: 0, flying: false, shield: { radius: 1.5, hp: 300 }, cost: 240, description: "A coral-covered guardian that shields the temple creatures. Melee bypasses its shield; focused ranged fire shatters it." },
  sporeling: { kind: "sporeling", name: "Sporeling", hp: 40, speed: 1.5, damage: 4, cooldown: 1, size: .5, color: "#bd8197", distraction: 0, flying: false, poison: { radius: 1, damage: .25, color: "#b78bba" }, cost: 30, description: "A small walking mushroom with a short spore cloud. Shoot it before troops enter the haze." },
  fungalBrute: { kind: "fungalBrute", name: "Fungal Brute", hp: 300, speed: .8, damage: 24, cooldown: 1.5, size: 1, color: "#8a6596", distraction: .1, flying: false, splits: { into: "sporeling", count: 3 }, cost: 180, description: "A heavy fungus that scatters three poisonous sporelings on death. Finish it away from your garrison." },
  sporeMoth: { kind: "sporeMoth", name: "Spore Moth", hp: 85, speed: 2.3, damage: 8, cooldown: 1, size: .7, color: "#b497c7", distraction: 0, flying: true, poison: { radius: 1.25, damage: .35, color: "#b6a678" }, cost: 80, description: "Carries a spore cloud over the walls. Keep archers behind the front line to intercept it." },
  shardling: { kind: "shardling", name: "Shardling", hp: 60, speed: 3, damage: 8, cooldown: .8, size: .45, color: "#c69ae3", distraction: 0, flying: false, cost: 40, description: "A swift living crystal. Slow it with ice or catch groups with explosions." },
  crystalSentinel: { kind: "crystalSentinel", name: "Crystal Sentinel", hp: 450, speed: .75, damage: 24, cooldown: 1.4, size: .9, color: "#916cc0", distraction: 0, flying: false, shield: { radius: 2, hp: 500 }, cost: 600, description: "A crystal guardian shielding nearby shardlings. Melee bypasses its shield; destroy it before the escort." },
  prismRay: { kind: "prismRay", name: "Prism Ray", hp: 140, speed: 1.8, damage: 12, cooldown: 1.1, size: .8, color: "#bda4ed", distraction: 0, flying: true, shield: { radius: 1, hp: 100 }, cost: 200, description: "A hovering crystal ray with a small ranged shield. Focus anti-air fire until its prism shatters." },
  starWisp: { kind: "starWisp", name: "Star Wisp", hp: 100, speed: 2.8, damage: 10, cooldown: .8, size: .5, color: "#eddb97", distraction: 0, flying: true, cost: 150, description: "A fast flying star spirit. Defend the keep with anti-air coverage as well as walls." },
  cometHound: { kind: "cometHound", name: "Comet Hound", hp: 350, speed: 3.3, damage: 22, cooldown: 1, size: .85, color: "#87b6dd", distraction: 0, flying: false, cost: 500, description: "A swift celestial hunter with a heavy bite. Layer troops and slowing attacks to stop its rush." },
  astralWarden: { kind: "astralWarden", smart: true, name: "Astral Warden", hp: 1800, speed: .65, damage: 50, cooldown: 1.6, size: 1.1, color: "#758cbf", distraction: 0, flying: false, shield: { radius: 3, hp: 3000 }, cost: 5000, description: "A slow star-armored guardian protecting its escort. Send melee troops through the shield or concentrate ranged fire on it." },
  iceGolem: { kind: "iceGolem", name: "Ice Golem", hp: 240, speed: .65, damage: 16, cooldown: 1.5, size: .9, color: "#a4def1", distraction: 0, flying: false, cost: 80 },
  iceCube: { kind: "iceCube", name: "Sliding Ice Cube", hp: 45, speed: 3.6, damage: 8, cooldown: .9, size: .65, color: "#7fcae5", distraction: 0, flying: false, cost: 10 },
  roach: { kind: "roach", name: "Roach", hp: 10, speed: 2.6, damage: 2, cooldown: 0.6, size: 0.34, color: "#b0643a", distraction: 0.15, flying: false, cost: 1 },
  orc: { kind: "orc", name: "Orc", hp: 34, speed: 1.6, damage: 6, cooldown: 0.9, size: 0.46, color: "#6fa04a", distraction: 0.6, flying: false, cost: 4 },
  ogre: { kind: "ogre", name: "Ogre", hp: 120, speed: 1.0, damage: 18, cooldown: 1.4, size: 0.62, color: "#a08a6a", distraction: 0.35, flying: false, cost: 8 },
  warlord: { kind: "warlord", smart: true, name: "Warlord", hp: 700, speed: 0.85, damage: 40, cooldown: 1.6, size: 1.05, color: "#b3372f", distraction: 0.1, flying: false, boss: true, cost: 100 },
  mother: { kind: "mother", faction: "darkOne", name: "Mother", hp: 70, speed: 1.15, damage: 8, cooldown: 1.1, size: 0.58, color: "#141218", distraction: 0.3, flying: false, splits: { into: "broodling", count: 3 }, cost: 10 },
  broodling: { kind: "broodling", faction: "darkOne", name: "Broodling", hp: 12, speed: 2.3, damage: 3, cooldown: 0.7, size: 0.3, color: "#1d1a22", distraction: 0.2, flying: false, hatched: true, cost: 1 },
  bat: { kind: "bat", name: "Bat", hp: 14, speed: 3.2, damage: 3, cooldown: 0.7, size: 0.3, color: "#8a5bb8", distraction: 0, flying: true, cost: 2 },
  snake: { kind: "snake", name: "Snake", hp: 24, speed: 1.8, damage: 5, cooldown: 0.8, size: 0.26, color: "#71ae48", distraction: 0, flying: false, chainLength: 12, cost: 60 },
  dragon: { kind: "dragon", name: "Dragon", hp: 160, speed: 1.3, damage: 30, cooldown: 2, size: 0.4, color: "#be4935", distraction: 0, flying: true, chainLength: 16, cost: 2500 },
  shieldBearer: { kind: "shieldBearer", name: "Shield Generator", hp: 800, speed: 0.7, damage: 16, cooldown: 1.5, size: 5 / 8, bodyPixels: 5, color: "#438dcc", distraction: 0, flying: false, shield: { radius: 4, hp: 3000 }, cost: 10000 },
  aegis: { kind: "aegis", name: "Invincible Shield Generator", hp: 6000, speed: 0.55, damage: 40, cooldown: 1.8, size: 9 / 8, bodyPixels: 9, color: "#a383ef", distraction: 0, flying: false, shield: { radius: 8, hp: Infinity }, cost: 1000000 },

  darkKnight: { kind: "darkKnight", smart: true, faction: "darkOne", name: "Dark Knight", hp: 450, speed: 1, damage: 35, cooldown: 1.5, size: 0.55, color: "#29243b", distraction: 0, flying: false, unyielding: true, cost: 500 },
  bombOrc: { kind: "bombOrc", name: "Kamikaze Orc", hp: 45, speed: 2, damage: 100, cooldown: 1, size: 0.46, color: "#74a04c", distraction: 0, flying: false, cost: 120 },
  bombBird: { kind: "bombBird", name: "Kamikaze Bird", hp: 25, speed: 3.5, damage: 150, cooldown: 1, size: 0.3, color: "#c47a3e", distraction: 0, flying: true, cost: 350 },
  voidSparrow: { kind: "voidSparrow", faction: "darkOne", name: "Void Sparrow", hp: 12000, speed: 1.2, damage: 300, cooldown: 15, size: 0.45, color: "#33214f", distraction: 0, flying: true, cost: 5000000 },

  shieldLesser: { kind: "shieldLesser", name: "Lesser Shield Generator", hp: 200, speed: 0.8, damage: 8, cooldown: 1.5, size: 3 / 8, bodyPixels: 3, color: "#5aacd8", distraction: 0, flying: false, shield: { radius: 2, hp: 600 }, cost: 1000 },
  shieldGreater: { kind: "shieldGreater", name: "Greater Shield Generator", hp: 2400, speed: 0.6, damage: 28, cooldown: 1.5, size: 7 / 8, bodyPixels: 7, color: "#6865d9", distraction: 0, flying: false, shield: { radius: 6, hp: 12000 }, cost: 100000 },
  poisonLesser: { kind: "poisonLesser", name: "Lesser Poison Generator", hp: 200, speed: 0.8, damage: 8, cooldown: 1.5, size: 3 / 8, bodyPixels: 3, color: "#65bc57", distraction: 0, flying: false, poison: { radius: 2, damage: 2, color: "#65c64a" }, cost: 1000 },
  poisonBearer: { kind: "poisonBearer", name: "Poison Generator", hp: 800, speed: 0.7, damage: 16, cooldown: 1.5, size: 5 / 8, bodyPixels: 5, color: "#819d74", distraction: 0, flying: false, poison: { radius: 4, damage: 8, color: "#8aaa6a" }, cost: 10000 },
  poisonGreater: { kind: "poisonGreater", name: "Greater Poison Generator", hp: 2400, speed: 0.6, damage: 28, cooldown: 1.5, size: 7 / 8, bodyPixels: 7, color: "#a66fc6", distraction: 0, flying: false, poison: { radius: 6, damage: 32, color: "#ad70ce" }, cost: 100000 },
  poisonSovereign: { kind: "poisonSovereign", name: "Lethal Poison Generator", hp: 6000, speed: 0.55, damage: 40, cooldown: 1.5, size: 9 / 8, bodyPixels: 9, color: "#d55af0", distraction: 0, flying: false, poison: { radius: 8, damage: 0, lethal: true, color: "#d55af0" }, cost: 1000000 },

  siegeBeetle: { kind: "siegeBeetle", name: "Siege Beetle", hp: 600, speed: 0.8, damage: 25, cooldown: 1, size: 0.7, color: "#827c48", distraction: 0, flying: false,  cost: 400 },
  burrowingMole: { kind: "burrowingMole", name: "Burrowing Mole", hp: 100, speed: 1.5, damage: 10, cooldown: 1, size: 0.4, color: "#9c7653", distraction: 0, flying: false,  cost: 200 },
  necromancer: { kind: "necromancer", smart: true, faction: "darkOne", name: "Necromancer", hp: 160, speed: 1, damage: 8, cooldown: 1, size: 0.45, color: "#5b447f", distraction: 0, flying: false, summonSlots: 5, cost: 800 },
  skeleton: { kind: "skeleton", faction: "darkOne", name: "Raised Skeleton", hp: 20, speed: 1.5, damage: 4, cooldown: 1, size: 0.3, color: "#d7ccb2", distraction: 0, flying: false, hatched: true, cost: 1 },
  bannerCaptain: { kind: "bannerCaptain", smart: true, name: "Banner Captain", hp: 250, speed: 1.2, damage: 15, cooldown: 1, size: 0.5, color: "#984047", distraction: 0, flying: false,  cost: 700 },
  mirrorKnight: { kind: "mirrorKnight", name: "Mirror Knight", hp: 350, speed: 1.1, damage: 20, cooldown: 1, size: 0.55, color: "#9ba8bf", distraction: 0, flying: false,  cost: 600 },
  leechSwarm: { kind: "leechSwarm", name: "Leech Swarm", hp: 90, speed: 2.2, damage: 12, cooldown: 1, size: 0.4, color: "#80456b", distraction: 0, flying: false,  cost: 150 },
  ashPhoenix: { kind: "ashPhoenix", name: "Ash Phoenix", hp: 300, speed: 2, damage: 22, cooldown: 1, size: 0.5, color: "#d97532", distraction: 0, flying: true, summonSlots: 3, cost: 1200 },
  phoenixEgg: { kind: "phoenixEgg", name: "Phoenix Egg", hp: 60, speed: 0, damage: 0, cooldown: 1, size: 0.4, color: "#dfac6e", distraction: 0, flying: false, hatched: true, cost: 1 },
  blinkImp: { kind: "blinkImp", faction: "darkOne", name: "Blink Imp", hp: 70, speed: 1.7, damage: 9, cooldown: 1, size: 0.3, color: "#9874bf", distraction: 0, flying: false,  cost: 250 },

  fortressHut: { kind: "fortressHut", name: "Walking Watchpost", hp: 3, speed: 1.1, damage: 2, cooldown: 1.6, size: 1, color: "#80634c", distraction: 0, flying: false, fortress: { tier: 1, turrets: 1, legs: 6, armor: 1, height: 1.25, partHp: 3, partScale: .5 }, cost: 5 },
  fortressOutpost: { kind: "fortressOutpost", name: "Walking Outpost", hp: 6, speed: 1, damage: 3, cooldown: 1.6, size: 1.25, color: "#80634c", distraction: 0, flying: false, fortress: { tier: 1, turrets: 1, legs: 6, armor: 1, height: 1.5, partHp: 6, partScale: .625 }, cost: 10 },
  fortressTower: { kind: "fortressTower", name: "Walking Fortlet", hp: 36, speed: .9, damage: 7, cooldown: 1.6, size: 1.75, color: "#80634c", distraction: 0, flying: false, fortress: { tier: 1, turrets: 2, legs: 6, armor: 2, height: 2, partHp: 18, partScale: .75 }, cost: 50 },
  fortressKeep: { kind: "fortressKeep", name: "Walking Stronghold", hp: 70, speed: .8, damage: 12, cooldown: 1.6, size: 2, color: "#80634c", distraction: 0, flying: false, fortress: { tier: 1, turrets: 2, legs: 6, armor: 2, height: 2.5, partHp: 35, partScale: .875 }, cost: 100 },
  fortressLesser: { kind: "fortressLesser", name: "Walking Bastion", hp: 320, speed: .7, damage: 25, cooldown: 1.6, size: 2.5, color: "#80634c", distraction: 0, flying: false, fortress: { tier: 1, turrets: 2, legs: 8, armor: 2, height: 3, partHp: 160 }, cost: 1000 },
  fortress: { kind: "fortress", name: "Living Fortress", hp: 2800, speed: .65, damage: 70, cooldown: 1.6, size: 3.5, color: "#7e6662", distraction: 0, flying: false, fortress: { tier: 2, turrets: 4, legs: 8, armor: 4, height: 4, partHp: 700 }, cost: 10000 },
  fortressGreater: { kind: "fortressGreater", name: "Walking Citadel", hp: 18000, speed: .6, damage: 200, cooldown: 1.6, size: 4.5, color: "#625674", distraction: 0, flying: false, fortress: { tier: 3, turrets: 6, legs: 12, armor: 6, height: 5, partHp: 3000 }, cost: 100000 },
  fortressSovereign: { kind: "fortressSovereign", name: "Dread Colossus", hp: 96000, speed: .55, damage: 600, cooldown: 1.6, size: 5.5, color: "#4c3d5c", distraction: 0, flying: false, fortress: { tier: 4, turrets: 8, legs: 12, armor: 8, height: 6, partHp: 12000 }, cost: 1000000 },

  rollingCannon: { kind: "rollingCannon", name: "Rolling Cannon", hp: 90, speed: 1, damage: 22, cooldown: 3, size: 1, color: "#7e5230", distraction: 0, flying: false, siege: { shot: "ball", range: 5, radius: 0.7 }, cost: 80 },
  ballista: { kind: "ballista", name: "Ballista", hp: 70, speed: 1.1, damage: 40, cooldown: 2.6, size: 1, color: "#8a5a32", distraction: 0, flying: false, siege: { shot: "bolt", range: 7, radius: 0.35, people: true }, cost: 120 },
  fireworkLauncher: { kind: "fireworkLauncher", name: "Firework Launcher", hp: 80, speed: 1.15, damage: 9, cooldown: 4, size: 1, color: "#9a3a2a", distraction: 0, flying: false, siege: { shot: "rocket", range: 6, radius: 0.55, volley: 6, spread: 1.3 }, cost: 200 },
  trebuchet: { kind: "trebuchet", name: "Trebuchet", hp: 900, speed: 0.6, damage: 130, cooldown: 7, size: 1.55, color: "#6e4a2a", distraction: 0, flying: false, siege: { shot: "stone", range: 11, radius: 1.4 }, cost: 2500 },
  bombard: { kind: "bombard", name: "Great Bombard", hp: 2600, speed: 0.6, damage: 220, cooldown: 5, size: 1.4, color: "#4a4e57", distraction: 0, flying: false, siege: { shot: "ball", range: 9, radius: 1.9 }, cost: 12000 },
  rocketBattery: { kind: "rocketBattery", name: "Dragonfire Battery", hp: 2000, speed: 0.7, damage: 35, cooldown: 6, size: 1.4, color: "#8c2a24", distraction: 0, flying: false, siege: { shot: "rocket", range: 10, radius: 0.9, volley: 16, spread: 3 }, cost: 30000 },

  ...BOAT_ENEMIES,
  blightDinghy: blightShip("blightDinghy", "Blight Dinghy"),
  blightSailboat: blightShip("blightSailboat", "Blight Sailboat"),
  blightCutter: blightShip("blightCutter", "Blight Cutter"),
  blightCog: blightShip("blightCog", "Blight Cog"),
  blightSkiff: blightShip("blightSkiff", "Blight Skiff"),
  blightSloop: blightShip("blightSloop", "Blight Sloop"),
  blightGalleon: blightShip("blightGalleon", "Blight Galleon"),
  blightArk: blightShip("blightArk", "Blight Ark"),
  blightPlasmaFortress: { kind: "blightPlasmaFortress", name: "Blight Plasma Fortress", faction: "darkOne", scriptedOnly: true, blightFortress: "plasma", hp: 4000, speed: .4, damage: 120, cooldown: 18, size: 4.5, color: "#000000", distraction: 0, flying: false, cost: 10000, fortress: { tier: 3, turrets: 1, legs: 12, armor: 0, height: 4.5, partHp: 4000 }, description: "A large black twelve-legged fortress with one central air-only plasma turret. Charges an orange ball for fifteen seconds until its diameter is three quarters of the body, then lobs it at its locked aim. Impact creates a huge six-second sphere with twelve damaging pulses and dense, long-lived glowing cracks. Units and structures on both sides can be hit, including Blight. Destroy its turret to stop a charge; fired shots persist. Losing all but two legs crashes it down, exposing the body to ground attacks; one leg still drags it, none immobilize it." },
  blightCannon: { kind: "blightCannon", name: "Blight Cannon", faction: "darkOne", scriptedOnly: true, blightFortress: "cannon", hp: 24, speed: .8, damage: 14, cooldown: 2.4, size: 1.5, color: "#000000", distraction: 0, flying: false, cost: 120, fortress: { tier: 1, turrets: 1, legs: 6, armor: 2, height: 1.5, partHp: 24, partScale: .65 }, description: "A small black walking fortress edged by the burning dimension. Orange motes turn at right angles inside its square body, fading behind them and renewing at random edges. Its turret fires orange energy cannonballs that burst on impact. Break its legs to bring the body down, then strike the body to damage its rooftop weapon. Destroy its turret to destroy the walker." },
  blightLance: { kind: "blightLance", name: "Blight Lance", faction: "darkOne", scriptedOnly: true, blightFortress: "laser", hp: 22, speed: .85, damage: 10, cooldown: 2, size: 1.5, color: "#000000", distraction: 0, flying: false, cost: 120, fortress: { tier: 1, turrets: 1, legs: 6, armor: 2, height: 1.5, partHp: 22, partScale: .65 }, description: "A small black walking fortress with restless orange right-angle trails in its square body. A deep-orange laser pierces every defender and structure along its full firing line. Its legs accept air and ground attacks; destroy enough to ground it and expose the body as a damage proxy for its air-only turret." },
  blightFortress: { kind: "blightFortress", name: "Blight Fortress", faction: "darkOne", scriptedOnly: true, blightFortress: "dual", hp: 170, speed: .65, damage: 28, cooldown: 2.4, size: 2.5, color: "#000000", distraction: 0, flying: false, cost: 600, fortress: { tier: 2, turrets: 2, legs: 8, armor: 2, height: 2.5, partHp: 85, partScale: .9 }, description: "A medium black square fortress on walking legs, edged by the burning dimension and filled with orange right-angle particle trails. Two independent turrets carry an orange energy cannon and a piercing deep-orange laser. Destroy its legs to ground it; body hits then damage both surviving rooftop weapons. Both turrets must fall to destroy the walker." },
  blightDart: { kind: "blightDart", name: "Blight Dart", faction: "darkOne", scriptedOnly: true, portalOutline: true, hp: 10, speed: 2.4, damage: 2, cooldown: 1, size: 6 / 8, color: "#000000", distraction: 0, flying: true, cost: 4, description: "A small black dart, halfway between a triangle and a chevron, edged by the burning dimension. Flies over walls toward the keep. Released darts scatter in three directions before turning back to attack." },
  blightPrism: { kind: "blightPrism", name: "Blight Prism", faction: "darkOne", scriptedOnly: true, portalOutline: true, hp: 90, speed: .35, damage: 8, cooldown: 1.5, size: 12 / 8, color: "#000000", distraction: 0, flying: true, cost: 20, splits: { into: "blightDart", count: 3 }, description: "A very slow black equilateral triangle carrying three nested triangles that turn at related speeds, meeting again and again. Flies over walls. Defeating it releases three Blight Darts, each one hundred and twenty degrees apart." },
  greaterBlightPrism: { kind: "greaterBlightPrism", name: "Greater Blight Prism", faction: "darkOne", scriptedOnly: true, portalOutline: true, hp: 270, speed: .22, damage: 16, cooldown: 1.5, size: 20 / 8, color: "#000000", distraction: 0, flying: true, cost: 50, splits: { into: "blightDart", count: 3 }, description: "A great black equilateral triangle drifting almost still, with four nested triangles spinning at fractional speeds until they align. Its perimeter opens onto the burning dimension. Defeating it releases three Blight Darts, each one hundred and twenty degrees apart." },
  miniDarkling: { kind: "miniDarkling", name: "Mini Darkling", faction: "darkOne", scriptedOnly: true, darkPixels: 1, hp: 2, speed: 1.7, damage: 1, cooldown: 1, size: 1 / 8, color: "#000000", distraction: 0, flying: false, cost: 1, description: "One dark pixel of the Dark One's horde. Weak alone. Touching Blight packs transfer rear attacks to the front; nearby dark enemies drain the world's color." },
  darkling: { kind: "darkling", name: "Darkling", faction: "darkOne", scriptedOnly: true, darkPixels: 2, hp: 6, speed: 1.3, damage: 2, cooldown: 1, size: 2 / 8, color: "#000000", distraction: 0, flying: false, cost: 2, splits: { into: "miniDarkling", count: 2 }, description: "A black two-by-two pixel square. Defeating it releases two Mini Darklings. Its attack can pass through a touching Blight front line." },
  largeDarkling: { kind: "largeDarkling", name: "Large Darkling", faction: "darkOne", scriptedOnly: true, darkPixels: 3, hp: 18, speed: 1, damage: 4, cooldown: 1, size: 3 / 8, color: "#000000", distraction: 0, flying: false, cost: 4, splits: { into: "darkling", count: 2 }, description: "A black three-by-three pixel square of the Dark One. Defeating it releases two Darklings, each of which splits into two Mini Darklings. Touching Blight packs channel every member’s attack through the front line." },
  majorDarkling: { kind: "majorDarkling", name: "Major Darkling", faction: "darkOne", scriptedOnly: true, darkPixels: 4, portalOutline: true, hp: 54, speed: 0.8, damage: 8, cooldown: 1, size: 4 / 8, color: "#000000", distraction: 0, flying: false, cost: 8, splits: { into: "largeDarkling", count: 3 }, description: "A black four-by-four pixel square whose outline is a tear into a burning dimension. Defeating it releases three Large Darklings, twenty-one bodies in all down to the last Mini Darkling." },
  significantDarkling: { kind: "significantDarkling", name: "Significant Darkling", faction: "darkOne", scriptedOnly: true, darkPixels: 5, portalOutline: true, hp: 162, speed: 0.65, damage: 16, cooldown: 1, size: 5 / 8, color: "#000000", distraction: 0, flying: false, cost: 16, splits: { into: "majorDarkling", count: 2 }, description: "A black five-by-five pixel square torn open onto the burning dimension. Defeating it releases two Major Darklings, forty-four bodies in all down to the last Mini Darkling." },
  darkBlade: { kind: "darkBlade", name: "Dark Blade", faction: "darkOne", scriptedOnly: true, unyielding: true, portalOutline: true, hp: 10000, speed: .45, damage: 150, cooldown: 5.5, size: 10 / 8, color: "#000000", distraction: 0, flying: false, cost: 400, description: "A Blight knight: a black pentagon pointed the way it walks, in a black cloak threaded with faint burning lines, carrying an orange and black greatsword. When anything comes within reach it stops, raises the sword for a long breath, then cuts a wide crescent that wrecks every building and defender inside it. Each cut tears space open behind it, and the tear slowly closes. Very slow between swings: strike while the sword is down." },
  lesserDarkBlade: { kind: "lesserDarkBlade", name: "Lesser Dark Blade", faction: "darkOne", scriptedOnly: true, unyielding: true, portalOutline: true, hp: 900, speed: .6, damage: 25, cooldown: 1.6, size: 6 / 8, color: "#000000", distraction: 0, flying: false, cost: 60, description: "A smaller Blight knight with a square black body, a black cloak threaded with faint burning lines and a short orange and black sword. It swings far faster than the Dark Blade, a quick crescent cut that tears a small, short-lived rift in space, but each cut does much less damage." },
  blightSlime: { kind: "blightSlime", name: "Blight Slime", faction: "darkOne", scriptedOnly: true, portalOutline: true, hp: 150, speed: .8, damage: 6, cooldown: 1.2, size: 7 / 8, color: "#000000", distraction: 0, flying: false, cost: 30, damageScale: { physical: .1, explosion: 5 }, description: "A living glob of Blight Essence that bounds along in heavy hops and splats wherever it lands. Blades and arrows sink into it and do a tenth of their damage; blasts tear it apart for five times theirs." },
  lesserBlightBlob: { kind: "lesserBlightBlob", name: "Lesser Blight Blob", faction: "darkOne", scriptedOnly: true, darkPixels: 2, hp: 10, speed: 1.3, damage: 2, cooldown: 1, size: 2 / 8, color: "#000000", distraction: 0, flying: false, cost: 2, description: "A drop of living Blight tar that creeps like a slug. Its health is its mass: every blow wears it smaller and sprays it about, touching blobs that run into each other pool into a bigger one, and worn too small it evaporates." },
  blightBlob: { kind: "blightBlob", name: "Blight Blob", faction: "darkOne", scriptedOnly: true, darkPixels: 3, hp: 38, speed: 1, damage: 4, cooldown: 1, size: 3 / 8, color: "#000000", distraction: 0, flying: false, cost: 4, description: "A creeping glob of Blight tar. It wears away as it is hurt, pools with blobs it runs into, spreads round buildings it presses against, and a big blast splashes it into smaller blobs." },
  greaterBlightBlob: { kind: "greaterBlightBlob", name: "Greater Blight Blob", faction: "darkOne", scriptedOnly: true, darkPixels: 4, portalOutline: true, hp: 168, speed: .8, damage: 8, cooldown: 1, size: 4 / 8, color: "#000000", distraction: 0, flying: false, cost: 8, description: "A heaving mass of Blight tar rimmed with burning light. Blades only wear it down a little at a time; blasts break it into smaller blobs that can pool again." },
  vastBlightBlob: { kind: "vastBlightBlob", name: "Vast Blight Blob", faction: "darkOne", scriptedOnly: true, darkPixels: 5, portalOutline: true, hp: 498, speed: .65, damage: 16, cooldown: 1, size: 5 / 8, color: "#000000", distraction: 0, flying: false, cost: 16, description: "A pool of Blight tar the size of a house, slow and hungry, that swallows the smaller blobs it rolls into." },
  lesserBlightCore: { kind: "lesserBlightCore", name: "Lesser Blight Core", faction: "darkOne", scriptedOnly: true, darkPixels: 4, portalOutline: true, hp: 250, speed: .6, damage: 10, cooldown: 1, size: 4 / 8, color: "#000000", distraction: 0, flying: false, cost: 20, description: "A small burning eye inside a Blight Blob. It casts fiery threads to the two nearest blobs and reels them in to swallow them, and its blob loses only half as much to every blow. Worn too small to hold the eye, it gutters out in embers." },
  blightCore: { kind: "blightCore", name: "Blight Core", faction: "darkOne", scriptedOnly: true, darkPixels: 5, portalOutline: true, hp: 500, speed: .55, damage: 16, cooldown: 1, size: 5 / 8, color: "#000000", distraction: 0, flying: false, cost: 40, description: "A burning eye inside a great Blight Blob. It casts fiery threads farther, to the four nearest blobs, and reels them in to swallow them, and its blob loses only a quarter as much to every blow. Worn too small to hold the eye, it gutters out in embers and the blob creeps on without it." },
  greaterBlightCore: { kind: "greaterBlightCore", name: "Greater Blight Core", faction: "darkOne", scriptedOnly: true, darkPixels: 5, portalOutline: true, hp: 1000, speed: .5, damage: 24, cooldown: 1, size: 5 / 8, color: "#000000", distraction: 0, flying: false, cost: 80, description: "A great burning eye in a deep pool of Blight. Its threads reach far, eight blobs at a time, and it swallows Lesser Cores too, their eyes drifting inside it until it dies and they burst back out. Its blob loses only an eighth as much to every blow." },
  blightSpider: { kind: "blightSpider", name: "Blight Spider", faction: "darkOne", scriptedOnly: true, portalOutline: true, hp: 45, speed: 1.5, damage: 5, cooldown: .8, size: 7 / 8, color: "#000000", distraction: 0, flying: false, cost: 16, splits: { into: "darkling", count: 6 }, description: "A black spider with ember eyes and a crimson hourglass that skitters ahead of the Darkling hordes. Killing it bursts its swollen body, throwing out six Darklings, each of which splits into two Mini Darklings." },
  smallBlightWorm: { kind: "smallBlightWorm", name: "Small Blight Worm", faction: "darkOne", scriptedOnly: true, unyielding: true, chainLength: SMALL_BLIGHT_WORM.segments, darkPixels: 2, portalOutline: true, hp: SMALL_BLIGHT_WORM.hp, speed: SMALL_BLIGHT_WORM.surfaceSpeed, damage: SMALL_BLIGHT_WORM.contactDamage, cooldown: SMALL_BLIGHT_WORM.contactCooldown, size: 2 / 8, color: "#000000", distraction: 0, flying: false, cost: 70, splits: { into: "darkling", count: 3 }, description: "Seven touching black two-by-two art-pixel squares wander and bounce like the Blight Worm, increasingly turning back toward the city when far away. Burrows one quarter as often, as an immune shadow aimed at a random building; tunnels straight and bounces at field edges. Each destroyed segment releases three Darklings. Heads take four times damage. Cut pieces of three segments or fewer die and release their young. Freeze and stagger cannot stop it; chill slows the head." },
  mediumBlightWorm: { kind: "mediumBlightWorm", name: "Medium Blight Worm", faction: "darkOne", scriptedOnly: true, unyielding: true, chainLength: MEDIUM_BLIGHT_WORM.segments, darkPixels: 3, portalOutline: true, hp: MEDIUM_BLIGHT_WORM.hp, speed: MEDIUM_BLIGHT_WORM.surfaceSpeed, damage: MEDIUM_BLIGHT_WORM.contactDamage, cooldown: MEDIUM_BLIGHT_WORM.contactCooldown, size: 3 / 8, color: "#000000", distraction: 0, flying: false, cost: 420, splits: { into: "largeDarkling", count: 3 }, description: "Fourteen touching black three-by-three art-pixel squares follow their head's exact trail through wall bounces, increasingly turning back toward the city when far away. Burrows one quarter as often as the boss, passing through terrain and buildings as an immune shadow toward a random building. Each destroyed segment releases three Large Darklings. Heads take four times damage. Cut pieces of three segments or fewer die and release their young. Freeze and stagger cannot stop it; chill slows the head." },
  blightWorm: { kind: "blightWorm", name: "Blight Worm", faction: "darkOne", scriptedOnly: true, boss: true, unyielding: true, chainLength: BLIGHT_WORM.segments, darkPixels: 5, portalOutline: true, hp: BLIGHT_WORM.hp, speed: BLIGHT_WORM.surfaceSpeed, damage: BLIGHT_WORM.contactDamage, cooldown: BLIGHT_WORM.contactCooldown, size: 5 / 8, color: "#000000", distraction: 0, flying: false, cost: 1600, splits: { into: "significantDarkling", count: 3 }, description: "Fifty touching black squares wander fast, bouncing off walls with every segment striking in turn. Far from the city, heads have an increasing chance to turn back toward it. Burrows as an immune, untargetable shadow toward a random standing building, dealing quarter damage underground. It tunnels straight through everything, bouncing at the board edges, and surfaces after passing its target and spending a full second outside placed building tiles. Dirt sprays heavily from its head and lightly from its body. Heads take four times damage; cutting the body makes independent worms; pieces of three segments or fewer die and release their young. Each destroyed segment releases three Significant Darklings. Runs over troops and civilians. Freeze and stagger cannot stop it; chill slows only the head. Each head has its own burrow cycle." },
};

/** Multipliers the player's Smithy and skill trees lay over a run, on top
 * of the Armory's levels. Each is 1 when nothing is owned, so a run without
 * them plays exactly as before. */
export type Bonuses = {
  buildingOrders?: Record<string, BuildingOrders>;
  equipment?: Record<number, {hp:number;power:number}>;
  /** Swordsmen's and archers' HP. */
  troopHp: number;
  /** Swordsmen's and archers' damage. */
  troopDamage: number;
  /** How far troops deploy from their buildings (`deployment.ts`). */
  deployRange: number;
  /** Seconds a barracks takes to train a recruit. */
  drill: number;
  /** Archer and cannon tower damage. */
  towerDamage: number;
  /** Seconds between tower shots. */
  towerReload: number;
  /** HP of every wall stone. */
  wallHp: number;
  /** The keep's HP. */
  keepHp: number;
  /** Multiplier on the seconds masons take to restore maximum HP. */
  rebuild: number;
  repairHp: number;
  repairDamage: number;
  buildingHp: number;
  towerHp: number;
  repair?: RepairRanks;
  /** Bomb damage. */
  bombDamage: number;
  /** HP and damage of the warriors the Necromancy spell raises. */
  undeadHp: number;
  undeadDamage: number;
  /** How long the fallen can still be raised by Necromancy. */
  graveTime: number;
  /** The Necromancy spell's Study path and rank; absent when cast plain. */
  necromancy?: { path: PathId; rank: number };
  /** The Meteor strike's damage and blast radius. */
  meteorDamage: number;
  meteorRadius: number;
  /** The Meteor strike's Study path and rank; absent when cast plain. */
  meteor?: { path: PathId; rank: number };
  /** The Frost nova's freeze and rime time, and its reach. */
  frostTime: number;
  frostRadius: number;
  /** The Frost nova's Study path and rank; absent when cast plain. */
  frostNova?: { path: PathId; rank: number };
  /** The Reinforcements' health, damage and how long they stay. */
  reinforceHp: number;
  reinforceDamage: number;
  reinforceTime: number;
  /** The Reinforcements' Study path and rank; absent when cast plain. */
  reinforcements?: { path: PathId; rank: number };
  /** The Study's paths each topic follows (`knowledge-paths.ts`); absent
   * with none chosen, so such a run plays exactly as before. */
  banner?: { cooldown: number; defense: number; reach: number; damage: number; march: number; life: number; regen: number };
  /** Rally the realm (Study): troops answer the rally flag anywhere on the board, not only inside their building's area. */
  rallyAnywhere?: true;
  paths?: BattlePaths;
  /** Each placed building's own path (by structure uid) and each spike
   * row's (by wall spot), from `placedBattlePaths`. */
  structurePaths?: Record<number, BattlePaths>;
  spikePaths?: Record<string, BattlePaths>;
  /** The keep's own upgrades (`keep-upgrades.ts`); absent with none, so
   * such a run plays exactly as before. */
  keep?: KeepRanks;
  /** The placed walls' upgrades (`wall-upgrades.ts`); absent with none. */
  walls?: WallRanks;
  /** The city gates' upgrades (`gate-upgrades.ts`); absent with none. */
  gate?: GateRanks;
  /** The wall ballistas' upgrades (`ballista-upgrades.ts`); absent with none. */
  ballista?: BallistaRanks;
  /** The Revolutionaries' upgrades (`revolutionary-upgrades.ts`); absent with none. */
  revolutionary?: RevolutionaryRanks;
  /** The Shadows' upgrades (`shadow-upgrades.ts`); absent with none. */
  shadow?: ShadowRanks;
  /** Ultimate Archer Towers' shared upgrades; absent with none. */
  chrono?: ChronoRanks;
  /** The C4 nanobots' upgrades (`nanobot-upgrades.ts`); absent with none. */
  nano?: NanoRanks;
  /** The keep's guards (`keep-upgrades.ts`'s `cityWatch`, `city-watch.ts`):
   * only a Defend battle sets it, so fixtures, Ambush and Siege fight without them. */
  watch?: CityWatch;
};
export const NO_BONUSES: Readonly<Bonuses> = Object.freeze({
  troopHp: 1, troopDamage: 1, deployRange: 1, drill: 1, towerDamage: 1, towerReload: 1, wallHp: 1, keepHp: 1, rebuild: 1, repairHp: 1, repairDamage: 1, buildingHp: 1, towerHp: 1, bombDamage: 1, undeadHp: 1, undeadDamage: 1, graveTime: 1, meteorDamage: 1, meteorRadius: 1, frostTime: 1, frostRadius: 1, reinforceHp: 1, reinforceDamage: 1, reinforceTime: 1,
});

/** A keep guard (`city-watch.ts`): a 3 × 3 art-pixel body with a spear,
 * lighter than a swordsman and a little slower. */
/** Throwing spears (the keep's City watch V, `keep-upgrades.ts`): a guard
 * with nothing in reach throws a spear at the nearest enemy within `range`
 * cells every `cooldown` seconds, for its own damage times `damage`, and
 * keeps walking. */
export const THROWN_SPEAR = { rank: 5, range: 4, cooldown: 3, damage: 1.5 };
export const WATCHMAN = { hp: 30, damage: 5, cooldown: 0.9, speed: 2, reach: 0.85, leash: Infinity, size: 3 / 8, color: "#3f5f8f" };

export const SOLDIER = { hp: 40, damage: 6, cooldown: 0.8, speed: 2.4, reach: 0.75, leash: 16, size: 0.4, color: "#5b8fd9" };
export const ARCHER_UNIT = { hp: 24, damage: 5, cooldown: 1.1, speed: 2.1, size: 0.36, color: "#6cc08a" };
/** The Melee Guild's brawlers: a swordsman's pace and leash with bare
 * fists, shorter reach and less of everything. */
export const BRAWLER = { hp: 30, damage: 3.5, cooldown: 0.7, speed: 2.4, reach: 0.6, size: 0.38, color: "#c99a62" };
/** The ranged troops: each walks the streets like an archer and shoots
 * within `range` cells (on top of Keen eyes). The Ranged Guild's stone
 * throwers lob rocks a short way; the gunner line's pistols shoot quickly
 * and close, muskets slowly and harder (a Grenadier's balls bursting
 * `blast` cells wide), machine guns and Gatlings fast and light (the
 * Gatling barely walking), rockets very slowly, each bursting `blast`
 * cells wide; snipers shoot far and slowly with heavy shots. */
export const SLINGER = { hp: 20, damage: 3, cooldown: 1.2, speed: 2.1, size: 0.34, range: 2.5, color: "#a3906a" };
export const SNIPER = { hp: 22, damage: 22, cooldown: 3.6, speed: 1.8, size: 0.36, range: 9, color: "#4f6b3a" };
export const GUNNER = { hp: 24, damage: 4, cooldown: 0.9, speed: 2.1, size: 0.36, range: 3.5, color: "#5a6478" };
export const MUSKETEER = { hp: 30, damage: 14, cooldown: 2.6, speed: 2, size: 0.38, range: 5, blast: 0.9, color: "#7a3b2a" };
export const MACHINE_GUNNER = { hp: 32, damage: 1.6, cooldown: 0.22, speed: 1.8, size: 0.38, range: 4, color: "#3e4a3a" };
export const GATLING_GUNNER = { hp: 50, damage: 2, cooldown: 0.07, speed: 0.8, size: 0.42, range: 4.5, color: "#5c4a32" };
/** The Revolutionary's snipers: further, harder and a little quicker than a
 * lodge's, in a squad of `SQUAD.snipers` (`revolutionary-upgrades.ts`). */
export const RAIL_SNIPER = { hp: 40, damage: 60, cooldown: 3, speed: 1.9, size: 0.38, range: 12, color: "#26303e" };
export const ROCKETEER = { hp: 26, damage: 26, cooldown: 6, speed: 1.7, size: 0.38, range: 6, blast: 1.5, color: "#8a3a3a" };
/** The Assassins' den's assassins: quick and frail, every `every`th strike
 * critical for `crit` times the damage (counted, never rolled). */
export const ASSASSIN_UNIT = { hp: 26, damage: 8, cooldown: 0.7, speed: 2.9, reach: 0.7, size: 0.36, every: 4, crit: 2, color: "#2b2633" };
/** The spearmen line (`spears.ts`), melee troops that chase like
 * swordsmen: spearmen reach far; hoplites are slow and take `guard` of
 * every blow; lancers ride fast, their first thrust at each enemy a charge
 * of `charge` times the damage. Javelineers roam and throw like archers. */
export const SPEARMAN = { hp: 34, damage: 5, cooldown: 1, speed: 2.2, reach: 1.1, size: 0.38, color: "#8a7650" };
export const HOPLITE = { hp: 70, damage: 4.5, cooldown: 1.1, speed: 1.7, reach: 1, size: 0.42, guard: 0.6, color: "#9a3a2a" };
export const LANCER = { hp: 55, damage: 6, cooldown: 1.2, speed: 3.3, reach: 0.9, size: 0.46, charge: 2.5, color: "#3a4a72" };
export const JAVELINEER = { hp: 28, damage: 9, cooldown: 2, speed: 2.3, size: 0.37, range: 4, color: "#5e6e34" };
/** The Hero, the swordsmen's ultimate (`hero.ts`): one of them a hall,
 * slow to rise again (`drill` times a barracks' drill). Its combo is
 * `combo` strikes: sweeping slashes, every enemy within `arc` cells in
 * front of it, then a spin, every enemy within `spin` cells round it for
 * `spinDamage` times the damage. */
export const HERO = { hp: 480, damage: 16, cooldown: 0.42, speed: 3, reach: 0.9, arc: 1.3, spin: 1.5, spinDamage: 1.5, combo: 3, drill: 3, garrison: 1, size: 0.5, color: "#d8b048" };
/** The Shadow's one shade: it hunts like the Hero and, with an enemy within
 * `reach` cells, sends a knife out every `cooldown` seconds divided among its
 * knives, each flying a loop round past its enemy up to `wide` cells
 * across, cutting every enemy within `width` of its line once. `cap` bounds
 * its compounding. */
export const SHADE = { hp: 260, damage: 14, cooldown: 1, speed: 2.6, reach: 3.5, wide: 1.6, width: 0.45, cap: 1e6, drill: 3, garrison: 1, size: 0.5, color: "#1c1826" };
export const VALKYRIE = { hp: 50, damage: 16, cooldown: 1.8, speed: 2.3, size: 0.44, color: "#f2e6c4" };
/** The dark wizard, the keep's one ultimate unit: slow to summon (`drill`
 * times a barracks' drill), casting a bolt of black lightning within
 * `range` cells every `cooldown` seconds. */
export const DARK_WIZARD = { hp: 160, damage: 30, cooldown: 1.6, speed: 1.9, size: 0.5, range: 6, garrison: 1, drill: 3, color: "#2a1418" };
export const FIRE_MAGE = { hp: 22, cooldown: 2.1, speed: 2, size: 0.38, color: "#c8372d" };
export const CIVILIAN = { speed: 1.9, size: 0.3, color: "#e6d7b4", respawnSeconds: 10 };

/** Multipart forts share a species, but each part has its own hitbox. */
/** Rooftop mounts stay air targets even after their chassis has grounded. */
export const enemyFlying = (e: { kind: EnemyKind; fortressPart?: { role: string } }) =>
  e.fortressPart?.role === "turret" || ENEMIES[e.kind].flying;
/** Ground melee cannot reach rooftop weapons; existing non-fortress rules are preserved. */
export const groundMeleeTarget = (e: { untargetable?: boolean; fortressPart?: { role: string } }) =>
  !e.untargetable && e.fortressPart?.role !== "turret";

export const enemySize = (e: { kind: EnemyKind; fortressPart?: { role: string } }) =>
  e.fortressPart ? (e.fortressPart.role === "leg" ? .4 : .6) * (ENEMIES[e.kind].fortress?.partScale ?? 1) : ENEMIES[e.kind].size;

/** Siege-only walkers; never trained or included in defensive DPS. */
export const FLAG_BEARER = { hp: 1, damage: 0, speed: SOLDIER.speed * .88, size: .32, color: "#c5a46d" };
