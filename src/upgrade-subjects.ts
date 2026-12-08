/** How every upgrade is filed: in exactly one topic of one subject. The
 * Smithy below the Mine shows a topic's plain, permanent numbers (the
 * Armory's levels, the Smithy's rows); the Study beneath the Library shows
 * what Knowledge buys (the skills, and the paths of `knowledge-paths.ts`,
 * found by the topic's id and drawn as a tree); the Tiles tab sells the
 * copies of its palette items and links each to its topic. Pure data, so a
 * test can check nothing is left out or listed twice. */
import { ITEM_NAMES, type PaletteItem, type UpgradeId } from "./defend/catalog.ts";
import type { TrainingId } from "./progression.ts";
import type { SkillId } from "./skill-trees.ts";
import type { UiSprite } from "./ui/dom.ts";
import type { IconItem } from "./defend/structure-art.ts";

export type SubjectId = "all" | "realm" | "city" | "towers" | "units" | "spells" | "mine" | "library";
/** One-off buys that aren't palette items or levels. */
export type Extra = "bomb" | "speed3" | "keepQuarters";
export type Topic = {
  id: string;
  name: string;
  /** The palette item it is about: its icon, and the tile whose upgrades these are. */
  item?: PaletteItem;
  /** Its icon when it is about no palette item (a strike spell). */
  icon?: IconItem;
  /** Further palette items filed here. */
  items?: PaletteItem[];
  upgrades?: UpgradeId[];
  training?: TrainingId[];
  extras?: Extra[];
  skills?: SkillId[];
};
export type Subject = { id: SubjectId; name: string; sprite: UiSprite; blurb: string; topics: Topic[] };

const LEGACY_SUBJECTS: Subject[] = [
  {
    id: "realm", name: "Realm", sprite: "upgrades", blurb: "Every troop, every tower, every defense.",
    topics: [
      // The guilds and their newest branches have no upgrades of their own:
      // the shared troop upgrades are theirs.
      { id: "troops", name: "All troops", items: ["meleeGuild", "rangedGuild", "heroHall", "shadow", "assassinDen", "bloodHall", "veilHouse", "poisonDen", "spearHall", "phalanx", "javelinCamp", "lancerStable", "gunHall", "musketHall", "sniperLodge", "gunNest", "gatlingNest", "rocketBattery", "revolutionary"], upgrades: ["barracksCapacity", "barracksTraining", "soldierArms"], extras: ["speed3"], training: ["troopHp", "troopDamage", "drill", "deployRange"], skills: ["drillSergeant", "veterans", "bladework"] },
      { id: "towers", name: "All towers", training: ["towerDamage", "towerReload", "towerHp"], skills: ["fletchers", "ballistics"] },
    ],
  },
  {
    id: "city", name: "City", sprite: "defense", blurb: "Its tiles, walls, keep and people.",
    topics: [
      { id: "walls", name: "Walls & keep", item: "cityTile", items: ["wallBlock"], upgrades: ["wallStrength", "keepStrength"], training: ["wallHp", "keepHp"], skills: ["masonry", "bastions"] },
      { id: "cityGate", name: "City gate", item: "cityGate", upgrades: ["gateStrength", "gateHinges"] },
      { id: "wallBallista", name: "Wall ballista", item: "wallBallista", upgrades: ["ballistaDamage", "ballistaRate", "ballistaRange"] },
      { id: "spikes", name: "Wall spikes", item: "wallSpikes", upgrades: ["spikeDamage", "spikeRate"] },
      { id: "repairShop", name: "Repair shop", item: "repairShop", upgrades: ["civilianCount", "civilianHealth", "rebuildSpeed"], training: ["rebuild", "repairHp", "repairDamage"], skills: ["guilds"] },
      {
        id: "bait", name: "Monster bait", item: "monsterBait", upgrades: ["baitRestock", "baitBlast"],
      },
    ],
  },
  {
    id: "towers", name: "Towers", sprite: "attack", blurb: "What stands and shoots.",
    topics: [
      {
        id: "archerTower", name: "Archer tower", item: "archerTower", items: ["brazierTower", "hawkTower", "wispTower", "chronoTower"], upgrades: ["archerDamage", "archerRange", "archerRate"],
      },
      {
        id: "cannonTower", name: "Cannon tower", item: "cannonTower", items: ["batteryTower", "mortarTower", "minelayerTower", "nanoTower"], upgrades: ["cannonDamage", "cannonRate", "cannonSafe"],
      },
      {
        id: "watchTower", name: "Watch tower", item: "watchTower", upgrades: ["watchRadius"],
      },
      {
        id: "wizardTower", name: "Wizard tower", item: "wizardTower", items: ["pyreTower", "frostTower", "stormTower", "sigilTower"], upgrades: ["wizardFlame", "wizardIce"],
      },
      { id: "darkKeep", name: "Dark wizard keep", item: "darkKeep", upgrades: ["darkKeepCompact", "chainReach", "chainCount"] },
    ],
  },
  {
    id: "units", name: "Infantry", sprite: "health", blurb: "The buildings that train your people.",
    topics: [
      {
        id: "barracks", name: "Barracks", item: "barracks", items: ["chapterHouse", "berserkerLodge", "halberdYard"], upgrades: ["soldierReach"],
      },
      {
        id: "archerBarracks", name: "Archer barracks", item: "archerBarracks", items: ["rangerLodge", "skirmishCamp", "skyrangerLodge"], upgrades: ["archerSight", "archerHunt"],
      },
      {
        id: "mageGuild", name: "Mage Guild", item: "mageGuild", items: ["infernoHall", "cinderHall", "stormHall"], upgrades: ["mageFireball", "mageEmbers"],
      },
      { id: "valkyriePalace", name: "Valkyrie palace", item: "valkyriePalace", upgrades: ["palaceCompact", "valkyrieReach"] },
    ],
  },
  {
    id: "spells", name: "Spells", sprite: "knowledge", blurb: "Bombs, the War banner and strike spells used from the Skills palette in battle.",
    topics: [
      { id: "battle", name: "Bombs", icon: "bomb", upgrades: ["bombSafe"], training: ["bombDamage"], extras: ["bomb"], skills: ["gunpowder"] },
      { id: "warBanner", name: "War banner", icon: "banner", skills: ["warBanner", "bannerCooldown", "bannerDefense", "bannerReach", "bannerDamage", "bannerMarch", "bannerLife", "bannerRegen", "rallyAnywhere"] },
      { id: "necromancy", name: "Necromancy", icon: "necromancy", training: ["undeadHp", "undeadDamage", "graveTime"] },
      { id: "meteor", name: "Meteor strike", icon: "meteor", training: ["meteorDamage", "meteorRadius"] },
      { id: "frostNova", name: "Frost nova", icon: "frostNova", training: ["frostTime", "frostRadius"] },
      { id: "reinforcements", name: "Reinforcements", icon: "reinforcements", training: ["reinforceHp", "reinforceDamage", "reinforceTime"] },
    ],
  },
  {
    id: "mine", name: "Mine", sprite: "mine", blurb: "The crew, the shaft and the smithy.",
    topics: [{ id: "mine", name: "Mine", skills: ["coffee", "waterproofing", "mineCarts", "oreSense", "scholars", "tactician"] }],
  },
  {
    id: "library", name: "Library", sprite: "library", blurb: "Its shelves, its staff and its fires.",
    topics: [{ id: "library", name: "Library", skills: ["fireproofWood", "fireTraining", "nightWatch", "enchantedInk"] }],
  },
];

