import { stream } from "./random.ts";
import { oneShot, preloadOneShots, reviewedShot, type OneShot } from "./sound-files.ts";
import { reviewTakes, reviewPlaybackRate } from "./sound-review.ts";

/** The keep's sounds, made with Web Audio. Most cues are built here from a
 * few voices (a bell is a handful of inharmonic sine partials; a horn is a
 * sawtooth through a closing low-pass); some play a recording from
 * `sound-files.ts` (`SAMPLED`), falling back to their made voice while it
 * loads. Everything rings into a short generated stone-hall echo. Nothing
 * plays until the player's first press, which is when browsers let a page
 * make sound. */
export type Cue =
  | "spellReady"
  /** The Necromancy spell: a low hollow moan rising, and bones rattling. */
  | "raise"
  /** The Meteor strike: a falling roar sweeping down as it comes in. */
  | "meteor"
  /** The Frost nova: a crack of ice, a rushing hiss and a cold glassy shimmer. */
  | "nova"
  /** Reinforcements: a short horn call, then boots thudding down. */
  | "muster"
  /** Pressing an oak button. */
  | "knock"
  /** Choosing a page on the stone tab row. */
  | "stone"
  /** Spending at the Armory or on Training: coins on a counter. */
  | "coin"
  /** A skill-tree rank: a glass phial chiming. */
  | "chime"
  /** A skill-tree node's first rank: the chime, and a rising shimmer. */
  | "unlock"
  /** A wave held: a short brass call. */
  | "wave"
  /** A wave held past the best: a fanfare and a bell. */
  | "record"
  /** An upgrade point earned: bells climbing a chord. */
  | "levelUp"
  /** A Smithy upgrade completed: one bright hand bell. */
  | "trained"
  /** A boss wave: a low war horn. */
  | "horn"
  /** The keep falls: a tolling bell. */
  | "fallen"
  // ── The battle, heard from the walls ──
  /** A bow loosed: a string's thrum and the arrow's hiss. */
  | "arrow"
  /** A cannon or siege engine fires: a deep boom with a crack on top. */
  | "cannon"
  /** Something explodes: a roar of noise over a falling thump. */
  | "blast"
  /** A fire mage's fireball, or a wizard tower's flame: a rushing whoosh. */
  | "fireball"
  /** A wizard tower's ice: glassy shards tinkling over a cold hiss. */
  | "frost"
  /** Black lightning: crackles over a low electric buzz. */
  | "zap"
  /** A valkyrie's charge: a quick rising swish. */
  | "swish"
  /** A wall ballista's bolt: a heavy wooden thunk and a twang. */
  | "thunk"
  | "ballista"
  /** A building falls: stones tumbling over a thud. */
  | "crumble"
  /** The city's people rebuilding: a mallet's light taps. */
  | "hammer"
  /** Boat water on fire, a blaze put out: a hiss of steam. */
  | "hiss"
  /** A rocket bursts: a scatter of crackling pops. */
  | "firework"
  /** Setting a piece of the city down while building: a solid thump. */
  | "place"
  /** The war banner planted: cloth snapping in the wind. */
  | "banner"
  // ── Recorded only (silent until their file has loaded) ──
  /** An arrow, stone or javelin striking home. */
  | "arrowHit"
  /** A melee troop's blow landing. */
  | "punch"
  /** A fire mage's fireball bursting. */
  | "fireballHit"
  /** A wide blast. */
  | "bigBlast"
  /** The Meteor strike landing. */
  | "meteorHit"
  /** One of the city's troops or people falling. */
  | "bodyFall"
  /** A house collapsing. */
  | "houseFall"
  /** A wall stone, gate, tower or hall collapsing. */
  | "stoneFall"
  /** The keep collapsing. */
  | "keepFall"
  /** A magic boat's water splashing down. */
  | "splash"
  /** A building sinking under a boat's water. */
  | "sinking"
  | "arrowFlight" | "ballistaHit" | "earthHit" | "gravelHit" | "forestHit" | "stoneHit" | "iceHit" | "crystalHit"
  | "woodenShieldHit" | "metalShieldHit" | "armorHit" | "swordHit" | "spearHit"
  | "gateOpen" | "gateClose" | "plasmaCharge" | "plasmaDischarge" | "siegeHorn"
  | "pickaxe" | "anvil" | "pageTurn" | "bookSlide" | "bucketSplash" | "oreCartDump"
  | "sandHit" | "sandGrit" | "sandScuff" | "iceSkid" | "heavyFootfall"
  | "burrowRumble" | "burrowEmergence" | "masonryCrack" | "gateTimberSplit"
  // Guns, slings, javelins and rockets (each falls back to the bow).
  | "pistolShot" | "musketShot" | "gatlingBurst" | "sniperShot" | "rocketLaunch" | "slingRelease" | "javelinThrow"
  // The enemy: deaths, blows, and the Blight's own noises.
  | "darklingDeath" | "blobDeath" | "blobMerge" | "armoredDeath" | "iceEnemyDeath" | "bossDeath" | "clawHit" | "lifeDrain"
  | "spiderSkitter" | "flierBuzz" | "flierScreech" | "fortressGrind" | "boatCreak" | "corePulse" | "coreBurst" | "portalArrival"
  | "houseHit" | "wallHit" | "darkCast" | "snowStep" | "scaffold" | "rebuilt" | "waveDrum" | "dusk" | "dawn"
  | "siegeVictory" | "siegeDefeat" | "actionError";

