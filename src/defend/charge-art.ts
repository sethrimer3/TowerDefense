/** Wizard towers' charging circles, as pixel art on the `ART` lattice: while
 * a wizard tower (and every tower that grows from it) rests between spells,
 * a magic circle assembles itself over its roof, stage by stage, in the
 * colours and geometry of the spell it is readying (`magic-circle/charge.ts`
 * holds the formations and every tuning value).
 *
 * Everything is read from the sim: how far each tower's rest has run
 * (`Wizards.charge`, `SigilTowers.charged`), what it will cast next (the
 * plain and Storm towers switch formation with their next spell), and when
 * it last cast, which plays the discharge: a white flash, the formation
 * flung outward and crumbling into sparks. It all runs on the sim's clock,
 * so battle speed and pause carry over, and it is drawn into the combat
 * layer, cached per sim step. Reduce Motion holds the formation still: it
 * still assembles and discharges, without turning, particles or growth.
 *
 * Nothing here touches the battle: the sim keeps the bookkeeping, the art
 * only reads it, so replays stay exact. */
import { ART } from "./art-scale.ts";
import { angled, liftPx } from "./angle-view.ts";
import { isWizardTower } from "./catalog.ts";
import type { Building } from "./citygen.ts";
import type { DefendSim } from "./sim.ts";
import type { CarriedLight } from "./lighting.ts";
import type { ReliefLight } from "./ground-relief.ts";
import { unit } from "../magic-circle/formation.ts";
import {
  CHARGE, drawn, formation, fract, ringPixels, rush, smooth, turnOf, wrap,
  type Element, type Formation,
} from "../magic-circle/charge.ts";

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

/** One tower's circle this step: what it is building and how far (absent
 * while a flame pours from it), and the discharge of its last cast. */
export type TowerCharge = {
  b: Building;
  element?: Element;
  p: number;
  disc?: { element: Element; age: number };
};

/** Where tower `b` stands, or null when it draws nothing. */
export function towerCharge(sim: DefendSim, b: Building): TowerCharge | null {
  if (!isWizardTower(b.kind) || !sim.intact(b)) return null;
  const D = CHARGE.discharge.seconds;
  if (b.kind === "sigilTower") {
    const at = sim.sigilTowers.castAt.get(b.id), age = at === undefined ? Infinity : sim.time - at;
    return { b, element: "sigil", p: sim.sigilTowers.charged(b.id), ...(age >= 0 && age < D ? { disc: { element: "sigil" as const, age } } : {}) };
  }
  const ch = sim.wizards.charge(sim, b), age = ch.cast ? sim.time - ch.cast.at : Infinity;
  return { b, ...(ch.pouring ? {} : { element: ch.spell }), p: ch.p, ...(ch.cast && age >= 0 && age < D ? { disc: { element: ch.cast.spell, age } } : {}) };
}

/** Pixels onto the lattice, gathered into one path a colour. */
class Brush {
  private c!: Ctx;
  private s = 1; private ox = 0; private oy = 0; private u = 1;
  /** The circle's middle, in art pixels. */
  cx = 0; cy = 0;
  /** Share of pixels left out (a crumbling discharge), and its salt. */
  crumble = 0; salt = 0;
  begin(c: Ctx, px: number) {
    const m = c.getTransform();
    this.c = c; this.s = m.a; this.ox = m.e; this.oy = m.f; this.u = (px / ART) * m.a;
    c.beginPath();
  }
  /** The art-pixel box on screen: [x0, y0, x1, y1]. */
  view(): [number, number, number, number] {
    const { width, height } = this.c.canvas;
    return [-this.ox / this.u, -this.oy / this.u, (width - this.ox) / this.u, (height - this.oy) / this.u];
  }
  dot(x: number, y: number) {
    if (this.crumble > 0 && unit(this.salt, (x + 64) * 131 + y) < this.crumble) return;
    const ax = this.cx + x, ay = this.cy + y, { u, ox, oy, s } = this;
    const x0 = Math.round(ax * u + ox), y0 = Math.round(ay * u + oy);
    const x1 = Math.max(x0 + 1, Math.round((ax + 1) * u + ox)), y1 = Math.max(y0 + 1, Math.round((ay + 1) * u + oy));
    this.c.rect((x0 - ox) / s, (y0 - oy) / s, (x1 - x0) / s, (y1 - y0) / s);
  }
  /** A straight line of pixels, `upto` of the way from its start. */
  line(x0: number, y0: number, x1: number, y1: number, upto = 1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)), m = Math.floor(n * upto + 1e-6);
    for (let i = 0; i <= m; i++) this.dot(n ? Math.round(x0 + ((x1 - x0) * i) / n) : x0, n ? Math.round(y0 + ((y1 - y0) * i) / n) : y0);
  }
  paint(color: string, alpha: number) {
    const c = this.c;
    if (alpha > 0.01) { c.globalAlpha = Math.min(1, alpha); c.fillStyle = color; c.fill(); }
    c.beginPath();
  }
}

