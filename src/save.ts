import { refundRetired } from "./retired-upgrades.ts";
import { decodeEquipment, type Equipment } from "./equipment.ts";
import { decodeProfile, type PlayerProfile } from "./profile/model.ts";
import { decodeSiege, type SiegeSave } from "./campaign/siege-progress.ts";
import { decodeCampaigns, emptyCampaigns, type CampaignSave } from "./campaign/sim.ts";
/** The one save, kept in localStorage under its own key (another game served
 * from the same site never shares it). Loading is defensive: `defaults()`
 * defines every field, and `decode()` keeps only what is well formed. */
import { decodeDefendSave, defaultDefendSave, placeStartingGate, type DefendSave } from "./defend/progress.ts";
import { RETIRED_REPAIR_KNOWLEDGE } from "./repair-upgrades.ts";
import { STARTING_METAL, TRAINING, TRAINING_IDS, type TrainingId } from "./progression.ts";
import { SKILLS, SKILL_IDS, type SkillId } from "./skill-trees.ts";
import { decodePaths, decodePathResearch, decodeSpellPaths, isSpell, PATHS, type PathId, type PathResearch, type PathChoices, type SpellId } from "./knowledge-paths.ts";
import type { TrainingJob } from "./training-jobs.ts";
import { decodeSettings, defaultSettings, type Settings } from "./settings.ts";
import { METALS, decodeMineSave, type MineSave, type Metals } from "./mine/sim.ts";
import { decodeLibrarySave, type LibrarySave } from "./library/sim.ts";
import { decodeResearchJob, type ResearchJob } from "./research-jobs.ts";
import { decodeForgeJob, type ForgeJob } from "./forge-jobs.ts";
import { decodeTutorial, type LessonId } from "./ui/tutorial.ts";
import { MAX_BANK_MS, type IdleBank, type ShopSave } from "./idle-bank.ts";

import { decodeFound, migrateCards, migrateGunLine, migrateResearch, migrateTopicPaths, migrateTrees, refundRetiredAssassins } from "./specializations.ts";

/** What the retired Outlying districts skill cost, refunded on load. */
const OUTSKIRTS_KNOWLEDGE = 8;

export const SAVE_KEY = "towerdefense.v1";
/** 2: the mine's metal wallet. 3: research unlocks and persistent individual
 * cards. 4: no cards; each placed building keeps its own path in the layout.
 * 5: each building is upgraded on its own, its path's rank kept with it;
 * the Study researches only the spells. 6: the Ranged Guild's musket hall
 * and sniper lodge moved behind the Gunner hall (`migrateGunLine`). 7: every
 * line one shape, its ultimate merged from three buildings (`migrateTrees`).
 * 8: Realm economy buildings, individual Smithy equipment and shared combat refunds.
 * 9: the keep's City watch is raised by its own first rank, so a branch
 * bought before keeps its upgrades one rank up. 10: population replaces
 * upgrade points (capacity is read from the best wave, so nothing earned is
 * lost; a city over its room stays standing), and a city with no gate in
 * the keep's settlement gets one set in its wall (`placeStartingGate`). */
export const SAVE_VERSION = 10;

export type Save = {
  version: number;
  /** Blight Essence ("Essence"): a resource of the Dark Ones, shown on the
   * currency sign. Nothing earns or spends it yet. */
  essence: number;
  /** The mine's metal: copper, silver and gold points its smithy has made
   * (every `BARS_PER_POINT` bars of a metal), spent in the Smithy
   * below the Mine and the Tiles shop. A new game starts with `STARTING_METAL`. */
  smithy: Metals;
  /** Earned in the Library (shelves × professors an hour, idle too);
   * spent on Study projects. Keeps its fractions.
   * Saves from before it was renamed call it `valor`. */
  knowledge: number;
  skills: Record<SkillId, number>;
  /** Legacy paths, accepted during migration and cleared before new saves. */
  paths: PathChoices;
  /** The strike spells' researched paths (buildings keep their own ranks). */
  pathResearch: PathResearch;
  /** The path each strike spell casts with (absent: cast plain). */
  spellPaths: Partial<Record<SpellId, PathId>>;
  /** The Smithy's upgrades: ranks completed per row, the ranks in work, and
   * when their work was last settled (ms). */
  equipment?: Equipment[];
  training: Record<TrainingId, number>;
  trainingJobs: TrainingJob[];
  trainingClock: number;
  /** One lab project and its most recent wall-clock settlement. */
  researchJob: ResearchJob | null;
  researchClock: number;
  forgeJob: ForgeJob | null;
  forgeClock: number;
  defend: DefendSave;
  /** Optional so existing saves retain their original shape. */
  campaigns: CampaignSave;
  siege?: SiegeSave;
  profile?: PlayerProfile;
  /** The mine as last saved (null until it first runs). */
  mine: MineSave | null;
  /** The library's shelves, books, ladders and librarians (null until it first shows). */
  library: LibrarySave | null;
  /** Foreground scenery time only; never includes time away. */
  dayClock?: number;
  /** The first-time tutorial's lessons this player has read (`ui/tutorial.ts`). */
  tutorial: LessonId[];
  /** Idle time (ms) the Mine and the Library earned while not in the realm,
   * paid out once each stands in the city again (`idle-bank.ts`). */
  idleBank: IdleBank;
  /** The shop: when the next ad is ready (wall-clock ms), and whether the
   * game was bought, which grants the ad's idle time without the ad. */
  shop: ShopSave;
  /** The latest game time (ms) the game has seen (`trusted-time.ts`): its
   * clock starts here and never runs back behind it. 0: none yet. */
  clockSeen: number;
  settings: Settings;
};