const rand = stream("effects");
let enabled: () => boolean = () => true;
const NO_APPROVALS: readonly string[] = [];
let approvals: () => readonly string[] = () => NO_APPROVALS;
let preloadedReview: readonly string[] | null = null;
/** Whether the player has pressed anything yet: until then browsers keep a
 * page silent, and an audio context made sooner only starts suspended. */
let pressed = false;
if (typeof document !== "undefined")
  for (const type of ["pointerdown", "keydown"]) document.addEventListener(type, () => (pressed = true), { capture: true, once: true });
/** How loud the cue being built plays (its `play` level). */
let level = 1;
let ctx: AudioContext | null = null;
let out: GainNode, hall: GainNode, noiseBuf: AudioBuffer;
/** When each cue last played, so a burst of the same event stays one sound. */
const lastAt = new Map<Cue, number>();

/** Which setting turns sound off; checked at every cue. */
export function soundEnabledBy(isOn: () => boolean) {
  enabled = isOn;
}

export function soundApprovalsFrom(read: () => readonly string[]) {
  approvals = read;
}

/** Whether sound is on now. */
export const soundOn = () => enabled();

/** The takes a recording plays from: the ones approved in Sound Review, or
 * every take while none of them is approved, so a recording always beats
 * the made voice. */
export function approvedReviewPaths(paths: readonly string[]): string[] {
  const approved = approvals();
  const chosen = paths.filter((path) => approved.includes(path));
  return chosen.length ? chosen : [...paths];
}

/** The audio graph for other voices (the ambience), once the player has
 * pressed something and sound is on; null until then. */
export function audioGraph(): { ctx: AudioContext; out: GainNode; hall: GainNode } | null {
  if (!pressed || !enabled()) return null;
  const ac = audio();
  return ac ? { ctx: ac, out, hall } : null;
}

/** The audio graph, built on first use: voices → dry out and a hall send →
 * a gentle compressor → the speakers. */
function audio(): AudioContext | null {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);
    out = ctx.createGain();
    out.gain.value = 0.55;
    out.connect(comp);
    const verb = ctx.createConvolver();
    verb.buffer = hallImpulse(ctx);
    hall = ctx.createGain();
    hall.gain.value = 0.28;
    hall.connect(verb);
    verb.connect(out);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rand() * 2 - 1;
    preloadOneShots(ctx);
  }
  const approved = approvals();
  if (approved !== preloadedReview) {
    preloadedReview = approved;
    for (const { paths } of REVIEW_SAMPLES.values()) for (const path of approvedReviewPaths(paths)) reviewedShot(ctx, path);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** A stone hall's echo: two channels of noise dying away over a second and
 * a half, darker as it fades. */
function hallImpulse(ac: AudioContext): AudioBuffer {
  const len = Math.floor(ac.sampleRate * 1.6), buf = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len, k = 0.6 - 0.5 * t;
      lp += k * (rand() * 2 - 1 - lp);
      d[i] = lp * Math.pow(1 - t, 3.2);
    }
  }
  return buf;
}

/** Sends a voice's output to the dry mix and, by `wet`, into the hall. */
function route(node: AudioNode, wet = 1) {
  node.connect(out);
  if (wet > 0) {
    const send = ctx!.createGain();
    send.gain.value = wet;
    node.connect(send);
    send.connect(hall);
  }
}

/** A gain that rises over `attack` to `peak` and decays to silence by `end`. */
function envelope(at: number, peak: number, attack: number, end: number) {
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * level), at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + end);
  return g;
}