const brush = new Brush();
/** A satellite circle, five pixels across, in drawing order from the top. */
const SATELLITE = [0, -2, 1, -2, 2, -1, 2, 0, 2, 1, 1, 2, 0, 2, -1, 2, -2, 1, -2, 0, -2, -1, -1, -2];
/** Each vertex's position this frame (reused). */
let vx = new Float32Array(64), vy = new Float32Array(64);

export type ChargeOptions = { reduceMotion: boolean; ultra: boolean };

/** Every wizard tower's charging circle and discharge, on the sim's clock. */
export function drawCharges(c: Ctx, px: number, sim: DefendSim, opts: ChargeOptions) {
  let started = false, view: [number, number, number, number] = [0, 0, 0, 0];
  const sq = angled() ? CHARGE.angleSquash : 1;
  for (const b of sim.map.buildings) {
    const ch = towerCharge(sim, b);
    if (!ch || (!ch.disc && (!ch.element || ch.p <= 0))) continue;
    if (!started) {
      started = true;
      c.save();
      brush.begin(c, px);
      view = brush.view();
    }
    const R = Math.max(6, Math.round(Math.min(b.rect.w, b.rect.h) * ART * CHARGE.radius));
    const lift = (liftPx(b, px) / px) * ART + (sq < 1 ? CHARGE.angleHover : 0);
    brush.cx = Math.round((b.rect.x + b.rect.w / 2) * ART);
    brush.cy = Math.round((b.rect.y + b.rect.h / 2) * ART - lift);
    const reach = R * 2.2 + 4;
    if (brush.cx + reach < view[0] || brush.cx - reach > view[2] || brush.cy + reach < view[1] || brush.cy - reach > view[3]) continue;
    const time = opts.reduceMotion ? 0 : sim.time;
    const D = CHARGE.discharge.seconds;
    if (ch.disc) {
      const k = ch.disc.age / D, f = formation(ch.disc.element, R, sq);
      const flash = ch.disc.age < CHARGE.discharge.flash;
      brush.crumble = flash ? 0 : Math.min(1, k * 1.15);
      brush.salt = b.id * 977 + Math.floor(ch.disc.age * 30);
      draw(f, 1, time, { alpha: Math.pow(1 - k, 1.3), scale: opts.reduceMotion ? 1 : 1 + CHARGE.discharge.grow * smooth(0, 1, k), flash, hold: true, rm: opts.reduceMotion, ultra: opts.ultra, seed: b.id });
      brush.crumble = 0;
      if (!opts.reduceMotion) bits(f, k, b.id);
    }
    if (ch.element && ch.p > 0) {
      const fadeIn = ch.disc ? smooth(0.2, 1, ch.disc.age / D) : 1, hold = ch.p >= 1;
      draw(formation(ch.element, R, sq), ch.p, time, { alpha: fadeIn * (hold ? CHARGE.hold.alpha : 1), scale: 1, flash: false, hold, rm: opts.reduceMotion, ultra: opts.ultra, seed: b.id });
    }
  }
  if (started) c.restore();
}

