import { battleSoundEvents, resolvedArrows } from "./battle-sound-events.ts";
import { hasApprovedReviewCue, play, soundOn, type Cue } from "../sound.ts";
import { areaForWave } from "./areas.ts";
import { ENEMIES } from "./catalog.ts";
import { CellType } from "./citygen.ts";
import { wetAt } from "./boats.ts";
import { FORTRESS_GAIT } from "./fortress-motion-art.ts";
import { cellAt } from "./pathing.ts";
import { isBlobKind } from "./blobs.ts";
import { isBlightFlier } from "./blight-fliers.ts";
import type { Fireball } from "./mages.ts";
import type { Arrow, Civilian, DefendSim, Enemy, Soldier } from "./sim.ts";

/** Troops whose blows land up close, heard as a punch each stroke. */
const MELEE = new Set<Soldier["kind"]>(["sword", "brawler", "assassin", "spearman", "hoplite", "lancer", "hero", "undead", "reinforcement"]);
/** A blast at least this wide (in cells) is heard as the big explosion. */
const BIG_BLAST = 1.8;
const SPEAR = new Set<Soldier["kind"]>(["spearman", "hoplite", "lancer"]);
const BLADE = new Set<Soldier["kind"]>(["sword", "assassin", "hero"]);

const STONE_WALKERS = new Set<Enemy["kind"]>(["iceGolem", "slagGolem", "crystalSentinel"]);
/** Enemies that die in a clatter of plate. */
const ARMORED = new Set<Enemy["kind"]>(["darkKnight", "mirrorKnight", "aegis", "shieldBearer", "shieldLesser", "shieldGreater",
  "siegeBeetle", "bannerCaptain", "darkBlade", "lesserDarkBlade", "crystalSentinel", "slagGolem", "coralGuardian", "astralWarden"]);
const ICY = new Set<Enemy["kind"]>(["iceGolem", "iceCube"]);
/** Each gun's report, by the troop that fires it. */
const GUN: Partial<Record<Soldier["kind"], Cue>> = {
  gunner: "pistolShot", machineGunner: "gatlingBurst", gatlingGunner: "gatlingBurst", sniper: "sniperShot", railSniper: "sniperShot",
};
/** What every other shot sounds like when it leaves. */
const SHOT_CUE: Record<NonNullable<Arrow["shot"]>, Cue> = {
  stone: "slingRelease", bullet: "pistolShot", ball: "musketShot", rocket: "rocketLaunch", javelin: "javelinThrow", spear: "javelinThrow",
};

/** The battle as heard from the walls: each frame, what was loosed, cast,
 * burst or brought down since the last one becomes a cue, louder the more
 * of it there was. Presentation only: it reads the sim and changes nothing.
 * Every shot and effect is an object the sim pushes once, so a WeakSet of
 * those already heard tells the new ones apart; what landed or fell is
 * what was in last frame's lists and isn't now (or has run out of HP). */
export class BattleSound {
  private heard = new WeakSet<object>();
  private sim: DefendSim | null = null;
  private mapVersion = 0;
  private openGates = new Set<number>();
  private strides = new WeakMap<Soldier | Enemy, { x: number; y: number; time: number; distance: number; walk?: number }>();

  constructor(private readonly siege = false) {}
  /** Last frame's arrows, fireballs, troops and people. */
  private arrows: Arrow[] = [];
  private fireballs: Fireball[] = [];
  private soldiers: Soldier[] = [];
  private enemies: Enemy[] = [];
  private civilians: Civilian[] = [];
  /** Each building's standing last frame (1) or not. */
  private standing = new Uint8Array(0);
  /** Each melee troop's cooldown last frame: a jump up is a stroke. */
  private cooldowns = new WeakMap<Soldier, number>();