type Tone = { type?: OscillatorType; freq: number; to?: number; at: number; peak: number; attack?: number; end: number; wet?: number; lowpass?: number; lowpassTo?: number; vibrato?: number };
/** One oscillator voice, optionally gliding to `to` and through a low-pass. */
function tone({ type = "sine", freq, to, at, peak, attack = 0.005, end, wet = 1, lowpass, lowpassTo, vibrato }: Tone) {
  const osc = ctx!.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, at + end);
  if (vibrato) {
    const lfo = ctx!.createOscillator(), depth = ctx!.createGain();
    lfo.frequency.value = 5.5;
    depth.gain.value = vibrato;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(at);
    lfo.stop(at + end + 0.05);
  }
  let node: AudioNode = osc;
  if (lowpass) {
    const f = ctx!.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(lowpass, at);
    if (lowpassTo) f.frequency.exponentialRampToValueAtTime(lowpassTo, at + end);
    node = node.connect(f);
  }
  route(node.connect(envelope(at, peak, attack, end)), wet);
  osc.start(at);
  osc.stop(at + end + 0.05);
}

/** A burst of noise through a band-pass: the grain of wood or stone. It may
 * swell in over `attack` and sweep its band to `to`. */
function noise(at: number, end: number, peak: number, freq: number, q: number, wet = 1, attack = 0.002, to?: number) {
  const src = ctx!.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx!.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.setValueAtTime(freq, at);
  if (to) f.frequency.exponentialRampToValueAtTime(to, at + end);
  f.Q.value = q;
  route(src.connect(f).connect(envelope(at, peak, attack, end)), wet);
  src.start(at, rand() * 0.8);
  src.stop(at + end + 0.05);
}

/** A struck bell: inharmonic partials, the higher ones dying first. */
function bell(freq: number, at: number, peak: number, length: number, wet = 1) {
  const partials: [number, number, number][] = [[0.5, 0.5, 1.3], [1, 1, 1], [2, 0.55, 0.6], [2.76, 0.35, 0.45], [5.4, 0.18, 0.25], [8.9, 0.08, 0.15]];
  for (const [ratio, amp, life] of partials) tone({ freq: freq * ratio, at, peak: peak * amp, attack: 0.003, end: length * life, wet });
}

/** Up to ±`cents` of pitch, so repeats never sound stamped from one mould. */
const vary = (cents: number) => Math.pow(2, ((rand() * 2 - 1) * cents) / 1200);

