import type { Building } from "./citygen.ts";
import { badgesOnBoard, iconFade } from "./badge-art.ts";
import { enemyFlying } from "./catalog.ts";
import { CityLife } from "./city-life.ts";
import { drawCityLife } from "./city-life-art.ts";
import { drawMineFolk } from "./mine-folk.ts";
import { drawNestArchers } from "./nest-archers.ts";
import { torchLevel } from "./city-torches.ts";
import { worldSky } from "../daylight.ts";
import { SunShadows } from "./sun-shadows.ts";
import { BlightGround } from "./blight-art.ts";
import { CellType } from "./citygen.ts";
import { bareAt, groundArt, turfAt as parkTurfAt } from "./ground-art.ts";
import { pondDisc, pondField } from "./park-geometry.ts";
import { shadedAt, turfAt as forestTurfAt } from "./forest-art.ts";
import { CollapseView } from "./collapse-view.ts";
import type { GridColor } from "../settings.ts";
import type { Flag } from "../profile/model.ts";
import { DarkDrain } from "./dark-drain.ts";
import { drawMines } from "./mine-art.ts";
import { enemySize } from "./catalog.ts";
/** Canvas renderer for DEFEND: the camera, and each frame's passes in order.
 * The city (ground, streets, houses, walls; city-layer.ts) is painted once
 * into an offscreen layer and only repainted when a building falls or is
 * rebuilt. Over it each frame: the forest's ground outside the walls
 * (forest-art.ts), park fences, damage, unit shadows, the
 * overcast and torchlight (lighting.ts), the keep's banner, scorches, the
 * fire mages' burning ground (mage-art.ts), units and effects
 * (battle-art.ts, with the valkyries' charges from valkyrie-art.ts), the
 * black lightning (dark-art.ts), the trees over them (park-trees.ts, then the
 * forest's), the
 * fallen defenders' ghosts rising (ghosts.ts), the chimneys' smoke (chimney-smoke.ts), the
 * planted war banner, the magic boats' water (flood-art.ts) over the ground, the wizards' fire, the building grid and drag overlay (edit-overlay.ts), then
 * rain in screen space. */
import { onPixelArt, pixelArtOn, pixelKey } from "./pixel-sprites.ts";
import { cornersKey } from "./outline-corners.ts";
import { CELL_COUNT, CELLS_H, CELLS_W, boardSize, cellInBounds, cellIndex, defendRandom, hash01, type TilePos } from "./grid.ts";
import { changeBoxes, changedCells, mergeBoxes, noteEdit } from "./map-change.ts";
import type { CityMap } from "./citygen.ts";
import type { DefendSim } from "./sim.ts";
import { DefendLighting, MASK, type CellBox, type LightFrame } from "./lighting.ts";
import { Fences } from "./fences.ts";
import { Livestock } from "./livestock.ts";
import { parkClimateOf, setParkClimate } from "./park-look.ts";
import { Festivities } from "./festivities.ts";
import { drawFestivities } from "./festivity-art.ts";
import { drawLivestock } from "./livestock-art.ts";
import { Rain, Snow, ambientFor, type Weather } from "./weather.ts";
import { areaFade, areaForWave, type AreaId } from "./areas.ts";
import { gateArtRect } from "./wood-gate-art.ts";
import { angled, liftPx } from "./angle-view.ts";
import { drawSprite } from "./damage-art.ts";
import { FACE_HANG, buildingState, damageKey, gateSpriteOf, woodGateLift, shapeOf, hangingFaces, onCityArtLoaded, paintBuildingMask, paintOpenLifts, paintBoardIcons, paintCityLayer, paintFences, paintSpikePoints, paintStanding, stageOf } from "./city-layer.ts";
import { GATE_FRAMES } from "./gate-art.ts";
import { peopleAt } from "./gates.ts";
import type { GateRanks } from "../gate-upgrades.ts";
import { drawBallistas, drawSpikeThrusts } from "./wall-defense-art.ts";
import { UnitOutline, type UnitInks } from "./unit-outline.ts";
import { garrisoned } from "./garrison-icons.ts";
import { carriedLights, drawDamage, drawScorches, drawUnits, shadowCasters, type Brush, type Burning } from "./battle-art.ts";
import { drawGrid, drawLifting, drawOverlay, type Overlay } from "./edit-overlay.ts";
import { drawBuildingOrders, drawInspect, type Armed } from "./inspect.ts";
import { drawShimmer, drawShimmerFlash, drawHighlights, flashAlpha, closeFade, type Highlight } from "./placed-shimmer.ts";
import { ART } from "./park-art.ts";
import { MARGIN, Wilds } from "./wilds.ts";
import { stirWind } from "./scenery-looks.ts";
import { drawFlag, drawWarBanner } from "./structure-art.ts";
import { RallyFlagArt } from "./rally-flag-art.ts";
import { bannerReach } from "./war-banner.ts";
import { ParkGrass, type Walker } from "./park-grass.ts";
import { ArrivalArt } from "./arrival-art.ts";
import { planArrival } from "./arrival.ts";
import { PondWater } from "./pond-water.ts";
import { RiverLife } from "./river-art.ts";
import { ENEMIES } from "./catalog.ts";
import { GroundRelief, type ReliefLight } from "./ground-relief.ts";
import { WizardArt, flameLights } from "./wizard-art.ts";
import { drawSigils, sigilLights } from "./sigil-art.ts";
import { chargeLights, drawCharges } from "./charge-art.ts";
import { drawBlazes, mageLights } from "./mage-art.ts";
import { stabLights } from "./valkyrie-art.ts";
import { heroLights } from "./hero-art.ts";
import { SkyPalaceArt } from "./sky-palace-art.ts";
import { DarkArt, darkLights } from "./dark-art.ts";
import { raisingLights } from "./necro-art.ts";
import { meteorLights } from "./meteor-art.ts";
import { bulletLights } from "./projectile-art.ts";
import { drawRime, frostLights } from "./frost-art.ts";
import { drawLandings, reinforceLights } from "./reinforce-art.ts";
import { ParkTrees, type Under } from "./park-trees.ts";
import { FloodArt } from "./flood-art.ts";
import { ChimneySmoke } from "./chimney-smoke.ts";
import { Ghosts } from "./ghosts.ts";
import { AtmosphereArt, warmBoardSand, warmDunes } from "./atmosphere-art.ts";
import { drifting } from "./atmosphere.ts";
import { driftLookFor } from "./drift-look.ts";
import { trailPlan, trailStyle, type TrailPlan } from "./trails.ts";
import { trailField } from "./trail-art.ts";
import { ForestArt } from "./forest-art.ts";
import { ForestGrass } from "./forest-grass.ts";
import { hasForest } from "./forest.ts";
import { MagicForestArt } from "./magic-forest-art.ts";
import { hasMagicForest } from "./magic-forest.ts";
import { PaintBox, cellPieces, type Box } from "./paint-box.ts";
import { drawHealthbars, type HealthbarMode } from "./healthbars.ts";
import { drawRebuildBars, drawScaffolds, trackRebuilds } from "./rebuild-art.ts";
import { CrystalCavesArt } from "./crystal-caves-art.ts";
import { MistwoodArt } from "./mistwood-art.ts";
import { hasMistwood } from "./mistwood.ts";
import { NadirArt } from "./nadir-art.ts";
import { hasNadir } from "./nadir.ts";
import { AstralArt } from "./astral-art.ts";
import { hasAstral, keepCenter } from "./astral.ts";
import { PalaceArt } from "./palace-art.ts";
import { hasPalace } from "./palace.ts";
import { crystalCavesPlan, hasCrystalCaves, shaftLight } from "./crystal-caves.ts";
import { EmberForgeArt } from "./ember-forge-art.ts";
import { emberForgePlan, hasEmberForge } from "./ember-forge.ts";
import { FrozenVaultArt } from "./frozen-vault-art.ts";
import { frozenVaultPlan, hasFrozenVault } from "./frozen-vault.ts";

export type DrawOptions = {
  /** How many of the Obsidian Palace's torches burn (`torchesLit`); absent, none. */
  torches?: number;
  /** How many watchmen walk the city (the keep's City watch, in Defend);
   * absent, a few by the city's size. */
  watchmen?: number;
  /** Optional natural daylight and board tint; absent in ordinary modes. */
  sun?: { x: number; y: number; strength: number };
  tint?: { color: string; strength: number };
  area?: AreaId;
  /** The tile grid's opacity, 0 to hide it: shown while the
   * player is editing, if they turned it on. */
  grid: number;
  gridColor?: GridColor;
  weather: Weather | null;
  /** How far night has fallen, 0–1 (boss waves). */
  night: number;
  now: number;
  reduceMotion: boolean;
  /** Draw the live park grass and pond effects. */
  effects?: boolean;
  /** When units and buildings show brick health bars (`healthbars.ts`); absent, never. */
  healthbars?: HealthbarMode;
  /** Enemies as plain squares (the Settings page's Simple enemies). */
  simpleEnemies?: boolean;
  /** Your troops as plain squares (Simple troops). */
  simpleTroops?: boolean;
  /** Units outlined together, round their combined shape (`unit-outline.ts`). */
  mergedOutlines?: boolean;
  /** The desert's detailed dunes rather than its simple ones. */
  hdSand?: boolean;
  /** Portal contours drawn as pixel art, half an art pixel a pixel. */
  pixelPortals?: boolean;
  /** Torchlight sheen on building rims and unit contours (Settings' Ultra
   * graphics). Absent counts as on, so fixtures keep the full drawing. */
  sheen?: boolean;
  sides?: UnitInks;
  keepFlag?: Flag | null;
  collapsed?: ReadonlySet<number>;
  /** Optional scenery in board coordinates, below trees. */
  scenery?: (c: CanvasRenderingContext2D, px: number) => void;
  /** Player order markers remain above the trees. */
  markers?: (c: CanvasRenderingContext2D, px: number) => void;
  /** The run is over: the city's torches go out in a wave from the keep. */
  over?: boolean;
  /** Leave out the planted war banner (while the player carries it). */
  hideBanner?: boolean;
  /** Developer timing, disabled by default. */
  timings?: boolean;
  /** Each structure's path by uid, for the paths with their own look
   * (`PATH_LOOKS`); presentation only. */
  looks?: Readonly<Record<number, string>>;
  /** The gates' upgrades while building (the battle's own once it runs),
   * for the small ballistas Gate towers put on the gatehouses. */
  gate?: GateRanks;
  /** The building the player tapped (its id in the map), outlined with its
   * reach and troops. */
  orders?: Armed;
  inspect?: { id: number; armed: Armed; aim?: { point?: { x: number; y: number; tower?: number }; since: number } };
  /** A city tile being held to lift, and how far the hold has come (0–1):
   * a gold square grows from its middle out to its edges. */
  lifting?: { tile: TilePos; t: number };
  /** Now and then trace a gold line round each piece the player placed
   * (`placed-shimmer.ts`): on while building. */
  shimmer?: boolean;
  /** The Always highlight selectable buildings setting: a steady outline
   * round every selectable building in place of the shimmer. */
  highlight?: Highlight | null;
};

/** The torches going out after a lost run: seconds before the first, then
 * seconds a cell further from the keep, the most a torch may be early or
 * late (so neighbours go one by one), and how long one takes to gutter out. */
const DOUSE = { delay: 1.2, perCell: 0.16, jitter: 0.6, fade: 0.7 };