  hear(sim: DefendSim) {
    if (sim !== this.sim) {
      // A new run: what's already there is the opening, not news.
      this.sim = sim;
      this.heard = new WeakSet();
      this.mapVersion = sim.mapVersion;
      this.openGates = new Set(sim.gateOpen.keys());
      this.strides = new WeakMap();
      this.arrows = this.fireballs = this.soldiers = this.civilians = [];
      this.enemies = [];
      this.standing = Uint8Array.from(sim.map.buildings, (b) => (sim.hp[b.id] > 0 ? 1 : 0));
    }
    const count = <T extends object>(list: readonly T[], onNew?: (item: T) => void) => {
      let n = 0;
      for (const o of list) if (!this.heard.has(o)) {
        this.heard.add(o);
        n++;
        onNew?.(o);
      }
      return n;
    };
    const cue = (c: Cue, n: number, loud: number) => {
      if (n > 0) play(c, loud * Math.min(1.6, 0.75 + 0.25 * Math.log2(n)));
    };
    let flying = 0, bows = 0;
    const shots = new Map<Cue, number>();
    let kinds: Map<number, Soldier["kind"]> | null = null;
    count(sim.arrows, (a) => {
      if (!a.shot && (a.sky || a.bowJavelin || Math.hypot(a.tx - a.x, a.ty - a.y) > 3)) flying++;
      if (!a.shot || a.bowJavelin) return void bows++;
      let c = SHOT_CUE[a.shot];
      if (a.shot === "bullet" && a.origin?.attacker !== undefined) {
        kinds ??= new Map(sim.soldiers.map((s) => [s.id, s.kind]));
        const kind = kinds.get(a.origin.attacker);
        c = (kind && GUN[kind]) ?? c;
      }
      shots.set(c, (shots.get(c) ?? 0) + 1);
    });
    cue("arrow", bows, 0.5);
    for (const [c, n] of shots) cue(c, n, 0.5);
    cue("arrowFlight", flying, 0.35);
    const events = battleSoundEvents(sim);
    for (const [event, n] of events) cue(event, n, event === "plasmaCharge" || event === "plasmaDischarge" ? 0.85 : 0.55);
    events.clear();
    this.footsteps(sim, cue);
    this.enemyVoices(sim, cue);
    let opened = 0, closed = 0;
    for (const id of sim.gateOpen.keys()) if (!this.openGates.has(id)) {
      this.openGates.add(id);
      opened++;
    }
    for (const id of this.openGates) if (!sim.gateOpen.has(id)) {
      this.openGates.delete(id);
      if (sim.hp[id] > 0) closed++;
    }
    cue("gateOpen", opened, 0.55);
    cue("gateClose", closed, 0.55);
    cue("cannon", count(sim.shells), 0.55);
    cue("thunk", count(sim.nanoShells), 0.5);
    let rockets0 = 0;
    cue("cannon", count(sim.siegeShots, (s) => { if (s.kind === "rocket") rockets0++; }) - rockets0, 0.5);
    cue("rocketLaunch", rockets0, 0.4);
    cue("fireball", count(sim.fireballs), 0.55);
    cue("fireball", count(sim.flames), 0.35);
    cue("frost", count(sim.frosts), 0.5);
    cue("frost", count(sim.sigils), 0.3);
    cue("darkCast", count(sim.bolts), 0.55);
    cue("swish", count(sim.stabs), 0.5);
    cue("ballista", count(sim.ballistaBolts), 0.6);
    let booms = 0, dust = 0, steam = 0, rockets = 0, big = 0;
    for (const e of sim.effects) {
      if (this.heard.has(e)) continue;
      this.heard.add(e);
      if (e.kind === "boom") {
        booms++;
        big = Math.max(big, e.r);
      } else if (e.kind === "dust") dust++;
      else if (e.kind === "steam") steam++;
      else if (e.kind === "firework") rockets++;
    }
    cue(big >= BIG_BLAST ? "bigBlast" : "blast", booms, Math.min(0.9, 0.45 + big * 0.12));
    cue("meteorHit", count(sim.impacts), 0.9);
    let splashes = 0;
    for (const f of sim.floods) if (!this.heard.has(f)) {
      this.heard.add(f);
      if (!f.frozen && !f.decorative) splashes++;
    }
    cue("splash", splashes, 0.4);
    const sunk = count(sim.sinkings);
    const fell = this.falls(sim, cue);
    // Dust that wasn't a building falling: a giant's cleave, risen bones.
    cue("crumble", dust - fell, 0.6);
    cue("sinking", sunk, 0.7);
    cue("hiss", steam, 0.5);
    cue("firework", rockets, 0.5);
    this.landings(sim, cue);
    // Every change to the map that wasn't a fall is the city's people
    // setting a stone back.
    const changes = sim.mapVersion - this.mapVersion - dust - sunk;
    this.mapVersion = sim.mapVersion;
    if (changes > 0) cue("hammer", changes, 0.45);
  }