/** The made voices; a cue missing here is only ever a recording. */
const CUES: Partial<Record<Cue, (t: number) => void>> = {
  knock(t) {
    const v = vary(60);
    noise(t, 0.05, 0.5, 1400 * v, 4, 0.4);
    tone({ type: "triangle", freq: 220 * v, to: 120 * v, at: t, peak: 0.35, end: 0.09, wet: 0.4 });
  },
  stone(t) {
    const v = vary(50);
    noise(t, 0.09, 0.45, 520 * v, 1.6, 0.7);
    noise(t + 0.012, 0.05, 0.2, 2600 * v, 3, 0.5);
    tone({ freq: 95 * v, to: 70 * v, at: t, peak: 0.4, end: 0.14, wet: 0.5 });
  },
  coin(t) {
    for (const [dt, f] of [[0, 2350], [0.07, 2960], [0.13, 2620]] as const) {
      const v = vary(40);
      tone({ freq: f * v, at: t + dt, peak: 0.16, end: 0.35, wet: 0.6 });
      tone({ freq: f * 2.71 * v, at: t + dt, peak: 0.07, end: 0.12, wet: 0.6 });
      noise(t + dt, 0.025, 0.12, 6000, 2, 0.3);
    }
  },
  spellReady(t) {
    bell(2637, t, 0.035, 0.28);
  },
  chime(t) {
    const v = vary(20);
    bell(1318 * v, t, 0.12, 1.1);
    bell(1975 * v, t + 0.06, 0.07, 0.9);
  },
  unlock(t) {
    CUES.chime!(t);
    [784, 988, 1175, 1568, 1976].forEach((f, i) => tone({ freq: f, at: t + 0.08 + i * 0.05, peak: 0.06, attack: 0.02, end: 0.8, wet: 1.4 }));
    tone({ type: "triangle", freq: 196, at: t, peak: 0.08, attack: 0.2, end: 1.4, wet: 1 });
  },
  wave(t) {
    // A fourth and a fifth on a brass horn: G, C, then D over G.
    const horn = (f: number, at: number, len: number, peak = 0.13) =>
      tone({ type: "sawtooth", freq: f, at, peak, attack: 0.03, end: len, lowpass: 2400, lowpassTo: 700, wet: 0.8, vibrato: 3 });
    horn(392, t, 0.18);
    horn(523, t + 0.16, 0.18);
    horn(392, t + 0.34, 0.6, 0.09);
    horn(587, t + 0.34, 0.6, 0.11);
  },
  record(t) {
    const horn = (f: number, at: number, len: number, peak = 0.12) =>
      tone({ type: "sawtooth", freq: f, at, peak, attack: 0.03, end: len, lowpass: 2800, lowpassTo: 800, wet: 0.9, vibrato: 3 });
    horn(392, t, 0.14);
    horn(392, t + 0.13, 0.14);
    horn(523, t + 0.26, 0.2);
    for (const f of [523, 659, 784]) horn(f, t + 0.46, 1, 0.08);
    bell(1046, t + 0.46, 0.1, 2);
  },
  levelUp(t) {
    [659, 784, 988, 1318].forEach((f, i) => bell(f, t + i * 0.09, 0.08, 1.2 + i * 0.2));
  },
  trained(t) {
    bell(1568 * vary(10), t, 0.09, 1.4);
  },
  horn(t) {
    const horn = (f: number, at: number, len: number) =>
      tone({ type: "sawtooth", freq: f, to: f * 0.97, at, peak: 0.16, attack: 0.12, end: len, lowpass: 900, lowpassTo: 300, wet: 1.2, vibrato: 2 });
    horn(147, t, 0.9);
    horn(110, t + 0.75, 1.5);
    tone({ type: "sawtooth", freq: 73.5, at: t + 0.75, peak: 0.08, attack: 0.2, end: 1.5, lowpass: 500, wet: 1 });
  },
  fallen(t) {
    bell(165, t, 0.2, 3.2, 1.4);
    bell(147, t + 1.1, 0.16, 3.6, 1.4);
  },
  arrow(t) {
    const v = vary(120);
    tone({ type: "triangle", freq: 330 * v, to: 250 * v, at: t, peak: 0.12, end: 0.07, wet: 0.2 });
    noise(t + 0.01, 0.13, 0.16, 3200 * v, 3, 0.25, 0.01, 1200 * v);
  },
  cannon(t) {
    const v = vary(80);
    tone({ freq: 95 * v, to: 38 * v, at: t, peak: 0.45, attack: 0.004, end: 0.45, wet: 0.6 });
    noise(t, 0.4, 0.35, 260 * v, 0.7, 0.8, 0.003, 120);
    noise(t, 0.035, 0.25, 2200 * v, 1.5, 0.4);
  },
  blast(t) {
    const v = vary(100);
    tone({ freq: 70 * v, to: 28 * v, at: t, peak: 0.42, attack: 0.006, end: 0.7, wet: 0.8 });
    noise(t, 0.9, 0.4, 420 * v, 0.6, 1, 0.008, 90);
    noise(t, 0.08, 0.22, 1800 * v, 1, 0.5);
    for (let i = 0; i < 5; i++) noise(t + 0.1 + rand() * 0.45, 0.05, 0.06, 900 + rand() * 2500, 4, 0.6);
  },
  fireball(t) {
    const v = vary(150);
    noise(t, 0.42, 0.22, 500 * v, 1.1, 0.5, 0.09, 1400 * v);
    noise(t + 0.05, 0.3, 0.07, 2600 * v, 2, 0.4, 0.05);
  },
  frost(t) {
    for (let i = 0; i < 4; i++) {
      const f = 2400 + rand() * 2600;
      tone({ freq: f, at: t + i * 0.035 + rand() * 0.02, peak: 0.035, end: 0.22 + rand() * 0.2, wet: 1.2 });
    }
    noise(t, 0.35, 0.06, 6500, 1.2, 0.8, 0.03);
  },
  zap(t) {
    const v = vary(60);
    tone({ type: "square", freq: 110 * v, to: 70 * v, at: t, peak: 0.07, end: 0.2, lowpass: 1600, wet: 0.5 });
    for (let i = 0; i < 6; i++) noise(t + rand() * 0.16, 0.025, 0.14, 3000 + rand() * 4000, 2, 0.5);
  },
  swish(t) {
    const v = vary(100);
    noise(t, 0.16, 0.18, 900 * v, 2.5, 0.4, 0.04, 4200 * v);
    tone({ freq: 2100 * v, at: t + 0.12, peak: 0.02, end: 0.3, wet: 1 });
  },
  thunk(t) {
    const v = vary(60);
    tone({ type: "triangle", freq: 150 * v, to: 75 * v, at: t, peak: 0.3, end: 0.14, wet: 0.5 });
    noise(t, 0.06, 0.25, 800 * v, 2, 0.4);
    tone({ type: "triangle", freq: 196 * v, to: 185 * v, at: t + 0.01, peak: 0.06, end: 0.35, wet: 0.6 });
  },
  crumble(t) {
    const v = vary(80);
    tone({ freq: 80 * v, to: 40 * v, at: t, peak: 0.35, attack: 0.01, end: 0.5, wet: 0.7 });
    noise(t, 0.7, 0.2, 350 * v, 0.8, 0.8, 0.02, 160);
    for (let i = 0; i < 9; i++) noise(t + 0.04 + rand() * 0.7, 0.05 + rand() * 0.05, 0.08 + rand() * 0.08, 500 + rand() * 1500, 3, 0.6);
  },
  hammer(t) {
    for (const dt of [0, 0.16 + rand() * 0.05]) {
      const v = vary(90);
      tone({ type: "triangle", freq: 620 * v, to: 480 * v, at: t + dt, peak: 0.07, end: 0.06, wet: 0.5 });
      noise(t + dt, 0.03, 0.08, 2000 * v, 3, 0.4);
    }
  },
  hiss(t) {
    noise(t, 0.6, 0.1, 5200 * vary(100), 0.9, 0.5, 0.04, 3000);
  },
  firework(t) {
    noise(t, 0.12, 0.25, 900, 0.8, 0.8);
    for (let i = 0; i < 12; i++) noise(t + 0.08 + rand() * 0.6, 0.02, 0.1 + rand() * 0.1, 2500 + rand() * 5000, 3, 0.8);
  },
  place(t) {
    const v = vary(70);
    tone({ type: "triangle", freq: 130 * v, to: 70 * v, at: t, peak: 0.35, end: 0.16, wet: 0.5 });
    noise(t, 0.1, 0.3, 700 * v, 1.4, 0.5);
    noise(t + 0.05, 0.12, 0.08, 2400 * v, 2, 0.4);
  },
  meteor(t) {
    const v = vary(80);
    noise(t, 1.25, 0.28, 2600 * v, 0.9, 0.9, 0.5, 260 * v);
    noise(t + 0.2, 1.0, 0.12, 5200 * v, 2.5, 0.6, 0.4, 900 * v);
    tone({ type: "sawtooth", freq: 220 * v, to: 55 * v, at: t, peak: 0.06, attack: 0.6, end: 1.2, lowpass: 700, wet: 0.8 });
  },
  nova(t) {
    const v = vary(60);
    noise(t, 0.08, 0.3, 3200 * v, 1.5, 0.6);
    noise(t + 0.02, 0.7, 0.12, 7000 * v, 1.2, 1, 0.05, 2500 * v);
    bell(1320 * v, t + 0.04, 0.05, 1.4, 1.5);
    for (let i = 0; i < 6; i++) tone({ freq: 2800 + rand() * 3200, at: t + 0.05 + i * 0.05 + rand() * 0.03, peak: 0.03, end: 0.3 + rand() * 0.3, wet: 1.4 });
  },
  muster(t) {
    const v = vary(40);
    tone({ type: "sawtooth", freq: 233 * v, at: t, peak: 0.07, attack: 0.04, end: 0.22, lowpass: 1400, wet: 1 });
    tone({ type: "sawtooth", freq: 349 * v, at: t + 0.2, peak: 0.08, attack: 0.04, end: 0.5, lowpass: 1600, wet: 1.2 });
    for (let i = 0; i < 4; i++) noise(t + 0.8 + i * 0.07 + rand() * 0.03, 0.12, 0.22, 260 * v, 1, 0.5);
  },
  raise(t) {
    const v = vary(60);
    tone({ type: "triangle", freq: 70 * v, to: 140 * v, at: t, peak: 0.22, attack: 0.15, end: 0.9, lowpass: 900, wet: 1.2 });
    tone({ freq: 104 * v, to: 210 * v, at: t + 0.05, peak: 0.08, attack: 0.2, end: 0.8, wet: 1.4 });
    noise(t, 0.9, 0.06, 600 * v, 0.7, 1, 0.3, 1800 * v);
    for (let i = 0; i < 7; i++) noise(t + 0.25 + rand() * 0.6, 0.025, 0.1 + rand() * 0.06, 1800 + rand() * 1800, 4, 0.4);
  },
  banner(t) {
    for (const dt of [0, 0.09, 0.2]) noise(t + dt, 0.08, 0.16, 1100 * vary(150), 0.9, 0.4, 0.01);
    tone({ type: "triangle", freq: 160, to: 90, at: t + 0.22, peak: 0.25, end: 0.12, wet: 0.5 });
  },
};