type Look = { alpha: number; scale: number; flash: boolean; hold: boolean; rm: boolean; ultra: boolean; seed: number };

/** One formation at charge `p`. */
function draw(f: Formation, p: number, time: number, look: Look) {
  const { tones } = f.style, sq = f.squash, A = CHARGE.alpha * look.alpha;
  const tone = (t: number) => tones[look.flash ? 4 : t];
  // Where every vertex stands this frame.
  if (vx.length < f.verts.length) { vx = new Float32Array(f.verts.length * 2); vy = new Float32Array(f.verts.length * 2); }
  const draw_in = 1 - CHARGE.converge * rush(p);
  for (let i = 0; i < f.verts.length; i++) {
    const v = f.verts[i], a = v.a + turnOf(v.spin, f.style, time, p), r = v.r * look.scale * (v.converge ? draw_in : 1);
    vx[i] = Math.cos(a) * r; vy[i] = Math.sin(a) * r * sq;
  }

  // Rings: traced from their start, dashed ones turning.
  for (const ring of f.rings) {
    const k = drawn(ring.t0, ring.t1, p);
    if (k <= 0) continue;
    const r = Math.round(ring.r * look.scale), pix = ringPixels(r, sq), rot = turnOf(ring.spin, f.style, time, p);
    const start = ring.start + rot, span = k * TAU;
    for (let pass = ring.faint ? 1 : 0; pass < 3; pass++) {
      for (let i = 0; i < pix.a.length; i++) {
        const a = pix.a[i], rel = ring.dir > 0 ? wrap(a - start) : wrap(start - a);
        if (rel > span) continue;
        if (ring.dash && Math.floor((wrap(a - rot) * r) / ring.dash) & 1) continue;
        const head = k < 1 && rel > span - 0.45;
        if (pass === 0) brush.dot(pix.x[i], pix.y[i] + 1);
        else if ((pass === 2) === head) brush.dot(pix.x[i], pix.y[i]);
      }
      if (pass === 0) brush.paint(CHARGE.shadow.color, CHARGE.shadow.alpha * look.alpha);
      else if (pass === 1) brush.paint(tone(ring.tone), A * (ring.faint ? CHARGE.faint : 1));
      else brush.paint(tone(4), A);
    }
  }

  // Lines: polygons, spokes and the ties between rings, each stroked from
  // one end with a bright pen-point at its head.
  const zapSlice = Math.floor(time * CHARGE.zap.rate);
  for (let pass = 0; pass < 5; pass++) {
    let any = false;
    for (let e = 0; e < f.edges.length; e++) {
      const ed = f.edges[e];
      if (ed.tone !== pass) continue;
      const k = drawn(ed.t0, ed.t1, p);
      if (k <= 0) continue;
      any = true;
      const x0 = vx[ed.i], y0 = vy[ed.i], x1 = x0 + (vx[ed.j] - x0) * k, y1 = y0 + (vy[ed.j] - y0) * k;
      if (ed.zap) zap(x0, y0, x1, y1, unit(look.seed * 31 + e, zapSlice));
      else brush.line(x0, y0, x1, y1);
    }
    if (any) brush.paint(tone(pass), A * (pass === 0 ? CHARGE.faint + 0.2 : 1));
  }
  // Pen-points at the heads of the lines still drawing.
  let heads = false;
  for (const ed of f.edges) {
    const k = drawn(ed.t0, ed.t1, p);
    if (k <= 0 || k >= 1) continue;
    heads = true;
    brush.dot(Math.round(vx[ed.i] + (vx[ed.j] - vx[ed.i]) * k), Math.round(vy[ed.i] + (vy[ed.j] - vy[ed.i]) * k));
  }
  if (heads) brush.paint(tone(4), A);

  // Glyphs: drawn stroke by stroke round their band, then lit one after
  // another as the spell nears, and walked round by a light once charged.
  const lateness = Math.max(0, (p - CHARGE.phase.forms) / (1 - CHARGE.phase.forms)), n = f.glyphs.length;
  const sweep = look.hold ? (look.rm ? -1 : Math.floor(time * CHARGE.hold.sweep) % n) : -1;
  for (let pass = 0; pass < 3; pass++) {
    for (let g = 0; g < n; g++) {
      const gl = f.glyphs[g], k = drawn(gl.t0, gl.t1, p);
      if (k <= 0) continue;
      const lit = look.hold ? (look.rm ? 1 : g === sweep ? 2 : (g + 1) % n === sweep ? 1 : 0) : g < lateness * n ? (g + 1 > lateness * n ? 2 : 1) : 0;
      if (lit !== pass) continue;
      const a = gl.a + turnOf(gl.spin, f.style, time, p), r = gl.r * look.scale;
      const gx = Math.round(Math.cos(a) * r), gy = Math.round(Math.sin(a) * r * sq), count = Math.ceil((k * gl.px.length) / 2);
      for (let i = 0; i < count; i++) brush.dot(gx + gl.px[i * 2], gy + gl.px[i * 2 + 1]);
    }
    brush.paint(tone(2 + pass), A);
  }

  // Satellites, crystals and sparks riding the outer ring.
  for (const st of f.stamps) {
    const k = drawn(st.t0, st.t1, p);
    if (k <= 0) continue;
    const x = Math.round(vx[st.v]), y = Math.round(vy[st.v]);
    if (st.shape === "ring") {
      const m = Math.ceil((k * SATELLITE.length) / 2);
      for (let i = 0; i < m; i++) brush.dot(x + SATELLITE[i * 2], y + Math.round(SATELLITE[i * 2 + 1] * sq));
    } else {
      // A spark is a cross; a crystal stands taller than it is wide.
      const arm = k < 0.5 ? 1 : 2;
      for (let d = 1; d <= arm; d++) {
        brush.dot(x, y + d); brush.dot(x, y - d);
        if (st.shape === "plus" || d === 1) { brush.dot(x + d, y); brush.dot(x - d, y); }
      }
      if (st.shape === "crystal" && k >= 1) { brush.dot(x, y - 3); brush.dot(x, y + 3); }
    }
    brush.paint(tone(st.tone), A);
    if (k >= 1) { brush.dot(x, y); brush.paint(tone(3), A); }
  }

  // Junctions light up: lightning's in quick flickering bursts, the rest
  // in turn as the spell nears and slowly once it holds.
  if (p >= 0.62 && f.junctions.length) {
    const J = f.junctions.length;
    for (let j = 0; j < J; j++) {
      const on = look.rm ? p >= 1 : f.element === "lightning"
        ? unit(look.seed * 7 + j, Math.floor(time * CHARGE.zap.rate)) < 0.12 + 0.2 * lateness
        : look.hold ? Math.floor(time * CHARGE.hold.sweep * 0.6) % J === j : j < lateness * J && j + 1 > lateness * J;
      if (!on) continue;
      const x = Math.round(vx[f.junctions[j]]), y = Math.round(vy[f.junctions[j]]);
      brush.dot(x, y); brush.dot(x + 1, y); brush.dot(x - 1, y); brush.dot(x, y + 1); brush.dot(x, y - 1);
    }
    brush.paint(tone(4), A);
  }

  // Energy running along the formation's paths, junction to junction.
  const energy = CHARGE.energy.count[look.ultra ? 1 : 0];
  if (!look.rm && !look.flash && p >= 0.66 && f.routes.length) {
    for (let k = 0; k < energy; k++) {
      const cyc = time * CHARGE.energy.speed + unit(look.seed, 400 + k) * 7, leg = Math.floor(cyc), s = fract(cyc);
      const ed = f.edges[f.routes[Math.floor(unit(look.seed * 13 + k, leg) * f.routes.length)]];
      if (drawn(ed.t0, ed.t1, p) < 1) continue;
      const back = unit(look.seed + k, leg + 9) < 0.5, from = back ? ed.j : ed.i, to = back ? ed.i : ed.j;
      const ex = vx[from] + (vx[to] - vx[from]) * s, ey = vy[from] + (vy[to] - vy[from]) * s;
      brush.dot(Math.round(ex), Math.round(ey));
    }
    brush.paint(tone(4), A);
    for (let k = 0; k < energy; k++) {
      const cyc = time * CHARGE.energy.speed + unit(look.seed, 400 + k) * 7, leg = Math.floor(cyc), s = Math.max(0, fract(cyc) - 0.18);
      const ed = f.edges[f.routes[Math.floor(unit(look.seed * 13 + k, leg) * f.routes.length)]];
      if (drawn(ed.t0, ed.t1, p) < 1) continue;
      const back = unit(look.seed + k, leg + 9) < 0.5, from = back ? ed.j : ed.i, to = back ? ed.i : ed.j;
      brush.dot(Math.round(vx[from] + (vx[to] - vx[from]) * s), Math.round(vy[from] + (vy[to] - vy[from]) * s));
    }
    brush.paint(tone(3), A * 0.7);
  }

  // The casting point gathers light in the last stage and pulses once charged.
  if (p > CHARGE.phase.forms) {
    const pulse = look.hold && !look.rm ? (Math.sin(time * TAU * CHARGE.hold.pulse) > 0 ? 1 : 0) : 0;
    const cr = Math.min(2, Math.round(2 * rush(p)) + pulse - (look.hold ? 1 : 0));
    for (let y = -cr; y <= cr; y++) for (let x = -cr; x <= cr; x++) if (Math.abs(x) + Math.abs(y) <= cr && (x || y)) brush.dot(x, Math.round(y * sq));
    brush.paint(tone(3), A);
    brush.dot(0, 0);
    brush.paint(tone(4), A);
  }

  if (look.rm || look.flash) return;
  particles(f, p, time, look, A);
}

