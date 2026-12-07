/** Battle snapshots: a running Defend battle, saved every few seconds so a
 * reload (Android dropping the canvas, the app killed in the background)
 * can offer to carry on from where it was.
 *
 * The whole `DefendSim` is flattened by `snapshot-codec.ts`; the classes it
 * may hold are listed in `SNAPSHOT_CLASSES` (an unlisted one fails the
 * snapshot, and `tests/defend-snapshot.test.ts` plays battles through
 * every kind of unit to catch one). The page's own state for the battle
 * rides along in `BattlePage`. Snapshots live in IndexedDB, apart from the
 * save in localStorage, one at a time, and are taken whole in one go between
 * frames; the browser's structured clone into IndexedDB happens off the
 * page's own work as far as it can. */

import { decodeGraph, encodeGraph, type ClassTable, type EncodedGraph } from "./snapshot-codec.ts";
import { SIDE_TABLES } from "./side-tables.ts";
import { DefendSim } from "./sim.ts";
import { BattleStats } from "./battle-stats.ts";
import { IceMotion } from "./ice-motion.ts";
import { Towers } from "./towers.ts";
import { Barracks } from "./troops.ts";
import { Wizards } from "./wizard.ts";
import { SigilTowers } from "./sigils.ts";
import { DarkKeeps } from "./dark-wizards.ts";
import { Builders } from "./civilians.ts";
import { DefenderIndex } from "./defender-index.ts";
import { EnemyCrowd } from "./enemy-crowd.ts";
import { BlightTrail } from "./blight-trail.ts";
import { Atmosphere } from "./atmosphere.ts";
import { WarBanner } from "./war-banner.ts";

/** Every class a battle's state may hold, by a name that survives
 * minifying. Add a class here when the sim starts keeping one. */
export const SNAPSHOT_CLASSES: ClassTable = {
  DefendSim, BattleStats, IceMotion, Towers, Barracks, Wizards, SigilTowers, DarkKeeps,
  Builders, DefenderIndex, EnemyCrowd, BlightTrail, Atmosphere, WarBanner,
};

/** Bumped whenever a snapshot from an older build could no longer be read
 * safely; older ones are dropped. The build's own stamp also guards it. */
const FORMAT = 1;

/** What the page needs, beside the sim, to carry on a battle. */
export type BattlePage = {
  weatherArea: string;
  weather: unknown;
  night: number;
  newRecord: number;
  /** Kills by building, for the side panel. */
  kills: [number, number][];
  /** Essence already paid out of `sim.essence`. */
  essencePaid: number;
};

export type BattleSnapshot = {
  format: number;
  build: string;
  /** Wall-clock time it was taken. */
  at: number;
  wave: number;
  page: BattlePage;
  sim: EncodedGraph;
};

/** The sim's fields that are rebuilt rather than saved: the page's tally
 * callback and the enemies' per-cell index, rebuilt by `revive`. */
const TRANSIENT = ["tally", "grid", "gridUsed"];

export function takeSnapshot(sim: DefendSim, page: BattlePage, build: string, at: number): BattleSnapshot {
  return { format: FORMAT, build, at, wave: sim.wave, page, sim: encodeGraph(sim, SNAPSHOT_CLASSES, new Map<object, readonly string[]>([[sim, TRANSIENT], [sim.crowd, EnemyCrowd.TRANSIENT]]), SIDE_TABLES) };
}

/** The battle a snapshot holds, ready to step, or null if it can't be read. */
export function resumeSnapshot(snap: BattleSnapshot, build: string): DefendSim | null {
  if (snap.format !== FORMAT || snap.build !== build) return null;
  try {
    const sim = decodeGraph<DefendSim>(snap.sim, SNAPSHOT_CLASSES, SIDE_TABLES);
    if (!(sim instanceof DefendSim)) return null;
    sim.revive();
    return sim;
  } catch (err) {
    console.warn("Battle snapshot unreadable", err);
    return null;
  }
}

// ---- Storage: one snapshot in IndexedDB. ----

const DB = "towerdefense.v1.battle";
const STORE = "snapshot";
const KEY = "defend";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let db: Promise<IDBDatabase> | null = null;
function database() {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("no IndexedDB"));
  return (db ??= open().catch((err) => { db = null; throw err; }));
}

function request<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return database().then((d) => new Promise<T>((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const req = act(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error ?? req.error);
  }));
}

/** Keeps `snap` as the battle to resume. Resolves once it is written. */
export function storeSnapshot(snap: BattleSnapshot): Promise<void> {
  return request("readwrite", (s) => s.put(snap, KEY)).then(() => {}, (err) => console.warn("Battle snapshot not saved", err));
}

/** The battle left unfinished, if any. */
export function loadSnapshot(): Promise<BattleSnapshot | null> {
  return request("readonly", (s) => s.get(KEY) as IDBRequest<BattleSnapshot | undefined>).then((v) => v ?? null, () => null);
}

/** Forgets the snapshot: the battle ended, or the player let it go. */
export function clearSnapshot(): Promise<void> {
  return request("readwrite", (s) => s.delete(KEY)).then(() => {}, () => {});
}