/** How long after a cue the same cue may sound again, in ms: the battle's
 * sounds come in crowds, so each is heard as a steady patter, not a roar. */
const GAP: Partial<Record<Cue, number>> = {
  arrow: 70, cannon: 140, blast: 150, fireball: 110, frost: 160, zap: 120, swish: 120, thunk: 130,
  crumble: 220, hammer: 380, hiss: 300, firework: 200,
  arrowHit: 60, punch: 70, fireballHit: 120, bigBlast: 260, meteorHit: 300, bodyFall: 150,
  houseFall: 140, stoneFall: 170, keepFall: 0, splash: 600, sinking: 250,
  arrowFlight: 140, ballistaHit: 130, gateOpen: 400, gateClose: 400, plasmaCharge: 600, plasmaDischarge: 450,
  pickaxe: 520, anvil: 550, pageTurn: 1400, bookSlide: 750, bucketSplash: 650, oreCartDump: 650,
  sandHit: 110, sandGrit: 210, sandScuff: 290, iceSkid: 360, heavyFootfall: 245,
  burrowRumble: 800, burrowEmergence: 500, masonryCrack: 420, gateTimberSplit: 420,
  pistolShot: 90, musketShot: 140, gatlingBurst: 450, sniperShot: 260, rocketLaunch: 380, slingRelease: 120, javelinThrow: 140,
  darklingDeath: 110, blobDeath: 160, blobMerge: 700, armoredDeath: 260, iceEnemyDeath: 220, bossDeath: 1500,
  clawHit: 120, lifeDrain: 2200, spiderSkitter: 3200, flierBuzz: 1500, flierScreech: 1400, fortressGrind: 4500,
  boatCreak: 5500, corePulse: 2600, coreBurst: 600, portalArrival: 1800, houseHit: 160, wallHit: 160, darkCast: 160,
  snowStep: 290, scaffold: 700, rebuilt: 500, waveDrum: 1500, dusk: 3000, dawn: 3000, siegeVictory: 2000, siegeDefeat: 2000,
  actionError: 250,
};