/** Every palette item a topic's Forge sells copies of. */
export const topicItems = (t: Topic): PaletteItem[] => [...(t.item ? [t.item] : []), ...(t.items ?? [])];

export const SUBJECTS: Subject[] = [
  { id: "realm", name: "Realm", sprite: "defense", blurb: "The city and its people.", topics: [
    { id: "keep", name: "Keep", icon: "keep", upgrades: ["keepStrength"], training: ["keepHp"], skills: ["bastions"], extras: ["speed3", "keepQuarters"] },
    { id: "mine", name: "Mine", item: "mine", skills: ["coffee", "waterproofing", "mineCarts", "oreSense", "scholars", "tactician"], training: ["minerEfficiency", "minerPower"] },
    { id: "library", name: "Library", item: "library", skills: ["fireproofWood", "fireTraining", "nightWatch", "enchantedInk"], training: ["librarianEfficiency", "librarianPower"] },
    ...LEGACY_SUBJECTS.find(s=>s.id==='city')!.topics.map(t=>t.id==='walls'?{...t, name:'City tiles & walls', upgrades:['wallStrength'] as UpgradeId[], training:['wallHp'] as TrainingId[], skills:['masonry'] as SkillId[]}:t),
  ] },
  ...LEGACY_SUBJECTS.filter(s=>s.id==='towers'||s.id==='units').map(s=>({...s,topics:s.topics.map(t=>({...t,upgrades:[],training:[],skills:[]}))})),
  LEGACY_SUBJECTS.find(s=>s.id==='spells')!,
];
// The basic guilds and every evolved building get a tile of their own.
const combat = SUBJECTS.filter(s=>s.id==='towers'||s.id==='units');
for (const s of combat) {
  const kinds = s.topics.flatMap(topicItems);
  if(s.id==='units') kinds.push(...LEGACY_SUBJECTS[0].topics[0].items!);
  s.topics = [...new Set(kinds)].map(item=>({id:item,name:ITEM_NAMES[item],item}));
}