  /** The enemy: who died since last frame (heard by what they were), and
   * the standing noises of what is still on the field: spiders, fliers,
   * walking fortresses, boats and Blight cores. */
  private enemyVoices(sim: DefendSim, cue: (c: Cue, n: number, loud: number) => void) {
    if (!soundOn()) {
      this.enemies = sim.enemies;
      return;
    }
    let darklings = 0, blobs = 0, armored = 0, icy = 0, bosses = 0, cores = 0;
    for (const e of this.enemies) {
      if (e.hp > 0 || this.heard.has(e) || e.fortressPart || e.raidProxy) continue;
      this.heard.add(e);
      const def = ENEMIES[e.kind];
      if (def.boat) continue;
      if (e.kind === "blightCore") cores++;
      else if (def.boss) bosses++;
      else if (isBlobKind(e.kind) || e.kind === "blightSlime") blobs++;
      else if (ICY.has(e.kind)) icy++;
      else if (ARMORED.has(e.kind)) armored++;
      else darklings++;
    }
    cue("darklingDeath", darklings, 0.5);
    cue("blobDeath", blobs, 0.5);
    cue("armoredDeath", armored, 0.55);
    cue("iceEnemyDeath", icy, 0.55);
    cue("bossDeath", bosses, 1);
    cue("coreBurst", cores, 0.9);
    this.enemies = sim.enemies;
    let spiders = 0, fliers = 0, walkers = 0, boats = 0, alive = 0;
    for (const e of sim.enemies) {
      if (e.hp <= 0) continue;
      const def = ENEMIES[e.kind];
      if (e.kind === "blightSpider") spiders++;
      else if (e.kind === "blightCore") alive++;
      else if (isBlightFlier(e.kind)) fliers++;
      else if (def.boat) boats++;
      if (e.walker?.phase === "raised") walkers++;
    }
    cue("spiderSkitter", Math.min(1, spiders), 0.45);
    cue("flierBuzz", Math.min(1, fliers), 0.4);
    cue("fortressGrind", Math.min(1, walkers), 0.6);
    cue("boatCreak", Math.min(1, boats), 0.5);
    cue("corePulse", Math.min(1, alive), 0.5);
  }

  /** Count distance-driven footfalls once per frame, without sampling every unit when disabled. */
  private footsteps(sim: DefendSim, cue: (c: Cue, n: number, loud: number) => void) {
    if (!soundOn()) return;
    const area = areaForWave(sim.wave);
    // Loose ground underfoot: the desert's sand, or the cold lands' snow.
    const ground: Cue | null = area.id === "desert" ? "sandScuff" : area.climate === "cold" ? "snowStep" : null;
    const desert = !!ground && hasApprovedReviewCue(ground);
    const heavy = hasApprovedReviewCue("heavyFootfall");
    if (!desert && !heavy) return;
    let scuffs = 0, stomps = 0;
    const sandy = (u: Soldier | Enemy) => desert && sim.map.type[cellAt(u.x, u.y)] === CellType.OUT && !wetAt(sim, u.x, u.y);
    const step = (u: Soldier | Enemy, stride: number, walk?: number) => {
      let before = this.strides.get(u);
      if (!before) {
        before = { x: u.x, y: u.y, time: sim.time, distance: 0, walk };
        this.strides.set(u, before);
        return false;
      }
      const distance = walk === undefined || before.walk === undefined
        ? Math.hypot(u.x - before.x, u.y - before.y) : walk - before.walk;
      const continuous = sim.time >= before.time && sim.time - before.time < .3 && distance >= 0 && distance < 2;
      before.x = u.x; before.y = u.y; before.time = sim.time; before.walk = walk;
      before.distance = continuous ? before.distance + distance : 0;
      if (before.distance < stride) return false;
      before.distance %= stride;
      return true;
    };
    for (const e of sim.enemies) {
      if (e.hp <= 0 || e.raidProxy || e.burrow || e.fortressPart || ENEMIES[e.kind].flying || ENEMIES[e.kind].boat) continue;
      if (heavy && e.walker?.phase === "raised") {
        if (step(e, FORTRESS_GAIT.stride * (ENEMIES[e.kind].fortress?.partScale ?? 1) / 2, e.walker.walk)) stomps++;
      } else if (heavy && STONE_WALKERS.has(e.kind)) {
        if (step(e, .55)) stomps++;
      } else if (!e.walker && sandy(e) && step(e, .48)) scuffs++;
    }
    if (desert) for (const s of sim.soldiers) {
      if (s.hp > 0 && s.kind !== "valkyrie" && sandy(s) && step(s, .48)) scuffs++;
    }
    if (ground) cue(ground, scuffs, 0.33);
    cue("heavyFootfall", stomps, 0.65);
  }