/** The cues that play a recording: which, how loud (the files are all
 * peak-normalized), how much of it rings into the hall, and how far its
 * pitch may wander (in cents) so repeats differ. */
const SAMPLED: Partial<Record<Cue, { file: OneShot; gain: number; wet: number; cents: number }>> = {
  knock: { file: "buttonThud", gain: 0.45, wet: 0.2, cents: 80 },
  blast: { file: "explosionSmall", gain: 0.5, wet: 0.35, cents: 150 },
  bigBlast: { file: "explosionLarge", gain: 0.55, wet: 0.4, cents: 100 },
  arrowHit: { file: "arrowHit", gain: 0.3, wet: 0.15, cents: 200 },
  punch: { file: "punch", gain: 0.3, wet: 0.15, cents: 200 },
  fireballHit: { file: "fireballHit", gain: 0.35, wet: 0.3, cents: 150 },
  meteorHit: { file: "meteorHit", gain: 0.65, wet: 0.4, cents: 80 },
  bodyFall: { file: "bodyFall", gain: 0.4, wet: 0.2, cents: 150 },
  houseFall: { file: "houseFall", gain: 0.4, wet: 0.3, cents: 150 },
  stoneFall: { file: "stoneFall", gain: 0.42, wet: 0.35, cents: 120 },
  keepFall: { file: "keepFall", gain: 0.75, wet: 0.5, cents: 0 },
  splash: { file: "boatSplash", gain: 0.35, wet: 0.25, cents: 150 },
  sinking: { file: "sinkSplosh", gain: 0.45, wet: 0.3, cents: 120 },
};

/** Recordings ringing now; past `MAX_VOICES` new ones wait their turn, so
 * a crowd of blows never piles up into mud. */
let voices = 0;
const MAX_VOICES = 24;