export class DefendRenderer {
  /** The last edit falling into place (`arrival.ts`), if it still is. */
  private arrival: ArrivalArt | null = null;
  /** The next city drawn comes from an edit, and falls in. */
  private arriveNext = false;
  /** This frame's wall clock (ms) and whether motion is allowed. */
  private frameNow = 0;
  private motion = true;
  private shimmerOpen = false;
  private shimmerOpened = 0;
  private shimmerClosed = -Infinity;
  private readonly collapse = new CollapseView();
  readonly timings = { entityMs: 0, effectsMs: 0, terrainMs: 0, lightingMs: 0 };
  /** False leaves the battle's lighting out (Developer: Battle lighting off). */
  lightingOn = true;
  readonly lighting = new DefendLighting();
  readonly fences = new Fences();
  /** Cows, sheep and goats in the fenced parks. */
  readonly livestock = new Livestock(defendRandom("effects"));
  private stockSim: DefendSim | null | undefined = undefined;
  readonly grass = new ParkGrass();
  readonly water = new PondWater();
  /** An Ambush river's current, glints, rain rings and fish. */
  private readonly river = new RiverLife();
  readonly relief = new GroundRelief();
  readonly wizard = new WizardArt();
  readonly trees = new ParkTrees();
  readonly dark = new DarkArt();
  readonly floods = new FloodArt();
  readonly smoke = new ChimneySmoke();
  readonly ghosts = new Ghosts();
  private readonly rallyFlag = new RallyFlagArt();
  private readonly sky = new SkyPalaceArt();
  readonly atmosphere = new AtmosphereArt();
  private readonly darkDrain = new DarkDrain();
  readonly cityLife = new CityLife();
  /** The welcome after a new best wave: settlers, cheering, pennants (`festivities.ts`). */
  readonly festivities = new Festivities();
  private festSim: DefendSim | null = null;
  private lifeSim: DefendSim | null = null;
  private lifeTime = 0;
  private readonly sunlight = new SunShadows();
  private worldLighting = false;
  private readonly deadPark = new BlightGround();
  private readonly deadForest = new BlightGround();
  private deadParkMap: CityMap | null = null;
  private deadParkWater: { x: number; y: number; r: number }[] = [];
  readonly forest = new ForestArt();
  readonly forestGrass = new ForestGrass();
  readonly magic = new MagicForestArt();
  readonly caves = new CrystalCavesArt();
  readonly mistwood = new MistwoodArt();
  readonly forge = new EmberForgeArt();
  readonly nadir = new NadirArt();
  readonly astral = new AstralArt();
  readonly palace = new PalaceArt();
  readonly vault = new FrozenVaultArt();
  /** The battle time the wizard art last advanced to. */
  private wizardTime = 0;
  private rain = new Rain();
  private snow = new Snow();
  private area: AreaId = "moss";
  private previousArea: AreaId | null = null;
  private areaChangedAt = 0;
  private previousLayer: HTMLCanvasElement | null = null;
  private previousKey = "";
  /** `refreshLayer`'s `base` when the outgoing area's layer was painted. */
  private previousBase = "";
  private previousWeather: Weather | null = null;
  private lastWeather: Weather | null = null;
  private areaMix = 1;
  private lastNow = 0;
  /** How far each city gate stands open (0 shut to 1), by building id. */
  private gateOpen = new Map<number, number>();
  private layerScale = 1;
  /** The open ground the wall's brick faces hang over, as of the layer. */
  private faces: { y: number; x0: number; x1: number }[] = [];
  private faced = new Uint8Array(CELL_COUNT);
  /** Camera: zoom `s` and translation (canvas pixels) applied to the whole
   * board. s = 1 fits the board to the stage it sits in; along an edge the
   * view is wider than the board it is centred, elsewhere clamped to it. */
  readonly cam = { s: 1, x: 0, y: 0 };
  static readonly MAX_ZOOM = 6;
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private layer: HTMLCanvasElement;
  private lctx: CanvasRenderingContext2D;
  private layerKey = "";
  private map: CityMap | null = null;
  private protectCombat = false;
  private actors: HTMLCanvasElement | null = null;
  /** Where the actors' paint may lie, so a frame clears and copies only that. */
  private actorsBox: PaintBox | null = null;
  private actorsVersion = 0;
  private actorsBounds: { x: number; y: number; w: number; h: number } | null = null;
  private combatLayer: HTMLCanvasElement | null = null;
  private combatSim: DefendSim | null = null;
  private combatKey = '';
  /** Frames in a row the combat cache was repainted, and whether the last
   * combat was painted straight onto the board (the cache then stale). */
  private combatMisses = 0;
  private combatDirect = false;
  private outline: UnitOutline | null = null;
  px = 8;
  private wilds = new Wilds();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    // Every frame begins with an opaque ground fill, so the compositor can
    // skip destination alpha. Never `desynchronized`: a low-latency canvas
    // can be shown part way through a frame, so the lights, trees and rain
    // drawn last flicker in and out.
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    this.layer = document.createElement("canvas");
    this.lctx = this.layer.getContext("2d")!;
    onCityArtLoaded(() => { this.layerKey = this.maskKey = ""; });
    onPixelArt(() => { this.layerKey = this.maskKey = ""; });
  }

  /** Matches the canvas to its box, which fills the view. The board's scale
   * comes from the stage (`refW` × `refH` CSS pixels, the room the view has
   * with no panel open), so it holds still while a panel slides open and the
   * view narrows; the board point in the middle of the view stays there. */
  /** With `hold` (while a side panel slides) the board's scale stays put
   * and the camera zooms the view to the new fit instead, so nothing painted
   * at the board's scale (the city layer, the grounds, the grass) is redrawn
   * every frame of the slide; the first `resize` without it takes the new
   * scale, and the view lands exactly where it would have. */
  resize(refW: number, refH: number, hold = false) {
    this.ref = { w: refW, h: refH };
    const dpr = this.dpr;
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr)),
      h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    const fit = Math.max(1, Math.min((refW * dpr) / CELLS_W, (refH * dpr) / CELLS_H));
    // Zoomed all the way out the board fits the view exactly along its
    // tighter side, so no wilds show past that side (crisp pixels step in
    // whole device pixels an art pixel from the next step up, `snap`).
    const px = fit;
    const old = { w: this.canvas.width, h: this.canvas.height, px: this.px };
    if (hold && px !== old.px && old.w && !this.rescale) {
      if (w === old.w && h === old.h && px === this.heldPx) return;
      this.heldPx = px;
      const scale = this.cam.s * old.px,
        cx = (old.w / 2 - this.cam.x) / scale,
        cy = (old.h / 2 - this.cam.y) / scale;
      const to = px * this.snap(this.want, px);
      if (w !== old.w) this.canvas.width = w;
      if (h !== old.h) this.canvas.height = h;
      this.cam.s = to / old.px;
      this.cam.x = w / 2 - cx * to;
      this.cam.y = h / 2 - cy * to;
      this.clampCam();
      return;
    }
    this.heldPx = 0;
    if (w === old.w && h === old.h && px === old.px && !this.rescale) return;
    this.rescale = false;
    const scale = this.cam.s * old.px,
      cx = (old.w / 2 - this.cam.x) / scale,
      cy = (old.h / 2 - this.cam.y) / scale;
    this.canvas.width = w;
    this.canvas.height = h;
    this.px = px;
    this.cam.s = this.snap(this.want);
    this.cam.x = w / 2 - cx * this.cam.s * px;
    this.cam.y = h / 2 - cy * this.cam.s * px;
    this.clampCam();
  }
  private ref = { w: 0, h: 0 };
  /** The scale a held resize is zooming the view towards (0 when none is). */
  private heldPx = 0;

  /** The most device pixels a CSS pixel the board draws at (Settings' Board
   * resolution; 0 for the screen's own). Fewer are cheaper; the browser
   * scales the canvas up. Changing it resizes on the next `resize`. */
  get maxDpr() {
    return this.dprCap;
  }
  set maxDpr(cap: number) {
    if (cap === this.dprCap) return;
    this.dprCap = cap;
    this.rescale = true;
  }
  private dprCap = 0;
  /** Device pixels a CSS pixel, within `maxDpr`. */
  get dpr() {
    const screen = window.devicePixelRatio || 1;
    return this.dprCap > 0 ? Math.min(screen, this.dprCap) : screen;
  }

  /** Crisp pixels: the board's scale (`px`) a whole number of art pixels'
   * worth of device pixels and the zoom stepping so every art pixel covers
   * the same whole number of device pixels, so outlines never change width
   * as the view zooms (the Mine's rule). Off, the zoom is smooth. */
  get crisp() {
    return this.crispOn;
  }
  set crisp(on: boolean) {
    if (on === this.crispOn) return;
    this.crispOn = on;
    this.rescale = true;
    if (this.ref.w) this.resize(this.ref.w, this.ref.h);
  }
  private crispOn = false;
  private rescale = false;
  /** The zoom asked for, which the crisp zoom steps round. */
  private want = 1;

  /** The zoom nearest `s` the view may take: with crisp pixels, a whole
   * number of device pixels an art pixel. */
  private snap(s: number, px = this.px) {
    if (!this.crisp) return s;
    // The fit (s = 1), then whole device pixels an art pixel above it.
    const b = px / ART, top = Math.floor(DefendRenderer.MAX_ZOOM * b) / b;
    const k = Math.round(s * b);
    if (k <= b) return 1;
    const step = Math.min(top, k / b);
    return Math.abs(step - s) <= Math.abs(1 - s) ? Math.max(1, step) : 1;
  }

  /** The whole board's size in canvas pixels, unzoomed. */
  get board() {
    return boardSize(this.px);
  }

  /** Client (CSS) point → canvas pixels. */
  private toCanvas(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * this.canvas.width, y: ((clientY - r.top) / r.height) * this.canvas.height };
  }

  /** Client point → board position in cells (through the camera). */
  toCell(clientX: number, clientY: number) {
    const p = this.toCanvas(clientX, clientY);
    return { fx: (p.x - this.cam.x) / this.cam.s / this.px, fy: (p.y - this.cam.y) / this.cam.s / this.px };
  }

  /** Board position in cells → client (CSS) point, through the camera. */
  toClient(fx: number, fy: number) {
    const r = this.canvas.getBoundingClientRect();
    const x = fx * this.px * this.cam.s + this.cam.x, y = fy * this.px * this.cam.s + this.cam.y;
    return { x: r.left + (x / (this.canvas.width || 1)) * r.width, y: r.top + (y / (this.canvas.height || 1)) * r.height };
  }

  /** Zoom by `factor`, keeping the board point under the client point fixed. */
  zoomAt(clientX: number, clientY: number, factor: number) {
    this.glide = null;
    this.moves++;
    const p = this.toCanvas(clientX, clientY);
    this.want = Math.max(1, Math.min(DefendRenderer.MAX_ZOOM, this.want * factor));
    const s = this.snap(this.want);
    const k = s / this.cam.s;
    this.cam.x = p.x - (p.x - this.cam.x) * k;
    this.cam.y = p.y - (p.y - this.cam.y) * k;
    this.cam.s = s;
    this.clampCam();
  }

  /** Counts the player's own pans and zooms, so a framing glide knows whether
   * the view was moved since (the building menu then leaves it there). */
  moves = 0;
  /** A camera glide in progress (the building menu framing a range): from
   * one view to another over `ms`, stepped at the start of each `draw`. */
  private glide: { from: CameraView; to: CameraView; t0: number; ms: number } | null = null;

  /** The camera as it stands, to glide back to later. */
  view(): CameraView {
    return { s: this.cam.s, x: this.cam.x, y: this.cam.y, want: this.want };
  }

  /** The view centring board point (`fx`, `fy`, cells) zoomed so `cells`
   * cells span `css` CSS pixels, within the zoom's limits and the board. */
  framing(fx: number, fy: number, cells: number, css: number): CameraView {
    const r = this.canvas.getBoundingClientRect(), k = this.canvas.width / (r.width || 1);
    const want = Math.max(1, Math.min(DefendRenderer.MAX_ZOOM, (css * k) / (Math.max(cells, 0.01) * this.px)));
    const s = this.snap(want), { W, H } = this.board, o = this.overscroll;
    let x = clampAxis(this.canvas.width / 2 - fx * this.px * s, this.canvas.width, W * s, o);
    let y = clampAxis(this.canvas.height / 2 - fy * this.px * s, this.canvas.height, H * s, o);
    if (this.crisp) { x = Math.round(x); y = Math.round(y); }
    return { s, x, y, want };
  }

  /** Canvas pixels the camera may show past the board's edges (the dark
   * beyond), so a framed building by the edge still has room for its menu. */
  private overscroll = 0;
  /** Lets the camera pan `css` CSS pixels past the board's edges. */
  setOverscroll(css: number) {
    const r = this.canvas.getBoundingClientRect();
    this.overscroll = Math.max(0, css) * (this.canvas.width / (r.width || 1));
  }
  /** Takes the overscroll away, gliding the view back onto the board over `ms`. */
  settle(ms: number) {
    this.overscroll = 0;
    const { W, H } = this.board, v = this.view();
    v.x = clampAxis(v.x, this.canvas.width, W * v.s);
    v.y = clampAxis(v.y, this.canvas.height, H * v.s);
    if (this.crisp) { v.x = Math.round(v.x); v.y = Math.round(v.y); }
    this.glideTo(v, ms);
  }

  /** Eases the camera to `to` over `ms` (at once for 0). */
  glideTo(to: CameraView, ms: number) {
    if (ms <= 0) { this.glide = null; this.setView(to); return; }
    this.glide = { from: this.view(), to, t0: performance.now(), ms };
  }

  private setView(v: CameraView) {
    this.cam.s = v.s;
    this.cam.x = v.x;
    this.cam.y = v.y;
    this.want = v.want;
  }

  /** Moves a glide on to now; `draw` calls it, and so may anything placed over the board first. */
  stepGlide() {
    const g = this.glide;
    if (!g) return;
    const t = Math.min(1, (performance.now() - g.t0) / g.ms), e = 1 - (1 - t) * (1 - t) * (1 - t);
    if (t >= 1) { this.glide = null; this.setView(g.to); this.clampCam(); return; }
    // Zoom eases in log space so it feels even; the board point at the
    // view's middle travels in a straight line between the two views.
    const s = g.from.s * Math.pow(g.to.s / g.from.s, e);
    const w = this.canvas.width / 2, h = this.canvas.height / 2;
    const cx0 = (w - g.from.x) / g.from.s, cy0 = (h - g.from.y) / g.from.s;
    const cx1 = (w - g.to.x) / g.to.s, cy1 = (h - g.to.y) / g.to.s;
    this.cam.s = s;
    this.cam.x = w - (cx0 + (cx1 - cx0) * e) * s;
    this.cam.y = h - (cy0 + (cy1 - cy0) * e) * s;
  }

  /** Pan by a client-pixel delta. */
  panBy(dx: number, dy: number) {
    this.glide = null;
    this.moves++;
    const r = this.canvas.getBoundingClientRect();
    this.cam.x += (dx / r.width) * this.canvas.width;
    this.cam.y += (dy / r.height) * this.canvas.height;
    this.clampCam();
  }

  resetCam() {
    this.glide = null;
    this.moves++;
    this.cam.s = this.want = 1;
    this.cam.x = this.cam.y = 0;
    this.clampCam();
  }

  private clampCam() {
    const { W, H } = this.board;
    this.cam.x = clampAxis(this.cam.x, this.canvas.width, W * this.cam.s, this.overscroll);
    this.cam.y = clampAxis(this.cam.y, this.canvas.height, H * this.cam.s, this.overscroll);
    // Art pixels start on whole device pixels.
    if (this.crisp) {
      this.cam.x = Math.round(this.cam.x);
      this.cam.y = Math.round(this.cam.y);
    }
  }

  /** The next city drawn is an edit the player just made (a building
   * placed, moved or taken up, a city tile placed or moved): what it
   * replaced dissolves and what it made falls into place. */
  arrive() {
    this.arriveNext = true;
  }

  draw(map: CityMap, sim: DefendSim | null, overlay: Overlay | null, opts: DrawOptions) {
    this.stepGlide();
    this.frameNow = opts.now;
    this.motion = !opts.reduceMotion;
    const sky = worldSky();
    this.worldLighting = !!sky;
    if (sky) opts = { ...opts, sun: sky.sun, tint: sky.tint, night: sky.night, weather: opts.weather ?? { rain: false, clear: true } };
    // The shared darkness value also rises at sunset/dusk/dawn. Blight's
    // halo belongs only to night; leave all other world lighting untouched.
    const blightNight = sky && sky.phase !== "night" ? 0 : opts.night;
    this.lit = false;
    if (sim && opts.collapsed) sim = this.collapse.view(sim,map,opts.collapsed);
    const start = opts.timings ? performance.now() : 0;
    this.timings.entityMs = this.timings.effectsMs = this.timings.terrainMs = this.timings.lightingMs = 0;
    const area = opts.area ?? "moss";
    if (area !== this.area) {
      this.previousArea = sim && map === this.map ? this.area : null;
      this.previousWeather = this.lastWeather;
      this.area = area;
      this.areaChangedAt = opts.now;
      this.previousKey = "";
    }
    setParkClimate(parkClimateOf(this.area));
    this.areaMix = this.previousArea ? areaFade(opts.now - this.areaChangedAt, opts.reduceMotion) : 1;
    if (!sim) { this.areaMix = 1; this.previousArea = null; }
    if (sim) { this.warm = null; this.prepareNext(map, sim, opts); }
    else { this.warmSun = this.worldLighting ? opts.sun : undefined; this.warmDesert(map, !!opts.hdSand); }
    if (this.areaMix === 1) this.previousArea = null;
    this.lastWeather = opts.weather;
    this.protectCombat = this.darkDrain.prepare(sim, opts.now, blightNight);
    this.refreshLayer(map, sim, opts.looks);
    if (opts.timings) this.timings.terrainMs = performance.now() - start;
    // Still air: the wind reaches the grass and trees only near enemies.
    stirWind(sim?.enemies ?? [], this.lastNow ? Math.min(0.25, (opts.now - this.lastNow) / 1000) : 0);
    // Beyond the board's edges: the area's impassable wilds (`wilds.ts`).
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    // The city layer is opaque and covers the board, so the dark beyond and
    // the wilds are painted only round it (a pixel under its edge), a strip
    // at a time: one rectangle clip each keeps their pixels exactly as before.
    for (const strip of this.beyondStrips()) {
      this.ctx.save();
      this.ctx.beginPath();
      this.ctx.rect(strip.x, strip.y, strip.w, strip.h);
      this.ctx.clip();
      {
        const w = sim ? opts.weather : null, still = opts.reduceMotion || !(opts.effects ?? true);
        this.wilds.draw(this.ctx, {
          area: this.area, px: this.px, cam: this.cam, night: opts.night, now: opts.now, beyond: BEYOND,
          grassWind: sim && opts.weather?.rain ? "rain" : opts.weather ? "cloud" : "calm",
          treeWind: still ? 0 : w?.rain ? 2 : w && !w.clear ? 1.4 : 1,
          reduceMotion: opts.reduceMotion, effects: opts.effects ?? true,
          forest: hasForest(this.area) && this.forest.forestPlan ? { plan: this.forest.forestPlan, damage: this.forest.damage } : null,
          sand: sim && drifting(sim.atmosphere?.mode ?? null) ? { trails: sim.trails?.style === "sand" ? sim.trails : null } : null,
          caves: hasCrystalCaves(this.area) ? { trails: crystalCavesPlan(map).trails, day: shaftLight(this.worldLighting ? opts.sun : undefined).day } : null,
          forge: hasEmberForge(this.area) ? { trails: emberForgePlan(map).trails } : null,
          vault: hasFrozenVault(this.area) ? { trails: frozenVaultPlan(map).trails } : null,
          sky: hasAstral(this.area) ? { keep: skyKeep(map) } : null,
          // The day's tint, as the board takes it (in battle, or by night).
          tint: sim || opts.night > .001 ? opts.tint : undefined,
          // The board's own darkness, which the wilds' night meets at its edge.
          dark: (() => {
            if (!opts.weather || !(sim || opts.night > .001)) return undefined;
            const a = ambientFor(opts.weather, opts.night, this.previousArea ? this.previousWeather : null, this.areaMix);
            return opts.sun ? a.alpha * Math.min(1, opts.night * 3) : a.alpha;
          })(),
        });
      }
      this.ctx.restore();
    }
    this.douse(sim, opts);
    const dt = this.lastNow ? (opts.now - this.lastNow) / 1000 : 0;
    this.lastNow = opts.now;
    this.lighting.solarTime = sky?.time ?? null;
    this.cityLife.sync(map, sim, hasForest(this.area), opts.watchmen);
    const lifeDt = sim ? (sim === this.lifeSim ? Math.max(0, sim.time - this.lifeTime) : 0) : dt;
    this.lifeSim = sim; this.lifeTime = sim?.time ?? 0;
    this.fences.sync(map);
    this.cityLife.fenced(this.fences.sections);
    this.cityLife.update(lifeDt, sky?.time ?? 0, sky ? torchLevel(sky.time,0) > .5 : opts.night > .5, opts.reduceMotion, sim?.enemies ?? []);
    this.updateLivestock(map, sim, opts, lifeDt);
    // A new battle starts the welcome afresh (its pennants with it).
    if (sim && sim !== this.festSim) this.festivities.reset();
    this.festSim = sim;
    this.festivities.sync(map, sim, this.cityLife.solid);
    this.festivities.update(dt);
    const cityStart = opts.timings ? performance.now() : 0;
    this.drawCity(map, sim, opts, dt);
    if (opts.timings) this.timings.terrainMs += performance.now() - cityStart;
    if (!sim && sky && opts.weather && opts.night > .001) {
      this.lighting.update(this.cityLife.solid, [], standing(map, null));
      if(opts.tint?.strength) { this.ctx.save(); this.ctx.globalCompositeOperation='soft-light'; this.ctx.globalAlpha=opts.tint.strength; this.ctx.fillStyle=opts.tint.color; this.ctx.fillRect(0,0,this.board.W,this.board.H); this.ctx.restore(); }
      this.drawLighting(map, null, opts.weather, opts); this.lit = true;
    }
    if (sim) this.advanceWizard(sim);
    if (sim) this.drawBattle(map, sim, opts);
    if (sim) this.atmosphere.draw(this.ctx, this.px, sim, opts.reduceMotion, opts.effects ?? true, opts.night, MARGIN);
    // Snow sits above terrain but below enemies, defenders, projectiles and
    // health bars: blizzards are dense without erasing combat silhouettes.
    if (sim && !opts.reduceMotion && (opts.effects ?? true)) {
      const old = this.previousArea ? this.previousWeather : null;
      const alpha = (opts.weather?.snow ? this.areaMix : 0) + (old?.snow ? 1 - this.areaMix : 0);
      if (alpha) {
        this.ctx.save(); this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.globalAlpha = alpha;
        this.snow.update(dt, this.canvas.width, this.canvas.height, opts.weather?.blizzard ? 1 : opts.night);
        this.snow.draw(this.ctx, this.px); this.ctx.restore();
      }
    }
    this.drawKeepFlag(map, sim, opts);
    this.snapOverhangs(map);
    if (sim) this.drawBattleUnits(sim, opts.weather && !(opts.sun && opts.night === 0) ? this.burning ?? (() => 1) : null, opts);
    if (this.lit) this.lighting.drawUnitShadows(this.ctx, this.px, this.cityLife.visible, .65);
    drawCityLife(this.ctx, this.px, this.cityLife, sky?.time ?? 0, opts.now, opts.reduceMotion);
    drawFestivities(this.ctx, this.px, this.festivities, opts.now, opts.reduceMotion);
    drawMineFolk(this.ctx, this.px, map.buildings, (b) => !sim || sim.intact(b), opts.now, opts.reduceMotion, opts.looks, angled());
    this.coverOverhangs();
    // Up on their decks, over the overhangs that hide what walks behind.
    drawNestArchers(this.ctx, this.px, map.buildings, (b) => !sim || sim.intact(b), sim, opts.now, opts.reduceMotion, angled());
    opts.scenery?.(this.ctx, this.px);
    this.frameBeneath = null;
    this.drawTrees(map, sim, opts, dt);
    this.drawForest(sim, opts, dt);
    this.drawMagicForest(sim, opts);
    this.drawCaveGlow(opts);
    this.drawForgeGlow(opts);
    this.drawVaultGlow(opts);
    this.drawNadirGlow(opts);
    this.drawAstralGlow(opts);
    this.drawPalaceGlow(opts);
    this.drawMistwood(sim, opts);
    this.frameBeneath = null;
    // The mountains' long shadows past the board, over the field too (the
    // Mistwood has none: its wilds are forest; nor the Nadir, over the void).
    if (!hasMistwood(this.area) && !hasNadir(this.area) && !hasAstral(this.area)) this.wilds.drawShade(this.ctx, { px: this.px, cam: this.cam, night: opts.night, sand: drifting(sim?.atmosphere?.mode ?? null) });
    this.ghosts.watch(sim, opts.now / 1000);
    this.ghosts.draw(this.ctx, this.px, opts.now / 1000, opts.reduceMotion);
    if (opts.effects ?? true) this.drawSmoke(map, sim, opts);
    // An edit's buildings falling into place, over all on the ground.
    if (this.arrival) {
      this.arrival.drawFalling(this.ctx, this.px, opts.now, this.arrival.omit.size > 0);
      if (!this.arrival.omit.size && this.arrival.done(opts.now)) this.arrival = null;
    }
    // Cloudborne palaces sail over everything on the ground.
    this.sky.draw(this.ctx, this.px, map, sim, opts.looks, { now: opts.now, dt, reduceMotion: opts.reduceMotion, night: opts.night });
    // Rain is world scenery too: wash it before the visibility/UI overlays.
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (sim && !opts.reduceMotion) {
      const old = this.previousArea ? this.previousWeather : null;
      const rainAlpha = (opts.weather?.rain ? this.areaMix : 0) + (old?.rain ? 1 - this.areaMix : 0);
      this.ctx.save();
      if (rainAlpha) { this.ctx.globalAlpha = rainAlpha; this.drawRain(dt); }
      this.ctx.restore();
    }
    this.ctx.restore();
    this.darkDrain.draw(this.ctx, this.px, sim, opts.now, blightNight, this.protectCombat ? this.actors : null, this.actorsVersion, this.actorsBounds);
    if (sim) this.outline?.drawContours(this.ctx, opts.reduceMotion ? 0 : opts.now / 1000, !!opts.pixelPortals);
    if (sim && this.lit && opts.sheen !== false) this.outline?.shineContours(this.ctx, this.lighting);
    // Health bars over the trees and contours, live each frame (not cached with combat).
    if (sim && opts.healthbars !== "never") drawRebuildBars({ c: this.ctx, px: this.px }, sim, opts.reduceMotion);
    if (sim && opts.healthbars) drawHealthbars({ c: this.ctx, px: this.px }, sim, opts.healthbars, opts.reduceMotion);
    this.drawIcons(map, sim, opts);
    opts.markers?.(this.ctx,this.px);
    this.rallyFlag.draw(this.ctx, this.px, sim, sim?.warBanner?.flag && !opts.hideBanner ? sim.warBanner : null, opts);
    if (sim?.warBanner && !sim.warBanner.flag && !opts.hideBanner) drawWarBanner(this.ctx, this.px, sim.warBanner, bannerReach(sim), { t: opts.now / 1000, reduceMotion: opts.reduceMotion });
    if (sim) this.wizard.drawFire(this.ctx, this.px);
    if (!!opts.shimmer !== this.shimmerOpen) {
      this.shimmerOpen=!!opts.shimmer;
      if(this.shimmerOpen)this.shimmerOpened=opts.now;
      else this.shimmerClosed=opts.now;
    }
    if(opts.highlight) {
      const paint=(c:CanvasRenderingContext2D,b:Building)=>paintStanding(c,ART,map,b,this.area,opts.looks);
      drawHighlights(this.ctx,this.px,map,opts.highlight,paint,opts.looks,sim?(b)=>sim.intact(b):undefined);
    } else if(!opts.reduceMotion) {
      const fade=this.shimmerOpen?1:closeFade((opts.now-this.shimmerClosed)/1000);
      if(fade>0) {
        const clock=this.shimmerOpen?opts.now:this.shimmerClosed;
        const paint=(c:CanvasRenderingContext2D,b:Building)=>paintStanding(c,ART,map,b,this.area,opts.looks);
        const alpha=flashAlpha((clock-this.shimmerOpened)/1000)*fade;
        if(alpha>0)drawShimmerFlash(this.ctx,this.px,map,alpha,paint,opts.looks);
        else drawShimmer(this.ctx,this.px,map,clock-this.shimmerOpened-1200,paint,opts.looks,fade);
      }
    }
    const orders=sim??opts.orders;
    if(orders)drawBuildingOrders(this.ctx,this.px,map,orders,opts.now,opts.reduceMotion);
    if (opts.inspect) drawInspect(this.ctx, this.px, map, sim, opts.inspect.id, opts.inspect.armed, opts.now, opts.reduceMotion, opts.inspect.aim);
    this.drawEditing(overlay, opts.grid, opts.gridColor);
    if (opts.lifting) drawLifting(this.ctx, this.px, opts.lifting.tile, opts.lifting.t);
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (opts.timings) this.timings.effectsMs = performance.now() - start - this.timings.terrainMs - this.timings.entityMs;
  }

  /** Ahead of a desert battle, while the player builds: the dunes' tables
   * and the sand trails' art its first frame would make (a second's work),
   * a step at a time when the page is idle. The battle's fresh city plans
   * the same trails over the same ground and finds them made. */
  private warm: { map: CityMap; hd: boolean; phase: number; step: number; plan: TrailPlan | null } | null = null;
  /** The sky's sun as the board last took it. */
  private warmSun: DrawOptions['sun'];
  /** The next area's ground past the board (and in the desert its sand),
   * painted in idle time through the last wave before it, so the battle
   * doesn't stall as it crosses over. */
  private ahead: { map: CityMap; area: AreaId; run: (ms: number) => void } | null = null;
  private prepareNext(map: CityMap, sim: DefendSim, opts: DrawOptions) {
    const covered = (a: AreaId) => hasForest(a) || hasMagicForest(a) || hasCrystalCaves(a) || hasEmberForge(a) || hasMistwood(a) || hasNadir(a) || hasAstral(a) || hasPalace(a);
    if (sim.unitTester) return;
    // Through the last two waves before it.
    const soon = areaForWave(sim.wave + 1).id, area = soon !== this.area ? soon : areaForWave(sim.wave + 2).id;
    if (area === this.area) return;
    if (this.ahead?.map === map && this.ahead.area === area) {
      // A slice every frame too, so it's ready in time when there's no idle time.
      this.ahead.run(3);
      return;
    }
    const hd = !!opts.hdSand, sun = this.worldLighting ? opts.sun : undefined, style = trailStyle(area);
    let phase = 0, step = 0, roads: TrailPlan | null = null;
    const a = this.ahead = { map, area, run: (ms: number) => {
      if (this.ahead !== a || phase < 0) return;
      let more = true;
      if (phase === 0) { roads = style === "road" || style === "cave" || style === "ember" || (style === "sand" && hasFrozenVault(area)) ? trailPlan(map, style) : null; more = false; }
      else if (phase === 1) more = this.wilds.prepare(hasForest(area), area, roads, ms, hasAstral(area) ? skyKeep(map) : undefined);
      // The flagstones' relief masks, unless grass or cavern floor hides
      // them on both sides of the crossing (they show through its fade).
      else if (phase === 2) more = !(covered(area) && covered(this.area)) && this.relief.prepare(map, this.px, this.board.W, this.board.H, area, ms);
      // The Crystal Caves' floor.
      else if (phase === 3) more = (hasCrystalCaves(area) && this.caves.prepare(map, ms)) || (hasEmberForge(area) && this.forge.prepare(map, ms)) || (hasMistwood(area) && this.mistwood.prepare(map, ms)) || (hasFrozenVault(area) && this.vault.prepare(map, ms)) || (hasNadir(area) && this.nadir.prepare(map, ms)) || (hasAstral(area) && this.astral.prepare(map, ms)) || (hasPalace(area) && this.palace.prepare(map, ms));
      else if (style !== "sand" || !map.trails) { phase = -1; return; }
      // The desert's dunes (or the Vault's snow) and its trails, as its
      // build phase warms them.
      else if (phase === 4) more = warmDunes(hd, sun, step, driftLookFor(area));
      else if (phase === 5) { if (step === 0) roads = trailPlan(map, "sand"); else trailField(roads!); more = step === 0; }
      else if (phase === 6) more = warmBoardSand(map, roads!, step);
      else if (phase === 7) more = this.wilds.warmSand(roads, step);
      else { phase = -1; return; }
      if (more) step++;
      else { phase++; step = 0; }
    } };
    if (typeof requestIdleCallback !== "function") return;
    const idle = (deadline: IdleDeadline) => {
      if (this.ahead !== a || phase < 0) return;
      a.run(Math.max(2, Math.min(8, deadline.timeRemaining())));
      requestIdleCallback(idle, { timeout: 300 });
    };
    requestIdleCallback(idle, { timeout: 300 });
  }

  private warmDesert(map: CityMap, hd: boolean) {
    if (typeof requestIdleCallback !== "function" || !map.trails || trailStyle(this.area) !== "sand") return;
    if (this.warm && this.warm.map === map && this.warm.hd === hd) return;
    const w = this.warm = { map, hd, phase: 0, step: 0, plan: null as TrailPlan | null };
    const run = () => {
      if (this.warm !== w) return;
      let more = true;
      if (w.phase === 0) more = warmDunes(hd, this.warmSun, w.step, driftLookFor(this.area));
      else if (w.phase === 1) { if (w.step === 0) w.plan = trailPlan(map, "sand"); else trailField(w.plan!); more = w.step === 0; }
      else if (w.phase === 2) more = warmBoardSand(map, w.plan!, w.step);
      else if (w.phase === 3) more = this.wilds.warmSand(w.plan, w.step);
      else return;
      if (more) w.step++;
      else { w.phase++; w.step = 0; }
      requestIdleCallback(run);
    };
    requestIdleCallback(run);
  }

  /** The canvas less the board's inside, one device pixel in from each
   * edge so its rounded rim is still painted under: up to four rectangles
   * (above, below, left and right of it), the whole canvas when the board is
   * smaller than that. Nothing is lost: the opaque city layer covers the rest. */
  private beyondStrips() {
    const { W, H } = this.board, cw = this.canvas.width, ch = this.canvas.height;
    const x0 = Math.max(0, Math.ceil(this.cam.x) + 1), y0 = Math.max(0, Math.ceil(this.cam.y) + 1);
    const x1 = Math.min(cw, Math.floor(this.cam.x + W * this.cam.s) - 1), y1 = Math.min(ch, Math.floor(this.cam.y + H * this.cam.s) - 1);
    if (x1 <= x0 || y1 <= y0) return [{ x: 0, y: 0, w: cw, h: ch }];
    return [
      { x: 0, y: 0, w: cw, h: y0 }, { x: 0, y: y1, w: cw, h: ch - y1 },
      { x: 0, y: y0, w: x0, h: y1 - y0 }, { x: x1, y: y0, w: cw - x1, h: y1 - y0 },
    ].filter((r) => r.w > 0 && r.h > 0);
  }

  /** The buildings' icons, while the board shows them (`badgesOnBoard`),
   * drawn at the screen's own pixels and faded as the camera zooms out. */
  private drawIcons(map: CityMap, sim: DefendSim | null, opts: DrawOptions) {
    if (!badgesOnBoard()) return;
    const ctx = this.ctx, s = this.cam.s;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, Math.round(this.cam.x), Math.round(this.cam.y));
    ctx.globalAlpha = iconFade(s);
    paintBoardIcons(ctx, this.px * s, map, sim, opts.looks, this.arrival?.omit);
    ctx.restore();
  }

  /** The building grid (brighter during a drag) and the drag's overlay. */
  private drawEditing(overlay: Overlay | null, grid: number, color?: GridColor) {
    if (grid > 0) drawGrid(this.ctx, this.px, overlay ? Math.min(1, grid * 1.8) : grid, color);
    if (overlay) drawOverlay(this.ctx, this.px, overlay);
  }

  /** The city layer through the camera, the live park grass and ponds over
   * it, and the park fences. */
  private drawCity(map: CityMap, sim: DefendSim | null, opts: DrawOptions, dt: number) {
    const ctx = this.ctx;
    ctx.setTransform(this.cam.s, 0, 0, this.cam.s, this.cam.x, this.cam.y);
    ctx.imageSmoothingEnabled = !pixelArtOn() && this.cam.s / this.layerScale < 1;
    const { W, H } = this.board;
    ctx.drawImage(this.layer, 0, 0, W, H);
    if (this.previousArea && this.previousLayer) {
      ctx.save();
      ctx.globalAlpha = 1 - this.areaMix;
      ctx.drawImage(this.previousLayer, 0, 0, W, H);
      ctx.restore();
    }
    ctx.imageSmoothingEnabled = false;
    const omit = this.arrival?.omit;
    drawSpikeThrusts(ctx, this.px, map, sim);
    const feet = this.drawParkLife(map, sim, opts, dt);
    // The forest's grass, dirt, rocks and shadows outside the walls, and
    // the grass's live blades.
    this.forest.sync(map, sim);
    this.forest.setSun(this.worldLighting ? opts.sun : undefined);
    this.forest.drawFloor(ctx, this.px, this.forestShare());
    this.forest.drawWater(ctx, this.px, opts.now, this.forestShare(), opts.reduceMotion);
    if (sim && this.forestShare() > 0) {
      ctx.save(); ctx.globalAlpha *= this.forestShare();
      this.deadForest.draw(ctx, this.px, sim.blight, sim.time, forestTurfAt, shadedAt, this.forest.floorVersion);
      ctx.restore();
    }
    // The Magic Forest's clovers and its trees' shadows.
    const magic = this.magicShare();
    if (magic > 0) {
      this.magic.sync(map);
      this.magic.drawFloor(ctx, this.px, magic);
    }
    // The Crystal Caves' gravel, rocks, ponds, crystals and mushrooms.
    const caves = this.cavesShare();
    if (caves > 0) {
      this.caves.sync(map);
      this.caves.drawFloor(ctx, this.px, caves, shaftLight(this.worldLighting ? opts.sun : undefined));
    }
    // The Ember Forge's cinders, fissures, lava pools and what stands on them.
    const forge = this.forgeShare();
    if (forge > 0) {
      this.forge.sync(map);
      this.forge.drawFloor(ctx, this.px, forge);
    }
    // The Mistwood's moss, roots, wells and what stands on them.
    const wood = this.mistShare();
    if (wood > 0) {
      this.mistwood.sync(map);
      this.mistwood.drawFloor(ctx, this.px, wood);
    }
    // The Nadir's black ground and what stands on it, its eyes watching and
    // its stones hovering.
    const nadir = this.nadirShare();
    if (nadir > 0) {
      this.nadir.sync(map);
      this.nadir.drawFloor(ctx, this.px, nadir);
      this.nadir.drawLive(ctx, this.px, { now: opts.now, alpha: nadir, still: opts.reduceMotion, walkers: feet });
    }
    // The Astral Sanctuary's meadow and what stands on it, its islets
    // hovering over the grass.
    const astral = this.astralShare();
    if (astral > 0) {
      this.astral.sync(map);
      this.astral.drawFloor(ctx, this.px, astral);
      this.astral.drawLive(ctx, this.px, { now: opts.now, alpha: astral, still: opts.reduceMotion });
    }
    // The Blight Prince's palace: its floor, half laid, and what stands on it.
    const palace = this.palaceShare();
    if (palace > 0) {
      this.palace.sync(map);
      this.palace.drawFloor(ctx, this.px, palace);
    }
    this.river.sync(map);
    this.river.draw({
      c: ctx, px: this.px, now: opts.now, dt, rain: !!(sim && opts.weather?.rain), cold: sim?.cold ?? !!opts.weather?.snow, thawed: sim?.thawedPonds,
      walkers: feet, reduceMotion: opts.reduceMotion || !(opts.effects ?? true),
    });
    // The desert's dunes lie on the ground under the battle's darkness and
    // tint, so night darkens them and the day's light turns over them.
    const desert = drifting(sim?.atmosphere?.mode ?? null);
    if (sim && desert) this.atmosphere.drawGround(ctx, this.px, sim, opts.reduceMotion, opts.effects ?? true, this.worldLighting ? opts.sun : undefined, !!opts.hdSand);
    const covered = this.forestShare() > 0 || magic > 0 || caves > 0 || forge > 0 || wood > 0 || nadir > 0 || astral > 0 || palace > 0 || desert;
    if (covered) {
      this.drawFaces();
      paintSpikePoints(ctx, this.px, map, sim);
    }
    // The Highlands' ice, pillars, rune stones, relics and huts, standing out
    // of the snow (in front of the wall's hanging faces).
    const vault = this.vaultShare();
    if (vault > 0) {
      this.vault.sync(map);
      this.vault.drawFloor(ctx, this.px, vault);
      // Its huts, which fall when a blast hits them or someone walks
      // through them.
      this.vault.drawHuts(ctx, this.px, vault, {
        battle: sim, wave: sim?.wave ?? 0, time: sim?.time ?? 0, walkers: feet, blasts: sim?.effects ?? [],
        now: opts.now, still: opts.reduceMotion, effects: opts.effects ?? true,
      });
    }
    if ((opts.effects ?? true) && this.forestShare() > 0) {
      this.forestGrass.sync(this.forest.forestPlan!);
      this.forestGrass.draw({
        damage: this.forest.damage, blight: sim?.blight,
        c: ctx, px: this.px, now: opts.now, dt, reduceMotion: opts.reduceMotion, alpha: this.forestShare(),
        wind: sim && opts.weather?.rain ? "rain" : opts.weather ? "cloud" : "calm",
        walkers: feet,
        faced: this.faced, hangRows: Math.ceil(ART * FACE_HANG),
      });
    }
    // Angle view: what stands lifted over the open ground, over its floor and grass.
    // An outpost's wooden fences stand on the forest's grass (in Angle
    // view under what rises over them from the lots south of them).
    const fenced = this.forestShare() > 0;
    if (fenced && angled()) paintFences(ctx, this.px, map, sim, true);
    if (covered) paintOpenLifts(ctx, this.px, map, sim, this.area, opts.looks, this.arrival?.omit);
    drawBallistas(ctx, this.px, omit?.size ? { ...map, buildings: map.buildings.filter((b) => !omit.has(b.id)) } : map, sim, sim ? sim.bonuses.gate : opts.gate);
    if (fenced && !angled()) paintFences(ctx, this.px, map, sim, true);
    // The gates swing over the grass.
    this.drawGates(map, sim, opts, dt);
    // Park fences sit on the ground layer, under the lighting and units.
    this.fences.sync(map);
    if (sim) this.fences.update(sim);
    this.fences.draw(ctx, this.px, this.arrival?.fences(opts.now));
    // The parks' cows, sheep and goats, inside their fences.
    if (opts.effects ?? true) drawLivestock(ctx, this.px, this.livestock.animals, opts.now);
    // Angle view: what rises over a park's fence from the lots south of it stands in front of it.
    if (angled() && this.fences.sections.length) paintOpenLifts(ctx, this.px, map, sim, this.area, opts.looks, this.arrival?.omit, this.fences.sections.filter((s) => !s.broken));
    // A new park's bare earth, where its grass hasn't grown yet.
    this.arrival?.drawCover(ctx, this.px, opts.now);
    if (this.worldLighting && opts.sun) this.sunlight.draw(ctx, this.px, map, sim, opts.sun, opts.looks);
    // What the last edit replaced, dissolving.
    this.arrival?.drawVanish(ctx, this.px, opts.now);
    // Magic boats' water over the ground, sinking what it reaches.
    if (sim) this.floods.draw({ c: ctx, px: this.px, sim, area: this.area, rain: !!opts.weather?.rain, reduceMotion: opts.reduceMotion, reflections: opts.effects ?? true, layer: this.layer, layerScale: this.layerScale });
  }

  /** The wall's brick faces hang over the open ground south of it, which
   * the forest's floor covers: copied back over it from the city layer
   * (and the fading one), exactly as they were painted. */
  private drawFaces() {
    const ctx = this.ctx, k = this.layerScale, P = this.px * k, hang = Math.round(P * FACE_HANG);
    const copy = (layer: HTMLCanvasElement) => {
      for (const f of this.faces) {
        const sx = Math.round(f.x0 * P), sy = Math.round(f.y * P), sw = Math.round(f.x1 * P) - sx;
        ctx.drawImage(layer, sx, sy, sw, hang, sx / k, sy / k, sw / k, hang / k);
      }
    };
    copy(this.layer);
    if (this.previousArea && this.previousLayer) {
      ctx.save();
      ctx.globalAlpha = 1 - this.areaMix;
      copy(this.previousLayer);
      ctx.restore();
    }
  }

  /** The city gates swing open while any of the city's people plan to pass through
   * them, and shut behind them; the layer shows them shut (a wooden
   * gate's leaves, shut or not, are drawn here over its posts). */
  private drawGates(map: CityMap, sim: DefendSim | null, opts: DrawOptions, dt: number) {
    for (const b of map.buildings) {
      if (b.kind !== "gate" || !b.gate || this.arrival?.omit.has(b.id)) continue;
      if (sim && !sim.intact(b)) {
        this.gateOpen.delete(b.id);
        continue;
      }
      // Open while the sim holds it open to the enemy too, or someone has a route through it.
      const near = !!(sim && (sim.gateOpen.has(b.id) || peopleAt(sim, b))) || this.cityLife.nearGate(b);
      const was = this.gateOpen.get(b.id) ?? 0;
      const open = opts.reduceMotion ? (near ? 1 : 0) : Math.max(0, Math.min(1, was + (near ? 2.5 : -1.5) * Math.min(dt, 0.1)));
      this.gateOpen.set(b.id, open);
      const frame = Math.round(open * (GATE_FRAMES - 1));
      if (!frame && !b.woodGate) continue;
      const r = gateArtRect(b), px = this.px;
      // A wooden gate's art stands taller in Angle view, its faces hung below.
      const up = liftPx(b, px) + woodGateLift(b, px), x = Math.round(r.x * px), y = Math.round(r.y * px) - up;
      // In Angle view a stone gate is its block model, its depth above its rect.
      const slant = angled() && !b.woodGate;
      const art = gateSpriteOf(b, frame, stageOf(sim, b), slant ? this.area : undefined);
      if (art && slant) drawSprite(this.ctx, art, x, y, Math.round((r.x + r.w) * px) - x, Math.round((r.y + r.h) * px) - y);
      else if (art) this.ctx.drawImage(art, x, y, Math.round((r.x + r.w) * px) - x, Math.round((r.y + r.h) * px) - liftPx(b, px) - y);
    }
  }

  /** The parks' herds graze, flee and fall in step with the battle; a new
   * battle, or the end of one, restocks them. */
  private updateLivestock(map: CityMap, sim: DefendSim | null, opts: DrawOptions, dt: number) {
    this.fences.sync(map);
    this.livestock.sync(map, this.fences.sections);
    if (sim !== this.stockSim) {
      if (this.stockSim !== undefined) this.livestock.restock();
      this.stockSim = sim;
    }
    if (!this.livestock.animals.length) return;
    this.livestock.update(dt, {
      night: opts.night, still: opts.reduceMotion,
      enemies: sim?.enemies ?? [],
      threat: (e) => (e.raidProxy ? null : { x: e.x, y: e.y, size: enemySize(e), flying: enemyFlying(e) }),
      blasts: sim ? sim.effects.filter((f) => f.kind === "boom") : [],
    });
  }

  /** Pond drips, rings and reflections, then the grass swaying and parting
   * around everyone walking through the parks. */
  private drawParkLife(map: CityMap, sim: DefendSim | null, opts: DrawOptions, dt: number): Walker[] {
    const rain = !!(sim && opts.weather?.rain);
    this.water.sync(map);
    this.water.ducks.fall = this.arrival ? this.arrival.duck(opts.now) : null;
    const feet = [...(sim ? walkers(sim) : []), ...this.cityLife.visible];
    if (sim?.cold || opts.weather?.snow || (opts.effects ?? true)) this.water.draw({ c: this.ctx, px: this.px, now: opts.now, rain, cold: sim?.cold ?? !!opts.weather?.snow, thawedPonds: sim?.thawedPonds, night: opts.night, walkers: feet, reduceMotion: opts.reduceMotion, layer: this.layer, layerScale: this.layerScale });
    if (sim) {
      if (map !== this.deadParkMap) {
        this.deadParkMap = map; this.deadParkWater = [];
        for (let i = 0; i < map.type.length; i++) if (map.type[i] === CellType.WATER) this.deadParkWater.push(pondDisc(i % CELLS_W, Math.floor(i / CELLS_W), 1));
      }
      const ground = groundArt(map);
      this.deadPark.draw(this.ctx, this.px, sim.blight, sim.time, (x, y) => {
        const cx = Math.floor(x / ART), cy = Math.floor(y / ART);
        return (map.type[cellIndex(cx, cy)] === CellType.PARK || parkTurfAt(ground, x, y))
          && !bareAt(ground, x, y) && pondField(this.deadParkWater, (x + .5) / ART, (y + .5) / ART) < -.04;
      }, undefined, sim.mapVersion);
    }
    if (!(opts.effects ?? true)) return feet;
    this.grass.sync(map);
    this.grass.draw({
      c: this.ctx, px: this.px, now: opts.now, dt, reduceMotion: opts.reduceMotion,
      wind: rain ? "rain" : opts.weather ? "cloud" : "calm",
      walkers: feet, blight: sim?.blight,
    });
    return feet;
  }

  /** What a battle lays over the city before its units: damage, and in
   * weather (battles are always under cloud, so the city's lights are always
   * lit) unit shadows, the overcast and the torchlight. */
  private drawBattle(map: CityMap, sim: DefendSim, opts: DrawOptions) {
    const weather = opts.weather;
    this.drawBattleGround(map, sim, weather, opts.night, opts.sun);
    // Scaffolding over the rubble masons are rebuilding, lit with the ground.
    trackRebuilds(sim, opts.reduceMotion);
    drawScaffolds({ c: this.ctx, px: this.px }, sim);
    if (opts.tint?.strength) {
      this.ctx.save();
      this.ctx.globalCompositeOperation = 'soft-light';
      this.ctx.globalAlpha = opts.tint.strength;
      this.ctx.fillStyle = opts.tint.color;
      this.ctx.fillRect(0, 0, this.board.W, this.board.H);
      this.ctx.restore();
    }
    if (!weather) return;
    if (opts.sun && opts.night === 0) return;
    const { W, H } = this.board;
    const overcast = (w: Weather) => w.clear ? .04 : w.rain ? .3 : .18;
    const strength = overcast(weather);
    const old = this.previousArea && this.previousWeather ? overcast(this.previousWeather) : strength;
    Rain.overcast(this.ctx, old + (strength - old) * this.areaMix, W, H);
    if (!this.lightingOn) return;
    const start = opts.timings ? performance.now() : 0;
    this.drawLighting(map, sim, weather, opts);
    if (opts.timings) this.timings.lightingMs += performance.now() - start;
    this.lit = true;
  }

  /** The keep's banner, while the keep stands. */
  private drawKeepFlag(map: CityMap, sim: DefendSim | null, opts: DrawOptions) {
    const keep = standingKeep(map, sim);
    if (!keep || opts.keepFlag === null) return;
    const r = keep.rect;
    drawFlag(this.ctx, this.px, { x: (r.x + r.w / 2) * this.px, y: (angled() && r.w >= 3 ? r.y + 6 / ART : r.y + r.h / 2) * this.px - liftPx(keep, this.px), t: opts.now / 1000, reduceMotion: opts.reduceMotion }, true, opts.keepFlag);
  }

  /** Blast scorches, burning ground and the wizards' ice, then units, projectiles and
   * effects (carrying torches in weather), and the frost on the chilled. */
  private drawBattleUnits(sim: DefendSim, torches: Burning | null, opts: DrawOptions) {
    const c = this.ctx;
    if (this.burning || opts.over) this.paintCombat(c, sim, torches, opts);
    else {
      // Combat art advances on the fixed simulation clock. Keep screen pixels
      // (including artPen's camera snapping), never rescale a cached frame.
      const key = `${sim.time}:${sim.mapVersion}:${sim.effects.length}:${sim.scorches.length}:${sim.enemies.length}:${sim.soldiers.length}:${sim.civilians.length}:${this.px}:${c.canvas.width}:${c.canvas.height}:${this.cam.s}:${this.cam.x}:${this.cam.y}:${!!torches}:${!!opts.simpleEnemies}:${!!opts.simpleTroops}:${!!opts.mergedOutlines}:${opts.reduceMotion}:${opts.sheen !== false}:${this.protectCombat}:${pixelKey()}:${cornersKey()}${opts.sides ? ":" + sim.soldiers.map(u => `${u.id}=${opts.sides!.ink(u.id) ?? ""}`).join(",") : ""}`;
      // Below the simulation's 30 Hz every frame repaints the cache: the extra
      // screen-sized clear and copy only add to the frame, so paint straight
      // onto the board until a frame comes round that the cache would have kept.
      const repeat = sim === this.combatSim && key === this.combatKey;
      this.combatSim = sim;
      this.combatMisses = repeat ? 0 : this.combatMisses + 1;
      if (this.combatMisses > 3) {
        this.combatKey = key; this.combatDirect = true;
        this.paintCombat(c, sim, torches, opts);
      } else {
        this.combatLayer ??= document.createElement('canvas');
        const layer = this.combatLayer;
        if (!repeat || this.combatDirect) {
          this.combatKey = key; this.combatDirect = false;
          if (layer.width !== c.canvas.width || layer.height !== c.canvas.height) {
            layer.width = c.canvas.width; layer.height = c.canvas.height;
          }
          const off = layer.getContext('2d')!;
          off.setTransform(1, 0, 0, 1, 0, 0); off.clearRect(0, 0, layer.width, layer.height);
          off.setTransform(c.getTransform()); off.imageSmoothingEnabled = false;
          this.paintCombat(off, sim, torches, opts);
        }
        c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(layer, 0, 0); c.restore();
      }
    }
    // Chilled enemies twinkle on wall time, independently of simulation ticks.
    this.wizard.drawChill(c, this.px, sim, opts.now);
  }

  private paintCombat(c: CanvasRenderingContext2D, sim: DefendSim, torches: Burning | null, opts: DrawOptions) {
    const brush: Brush = { c, px: this.px };
    drawScorches(brush, sim);
    drawBlazes(c, this.px, sim);
    drawMines(c, this.px, sim, opts.reduceMotion);
    drawRime(c, this.px, sim);
    drawLandings(c, this.px, sim);
    this.wizard.drawIce(c, this.px, sim.frosts, sim.time * 1000, flameLights(sim).relief);
    drawSigils(c, this.px, sim);
    let actors = c;
    if (this.protectCombat) {
      this.actors ??= document.createElement("canvas");
      actors = this.actors.getContext("2d")!;
      const box = this.actorsBox ??= new PaintBox(actors);
      actors.setTransform(1, 0, 0, 1, 0, 0);
      if (this.actors.width !== c.canvas.width || this.actors.height !== c.canvas.height) {
        this.actors.width = c.canvas.width; this.actors.height = c.canvas.height;
      } else {
        for (const b of box.pieces()) actors.clearRect(b.x, b.y, b.w, b.h);
      }
      box.reset();
      actors.setTransform(c.getTransform()); actors.imageSmoothingEnabled = false;
    }
    drawUnits({ c: actors, px: this.px }, sim, torches, false, opts.timings ? this.timings : undefined, { enemies: opts.simpleEnemies, troops: opts.simpleTroops, reduceMotion: opts.reduceMotion, merged: !!opts.mergedOutlines, effects: opts.effects !== false }, (this.outline ??= new UnitOutline()), opts.sides, { defer: true });
    this.dark.draw(actors, this.px, sim);
    if (actors !== c) {
      const pieces = this.actorsBox!.pieces();
      this.actorsVersion++;
      if (pieces.length) {
        let x0 = pieces[0].x, y0 = pieces[0].y, x1 = x0 + pieces[0].w, y1 = y0 + pieces[0].h;
        c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
        for (let i = 0; i < pieces.length; i++) {
          const b = pieces[i];
          c.drawImage(this.actors!, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h);
          if (b.x < x0) x0 = b.x;
          if (b.y < y0) y0 = b.y;
          if (b.x + b.w > x1) x1 = b.x + b.w;
          if (b.y + b.h > y1) y1 = b.y + b.h;
        }
        c.restore();
        this.actorsBounds = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      } else {
        this.actorsBounds = null;
      }
    }
    // Wizard towers' charging circles float over their roofs, above everyone.
    drawCharges(c, this.px, sim, { reduceMotion: opts.reduceMotion, ultra: opts.sheen !== false });
  }

  private frameBeneath: (Under & { foot?: boolean })[] | null = null;
  private beneathFor(sim: DefendSim | null): (Under & { foot?: boolean })[] {
    if (!sim) return EMPTY_UNDER;
    return (this.frameBeneath ??= beneath(sim));
  }

  /** The trees over everyone, half faded over anyone under them, and in a
   * battle's weather darkened with the city below them. */
  private drawTrees(map: CityMap, sim: DefendSim | null, opts: DrawOptions, dt: number) {
    this.trees.sync(map);
    this.trees.update(this.beneathFor(sim), dt, opts.reduceMotion);
    this.trees.fall = this.arrival ? this.arrival.tree(opts.now) : null;
    const dim = this.lit && opts.weather ? (o: CanvasRenderingContext2D) => {
      o.fillStyle = `rgba(118,118,118,${opts.weather!.rain ? 0.2 : 0.12})`;
      o.fillRect(0, 0, this.board.W, this.board.H);
      this.lighting.darken(o);
    } : undefined;
    this.trees.draw(this.ctx, this.px, dim, sim?.blight);
  }

  /** How much of the forest shows: all of it in an area with one, fading
   * in or out across an area boundary. */
  private forestShare() {
    const now = hasForest(this.area) ? this.areaMix : 0;
    return now + (this.previousArea && hasForest(this.previousArea) ? 1 - this.areaMix : 0);
  }

  /** How much of the Magic Forest shows, fading like the forest's. */
  private magicShare() {
    const now = hasMagicForest(this.area) ? this.areaMix : 0;
    return now + (this.previousArea && hasMagicForest(this.previousArea) ? 1 - this.areaMix : 0);
  }

  /** How much of the Crystal Caves shows, fading like the forest's. */
  private cavesShare() {
    const now = hasCrystalCaves(this.area) ? this.areaMix : 0;
    return now + (this.previousArea && hasCrystalCaves(this.previousArea) ? 1 - this.areaMix : 0);
  }

  /** How much of the Ember Forge shows, fading like the forest's. */
  private vaultShare() {
    const now = hasFrozenVault(this.area) ? this.areaMix : 0;
    return now + (this.previousArea && hasFrozenVault(this.previousArea) ? 1 - this.areaMix : 0);
  }

  /** The Highlands' runes and ice, shining over the battle's darkness. */
  private drawVaultGlow(opts: DrawOptions) {
    const alpha = this.vaultShare();
    if (alpha <= 0) return;
    this.vault.drawGlow(this.ctx, this.px, { now: opts.now, alpha, still: opts.reduceMotion, night: opts.night, effects: opts.effects ?? true });
  }

  private forgeShare() {
    const now = hasEmberForge(this.area) ? this.areaMix : 0;
    return now + (this.previousArea && hasEmberForge(this.previousArea) ? 1 - this.areaMix : 0);
  }

  /** How much of the Nadir shows, fading like the forest's. */
  private nadirShare() {
    const now = hasNadir(this.area) ? this.areaMix : 0;
    return now + (this.previousArea && hasNadir(this.previousArea) ? 1 - this.areaMix : 0);
  }

  /** The Nadir's veins, rifts, motes and eyes, over the battle's darkness. */
  private drawNadirGlow(opts: DrawOptions) {
    const alpha = this.nadirShare();
    if (alpha <= 0) return;
    this.nadir.drawGlow(this.ctx, this.px, { now: opts.now, alpha, still: opts.reduceMotion, night: opts.night, effects: opts.effects ?? true });
  }

  /** How much of the Astral Sanctuary's island shows, fading like the forest's. */
  private astralShare() {
    const now = hasAstral(this.area) ? this.areaMix : 0;
    return now + (this.previousArea && hasAstral(this.previousArea) ? 1 - this.areaMix : 0);
  }

  /** The island's star-flowers, runes, dials, crystals and motes, over the battle's darkness. */
  private drawAstralGlow(opts: DrawOptions) {
    const alpha = this.astralShare();
    if (alpha <= 0) return;
    this.astral.drawGlow(this.ctx, this.px, { now: opts.now, alpha, still: opts.reduceMotion, night: opts.night, effects: opts.effects ?? true });
  }

  /** How much of the Blight Prince's palace shows, fading like the forest's. */
  private palaceShare() {
    const now = hasPalace(this.area) ? this.areaMix : 0;
    return now + (this.previousArea && hasPalace(this.previousArea) ? 1 - this.areaMix : 0);
  }

  /** The palace's fires, amethyst, gold and glints, over the battle's darkness. */
  private drawPalaceGlow(opts: DrawOptions) {
    const alpha = this.palaceShare();
    if (alpha <= 0) return;
    this.palace.drawGlow(this.ctx, this.px, { now: opts.now, alpha, still: opts.reduceMotion, night: opts.night, effects: opts.effects ?? true, lit: opts.torches ?? 0 });
  }

  /** How much of the Mistwood shows, fading like the forest's. */
  private mistShare() {
    const now = hasMistwood(this.area) ? this.areaMix : 0;
    return now + (this.previousArea && hasMistwood(this.previousArea) ? 1 - this.areaMix : 0);
  }

  /** The Mistwood's ancient crowns over everyone, darkened like the forest's,
   * then what glows in it: runes, mushrooms, wells and the wisps. */
  private drawMistwood(sim: DefendSim | null, opts: DrawOptions) {
    const alpha = this.mistShare();
    if (alpha <= 0) return;
    const shade = this.lit && opts.weather ? (o: CanvasRenderingContext2D) => {
      o.fillStyle = `rgba(118,118,118,${opts.weather!.rain ? 0.2 : 0.12})`;
      o.fillRect(0, 0, this.board.W, this.board.H);
      this.lighting.darken(o);
    } : undefined;
    const under = this.beneathFor(sim);
    this.mistwood.drawCrowns(this.ctx, this.px, { now: opts.now, alpha, still: opts.reduceMotion || !(opts.effects ?? true), under, shade });
    this.mistwood.drawGlow(this.ctx, this.px, { now: opts.now, alpha, still: opts.reduceMotion, night: opts.night, effects: opts.effects ?? true });
  }

  /** The Ember Forge's lava, sparks and smoke, over the battle's darkness. */
  private drawForgeGlow(opts: DrawOptions) {
    const alpha = this.forgeShare();
    if (alpha <= 0) return;
    this.forge.drawGlow(this.ctx, this.px, { now: opts.now, alpha, still: opts.reduceMotion, night: opts.night, effects: opts.effects ?? true });
  }

  /** What glows in the Crystal Caves, over the battle's darkness. */
  private drawCaveGlow(opts: DrawOptions) {
    const alpha = this.cavesShare();
    if (alpha <= 0) return;
    this.caves.drawGlow(this.ctx, this.px, { now: opts.now, alpha, still: opts.reduceMotion, night: opts.night, effects: opts.effects ?? true, light: shaftLight(this.worldLighting ? opts.sun : undefined) });
  }

  /** The Magic Forest's wispy trees over everyone, darkened like the forest's,
   * and its lightning bugs glowing over them. */
  private drawMagicForest(sim: DefendSim | null, opts: DrawOptions) {
    const alpha = this.magicShare();
    if (alpha <= 0) return;
    const shade = this.lit && opts.weather ? (o: CanvasRenderingContext2D) => {
      o.fillStyle = `rgba(118,118,118,${opts.weather!.rain ? 0.2 : 0.12})`;
      o.fillRect(0, 0, this.board.W, this.board.H);
      this.lighting.darken(o);
    } : undefined;
    const still = opts.reduceMotion || !(opts.effects ?? true);
    const under = this.beneathFor(sim);
    this.magic.drawTrees(this.ctx, this.px, { now: opts.now, alpha, still, under, shade });
    this.magic.drawFireflies(this.ctx, this.px, { now: opts.now, alpha, still: opts.reduceMotion, night: opts.night });
  }

  /** The forest's trees over everyone outside the walls, blown up by the
   * battle's blasts, leaning in the wind and darkened like the parks'. */
  private drawForest(sim: DefendSim | null, opts: DrawOptions, dt: number) {
    const alpha = this.forestShare();
    this.forest.update(sim, this.beneathFor(sim), dt, opts.reduceMotion);
    if (alpha <= 0) return;
    const w = sim ? opts.weather : null;
    const wind = opts.reduceMotion || !(opts.effects ?? true) ? 0 : w?.rain ? 2 : w && !w.clear ? 1.4 : 1;
    const shade = this.lit && opts.weather ? (o: CanvasRenderingContext2D) => {
      o.fillStyle = `rgba(118,118,118,${opts.weather!.rain ? 0.2 : 0.12})`;
      o.fillRect(0, 0, this.board.W, this.board.H);
      this.lighting.darken(o);
    } : undefined;
    this.forest.drawTrees(this.ctx, this.px, { now: opts.now, alpha, wind, still: opts.reduceMotion, shade });
  }

  /** Faint smoke drifting off the houses' chimneys, over the trees. */
  private drawSmoke(map: CityMap, sim: DefendSim | null, opts: DrawOptions) {
    this.smoke.sync(map);
    const weather = sim ? opts.weather : null;
    this.smoke.draw(this.ctx, this.px, {
      now: opts.now, sim, reduceMotion: opts.reduceMotion,
      wind: weather?.rain ? 0.8 : weather ? 0.3 : 0,
      dim: weather ? opts.night : 0,
    });
  }

  /** The wizards' fire and ice move on battle time, so they keep pace with
   * the battle's speed and stop while it is paused. */
  private advanceWizard(sim: DefendSim) {
    if (sim.time < this.wizardTime) this.wizardTime = 0;
    const dt = Math.min(0.25, sim.time - this.wizardTime);
    this.wizardTime = sim.time;
    this.wizard.update(sim, dt, sim.time * 1000);
  }

  /** Light catching the flagstones' bumps outside the city: the fixed
   * fires and lanterns (baked until a building falls or rises), then the
   * moving lights: wizard fire and ice, blasts and hand torches. */
  private drawGroundRelief(map: CityMap, sim: DefendSim, opts: DrawOptions, flames: ReliefLight[]) {
    if (!(opts.effects ?? true)) return;
    // The forest's grass and the desert's dunes hide the flagstones (their
    // light, drawn over the dunes, read as squares at night): there the
    // masks aren't baked at all.
    const bare = drifting(sim.atmosphere?.mode ?? null) ? 0 : 1 - Math.min(1, this.forestShare() + this.magicShare() + this.cavesShare() + this.forgeShare() + this.mistShare() + this.nadirShare() + this.astralShare() + this.palaceShare());
    if (bare <= 0 || !this.relief.sync(map, this.px, this.board.W, this.board.H, this.area)) return;
    const intact = standing(map, sim);
    const fixed = () =>
      this.lighting.lights
        .filter((l) => (l.owner < 0 || intact(l.owner)) && this.lighting.burn(l) > 0)
        .map((l) => ({ x: l.x, y: l.y, r: l.radius * 0.8, k: l.strength * 0.55, color: "#ffc68a" }));
    const moving: ReliefLight[] = [...flames, ...this.wizard.iceLights(sim.frosts, sim.time * 1000)];
    for (const fx of sim.effects) if (fx.kind === "boom") moving.push({ x: fx.x, y: fx.y, r: fx.r * 2.4, k: 1.4 * (1 - fx.t / 0.6), color: fx.blue ? "#9fd8ff" : "#ffcf8a" });
    const burns = this.burning ?? (() => 1);
    for (const u of [...sim.soldiers.filter((o) => !garrisoned(o)), ...sim.civilians]) {
      const b = burns(u.x, u.y, u.id);
      if (b > 0) moving.push({ x: u.x, y: u.y, r: 2.2, k: 0.45 * b, color: "#ffc68a" });
    }
    const out = this.lighting.lights.filter((l) => this.lighting.burn(l) <= 0).length;
    this.relief.draw(this.ctx, this.px, { version: `${sim.mapVersion}:${out}`, lights: fixed }, moving, (0.6 + opts.night * 0.4) * bare);
  }

  private drawRain(dt: number) {
    this.rain.update(dt, this.canvas.width, this.canvas.height);
    this.rain.draw(this.ctx, this.px);
  }

  /** Repaints the city layer if the map, size, zoom band, buildings or the
   * buildings' damage stages changed. Zoomed in, the city is painted at 2–4× so edges
   * stay crisp. */
  private refreshLayer(map: CityMap, sim: DefendSim | null, looks?: Readonly<Record<number, string>>) {
    const { W, H } = this.board;
    // The last edit's buildings have all landed (or something else came
    // first): the layer takes them back.
    const leave = !!sim || map !== this.map || !this.motion;
    if (this.arrival && (leave || this.arrival.landed(this.frameNow))) this.settleArrival(leave);
    if (map !== this.map) {
      if (this.arriveNext && this.motion && !sim && !this.stagedSim && this.map && this.layer.width && !this.previousArea) {
        const plan = planArrival(this.map, map, this.paintedLooks, looks);
        if (plan) this.arrival = new ArrivalArt(plan, this.frameNow, map, this.area, looks, this.map, this.paintedLooks, this.layer, this.layer.width / CELLS_W);
      }
      this.arriveNext = false;
    }
    const omit = this.arrival?.omit.size ? this.arrival.omit : undefined;
    let k = this.cam.s >= 4 ? 4 : this.cam.s >= 2.5 ? 3 : this.cam.s >= 1.4 ? 2 : 1;
    while (k > 1 && W * H * k * k > 18e6) k--;
    // Painted at a whole number of pixels an art pixel, so every sprite and
    // ground image is drawn up by a whole factor to whole pixels: a repaint
    // through a box's clip then samples exactly as a whole repaint does
    // (at a fractional scale, the browser may sample a clipped draw a pixel
    // off, shifting what lies inside the box against what lies outside it).
    let m = Math.max(1, Math.round((this.px * k) / ART));
    while (m > 1 && CELLS_W * CELLS_H * (ART * m) ** 2 > 18e6) m--;
    const P = ART * m;
    k = P / this.px;
    this.layerScale = k;
    // Every building's damage stage is painted into the layer too.
    const maskKey = `${this.area}:${pixelKey()}:${sim ? damageKey(sim) : -1}:${looks ? Object.entries(looks).join(",") : ""}`;
    const key = `${W}:${P}:${this.worldLighting}:${maskKey}`;
    if (map === this.map && key === this.layerKey && (!this.previousArea || key === this.previousKey)) return;
    // Only some buildings changed (a damage stage, a fall, a rebuilt
    // section): repaint just round them, not the whole city and its
    // lighting masks (a hitch of a tenth of a second or more on a big city,
    // many times a second while a worm tears through it and masons rebuild).
    const frame = `${W}:${P}:${this.worldLighting}:${this.area}:${pixelKey()}`;
    const base = `${frame}:${looks ? Object.entries(looks).join(",") : ""}`;
    const damaging = map === this.map && sim && sim === this.stagedSim && base === this.baseKey;
    const damage = damaging ? this.damageBoxes(map, sim) : null;
    // Through an area's fade, the outgoing area's layer too.
    if (this.previousArea && (key !== this.previousKey || !this.layerKey)) {
      if (damage && this.previousBase === base && this.previousLayer) {
        const c = this.previousLayer.getContext("2d")!, area = this.previousArea;
        for (const box of damage)
          repaintBox(c, P, box, (c) => paintCityLayer(c, P, { map, sim, area, lights: this.lighting.lights, stones: this.lighting.roadStones, looks, omitSunShadows: this.worldLighting, within: box, omit }));
      } else {
        this.previousLayer ??= document.createElement("canvas");
        this.previousLayer.width = CELLS_W * P;
        this.previousLayer.height = CELLS_H * P;
        this.lighting.setMap(map);
        paintCityLayer(this.previousLayer.getContext("2d")!, P, { map, sim, area: this.previousArea, lights: this.lighting.lights, stones: this.lighting.roadStones, looks, omitSunShadows: this.worldLighting, omit });
      }
      this.previousKey = key;
      this.previousBase = base;
    }
    if (map === this.map && key === this.layerKey) return;
    const boxes = damaging ? damage
      : map !== this.map && !sim && !this.stagedSim && frame === this.frameKey && !this.previousArea ? this.mapBoxes(map, looks)
      : null;
    this.baseKey = base;
    this.frameKey = frame;
    this.paintedLooks = looks;
    this.stagedSim = sim;
    this.recordStages(map, sim);
    if (boxes) {
      this.map = map;
      this.maskMap = map;
      this.layerKey = key;
      this.maskKey = maskKey;
      for (const box of boxes)
        repaintBox(this.lctx, P, box, (c) => paintCityLayer(c, P, { map, sim, area: this.area, lights: this.lighting.lights, stones: this.lighting.roadStones, looks, omitSunShadows: this.worldLighting, within: box, omit }));
      this.patchMasks(map, sim, looks, boxes);
      this.findFaces(map, sim);
      return;
    }
    this.map = map;
    this.layerKey = key;
    this.lighting.setMap(map);
    this.layer.width = CELLS_W * P;
    this.layer.height = CELLS_H * P;
    paintCityLayer(this.lctx, P, { map, sim, area: this.area, lights: this.lighting.lights, stones: this.lighting.roadStones, looks, omitSunShadows: this.worldLighting, omit });
    // Native-resolution occlusion masks do not depend on camera zoom, board
    // pixel size or whether sunlight is composited outside the city layer.
    if (map !== this.maskMap || maskKey !== this.maskKey) {
      const patch = damage && map === this.maskMap;
      this.maskMap = map; this.maskKey = maskKey;
      if (patch) this.patchMasks(map, sim, looks, damage);
      else this.paintMasks(map, sim, looks);
    }
    this.findFaces(map, sim);
  }

  /** Puts the last edit's fallen buildings back into the city layer (a
   * repaint round each), and with `leave` drops the rest of its arrival. */
  private settleArrival(leave: boolean) {
    const a = this.arrival!;
    if (a.omit.size && this.map && this.layer.width) {
      const P = this.layer.width / CELLS_W, m = DAMAGE_MARGIN;
      const boxes = mergeBoxes(this.map.buildings.filter((b) => a.omit.has(b.id)).map(({ rect: r }) => ({ x0: Math.max(0, r.x - m), y0: Math.max(0, r.y - m), x1: Math.min(CELLS_W, r.x + r.w + m), y1: Math.min(CELLS_H, r.y + r.h + m) })));
      a.omit.clear();
      const map = this.map, sim = this.stagedSim, looks = this.paintedLooks;
      for (const box of boxes)
        repaintBox(this.lctx, P, box, (c) => paintCityLayer(c, P, { map, sim, area: this.area, lights: this.lighting.lights, stones: this.lighting.roadStones, looks, omitSunShadows: this.worldLighting, within: box }));
    }
    a.omit.clear();
    if (leave) this.arrival = null;
  }

  /** Repaints the lighting's body/rim masks inside `boxes` alone. */
  private patchMasks(map: CityMap, sim: DefendSim | null, looks: Readonly<Record<number, string>> | undefined, boxes: readonly CellBox[]) {
    const masked: CellBox[] = [];
    for (const box of boxes) {
      // A fallen building being rebuilt isn't in the masks: only its timber shows.
      if (box.layerOnly) continue;
      masked.push(box);
      for (const [cv, mode] of [[this.bodyMask, "body"], [this.rimMask, "rim"]] as const)
        repaintBox(cv.getContext("2d", { willReadFrequently: true })!, MASK, box, (c) => paintBuildingMask(c, MASK, { map, sim, area: this.area, looks, lights: this.lighting.lights, stones: this.lighting.roadStones, within: box }, mode));
    }
    if (masked.length) this.lighting.patchMasks(masked);
    this.masksVersion++;
  }

  /** The wall's brick faces hanging over open ground, as they stand. */
  private findFaces(map: CityMap, sim: DefendSim | null) {
    this.faces = hangingFaces(map, sim);
    this.faced.fill(0);
    for (const f of this.faces) for (let x = f.x0; x < f.x1; x++) this.faced[cellIndex(x, f.y)] = 1;
  }

  /** The boxes (in cells) round the buildings whose look changed since
   * `recordStages` (a damage stage, a fall or rise, a rebuilt section), or
   * null when anything else changed (a building's kind or lot) or so much
   * did that one full repaint is best. A box is `layerOnly` when only a
   * fallen building's rebuilt sections changed there, which the lighting's
   * masks (of what stands) don't hold. */
  private damageBoxes(map: CityMap, sim: DefendSim): CellBox[] | null {
    if (map.buildings.length !== this.stages.size) return null;
    const boxes: CellBox[] = [];
    for (const b of map.buildings) {
      const was = this.stages.get(b.id), now = buildingState(sim, b);
      if (was === now) continue;
      if (was === undefined || this.shapes.get(b.id) !== shapeOf(b)) return null;
      const rose = was < 0 !== now < 0;
      // Without the shared sky the city layer holds the shadows, which a
      // fall or rise changes well beyond the building.
      if (rose && !this.worldLighting) return null;
      // Sprites overhang their lots by their outline and padding, walls
      // join their neighbours and hang a face over the cell below.
      const r = b.rect, m = DAMAGE_MARGIN;
      boxes.push({ x0: Math.max(0, r.x - m), y0: Math.max(0, r.y - m), x1: Math.min(CELLS_W, r.x + r.w + m), y1: Math.min(CELLS_H, r.y + r.h + m), layerOnly: !rose && now < 0 && b.kind !== "wall" && b.kind !== "gate" });
    }
    if (!boxes.length || boxes.length > MAX_DAMAGE_BOXES) return null;
    // Merge overlapping boxes, so no area is painted twice.
    for (let merged = true; merged;) {
      merged = false;
      for (let i = 0; i < boxes.length && !merged; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.x0 > b.x1 || b.x0 > a.x1 || a.y0 > b.y1 || b.y0 > a.y1) continue;
        boxes[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), layerOnly: a.layerOnly && b.layerOnly };
        boxes.splice(j, 1);
        merged = true;
        break;
      }
    }
    let area = 0;
    for (const b of boxes) area += (b.x1 - b.x0) * (b.y1 - b.y0);
    return area > CELLS_W * CELLS_H * 0.4 ? null : boxes;
  }
  /** The boxes (in cells) round where a city regenerated after an edit
   * (a building placed, moved or taken up) differs from the one painted,
   * with the lighting already pointed at it (keeping the bakes of the
   * lights that didn't move), or null when so much changed that one full
   * repaint is best. Only while building with the shared sky, whose sun
   * shadows aren't in the layer. */
  private mapBoxes(map: CityMap, looks?: Readonly<Record<number, string>>): CellBox[] | null {
    if (!this.map || !this.worldLighting || this.maskMap !== this.map || !this.layer.width) return null;
    const changed = changedCells(this.map, map, this.paintedLooks, looks);
    if (!changed) return null;
    const moved = this.lighting.setMap(map, changed);
    // The brackets the lanterns that came or went hang from.
    for (const l of moved) for (let y = Math.floor(l.y) - 1; y <= Math.floor(l.y) + 1; y++) for (let x = Math.floor(l.x) - 1; x <= Math.floor(l.x) + 1; x++) if (cellInBounds(x, y)) changed[cellIndex(x, y)] = 1;
    noteEdit(this.map, map, changed);
    const boxes = changeBoxes(changed, DAMAGE_MARGIN);
    let area = 0;
    for (const b of boxes) area += (b.x1 - b.x0) * (b.y1 - b.y0);
    return boxes.length <= MAX_DAMAGE_BOXES && area <= CELLS_W * CELLS_H * 0.4 ? boxes : null;
  }
  private paintedLooks: Readonly<Record<number, string>> | undefined;
  private frameKey = "";

  /** Each building's look (`buildingState`) and kind and lot as last painted. */
  private recordStages(map: CityMap, sim: DefendSim | null) {
    this.stages.clear();
    this.shapes.clear();
    if (sim) for (const b of map.buildings) { this.stages.set(b.id, buildingState(sim, b)); this.shapes.set(b.id, shapeOf(b)); }
  }
  private shapes = new Map<number, number>();
  private stages = new Map<number, number>();
  private stagedSim: DefendSim | null = null;
  private baseKey = "";

  /** The buildings' art as masks for the lighting: their pixels and
   * their outlines, so light runs up to them and shines on their edges. */
  private paintMasks(map: CityMap, sim: DefendSim | null, looks?: Readonly<Record<number, string>>) {
    const { W, H } = boardSize(MASK);
    const paint = (cv: HTMLCanvasElement, mode: "body" | "rim") => {
      cv.width = W;
      cv.height = H;
      paintBuildingMask(cv.getContext("2d", { willReadFrequently: true })!, MASK, { map, sim, area: this.area, looks, lights: this.lighting.lights, stones: this.lighting.roadStones }, mode);
      return cv;
    };
    this.lighting.setMasks(paint(this.bodyMask, "body"), paint(this.rimMask, "rim"));
    this.masksVersion++;
  }

  /** Bumped whenever the body/rim masks are repainted. */
  private masksVersion = 0;
  /** Angle view: where buildings, drawn lifted, rise over the ground north of
   * their lots (at `MASK` a cell), and the board as it stood before anyone
   * walked over it, copied back there over them (`snapOverhangs`,
   * `coverOverhangs`). */
  private overhang: { cv: HTMLCanvasElement; version: number; map: CityMap | null; cells: Uint8Array } | null = null;
  private overhangScaled: { key: string; map: CityMap | null; cv: HTMLCanvasElement | null; box: Box | null; pieces: Box[] } | null = null;
  private overhangActive: { cv: HTMLCanvasElement | null; box: Box | null; pieces: Box[] } | null = null;
  private overhangShot: HTMLCanvasElement | null = null;
  private overhangLive = false;

  /** The overhang mask for `map`: the standing art (bodies and outlines)
   * outside every lot, repainted with the masks, plus which board cells hold
   * any overhang pixel so steady frames touch only those screen regions. */
  private overhangMask(map: CityMap) {
    let o = this.overhang;
    if (o && o.version === this.masksVersion && o.map === map) return o;
    const cv = o?.cv ?? document.createElement("canvas");
    const w = this.bodyMask.width, h = this.bodyMask.height;
    cv.width = w;
    cv.height = h;
    const c = cv.getContext("2d", { willReadFrequently: true })!;
    c.drawImage(this.bodyMask, 0, 0);
    c.drawImage(this.rimMask, 0, 0);
    for (const b of map.buildings) if (!b.hidden && !b.fence) c.clearRect(b.rect.x * MASK, b.rect.y * MASK, b.rect.w * MASK, b.rect.h * MASK);
    const cells = o?.cells ?? new Uint8Array(CELL_COUNT);
    cells.fill(0);
    if (w && h) {
      const px = new Uint32Array(c.getImageData(0, 0, w, h).data.buffer);
      for (let cy = 0; cy < CELLS_H; cy++)
        for (let cx = 0; cx < CELLS_W; cx++) {
          let any = 0;
          for (let y = cy * MASK; y < (cy + 1) * MASK && !any; y++) {
            const row = y * w + cx * MASK;
            for (let x = 0; x < MASK; x++) if (px[row + x]) { any = 1; break; }
          }
          if (any) cells[cellIndex(cx, cy)] = 1;
        }
    }
    o = this.overhang = { cv, version: this.masksVersion, map, cells };
    return o;
  }

  /** Screen-space scaled overhang mask and its non-overlapping 64px pieces,
   * cached until the masks, map, viewport, board size or camera change. */
  private overhangPlan(map: CityMap) {
    const mask = this.overhangMask(map);
    const w = this.canvas.width, h = this.canvas.height, { W, H } = this.board, m = this.ctx.getTransform();
    const key = `${this.masksVersion}:${w}x${h}:${W}x${H}:${m.a},${m.b},${m.c},${m.d},${m.e},${m.f}`;
    if (this.overhangScaled && this.overhangScaled.key === key && this.overhangScaled.map === map) return this.overhangScaled;
    const CELL = 64;
    let pieces: Box[];
    if (m.b || m.c) {
      pieces = w && h ? [{ x: 0, y: 0, w, h }] : [];
    } else {
      const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL), on = new Uint8Array(cols * rows);
      const sx = (W / CELLS_W) * m.a, sy = (H / CELLS_H) * m.d;
      for (let cy = 0; cy < CELLS_H; cy++)
        for (let cx = 0; cx < CELLS_W; cx++) {
          if (!mask.cells[cellIndex(cx, cy)]) continue;
          const x0 = cx * sx + m.e, x1 = (cx + 1) * sx + m.e, y0 = cy * sy + m.f, y1 = (cy + 1) * sy + m.f;
          const a = Math.max(0, Math.floor((Math.floor(Math.min(x0, x1)) - 2) / CELL));
          const b = Math.min(cols - 1, Math.floor((Math.ceil(Math.max(x0, x1)) + 2) / CELL));
          const t = Math.max(0, Math.floor((Math.floor(Math.min(y0, y1)) - 2) / CELL));
          const u = Math.min(rows - 1, Math.floor((Math.ceil(Math.max(y0, y1)) + 2) / CELL));
          if (a <= b) for (let r = t; r <= u; r++) on.fill(1, r * cols + a, r * cols + b + 1);
        }
      pieces = cellPieces(on, cols, rows, CELL, { x: 0, y: 0, w, h });
    }
    if (!pieces.length) return (this.overhangScaled = { key, map, cv: this.overhangScaled?.cv ?? null, box: null, pieces });
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pieces) {
      if (p.x < x0) x0 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.x + p.w > x1) x1 = p.x + p.w;
      if (p.y + p.h > y1) y1 = p.y + p.h;
    }
    const box: Box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    const cv = this.overhangScaled?.cv ?? document.createElement("canvas");
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const c = cv.getContext("2d")!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, w, h);
    c.setTransform(m);
    c.imageSmoothingEnabled = false;
    c.drawImage(mask.cv, 0, 0, W, H);
    return (this.overhangScaled = { key, map, cv, box, pieces });
  }

  /** Angle view: keeps the board as it stands before the walkers are drawn. */
  private snapOverhangs(map: CityMap) {
    this.overhangLive = angled() && !!this.bodyMask.width;
    this.overhangActive = null;
    if (!this.overhangLive) return;
    const plan = this.overhangPlan(map);
    if (!plan.box || !plan.cv || !plan.pieces.length) return;
    this.overhangActive = plan;
    const { box, pieces } = plan, w = this.canvas.width, h = this.canvas.height;
    const shot = (this.overhangShot ??= document.createElement("canvas"));
    const cw = Math.min(w, Math.ceil(box.w / 64) * 64), ch = Math.min(h, Math.ceil(box.h / 64) * 64);
    if (shot.width < box.w || shot.width > cw * 2 || shot.width > w) shot.width = cw;
    if (shot.height < box.h || shot.height > ch * 2 || shot.height > h) shot.height = ch;
    const c = shot.getContext("2d")!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "source-over";
    // `this.canvas` is opaque (alpha: false), so each 1:1 piece copy overwrites all pixels without clearing.
    for (const p of pieces) c.drawImage(this.canvas, p.x, p.y, p.w, p.h, p.x - box.x, p.y - box.y, p.w, p.h);
  }

  /** Angle view: the lifted buildings drawn back over whoever walks behind
   * them (their outlines, drawn later, still show through, as in an RTS). */
  private coverOverhangs() {
    const plan = this.overhangActive;
    if (!this.overhangLive || !this.overhangShot || !plan?.box || !plan.cv || !plan.pieces.length) return;
    const { box, pieces, cv } = plan;
    const c = this.overhangShot.getContext("2d")!;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    // destination-in(src=mask, dst=board) === source-in(src=board, dst=mask), masking shot in place.
    // Scissor-clip per piece so Skia stays on its fast axis-aligned clip path
    // instead of building a compound clip mask across every piece.
    c.globalCompositeOperation = "destination-in";
    for (const p of pieces) {
      const x = p.x - box.x, y = p.y - box.y;
      c.save();
      c.beginPath();
      c.rect(x, y, p.w, p.h);
      c.clip();
      c.drawImage(cv, p.x, p.y, p.w, p.h, x, y, p.w, p.h);
      c.restore();
    }
    c.restore();
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const p of pieces) this.ctx.drawImage(this.overhangShot, p.x - box.x, p.y - box.y, p.w, p.h, p.x, p.y, p.w, p.h);
    this.ctx.restore();
  }
  /** The lighting was drawn this frame (its glow is current). */
  private lit = false;
  private bodyMask = document.createElement("canvas");
  private rimMask = document.createElement("canvas");
  private maskMap: CityMap | null = null;
  private maskKey = "";

  /** Folds fallen and rebuilt buildings into the lighting, then draws what
   * lies on the ground: building damage, and (in weather) unit shadows. */
  private drawBattleGround(map: CityMap, sim: DefendSim, weather: Weather | null, night: number, sun?: DrawOptions['sun']) {
    const changed = sim.changed.splice(0);
    if (weather) this.lighting.update(sim.solid, changed, standing(map, sim));
    else if (changed.length) this.lighting.invalidate(changed);
    drawDamage({ c: this.ctx, px: this.px }, sim);
    if (sun && sun.strength > 0) {
      const c = this.ctx, px = this.px, length = Math.hypot(sun.x, sun.y), angle = Math.atan2(sun.y, sun.x);
      c.save(); c.globalAlpha = sun.strength; c.fillStyle = '#05060c'; c.beginPath();
      for (const u of shadowCasters(sim)) {
        const x = (u.x + sun.x / 2) * px, y = (u.y + sun.y / 2) * px;
        c.moveTo(x, y); c.ellipse(x, y, (u.size + length) * px / 2, u.size * px * 0.3, angle, 0, Math.PI * 2);
      }
      c.fill(); c.restore();
    } else if (weather) this.lighting.drawUnitShadows(this.ctx, this.px, shadowCasters(sim), 0.8 + 0.2 * night, this.burning || this.cam.s !== 1 ? undefined : sim.time);
  }

  /** Notes when a run ends (or a new one starts), and from then on tells
   * the lighting how brightly each torch still burns. */
  private douse(sim: DefendSim | null, opts: DrawOptions) {
    if (!sim || !(opts.over || sim.lost)) {
      this.dousing = null;
      this.burning = null;
      this.lighting.burning = null;
      return;
    }
    if (this.dousing?.sim !== sim) this.dousing = { sim, at: opts.now };
    const k = sim.keep.rect,
      kx = k.x + k.w / 2,
      ky = k.y + k.h / 2;
    const t = (opts.now - this.dousing.at) / 1000;
    const burns: Burning = (x, y, id) => {
      const u = (t - DOUSE.delay - Math.sqrt((x - kx) * (x - kx) + (y - ky) * (y - ky)) * DOUSE.perCell - hash01(id, 97) * DOUSE.jitter) / DOUSE.fade;
      if (u <= 0) return 1;
      if (u >= 1) return 0;
      // A last sputter as it gutters out.
      return (1 - u) * (opts.reduceMotion ? 1 : 0.7 + 0.3 * Math.sin(u * 37 + id));
    };
    this.burning = burns;
    this.lighting.burning = (l) => burns(l.x, l.y, l.id + 5000);
  }
  private dousing: { sim: DefendSim; at: number } | null = null;
  /** How brightly a torch still burns while the city's lights go out. */
  private burning: Burning | null = null;

  /** The moving lights, hand torches dimmed as they go out. */
  private carried(sim: DefendSim) {
    const burns = this.burning;
    if (!burns) return carriedLights(sim);
    return carriedLights(sim).flatMap((t) => {
      if (t.r) return [t];
      const b = burns(t.x, t.y, t.id);
      return b > 0 ? [{ ...t, k: 0.8 * b }] : [];
    });
  }

  /** Darkness and torchlight, the gravel's lit relief, and the flames. */
  private drawLighting(map: CityMap, sim: DefendSim | null, weather: Weather, opts: DrawOptions) {
    const frame: LightFrame = { px: this.px, now: opts.now, reduceMotion: opts.reduceMotion, intact: standing(map, sim) };
    const empty = { carried: [], relief: [] };
    const flames = sim ? flameLights(sim) : empty, mages = sim ? mageLights(sim) : empty, stabs = sim ? stabLights(sim) : empty, hero = sim ? heroLights(sim) : empty, dark = sim ? darkLights(sim) : empty, meteors = sim ? meteorLights(sim) : empty, bullets = sim ? bulletLights(sim) : empty, sigils = sim ? sigilLights(sim) : empty, charges = sim ? chargeLights(sim) : empty;
    const ambient = ambientFor(weather, opts.night, this.previousArea ? this.previousWeather : null, this.areaMix);
    if (opts.sun) ambient.alpha *= Math.min(1, opts.night * 3);
    this.lighting.drawLight(this.ctx, frame, ambient, {
      torches: [...(sim ? this.carried(sim) : []), ...this.cityLife.lights(this.lighting.solarTime ?? 0), ...flames.carried, ...mages.carried, ...stabs.carried, ...hero.carried, ...dark.carried, ...meteors.carried, ...bullets.carried, ...sigils.carried, ...charges.carried],
      solid: sim?.solid ?? this.cityLife.solid,
      version: sim?.mapVersion ?? -1,
    }, opts.sheen !== false);
    this.lighting.drawRelief(this.ctx, this.px, weather.rain ? 0.85 : 0.65);
    if (sim) this.drawGroundRelief(map, sim, opts, [...flames.relief, ...mages.relief, ...stabs.relief, ...hero.relief, ...dark.relief, ...raisingLights(sim), ...meteors.relief, ...bullets.relief, ...sigils.relief, ...charges.relief, ...frostLights(sim), ...reinforceLights(sim)]);
    this.lighting.drawFlames(this.ctx, frame);
  }

}