  /** The buildings that fell since last frame, heard by what they were
   * made of; returns how many (sinkings aside, which are heard as water). */
  private falls(sim: DefendSim, cue: (c: Cue, n: number, loud: number) => void) {
    const sunk = new Set<number>();
    for (const s of sim.sinkings) sunk.add(s.building);
    let houses = 0, stones = 0, keep = 0;
    for (const b of sim.map.buildings) {
      const up = sim.hp[b.id] > 0 ? 1 : 0;
      if (this.standing[b.id] && !up && !sunk.has(b.id)) {
        if (b.kind === "keep") keep++;
        else if (b.kind === "house") houses++;
        else stones++;
      }
      this.standing[b.id] = up;
    }
    if (!this.siege) cue("keepFall", keep, 1);
    cue("houseFall", houses, 0.6);
    cue("stoneFall", stones, 0.6);
    return houses + stones + keep;
  }

  /** What struck home or fell since last frame: arrows and fireballs gone
   * from their lists, melee strokes (a troop's cooldown jumping back up),
   * and the city's troops and people who died. */
  private landings(sim: DefendSim, cue: (c: Cue, n: number, loud: number) => void) {
    const gone = <T extends object>(before: T[], now: T[], hits: (o: T) => boolean) => {
      if (!before.length) return 0;
      const still = new Set(now);
      let n = 0;
      for (const o of before) if (!still.has(o) && hits(o)) n++;
      return n;
    };
    cue("arrowHit", gone(this.arrows, sim.arrows, (a) => a.shot !== "rocket" && !a.pierce && !a.sky && !resolvedArrows.has(a)), 0.55);
    cue("fireballHit", gone(this.fireballs, sim.fireballs, () => true), 0.5);
    this.arrows = sim.arrows;
    this.fireballs = sim.fireballs;
    let punches = 0, swords = 0, spears = 0;
    for (const s of sim.soldiers) {
      if (!MELEE.has(s.kind)) continue;
      const was = this.cooldowns.get(s);
      if (was !== undefined && s.cd > was + 0.05) {
        if (SPEAR.has(s.kind)) spears++;
        else if (BLADE.has(s.kind)) swords++;
        else punches++;
      }
      this.cooldowns.set(s, s.cd);
    }
    cue("punch", punches, 0.5);
    cue("swordHit", swords, 0.5);
    cue("spearHit", spears, 0.5);
    let dead = 0;
    for (const s of this.soldiers) if (s.hp <= 0 && !s.called?.left && !this.heard.has(s)) {
      this.heard.add(s);
      dead++;
    }
    for (const c of this.civilians) if (c.hp <= 0 && !this.heard.has(c)) {
      this.heard.add(c);
      dead++;
    }
    cue("bodyFall", dead, 0.6);
    this.soldiers = sim.soldiers;
    this.civilians = sim.civilians;
  }
}