// Gain, maximum excerpt length in source seconds, then the candidate prefixes.
const reviewCue: Partial<Record<Cue, readonly [number, number, ...string[]]>> = {
  arrow: [0.38, 0.65, "projectiles/bow-release", "projectiles/arrow-release-and-hit"],
  arrowFlight: [0.22, 0.8, "projectiles/arrow-flight"],
  cannon: [0.5, 1.15, "projectiles/cannon-launch"],
  ballista: [0.4, 1.2, "projectiles/ballista-launch"],
  ballistaHit: [0.4, 0.75, "impacts/ballista-hit"],
  fireball: [0.38, 1.0, "magic/fireball-launch"],
  frost: [0.24, 0.8, "magic/frost-impact"],
  nova: [0.42, 1.7, "magic/frost-impact"],
  zap: [0.32, 0.8, "magic/plasma-discharge"],
  plasmaCharge: [0.38, 2.6, "magic/plasma-charge"],
  plasmaDischarge: [0.48, 1.25, "magic/plasma-discharge"],
  meteor: [0.45, 2.0, "magic/meteor-approach"],
  spellReady: [0.35, 0.8, "magic/spell-ready"],
  horn: [0.45, 2.8, "battle/war-horn"],
  siegeHorn: [0.45, 3.0, "battle/siege-horn"],
  swish: [0.35, 0.65, "impacts/spear-thrust"],
  spearHit: [0.32, 0.65, "impacts/spear-thrust"],
  swordHit: [0.36, 0.75, "impacts/sword-hit"],
  armorHit: [0.34, 0.65, "impacts/armor-hit"],
  woodenShieldHit: [0.37, 0.65, "impacts/wooden-shield-hit"],
  metalShieldHit: [0.34, 0.65, "impacts/metal-shield-hit"],
  earthHit: [0.28, 0.65, "impacts/earth-hit"],
  forestHit: [0.26, 0.65, "biomes/leaf-rustle"],
  gravelHit: [0.26, 0.65, "impacts/gravel-hit"],
  stoneHit: [0.3, 0.75, "impacts/stone-hit"],
  iceHit: [0.3, 0.9, "biomes/ice-crack"],
  crystalHit: [0.32, 0.95, "biomes/crystal-rock-hit", "biomes/crystal-ring"],
  gateOpen: [0.33, 1.15, "gates/gate-open"],
  gateClose: [0.38, 1.0, "gates/gate-close"],
  hammer: [0.35, 0.75, "city/repair-hammer"],
  hiss: [0.28, 1.0, "city/steam-hiss"],
  banner: [0.35, 0.65, "city/flag-flap"],
  coin: [0.38, 0.65, "city/coin-spend"],
  pickaxe: [0.32, 0.65, "city/pickaxe-hit"],
  anvil: [0.34, 0.65, "city/anvil-hit"],
  pageTurn: [0.23, 0.75, "city/book-page-turn"],
  bookSlide: [0.25, 0.7, "city/book-slide"],
  bucketSplash: [0.35, 0.95, "city/bucket-splash"],
  oreCartDump: [0.38, 1.35, "city/ore-cart-dump"],
  sandHit: [0.33, 0.9, "impacts/sand-impact-01", "impacts/sand-impact-02"],
  sandGrit: [0.19, 0.85, "impacts/sand-impact-03"],
  sandScuff: [0.22, 0.75, "biomes/sand-scuff"],
  iceSkid: [0.31, 0.95, "biomes/ice-skid"],
  heavyFootfall: [0.35, 0.85, "battle/heavy-stone-footfall"],
  burrowRumble: [0.49, 1.8, "battle/burrow-rumble"],
  burrowEmergence: [0.49, 1.35, "battle/burrow-emergence"],
  masonryCrack: [0.43, 1.05, "impacts/masonry-crack"],
  gateTimberSplit: [0.44, 1.05, "gates/gate-timber-split"],
  pistolShot: [0.34, 0.6, "projectiles/black-powder-pistol"],
  musketShot: [0.38, 0.9, "projectiles/musket-shot"],
  gatlingBurst: [0.3, 0.9, "projectiles/gatling-burst"],
  sniperShot: [0.42, 0.95, "projectiles/sniper-distant-shot"],
  rocketLaunch: [0.32, 1.4, "projectiles/rocket-launch"],
  slingRelease: [0.3, 0.45, "projectiles/sling-release"],
  javelinThrow: [0.32, 0.45, "projectiles/javelin-throw"],
  darklingDeath: [0.3, 0.7, "enemies/darkling-death"],
  blobDeath: [0.34, 0.65, "enemies/blob-death"],
  blobMerge: [0.28, 1.0, "enemies/blob-merge"],
  armoredDeath: [0.36, 0.5, "enemies/armored-death"],
  iceEnemyDeath: [0.36, 0.62, "enemies/ice-enemy-death"],
  bossDeath: [0.5, 3.5, "enemies/boss-death-roar"],
  clawHit: [0.3, 0.6, "enemies/claw-hit"],
  lifeDrain: [0.26, 2.0, "magic/life-drain"],
  spiderSkitter: [0.3, 2.2, "enemies/spider-skitter"],
  flierBuzz: [0.2, 1.4, "enemies/flier-wing-buzz"],
  flierScreech: [0.28, 0.85, "enemies/flier-screech"],
  fortressGrind: [0.34, 3.0, "enemies/fortress-grind"],
  boatCreak: [0.24, 2.4, "ambience/boat-creak"],
  corePulse: [0.3, 1.6, "magic/blight-core-pulse"],
  coreBurst: [0.45, 1.45, "magic/blight-core-burst"],
  portalArrival: [0.22, 1.6, "magic/portal-arrival"],
  houseHit: [0.3, 0.5, "impacts/house-hit-wood"],
  wallHit: [0.3, 0.6, "impacts/wall-hit-stone"],
  darkCast: [0.3, 1.55, "magic/dark-cast"],
  snowStep: [0.22, 0.6, "biomes/snow-step"],
  scaffold: [0.34, 0.85, "city/scaffold-clatter"],
  rebuilt: [0.36, 0.8, "city/rebuild-thump"],
  waveDrum: [0.36, 2.2, "battle/wave-drum-roll"],
  dusk: [0.38, 1.45, "ambience/dusk-bell"],
  dawn: [0.3, 2.2, "ambience/dawn-rooster"],
  siegeVictory: [0.45, 3.5, "battle/siege-victory"],
  siegeDefeat: [0.45, 2.1, "battle/siege-defeat"],
  actionError: [0.34, 0.57, "ui/action-error"],
  muster: [0.32, 2.6, "battle/troop-march"],
};