/** Free particles: motes spiralling in round the first ring, each element's
 * own (embers, glitter, sparks, orbiting motes), and streaks rushing into
 * the casting point at the end. Each is a pure function of time and its
 * index, so none are kept from frame to frame. */
function particles(f: Formation, p: number, time: number, look: Look, A: number) {
  const { R, squash: sq } = f, seed = look.seed, tones = f.style.tones;
  const ultra = look.ultra ? 1 : 0;
  // Spiralling in while the outer ring traces.
  const w = look.hold ? 0 : 1 - smooth(0.15, 0.38, p);
  const spiral = Math.round(CHARGE.spiral.count[ultra] * w);
  for (let i = 0; i < spiral; i++) {
    const u = fract(time / CHARGE.spiral.life + unit(seed, 500 + i)), a = unit(seed, 520 + i) * TAU + u * 2.6 + time * 0.4;
    const r = R * (CHARGE.spiral.reach - (CHARGE.spiral.reach - 0.85) * u);
    brush.dot(Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r * sq));
  }
  brush.paint(tones[3], A * 0.9);

  // The element's own.
  const n = Math.round(CHARGE.flavour.count[ultra] * (look.hold ? 0.6 : smooth(0, 0.3, p)));
  for (let i = 0; i < n; i++) {
    const h = unit(seed, 600 + i), h2 = unit(seed, 640 + i);
    let x = 0, y = 0, show = true;
    switch (f.style.motes) {
      case "embers": {
        // Rising from the circle, swaying as they go.
        const u = fract(time * 0.8 + h);
        x = (h2 - 0.5) * R * 1.6 + Math.sin(time * 3 + h * 9) * 1.2;
        y = R * 0.5 * sq - u * R * 1.6;
        show = u < 0.9;
        break;
      }
      case "glitter": {
        // Twinkling where they stand, then somewhere new.
        const cyc = time * 1.6 + h, at = Math.floor(cyc), a = unit(seed * 3 + i, at) * TAU, r = Math.sqrt(unit(seed * 5 + i, at)) * R * 1.15;
        x = Math.cos(a) * r; y = Math.sin(a) * r * sq;
        show = fract(cyc) < 0.45;
        break;
      }
      case "sparks": {
        // Jumping off a junction for a moment.
        const at = Math.floor(time * CHARGE.zap.rate * 0.5 + h * 5), j = f.junctions[Math.floor(unit(seed * 7 + i, at) * f.junctions.length)];
        x = vx[j] + (unit(seed * 9 + i, at) - 0.5) * 5; y = vy[j] + (unit(seed * 11 + i, at) - 0.5) * 5 * sq;
        show = unit(seed + i, at) < 0.6 && p >= 0.55;
        break;
      }
      case "orbit": {
        // Circling outside the formation, each on its own track.
        const a = h * TAU + time * (0.6 + h2) * (i % 2 ? 1 : -1), r = R + 1.5 + h2 * 2.5;
        x = Math.cos(a) * r; y = Math.sin(a) * r * sq;
        break;
      }
    }
    if (show) brush.dot(Math.round(x), Math.round(y));
  }
  brush.paint(tones[f.element === "fire" ? 3 : 4], A * 0.85);

  // Streaks rushing into the casting point.
  if (!look.hold && p > CHARGE.phase.forms) {
    for (let i = 0; i < CHARGE.streaks.count; i++) {
      const u = fract(time * CHARGE.streaks.speed + unit(seed, 700 + i)), a = unit(seed, 720 + i) * TAU, r = R * (1 - u);
      const x = Math.cos(a), y = Math.sin(a) * sq;
      brush.dot(Math.round(x * r), Math.round(y * r));
      brush.dot(Math.round(x * (r + 1.5)), Math.round(y * (r + 1.5)));
    }
    brush.paint(tones[4], A * rush(p));
  }
}