/** A camera position: zoom, offset (canvas pixels) and the zoom asked for. */
export type CameraView = { s: number; x: number; y: number; want: number };

/** What shows around the board when the view is wider or taller than it. */
const BEYOND = "#0b0907";

/** A camera offset along one axis: centred when the board (`board` canvas
 * pixels at this zoom) is narrower than the view, else kept on the board,
 * or within `over` pixels past its edges. */
function clampAxis(at: number, view: number, board: number, over = 0) {
  return board <= view ? (view - board) / 2 : Math.min(over, Math.max(view - board - over, at));
}

/** The keep's rect while it stands (its banner flies over it), else null. */
function standingKeep(map: CityMap, sim: DefendSim | null) {
  const keep = map.buildings.find((b) => b.kind === "keep");
  if (!keep) return null;
  return !sim || sim.intact(keep) ? keep : null;
}

/** Everyone on foot, for the grass to part around. */
function walkers(sim: DefendSim): Walker[] {
  const out: Walker[] = [];
  for (const e of sim.enemies) if (!e.raidProxy && !enemyFlying(e)) out.push({ id: e.id, x: e.x, y: e.y, size: enemySize(e) });
  for (const s of sim.soldiers) if (!garrisoned(s)) out.push({ id: s.id, x: s.x, y: s.y, size: 0.4 });
  for (const c of sim.civilians) out.push({ id: c.id, x: c.x, y: c.y, size: 0.3 });
  return out;
}