const REVIEW_SAMPLES = new Map(Object.entries(reviewCue).map(([cue, [gain, seconds, ...prefixes]]) =>
  [cue, { paths: reviewTakes(...prefixes), gain, seconds }] as const));

/** Movement detail only needs tracking when its recording can be used. */
export function hasApprovedReviewCue(cue: Cue): boolean {
  return (REVIEW_SAMPLES.get(cue)?.paths.length ?? 0) > 0;
}

const FALLBACK: Partial<Record<Cue, Cue>> = {
  ballista: "thunk", siegeHorn: "horn", plasmaDischarge: "zap",
  ballistaHit: "arrowHit", swordHit: "punch", spearHit: "punch",
  woodenShieldHit: "arrowHit", metalShieldHit: "arrowHit", armorHit: "arrowHit",
  forestHit: "earthHit", sandHit: "gravelHit",
  pistolShot: "arrow", musketShot: "arrow", gatlingBurst: "arrow", sniperShot: "arrow", rocketLaunch: "arrow",
  slingRelease: "arrow", javelinThrow: "arrow", darkCast: "zap", siegeVictory: "record", siegeDefeat: "fallen",
  actionError: "hiss",
};

function playReviewedSample(ac: AudioContext, cue: Cue, loudness: number): boolean {
  const sample = REVIEW_SAMPLES.get(cue);
  if (!sample) return false;
  const takes = approvedReviewPaths(sample.paths).flatMap((path) => {
    const buffer = reviewedShot(ac, path);
    return buffer ? [{ path, buffer }] : [];
  });
  if (!takes.length) return false;
  const take = takes[Math.floor(rand() * takes.length)];
  const seconds = take.path === "review/projectiles/arrow-release-and-hit" ? 0.26 : sample.seconds;
  return startSample(ac, take.buffer, sample.gain * loudness, 0.15, () => reviewPlaybackRate(rand()), seconds);
}

/** Plays one of `file`'s variants now, unless it hasn't loaded yet. */
function playSample(ac: AudioContext, s: NonNullable<(typeof SAMPLED)[Cue]>, loudness: number): boolean {
  const bufs = oneShot(ac, s.file);
  if (!bufs) return false;
  return startSample(ac, bufs[Math.floor(rand() * bufs.length)], s.gain * loudness, s.wet, () => vary(s.cents));
}

function startSample(ac: AudioContext, buffer: AudioBuffer, gain: number, wet: number, rate: () => number, maxSeconds = Infinity): boolean {
  if (voices >= MAX_VOICES) return true;
  const src = ac.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate();
  const g = ac.createGain();
  g.gain.value = gain;
  route(src.connect(g), wet);
  voices++;
  src.onended = () => {
    voices--;
    g.disconnect();
  };
  const start = ac.currentTime + 0.01;
  if (buffer.duration > maxSeconds) {
    const end = start + maxSeconds / src.playbackRate.value;
    g.gain.setValueAtTime(gain, end - 0.045);
    g.gain.linearRampToValueAtTime(0, end);
    src.start(start, 0, maxSeconds);
  } else src.start(start);
  return true;
}

/** Plays a cue now, at `loudness` (1 as made), unless sound is off, the
 * browser has none, or the same cue just played. */
export function play(cue: Cue, loudness = 1) {
  if (!enabled() || document.hidden) return;
  const now = performance.now();
  const fallbackCue = FALLBACK[cue] ?? cue;
  if (now - (lastAt.get(cue) ?? -Infinity) < (GAP[cue] ?? GAP[fallbackCue] ?? 60)) return;
  lastAt.set(cue, now);
  const ac = audio();
  if (!ac) return;
  if (playReviewedSample(ac, cue, loudness)) return;
  if (fallbackCue !== cue && playReviewedSample(ac, fallbackCue, loudness)) return;
  const sampled = SAMPLED[fallbackCue];
  if (sampled && playSample(ac, sampled, loudness)) return;
  const made = CUES[fallbackCue];
  if (!made) return;
  level = loudness;
  try {
    made(ac.currentTime + 0.01);
  } finally {
    level = 1;
  }
}