export function defaults(): Save {
  const save: Save = {
    version: SAVE_VERSION,
    essence: 0,
    smithy: { ...STARTING_METAL },
    knowledge: 0,
    skills: Object.fromEntries(SKILL_IDS.map((id) => [id, 0])) as Record<SkillId, number>,
    paths: {},
    pathResearch: {},
    spellPaths: {},
    training: Object.fromEntries(TRAINING_IDS.map((id) => [id, 0])) as Record<TrainingId, number>,
    trainingJobs: [],
    trainingClock: 0,
    researchJob: null,
    researchClock: 0,
    forgeJob: null,
    forgeClock: 0,
    defend: defaultDefendSave(),
    campaigns: emptyCampaigns(),
    mine: null,
    library: null,
    tutorial: [],
    idleBank: { mine: 0, library: 0 },
    shop: { adReadyAt: 0, owned: false },
    clockSeen: 0,
    settings: defaultSettings(),
  };
  return save;
}

const num = (v: unknown, fallback: number, min = 0, max = 1e15) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const int = (v: unknown, fallback: number, min = 0, max = 1e9) =>
  Number.isInteger(v) ? Math.min(max, Math.max(min, v as number)) : fallback;

/** A save from its stored JSON: every well-formed field kept, the rest
 * defaulted. A newer or unreadable save starts afresh. */