const EMPTY_UNDER: (Under & { foot?: boolean })[] = [];

/** Everyone a tree can stand over and fade for: the battle's units, not
 * the city's residents (`CityLife`), who only decorate it. */
function beneath(sim: DefendSim): (Under & { foot?: boolean })[] {
  const out: (Under & { foot?: boolean })[] = [];
  for (const e of sim.enemies) if (!e.raidProxy) out.push({ x: e.x, y: e.y, size: enemySize(e), foot: !enemyFlying(e) });
  for (const s of sim.soldiers) if (!garrisoned(s)) out.push({ x: s.x, y: s.y, size: 0.4 });
  for (const c of sim.civilians) out.push({ x: c.x, y: c.y, size: 0.3 });
  return out;
}

/** Whether building `id` still stands in the battle. */
const standing = (map: CityMap, sim: DefendSim | null) => (id: number) => !!map.buildings[id] && (!sim || sim.intact(map.buildings[id]));

/** Cells round a building whose damage stage changed that are repainted. */
const DAMAGE_MARGIN = 2;
/** More changed buildings than this in one frame: repaint everything. */
const MAX_DAMAGE_BOXES = 64;

/** Repaints `box` (cells, at `P` pixels a cell) of `c`'s canvas alone:
 * cleared and painted again through a clip, exactly as a whole repaint
 * paints those pixels. Only the pixels wholly inside it: at a fractional
 * scale one straddling its edge also holds art from beyond the box, which
 * a repaint of the box leaves out, and what changed lies well inside it. */
function repaintBox(c: CanvasRenderingContext2D, P: number, box: CellBox, paint: (c: CanvasRenderingContext2D) => void) {
  const x = Math.ceil(box.x0 * P), y = Math.ceil(box.y0 * P), w = Math.floor(box.x1 * P) - x, h = Math.floor(box.y1 * P) - y;
  if (w <= 0 || h <= 0) return;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.globalCompositeOperation = "source-over";
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.clearRect(x, y, w, h);
  paint(c);
  c.restore();
}

/** The Astral Sanctuary's keep in whole cells, round which its island past
 * the board is painted (one painting a place). */
function skyKeep(map: CityMap) {
  const k = keepCenter(map);
  return { x: Math.round(k.x), y: Math.round(k.y) };
}