/** A discharge's sparks, flung out from the ring as the formation crumbles. */
function bits(f: Formation, k: number, seed: number) {
  const { R, squash: sq } = f, n = CHARGE.discharge.bits;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + unit(seed, 800 + i) * 0.5, r = R * (1 + (0.6 + unit(seed, 820 + i)) * 1.1 * smooth(0, 1, k));
    brush.dot(Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r * sq));
  }
  brush.paint(f.style.tones[k < 0.35 ? 4 : 3], 1 - k);
}

/** A lightning stroke: kinked at its middle and quarters, struck anew a few
 * times a second. */
function zap(x0: number, y0: number, x1: number, y1: number, h: number) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
  if (len < 3) return brush.line(x0, y0, x1, y1);
  const nx = -dy / len, ny = dx / len, J = CHARGE.zap.jag;
  const off = [0, (unit(h * 4294967296, 1) - 0.5) * J, (unit(h * 4294967296, 2) - 0.5) * 2 * J, (unit(h * 4294967296, 3) - 0.5) * J, 0];
  for (let i = 0; i < 4; i++) {
    const a = i / 4, b = (i + 1) / 4;
    brush.line(x0 + dx * a + nx * off[i], y0 + dy * a + ny * off[i], x0 + dx * b + nx * off[i + 1], y0 + dy * b + ny * off[i + 1]);
  }
}

/** The light charging circles cast round their towers: growing with the
 * charge in the colour of the spell, and flaring as it is cast. */
export function chargeLights(sim: DefendSim): { carried: CarriedLight[]; relief: ReliefLight[] } {
  const carried: CarriedLight[] = [], relief: ReliefLight[] = [], L = CHARGE.light;
  for (const b of sim.map.buildings) {
    const ch = towerCharge(sim, b);
    if (!ch) continue;
    const p = ch.element ? ch.p : 0, flare = ch.disc ? L.flash * (1 - ch.disc.age / CHARGE.discharge.seconds) : 0;
    const k = (ch.element && p > 0 ? L.k + L.kGrow * p : 0) + flare;
    if (k <= 0.01) continue;
    const x = b.rect.x + b.rect.w / 2, y = b.rect.y + b.rect.h / 2, r = L.r + L.grow * Math.max(p, ch.disc ? 1 : 0);
    const color = CHARGE.styles[ch.element ?? ch.disc!.element].light;
    carried.push({ x, y, id: b.id * 10 + 7, r, k: Math.min(1, k) });
    relief.push({ x, y, r, k: Math.min(1, k), color });
  }
  return { carried, relief };
}