export function decode(raw: string | null): Save {
  const d = defaults();
  let s: any;
  try {
    s = raw ? JSON.parse(raw) : null;
  } catch {
    return d;
  }
  if (!s || typeof s !== "object" || !Number.isInteger(s.version) || s.version > SAVE_VERSION) return d;
  for (const k of METALS) d.smithy[k] = int(s.smithy?.[k], 0);
  if (s.version < 2) {
    // A point was a hundred bars, and copper and silver were battle coins
    // (once `ironBar` and `steelBar`): both become the mine's metal.
    for (const k of METALS) d.smithy[k] *= 10;
    d.smithy.copper += int(s.copper ?? s.ironBar, 0);
    d.smithy.silver += int(s.silver ?? s.steelBar, 0);
  }
  d.knowledge = num(s.knowledge ?? s.valor, 0);
  if (typeof s.dayClock === "number" && Number.isFinite(s.dayClock) && s.dayClock >= 0) d.dayClock = s.dayClock % 300000;
  for (const id of SKILL_IDS) d.skills[id] = int(s.skills?.[id], 0, 0, SKILLS[id].max);
  // Outlying districts was a skill before city tiles could stand anywhere:
  // its Knowledge comes back, whether learned or still being researched.
  if (int(s.skills?.outskirts, 0, 0, 1)) d.knowledge += OUTSKIRTS_KNOWLEDGE;
  if (s.researchJob?.kind === "skill" && s.researchJob.id === "outskirts") d.knowledge += int(s.researchJob.paid, 0, 0, OUTSKIRTS_KNOWLEDGE);
  d.paths = decodePaths(s.paths);
  d.pathResearch = decodePathResearch(s.pathResearch);
  d.spellPaths = decodeSpellPaths(s.spellPaths);
  for (const t of TRAINING) d.training[t.id] = int(s.training?.[t.id], 0, 0, t.max);
  d.trainingJobs = decodeJobs(s.trainingJobs, d.training);
  d.trainingClock = num(s.trainingClock, 0);
  d.defend = decodeDefendSave(s.defend);
  const equipment=decodeEquipment(s.equipment,d.defend,s.defend?.layout);if(equipment.length)d.equipment=equipment;
  // Advanced carpentry was a Repair shop skill before masons mended every
  // building and tower from the start: its Knowledge comes back.
  if (s.defend?.repairRanks?.advancedCarpentry === 1) d.knowledge += RETIRED_REPAIR_KNOWLEDGE;
  const profile = decodeProfile(s.profile);
  if (profile) d.profile = profile;
  if (s.campaigns !== undefined) d.campaigns = decodeCampaigns(s.campaigns);
  const siege = decodeSiege(s.siege);
  if (siege) d.siege = siege;
  const found = decodeFound(s.defend?.upgradesFound);
  if (found) d.defend.upgradesFound = found;
  // Migrate existing paths, ranks and paid Knowledge exactly once. Crowned
  // copies were already counted among the evolved kinds owned.
  const legacy = s.pathResearch === undefined;
  if (legacy) for (const c of Object.values(d.paths)) d.pathResearch[c.path] = {
    rank: c.rank, spent: c.spent, ...(c.crowned !== undefined ? { crowned: true } : {}) };
  // Buildings standing in the city keep the path they wore (version 2: their
  // topic's; version 3: their card's). Copies in the palette are plain.
  if (legacy) migrateTopicPaths(d.paths, d);
  else if (s.version < 4) migrateCards(s.defend?.cards, d);
  d.paths = {};
  d.essence = int(s.essence, 0);
  d.mine = decodeMineSave(s.mine);
  d.library = decodeLibrarySave(s.library);
  d.settings = decodeSettings(s.settings);
  // Buildings are no longer researched in the Study: a project on one is
  // refunded, and each building keeps the rank of the path it wore.
  const job = s.researchJob, path = PATHS.find((p) => p.id === job?.id);
  if ((job?.kind === "path" || job?.kind === "evolution") && path && !isSpell(path.topic) && Number.isSafeInteger(job.paid) && job.paid > 0) d.knowledge += job.paid;
  migrateResearch(d);
  refundRetiredAssassins(s, d);
  if (s.version < 6) migrateGunLine(d);
  if (s.version < 7) migrateTrees(s, d);
  if (s.version < 9 && d.defend.keepRanks?.watch) d.defend.keepRanks.watch += 1;
  // Upgrade points (one a best wave, never spent) became population, which
  // the best wave itself measures; a defense now needs a gate.
  if (s.version < 10) placeStartingGate(d.defend);
  d.researchJob = decodeResearchJob(s.researchJob, d);
  d.researchClock = num(s.researchClock, 0);
  d.forgeJob = decodeForgeJob(s.forgeJob, d);
  d.forgeClock = num(s.forgeClock, 0);
  refundRetired(d);
  d.tutorial = Array.isArray(s.tutorial) ? decodeTutorial(s.tutorial) : pastLessons(d);
  d.idleBank = { mine: num(s.idleBank?.mine, 0, 0, MAX_BANK_MS), library: num(s.idleBank?.library, 0, 0, MAX_BANK_MS) };
  d.shop = { adReadyAt: num(s.shop?.adReadyAt, 0), owned: s.shop?.owned === true };
  d.clockSeen = num(s.clockSeen, 0, 0);
  return d;
}

/** For a save from before the tutorial: the lessons a player who has
 * already fought, or already placed the Mine or the Library, has outgrown. */
function pastLessons(d: Save): LessonId[] {
  const out: LessonId[] = [];
  if (d.defend.bestWave > 0 || d.defend.furthestWave > 0) out.push("build", "battle");
  const placed = (kind: string) => d.defend.layout.structures.some((s) => s.kind === kind);
  if (placed("mine")) out.push("minePlaced", "mineTab");
  if (placed("library")) out.push("libraryPlaced", "libraryTab");
  return out;
}

/** Ranks in work on known rows, one per row, short of the row's most ranks,
 * each smith on one only. A rank in training from before the Smithy (timed
 * by the clock, with no smiths) is counted done. */
function decodeJobs(list: unknown, training: Record<TrainingId, number>): TrainingJob[] {
  if (!Array.isArray(list)) return [];
  const out: TrainingJob[] = [];
  for (const j of list) {
    const row = TRAINING.find((t) => t.id === j?.id);
    if (!row || out.some((o) => o.id === row.id) || training[row.id] >= row.max) continue;
    if (j.left === undefined && Number.isFinite(j.completesAt)) {
      training[row.id]++;
      continue;
    }
    if (!Number.isFinite(j.left) || j.left <= 0 || !Array.isArray(j.smiths)) continue;
    const smiths = j.smiths.filter((n: unknown) => typeof n === "string" && n.length > 0 && n.length <= 32 && !out.some((o) => o.smiths.includes(n)));
    out.push({ id: row.id, left: j.left, smiths: [...new Set<string>(smiths)],
      ...(Number.isSafeInteger(j.paid) && j.paid >= 0 ? { paid: j.paid } : {}) });
  }
  return out;
}

export function load(): Save {
  try {
    return decode(localStorage.getItem(SAVE_KEY));
  } catch {
    return defaults();
  }
}

/** Writes the save; false when storage is unavailable. */
export function persist(save: Save): boolean {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}
