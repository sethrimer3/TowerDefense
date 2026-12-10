import { mineLook } from "./mine-yard.ts";
import { setBadgeScene, type BadgeMode } from "./badge-art.ts";
import { landscape } from "../ui/landscape.ts";
import type { Highlight } from "./placed-shimmer.ts";
import { wallAtCell, type SpikeSpot } from "./layout.ts";
import { STRUCTURES } from "./catalog.ts";
import type { Building } from "./citygen.ts";
import { PlacedBuildingMenu, type PlacedMenuHost } from "../ui/placed-building-menu.ts";
import { BuildingPanel, type PanelTree, type PanelPortrait, type PickedControls } from "../ui/building-panel.ts";
import type { MenuSizing } from "../ui/building-menu.ts";
import { anyCrosshair, decodeOrders, layoutOrders, type BuildingOrders } from "./building-orders.ts";
import { applyOrders, restoreOrders, aimPoint, controlsOf, clampOrders } from "./building-controls.ts";
import { removeStructure, removeGate, removeBallista, removeWall, removeSpikes } from "./layout.ts";
import { center } from "./pathing.ts";
import { isEconomyBuilding, economyCard, economyLabel, economyAllocated, economySkills, startEconomyResearch } from "../ui/economy-tree.ts";
import { cityWatch } from "../keep-upgrades.ts";
import { musterWatch } from "./city-watch.ts";
import {t} from "../i18n/index.ts";
import { MagicCircle } from "../magic-circle/render.ts";
import { SpellBar, STRIKE_SPELLS, castStrike } from "../ui/spell-bar.ts";
import { buildingTree, foundNodes, hasTree, mergedFrom, respecBuilding, undoUpgrade, undoTo, undoRefund, rootOf, specialtyLabel, specialtyOf, stepName, targetKind, upgradeBuilding, type PaletteKind, type SpecialtyTarget } from "../specializations.ts";
import { pathById, type PathId } from "../knowledge-paths.ts";
import { SIDE_UI, graftedGraph, mapCardHtml, mapCount, mapGraph, mapWeb, sharedBranches, specialtyCircle, treeAllocated, treeBeyond, treeCardHtml, treeStep, type SideKind, type SideUi } from "../ui/specialty.ts";
import { UpgradeGraph } from "../ui/upgrade-graph.ts";
import type { Save } from "../save.ts";
import { SETTINGS, type GridColor } from "../settings.ts";
import type { HealthbarMode } from "./healthbars.ts";
import { bannerReach, onFlag } from "./war-banner.ts";
import { gravesNear } from "./necromancy.ts";
import { meteorReach } from "./meteor.ts";
import { frostReach } from "./frost-nova.ts";
import { dropSpots } from "./reinforcements.ts";
import { allEnemyKinds, journalHTML, paintJournal } from "./journal.ts";
import { paintEnemyIcon, paintPortraits } from "./journal-portrait.ts";
import { wavePickerHTML } from "./wave-picker.ts";
import { areaForWave, areaStyle, type AreaId } from "./areas.ts";
import { outpostGame, outpostView, outpostWave } from "./outpost.ts";
import { installWallTiles } from "../ui/wall-tiles.ts";
import { uiSprite } from "../ui/dom.ts";
import { KeepBricks } from "./keep-bricks.ts";
/** The DEFEND page: the palette and the board (everything the palette
 * holds is bought in the Tiles tab; upgrades in the Mine's Smithy and the
 * Library's Study).
 *
 * Build phase: drag city elements from the palette (a side panel that
 * slides in beside the board's view) onto gold-outlined
 * tiles; drag placed ones around, or back to the palette to pick them up.
 * Tapping a placed building while building opens its upgrade panel
 * (`#defend-specialty`): what it can become or climb next, paid with
 * Knowledge, one building at a time (`specializations.ts`).
 * Once the defense starts, the palette becomes the consumables palette and
 * waves roll in without stopping until the keep falls. */
import {
  ENEMIES,
  PALETTE_ITEMS,
  PALETTE_CATEGORIES,
  inCategory,
  type Bonuses,
  type EnemyKind,
  ITEM_NAMES,
  type PaletteCategory,
  type PaletteItem,
} from "./catalog.ts";
import { CELLS_W, TILES_H, TILES_W, defendRandom } from "./grid.ts";
import { fitLayout, sameGate, spikesRect, type Layout } from "./layout.ts";
import { generateCity, type CityMap } from "./citygen.ts";
import { DefendSim } from "./sim.ts";
import { DefendRenderer } from "./render.ts";
import { BattlePerformance, FrameTimeOverlay } from "./performance.ts";
import type { Overlay } from "./edit-overlay.ts";
import { paintIcon, type IconItem } from "./structure-art.ts";
import { artLook } from "./tower-art.ts";
import { pathLook, paintPathIcons } from "../ui/path-badge.ts";
import { BoardPointers, eventCell, type BoardAim } from "./board-pointers.ts";
import { bannerFor, climbsTowers, deployCircle, rallyAim, type Rally } from "./deployment.ts";
import { shootsFlat } from "./gun-sight.ts";
import type { Drag } from "./drag-rules.ts";
import { EditSession, type Drop } from "./edit-session.ts";
import { BattleSound } from "./battle-sound.ts";
import { QUIET, type Scene } from "../ambience.ts";
import { torchesLit } from "./palace.ts";
import { NIGHT_FADE_SECONDS, isBossWave, rollWeather, type Weather } from "./weather.ts";
import { play } from "../sound.ts";
import { replay, sparksOver } from "../ui/flourish.ts";
import { available, keptGroups, plainAvailable, recordWaveReached, setLayout, startingWave, type DefendSave } from "./progress.ts";
import { POPULATION_FULL, cityDensity, gateReady, isPlacedKind, keepMovable, population, populationAllows, populationCost } from "./population.ts";
import type { WavePay } from "../progression.ts";
import { VictoryCard } from "./victory.ts";
import { iconCanvas, installCurrencyArt } from "../ui/currency-icons.ts";
import { ageWater } from "./boats.ts";
import { defeatHTML } from "./defeat.ts";
import { ZONE_STORIES, zoneStory, type ZoneStory } from "./zone-stories.ts";
import { StoryScroll } from "../ui/story-scroll.ts";
import type { Box, Tutorial } from "../ui/tutorial.ts";
import { inspectable, type Armed } from "./inspect.ts";
import type { OutlinePart } from "./outline-corners.ts";
import { clearSnapshot, loadSnapshot, resumeSnapshot, storeSnapshot, takeSnapshot, type BattlePage } from "./battle-snapshot.ts";
import { APP_VERSION, BUILD_ID, COMMIT } from "../build-id.ts";
import { copyText, deviceInfo, entityCounts, FrameHistory, saveJson } from "./diagnostics.ts";
import { worldSky } from "../daylight.ts";

/** Seconds of battle between snapshots (`battle-snapshot.ts`). */
const SNAPSHOT_EVERY = 10;
/** Runs `fn` once the page is idle, between frames. */
const whenIdle = (fn: () => void) => typeof requestIdleCallback === "function" ? requestIdleCallback(fn, { timeout: 1000 }) : setTimeout(fn, 0);

/** The board's orthogonal outline checkboxes, above Angle view. */
const ORTHO_BOXES: readonly [OutlinePart, string][] = [["buildings", "Ortho buildings"], ["troops", "Ortho infantry"], ["enemies", "Ortho enemies"], ["blight", "Ortho Blight"]];

/** Why the start is held back without a city gate. */
const GATE_NEEDED = "A city gate must stand in the city's wall.";

export type DefendHost = {
  save(): DefendSave;
  /** The Smithy's and the skill trees' multipliers for the next defense,
   * from `game` (the Ember Forge outpost's view of the save) when given. */
  bonuses(game?: Save): Bonuses;
  /** The whole save: the Knowledge a building's upgrade spends. */
  game?(): Save;
  /** Knowledge was spent on an upgrade: store it and show the new count. */
  spentKnowledge?(): void;
  /** Awards an upgrade point for a new highest wave, recording it with payment. */
  /** Pays a cleared wave (settlers and the reward catalog's package for a
   * new best) and saves it before returning what it paid. */
  earnWave(wave: number): WavePay;
  /** Blight Essence from Dark One kills: add it, store and show it. */
  earnEssence?(amount: number): void;
  persist(): void;
  clock?(): number;
  researchers?(): number;
  openChamber?(where: "smithy" | "study", topic?: string): void;
  reduceMotion(): boolean;
  /** The first-time tutorial: the page offers its lessons, and the battle
   * holds still while one is open. */
  tutorial?: Tutorial;
  /** The park grass and pond effects are on. */
  effects(): boolean;
  devMode(): boolean;
  /** Dev: the enemy journal shows every species, discovered or not. */
  allJournal?(): boolean;
  healthbars?(): HealthbarMode;
  /** Which buildings wear their badges on the board. */
  buildingBadges?(): BadgeMode;
  /** Enemies, and your troops, drawn as plain squares. */
  simpleEnemies?(): boolean;
  simpleTroops?(): boolean;
  mergedOutlines?(): boolean;
  /** The Amber Desert's detailed dunes (the HD Sand setting). */
  hdSand?(): boolean;
  /** Portal contours as half-art-pixel pixel art (the Pixel art perlin noise outlines setting). */
  pixelPortals?(): boolean;
  /** Settings' Board resolution: the most device pixels a CSS pixel (0: the screen's own). */
  resolution?(): number;
  /** Settings' Ultra graphics: torchlight sheen on outlines, among the costliest effects. */
  ultraGraphics?(): boolean;
  /** The tile grid's opacity while building, 0 when it's hidden. */
  gridLines?(): number;
  gridColor?(): GridColor;
  setHealthbars?(value: HealthbarMode): void;
  /** The board zooms in whole device pixels an art pixel (the Settings
   * page's Crisp pixel zoom, also the board's own checkbox). */
  crispZoom?(): boolean;
  /** Developer: the frame timings overlay shows. */
  frameTimes?(): boolean;
  /** False when the developer turned the battle's lighting off. */
  lighting?(): boolean;
  setCrispZoom?(value: boolean): void;
  /** Angle view: the castle and its buildings seen at a slant (the
   * Settings page's Angle view, also the board's own checkbox). */
  angleView?(): boolean;
  setAngleView?(value: boolean): void;
  /** Flat top buildings (Settings, also the board's checkbox). */
  flatTops?(): boolean;
  setFlatTops?(value: boolean): void;
  /** Orthogonal outlines per part (Settings, also the board's checkboxes). */
  orthogonal?(part: OutlinePart): boolean;
  setOrthogonal?(part: OutlinePart, value: boolean): void;
  /** Whether the palette lists items the player has none of. */
  showEmpty?(): boolean;
  /** Whether dragged items ride above the pointer. */
  dragRally?(): boolean;
  /** Settings' Building menu size. */
  menuSizing?(): MenuSizing;
  /** Settings' Building controls around the building: the square menu
   * round a picked building instead of the side panel. */
  ringMenu?(): boolean;
  /** The Always highlight selectable buildings setting, null while off. */
  highlight?(): Highlight | null;
  dragCrosshair?(): boolean;
  raiseDrag?(): boolean;
  /** Whether a magnifying glass shows the board zoomed in above a drag. */
  magnifier?(): boolean;
  /** Whether the rally flag takes a triple tap rather than a double. */
  tripleTapFlag?(): boolean;
  /** Opens the Tiles tab, where tiles (buildings and consumables) are bought. */
  openTiles?(): void;
};

/** How soon (ms) and how near (CSS pixels) a second tap must come to make a double tap. */
const DOUBLE_TAP_MS = 350, DOUBLE_TAP_SLOP = 30;
/** The HUD's pixel demon, for enemy counts. */
const DEMON_ICON = `<svg viewBox="0 0 12 12" aria-hidden="true"><path fill="#ce735a" d="M1 0h2v2h6V0h2v5h-1v4H8v2H4V9H2V5H1z"/><path fill="#241915" d="M3 4h2v2H3zm4 0h2v2H7zM5 8h2v2H5z"/></svg>`;
/** CSS pixels a press on a Unit tester enemy may move and still be a tap. */
const TAP_SLOP = 8;
/** A path rank's face for the side panel's tree: its icon with the numeral. */
const panelPathFace = (path: PathId, rank: number) => {
  const p = pathById(path), r = p.ranks[rank - 1];
  return r ? `<span class="path-face hue-${p.hue}"><canvas data-path-icon="${r.icon}:${p.hue}"></canvas><b>${["", "I", "II", "III", "IV", "V"][rank] ?? rank}</b></span>` : "";
};
const plural = (name: string) => (name.endsWith("s") ? name : `${name}s`);
/** A building whose upgrade tree shows: one with paths, or one of the
 * trees climbed side by side (`SIDE_UI`): the keep's, or the one every
 * placed wall, every gate or every wall ballista shares. */
export type TreeTarget = SpecialtyTarget | { side: SideKind };
/** Whether two specialty targets name the same building. */
const sameTarget = (a: TreeTarget, b: TreeTarget): boolean =>
  "side" in a || "side" in b ? "side" in a && "side" in b && a.side === b.side
  : "uid" in a ? "uid" in b && a.uid === b.uid
  : "spikes" in a ? "spikes" in b && sameGate(a.spikes, b.spikes)
  : "copy" in b && a.copy === b.copy && a.wear?.path === b.wear?.path && a.wear?.rank === b.wear?.rank;

/** The side tree a drag's press opens when held (or tapped where it stood):
 * the keep, a placed wall, a gate or a wall ballista, on the board or in
 * the palette. */
function sideOfDrag(drag: Drag): SideKind | undefined {
  const item = drag.from === "palette" ? drag.item : undefined;
  if (drag.from === "keep") return "keep";
  if (drag.from === "wallBlock" || item === "wallBlock") return "walls";
  if (drag.from === "gate" || item === "cityGate") return "gate";
  if (drag.from === "ballista" || item === "wallBallista") return "ballistas";
  return undefined;
}

export class DefendPage {
  private spellBar?: SpellBar;
  private host: DefendHost;
  private root: HTMLElement;
  private phase: "build" | "sim" | "over" = "build";
  private map: CityMap | null = null;
  private mapLayout: Layout | null = null;
  /** The cities a battle has been fought on (it changes them). */
  private fought = new WeakSet<CityMap>();
  private sim: DefendSim | null = null;
  private renderer: DefendRenderer | null = null;
  private pointers = new BoardPointers({
    renderer: () => this.renderer,
    aim: (e) => this.aimBuilding(e),
    pickUp: (e) => this.pickUp(e),
    drop: (drop) => this.drop(drop),
    tap: (e) => this.tap(e),
    hold: (edit) => this.hold(edit.drag),
    raise: () => !!this.host.raiseDrag?.(),
    magnify: () => !!this.host.magnifier?.(),
  });
  /** The building the player tapped (its id in the map), outlined with its
   * reach and troops, and what its reach is reckoned from before a battle. */
  private pickedSpike:SpikeSpot|undefined;
  /** What both the square menu and the side panel ask of the page. */
  private menuHost(): PlacedMenuHost {
    return {
    board:()=>this.root.querySelector<HTMLElement>("#defend-board")!,
    renderer:()=>this.renderer!, map:()=>this.sim?.map??this.currentMap(),
    sizing:()=>this.host.menuSizing?.()??"fixed",
    source:()=>this.sim??{levels:this.save.levels,bonuses:this.bonuses()},
    orders:b=>decodeOrders(layoutOrders(this.save.layout,b)),
    change:(b,o)=>this.changeOrders(b,o),
    spec:b=>({name:this.pickedSpike?"Wall spikes":STRUCTURES[b.kind as keyof typeof STRUCTURES]?.name??b.kind,tree:true,
      remove:this.phase==="build"&&b.kind!=="keep"&&(b.structureUid!==undefined||b.gate||b.corner||b.piece||this.pickedSpike)?{kind:"inventory"}:null}),
    tree:b=>{const target=this.treeTarget(b);if(target)this.openSpecialty(target);},
    remove:b=>this.removeBuilding(b),closed:()=>this.pick(null,false),
    };
  }
  /** The square menu round a picked building (Settings' Building controls around the building). */
  private ring = new PlacedBuildingMenu(this.menuHost());
  /** The side panel for a picked building (the default). */
  private panel = new BuildingPanel({
    ...this.menuHost(),
    portrait:b=>this.portrait(b),
    kills:b=>this.sim&&this.phase!=="build"?this.kills.get(b.id)??0:undefined,
    panelTree:b=>this.panelTree(b),
    buy:(b,id)=>this.panelBuy(b,id),
    downgrade:b=>this.panelDowngrade(b),
  });
  /** The picked building's controls Settings chose; the other is put away. */
  private get menu(): PickedControls {
    const ring = !!this.host.ringMenu?.(), on = ring ? this.ring : this.panel, off = ring ? this.panel : this.ring;
    if (off.element) off.dismiss(false);
    return on;
  }
  /** Each building's kills this battle, by its id in the battle's map. */
  private kills = new Map<number, number>();
  /** Battle time of the last snapshot, and whether one is waiting for the
   * page to go idle; whether the unfinished battle has been offered yet. */
  private snapAt = 0;
  private snapPending = false;
  private resumeOffered = false;
  private picked: { id: number; armed: Armed } | null = null;
  /** The picked building's aim while it is dragged: a Minelayer's
   * crosshair or a troop building's rally point (none: back to its own
   * ways), and when that last changed. */
  private aimPreview: { id: number; point?: Rally; since: number } | null = null;
  /** The last tap in battle, for telling a double tap: where (client
   * pixels), when, and what was picked out before it. */
  private lastTap: { x: number; y: number; at: number; taps: number; picked: { id: number; armed: Armed } | null } | null = null;
  private lastTime = 0;
  private economyTreeState = "";
  private performance = new BattlePerformance();
  private frameTimes = new FrameTimeOverlay();
  /** The DIOG button's rolling frame history. */
  private diag = new FrameHistory();
  private diagTap = 0;
  private diagReset: ReturnType<typeof setTimeout> | undefined;
  /** The Show frame timings setting as last seen. */
  private timedSetting = false;
  private performanceEnd: string | null = null;
  private message = "";
  private messageT = 0;
  private newRecord = 0;
  private built = false;
  private weather: Weather | null = null;
  private weatherArea: AreaId = "moss";
  /** How far night has fallen (0–1); it follows boss waves. */
  private night = 0;
  /** Where the night was heading last frame (0 day, 1 night). */
  private nightTarget = 0;
  /** The battle's sounds, cued from what each frame brings. */
  private sounds = new BattleSound();
  /** Abandon needs a second click within a few seconds. */
  private abandonArmed = 0;
  /** Whether a zone's story scroll is open over the page, waiting to start the run. */
  private storyOpen = false;
  /** The victory card while it shows (the battle holds). */
  private victory: VictoryCard | null = null;
  private settingsOpen = false;
  /** The build palette's category, and whether its list of categories is
   * open. */
  private category: PaletteCategory = "all";
  private categoriesOpen = false;
  private journal: HTMLDialogElement | null = null;
  /** The keep's health in the header, a wall of bricks. */
  private keepBricks: KeepBricks | null = null;
  /** Whether the side panel is open in each phase: the build palette starts
   * open, the battle's items closed so the battle has the whole view. */
  private sideOpen = { build: true, sim: false };
  private testerSelected = false;
  /** The upgrade tree's building and the node picked in it. */
  /** The open upgrade tree; `map` while it shows its line's upgrade map
   * instead, with the node picked there. */
  private specialty: { target: TreeTarget; picked: string; map?: { picked: string } } | null = null;
  private tree: UpgradeGraph | null = null;
  private treeCircle: MagicCircle | null = null;
  /** A press on a Unit tester enemy: a tap summons one on release, a still
   * hold summons repeatedly, and moving past `TAP_SLOP` (a scroll) none. */
  private summonHold: { kind: EnemyKind; button: HTMLButtonElement; pointerId: number; next: number; x: number; y: number; held: boolean } | null = null;
  /** The Unit tester's enemy count box and when it was last counted. */
  private tallyKey = "";
  private tallyAt = 0;
  private tallyEl: HTMLElement | null = null;
  private tallyList: HTMLUListElement | null = null;
  private tallyCounts = new Map<EnemyKind, number>();
  private tallyNodes = new Map<EnemyKind, { li: HTMLLIElement; b: HTMLElement; count: number }>();
  /** Cached static DOM elements from `build()` to avoid per-frame queries and layout thrash. */
  private stageEl: HTMLElement | null = null;
  private boardEl: HTMLElement | null = null;
  private sideEl: HTMLElement | null = null;
  private hudEl: HTMLElement | null = null;
  private crispEl: HTMLInputElement | null = null;
  private angleEl: HTMLInputElement | null = null;
  private flatEl: HTMLInputElement | null = null;
  private orthoEls: { box: HTMLInputElement; part: OutlinePart }[] = [];
  private paletteItems: HTMLButtonElement[] = [];
  private boardDirty = true;
  private sideSliding = false;
  private boardObserver: ResizeObserver | null = null;
  /** In-place battle HUD state so kills/damage never rebuild `#defend-hud` or force layout. */
  private hudSimKey = "";
  private hudEnemiesEl: HTMLElement | null = null;
  private hudCountEl: HTMLElement | null = null;
  private hudKeepEl: HTMLElement | null = null;
  private hudLastRemaining = -1;
  private hudLastHp = -1;
  private hudLastMax = -1;

  constructor(root: HTMLElement, host: DefendHost) {
    this.root = root;
    this.host = host;
    installWallTiles();
    Object.assign(window, { defendFrameTimes: (enabled?: boolean) => this.frameTimes.toggle(enabled) });
    window.addEventListener("resize", () => this.layoutBoard());
    document.addEventListener('visibilitychange', () => { this.lastTime = 0; this.stopSummoning(); if (document.hidden) this.snapshotNow(); });
    window.addEventListener("blur", () => this.stopSummoning());
  }

  /** Called when the DEFEND tab is shown (or its data changed elsewhere). */
  show() {
    this.lastTime = 0;
    this.boardDirty = true;
    this.stopSummoning();
    if (!this.host.devMode()) this.testerSelected = false;
    if (!this.testerAllowed() && this.sim?.unitTester) { this.phase = "build"; this.sim = null; this.map = null; this.weather = null; this.night = 0; this.hideBanner(); }
    if (!this.built) this.build();
    if (!this.resumeOffered) { this.resumeOffered = true; void this.offerResume(); }
    if(!this.sim) {
      const map=this.currentMap(),source={levels:this.save.levels,bonuses:this.bonuses()};
      let changed=false;
      for(const b of map.buildings){const o=layoutOrders(this.save.layout,b);if(!o)continue;const before=JSON.stringify(decodeOrders(o));clampOrders(b,source,o);changed ||= before!==JSON.stringify(decodeOrders(o));}
      if(changed)this.host.persist();
    }
    this.renderChrome();
    this.relayout();
  }

  /** Called every animation frame while the tab is visible. */
  frame(time: number) {
    const dt = this.lastTime ? (time - this.lastTime) / 1000 : 0;
    this.lastTime = time;
    if (!this.built) return;
    const measuring = this.sim && this.phase === "sim";
    const start = performance.now();
    if (this.sim && this.phase === "sim") {
      this.repeatSummon(time);
      if (!this.journal?.open && !this.storyOpen && !this.victory?.open && !this.host.tutorial?.open) this.sim.update(dt);
    } else if (this.sim && this.phase === "over" && (this.sim.floods.length || this.sim.sinkings.length)) ageWater(this.sim, Math.min(dt, 0.25));
    const updated = performance.now();
    if (this.sim && this.phase === 'sim') {
      this.handleEvents();
      // (A run that reached the Ember Forge's border has ended.)
      if (dt > 0 && this.sim) this.sounds.hear(this.sim);
    }
    this.fadeNight(dt);
    this.teach();
    this.keepBricks?.step(dt);
    if (this.messageT > 0) {
      this.messageT -= dt;
      if (this.messageT <= 0) this.setMessage("");
    }
    this.fitView();
    this.placeSpecialty();
    if (this.specialty && !("side" in this.specialty.target)) {
      const kind = targetKind(this.save, this.specialty.target), game = this.game();
      if (isEconomyBuilding(kind) && game) {
        const state = `${kind}:${economySkills(kind).map(id=>game.skills[id]).join(',')}:${game.researchJob?.id??''}:${Math.floor((this.host.clock?.()??Date.now())/1000)}`;
        if (state !== this.economyTreeState) { this.economyTreeState = state; this.renderSpecialty(); }
      }
    }
    if (this.specialty && !this.pointers.session?.overlay()) this.treeCircle?.frame(time, this.host.reduceMotion() || matchMedia("(prefers-reduced-motion: reduce)").matches);
    const drawing = performance.now();
    this.draw(false);
    if (this.renderer) this.pointers.drawLoupe(this.renderer);
    const drawn = performance.now();
    if (measuring && this.sim && !document.hidden) {
      this.performance.sample(this.sim.wave, this.sim.enemies.length, dt * 1000, updated - start, drawn - drawing);
      if (this.performanceEnd) this.performance.finish(this.performanceEnd);
      this.performanceEnd = null;
    }
    if (this.phase === "sim") { this.updateHud(); this.updateTally(); this.updateSkillCooldowns(); this.keepSnapshot(); }
    if (measuring && this.renderer && !document.hidden) this.frameTimes.sample({
      frameMs: dt * 1000, updateMs: updated - start, ...this.renderer.timings,
      uiMs: drawing - updated + performance.now() - drawn,
    });
    if (this.renderer && !document.hidden) this.diag.sample({
      frameMs: dt * 1000, updateMs: updated - start, ...this.renderer.timings,
      uiMs: drawing - updated + performance.now() - drawn,
    }, this.phase, this.sim?.wave ?? 0, this.sim?.enemies.length ?? 0);
  }

  /** Developer aid: advance the running defense by `seconds` at once,
   * optionally forcing the weather. */
  fastForward(seconds: number, weather?: Weather) {
    if (!this.sim || this.phase !== "sim") return;
    this.performance.finish('fast-forward');
    if (weather) { this.weather = weather; this.sim.snowOverride = !!weather.snow; }
    for (let t = 0; t < seconds && this.phase === "sim"; t += 0.25) {
      this.sim.update(0.25 / this.sim.speed);
      this.handleEvents();
      this.fadeNight(0.25);
    }
    this.performanceEnd = null;
    this.draw();
    this.updateHud();
  }

  /** Night falls while a boss wave is being fought and lifts once it's won. */
  private fadeNight(dt: number) {
    const sim = this.sim;
    const fighting = !!sim && this.phase !== "build" && isBossWave(sim.wave) && (sim.spawnQueue.length > 0 || sim.enemies.length > 0 || this.phase === "over");
    const target = fighting ? 1 : 0;
    // A distant bell as night falls; a rooster once a boss wave is won.
    if (target !== this.nightTarget) {
      this.nightTarget = target;
      if (target) play("dusk");
      else if (sim && !sim.lost && this.phase !== "over") play("dawn");
    }
    const step = dt / NIGHT_FADE_SECONDS;
    this.night = target > this.night ? Math.min(target, this.night + step) : Math.max(target, this.night - step);
  }

  /** What can be heard over the city: the area's weather and the boss
   * waves' night outdoors, each land's own wind, drips and the old
   * workings' rumbles underground, the forge's fires, and the battle's own
   * blazes. */
  ambience(): Scene {
    if (!this.built) return QUIET;
    const area = areaForWave(Math.max(this.sim?.wave ?? 1, startingWave(this.save)));
    const w = this.weather, night = this.night, under = area.climate === "underground", cold = area.climate === "cold";
    const green = area.id === "moss" || area.id === "magic" || area.id === "fungal";
    const blazes = this.phase === "sim" ? Math.min(1, (this.sim?.blazes.length ?? 0) / 10) : 0;
    return {
      rain: w?.rain ? (night > 0.5 ? 1 : 0.55) : 0,
      wind: w?.blizzard ? 0.95 : w?.snow ? 0.5 : w?.sand ? 0.75 : under ? 0.05 : w?.rain ? 0.35 : cold ? 0.4 : 0.18,
      howl: w?.blizzard ? 1 : w?.snow || (cold && !w) ? 0.25 : 0,
      sand: w?.sand || (area.id === "desert" && !w) ? 1 : 0,
      thunder: w?.rain ? (night > 0.5 ? 4 : 0.8) : 0,
      birds: green && !w?.rain ? (1 - night) * 0.9 : 0,
      night: !under && !cold ? night : 0,
      drips: under ? 0.8 : 0,
      fire: Math.max(area.id === "ember" ? 0.4 : 0, blazes * 0.7),
      muffle: 0,
      mine: under ? 0.5 : 0,
      land: green ? "forest" : cold ? "frozen" : area.id === "desert" ? "desert" : undefined,
      blight: this.phase === "sim" && this.sim?.blobs && this.sim.enemies.some((e) => !!e.blob?.core && e.hp > 0) ? 1 : 0,
    };
  }

  /** Pause bookkeeping when the tab is hidden, so time doesn't jump. */
  pause() {
    this.lastTime = 0;
    this.stopSummoning();
    this.pointers.end();
    this.frameTimes.toggle(this.frameTimes.enabled);
  }

  /** The save the page works on: at the Ember Forge outpost (`outpost.ts`)
   * its view of it, with the outpost's city and palette. */
  /** The filler houses' density the current map was generated at. */
  private mapDensity = 1;

  private get save(): DefendSave {
    const home = this.host.save();
    return this.atOutpost ? outpostView(home) : home;
  }

  /** Whether the page is at the Ember Forge outpost: the battle's own city
   * while one runs, else whether the starting wave is the forge's. */
  get atOutpost(): boolean {
    if (this.sim) return !!this.sim.map.outpost;
    return !this.testerSelected && outpostWave(startingWave(this.host.save()));
  }

  /** The whole save, as the outpost sees it while there. */
  private game(): Save | undefined {
    const game = this.host.game?.();
    return game && this.atOutpost ? outpostGame(game) : game;
  }

  private bonuses(): Bonuses {
    const game = this.atOutpost ? this.game() : undefined;
    return game ? this.host.bonuses(game) : this.host.bonuses();
  }

  // ── DOM ───────────────────────────────────────────────────────────────
  private build() {
    this.built = true;
    this.root.innerHTML = `
      <div class="defend-head">
        <div class="defend-left" id="defend-left"></div>
        <div class="defend-center" id="defend-center"><div class="defend-hud" id="defend-hud"></div></div>
        <div class="defend-right"><div class="defend-left" id="defend-extra"></div>
        <button class="defend-journal-button" id="defend-journal" aria-label="Enemy journal" aria-haspopup="dialog"><canvas width="20" height="20"></canvas></button>
        <button class="defend-cog" id="defend-cog" aria-label="Defend settings" aria-expanded="false">⚙</button>
        </div><div class="defend-settings" id="defend-settings" hidden></div>
      </div>
      <div class="defend-city" id="defend-city">
        <div class="defend-stage" id="defend-stage">
          <aside class="defend-side" id="defend-side" aria-label="Palette"><div class="defend-palette" id="defend-palette"></div></aside>
          <div class="defend-board" id="defend-board"><canvas id="defend-canvas" aria-label="City defense board. Scroll or pinch to zoom, drag to pan."></canvas>
            <div class="defend-specialty" id="defend-specialty" role="dialog" aria-label="Specialization" hidden></div>
            <div class="defend-banner" id="defend-banner" role="dialog" aria-label="The keep has fallen" hidden></div>
            <div class="defend-message" id="defend-message" aria-live="polite"></div>
            <div class="defend-crisp"><button type="button" class="defend-diog" id="defend-diog" aria-label="Diagnostics">DIOG</button>${ORTHO_BOXES.map(([part, label]) => `<label><input type="checkbox" data-ortho="${part}"> ${label}</label>`).join("")}<label><input type="checkbox" id="defend-angle"> Angle view</label><label><input type="checkbox" id="defend-flat"> Flat top buildings</label><label><input type="checkbox" id="defend-crisp"> Crisp pixels</label></div></div>
        </div>
      </div>
      <dialog class="defend-journal-dialog" aria-labelledby="defend-journal-title"></dialog>
      <dialog class="defend-wave-dialog" aria-labelledby="defend-wave-title"></dialog>
      <dialog class="defend-resume-dialog" aria-labelledby="defend-resume-title"></dialog>`;
    this.keepBricks = new KeepBricks();
    this.stageEl = this.root.querySelector<HTMLElement>("#defend-stage");
    this.boardEl = this.root.querySelector<HTMLElement>("#defend-board");
    this.sideEl = this.root.querySelector<HTMLElement>("#defend-side");
    this.hudEl = this.root.querySelector<HTMLElement>("#defend-hud");
    this.boardDirty = true;
    this.sideSliding = false;
    this.tallyEl = null;
    this.tallyList = null;
    this.tallyNodes.clear();
    this.tallyKey = "";
    this.hudSimKey = "";
    this.hudEnemiesEl = this.hudCountEl = this.hudKeepEl = null;
    this.paletteItems = [];
    this.boardObserver?.disconnect();
    if (typeof ResizeObserver !== "undefined" && this.boardEl) {
      this.boardObserver = new ResizeObserver(() => { this.boardDirty = true; });
      this.boardObserver.observe(this.boardEl);
    }
    if (this.sideEl) {
      this.sideEl.addEventListener("transitionrun", () => { this.sideSliding = true; this.boardDirty = true; });
      this.sideEl.addEventListener("transitionend", () => { this.sideSliding = false; this.boardDirty = true; });
      this.sideEl.addEventListener("transitioncancel", () => { this.sideSliding = false; this.boardDirty = true; });
    }
    // Only the explicit close buttons dismiss the report.
    this.root.querySelector<HTMLElement>("#defend-banner")!.addEventListener("click", (event) => {
      if ((event.target as Element).closest("[data-defeat-close]")) this.rebuild();
    });
    this.bindSpecialty();
    this.renderer = new DefendRenderer(this.root.querySelector("#defend-canvas")!);
    const crisp = (this.crispEl = this.root.querySelector<HTMLInputElement>("#defend-crisp")!);
    crisp.checked = !!this.host.crispZoom?.();
    crisp.onchange = () => {
      this.host.setCrispZoom?.(crisp.checked);
      this.draw();
    };
    const diog = this.root.querySelector<HTMLButtonElement>("#defend-diog")!;
    diog.onclick = () => void this.diogTap(diog);
    const angle = (this.angleEl = this.root.querySelector<HTMLInputElement>("#defend-angle")!);
    angle.checked = !!this.host.angleView?.();
    angle.onchange = () => {
      this.host.setAngleView?.(angle.checked);
      this.draw();
    };
    const flat = (this.flatEl = this.root.querySelector<HTMLInputElement>("#defend-flat")!);
    flat.checked = !!this.host.flatTops?.();
    flat.onchange = () => {
      this.host.setFlatTops?.(flat.checked);
      this.draw();
    };
    this.orthoEls = [];
    this.root.querySelectorAll<HTMLInputElement>("[data-ortho]").forEach((box) => {
      const part = box.dataset.ortho as OutlinePart;
      this.orthoEls.push({ box, part });
      box.checked = !!this.host.orthogonal?.(part);
      box.onchange = () => {
        this.host.setOrthogonal?.(part, box.checked);
        this.draw();
      };
    });
    const canvas = this.renderer.canvas;
    canvas.addEventListener("pointermove", (e) => {
      if (!this.spellBar) return;
      const p = this.renderer!.toCell(e.clientX, e.clientY);
      this.spellBar.point = { x: p.fx, y: p.fy };
    });
    this.root.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {this.spellBar?.cancel();}
    });
    document.addEventListener("keydown",e=>{if(e.key==="Escape"&&this.menu.element)this.menu.escape();});
    document.addEventListener("pointerdown",e=>{
      const target=e.target as Node;
      if(this.menu.element&&!this.menu.element.contains(target)&&target!==canvas)this.menu.dismiss();
    });
    canvas.addEventListener("pointerdown", (e) => this.pointers.down(e));
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.renderer!.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
    this.journal = this.root.querySelector<HTMLDialogElement>(".defend-journal-dialog")!;
    this.journal.addEventListener("close", () => { this.lastTime = 0; this.root.querySelector<HTMLButtonElement>("#defend-journal")!.focus(); });
    this.root.querySelector<HTMLButtonElement>("#defend-journal")!.onclick = () => {
      const tester = !this.testerAllowed() || this.sim?.unitTester ? "none" : this.phase === "build" ? "ready" : "busy";
      this.journal!.innerHTML = journalHTML(this.host.allJournal?.() ? allEnemyKinds() : this.save.discovered, tester);
      paintPortraits(this.journal!);
      this.journal!.querySelector<HTMLButtonElement>("[data-journal-close]")!.onclick = () => this.journal!.close();
      this.journal!.querySelector<HTMLButtonElement>("[data-journal-tester]")?.addEventListener("click", () => {
        this.journal!.close();
        this.startTester();
      });
      this.journal!.showModal();
      this.save.journalRead = [...this.save.discovered];
      this.host.persist();
      this.refreshJournal();
    };
    this.refreshJournal();
    const cog = this.root.querySelector<HTMLButtonElement>("#defend-cog")!;
    cog.onclick = (e) => {
      e.stopPropagation();
      this.settingsOpen = !this.settingsOpen;
      this.renderSettings();
    };
    document.addEventListener("click", (e) => {
      if (this.settingsOpen && !(e.target as HTMLElement).closest?.("#defend-settings, #defend-cog")) {
        this.settingsOpen = false;
        this.renderSettings();
      }
    });
  }

  private renderChrome() {
    this.root.querySelector("#defend-stage")!.classList.toggle("palette-right", this.save.paletteSide === "right");
    this.refreshJournal();
    this.renderControls();
    this.renderPalette();
    this.renderSide();
    this.renderSettings();
    this.updateHud();
    this.updateTally(true);
  }

  /** Left actions, a centered start/status, and wave/speed beside the journal. */
  private renderControls() {
    const el = this.root.querySelector<HTMLElement>("#defend-left")!;
    const center = this.root.querySelector<HTMLElement>("#defend-center")!;
    const extra = this.root.querySelector<HTMLElement>("#defend-extra")!;
    center.querySelector("#defend-start")?.remove();
    extra.innerHTML = "";
    this.root.querySelector(".defend-head")!.classList.toggle("defend-building", this.phase === "build");
    if (this.phase === "build") {
      el.innerHTML = `${this.sideToggle(t("control.build"))}<button id="defend-upgrades" title="Your tiles: buy more buildings and bombs"><canvas class="ui-sprite" width="48" height="48" aria-hidden="true"></canvas>${t("nav.tiles")}</button>
        <button class="defend-go${this.gateMissing() ? " needs-gate" : ""}" id="defend-start"${this.gateMissing() ? ` aria-disabled="true" title="${GATE_NEEDED}"` : ""}>${this.gateMissing() ? `<canvas class="defend-start-gate" width="48" height="48" aria-hidden="true"></canvas>` : ""}${this.testerSelected ? t("control.startTester") : t("control.start")}</button>
        <button class="defend-wave" id="defend-wave" style="${areaStyle(areaForWave(startingWave(this.save)))}" title="Choose the starting wave · ${this.testerSelected ? "Unit tester" : areaForWave(startingWave(this.save)).name}" aria-haspopup="dialog">${uiSprite("stage-select")}<small>${t("control.wave")} </small><b>${this.testerSelected ? t("control.tester") : startingWave(this.save)}</b></button>`;
      el.querySelector<HTMLButtonElement>("#defend-upgrades")!.onclick = () => this.host.openTiles?.();
      paintIcon(el.querySelector<HTMLCanvasElement>("#defend-upgrades canvas")!, "cityTile");
      this.bindSideToggle(el);
      el.querySelector<HTMLButtonElement>("#defend-wave")!.onclick = () => this.pickWave();
      const gateCanvas = el.querySelector<HTMLCanvasElement>(".defend-start-gate");
      if (gateCanvas) paintIcon(gateCanvas, "cityGate");
      el.querySelector<HTMLButtonElement>("#defend-start")!.onclick = () => {
        // No defense without a city gate in the keep's settlement.
        if (this.gateMissing()) {
          this.setMessage(GATE_NEEDED, 3);
          replay(this.root.querySelector("#defend-start"), "refused");
          replay(this.root.querySelector('[data-item="cityGate"]'), "refused");
          return;
        }
        // A zone's first wave opens with its story on a scroll, the first
        // time; the run starts once the scroll is put away.
        const story = this.testerSelected && this.testerAllowed() ? null : this.unreadStory(startingWave(this.save));
        if (!story) {
          this.startRun();
          this.relayout();
          return;
        }
        this.tellStory(story, () => {
          if (this.phase !== "build") return;
          this.startRun();
          this.relayout();
        });
      };
      center.prepend(el.querySelector("#defend-start")!);
      center.querySelector(".defend-pop")?.remove();
      if (!this.atOutpost) center.append(this.populationPill());
      extra.append(el.querySelector("#defend-wave")!);
    } else if (this.phase === "sim") {
      const armed = performance.now() < this.abandonArmed;
      el.innerHTML = `${this.sideToggle(this.sim?.unitTester ? t("control.enemies") : t("control.skills"))}<button id="defend-abandon" class="defend-danger ${armed ? "armed" : ""}">${armed ? t("control.confirm") : t("control.abandon")}</button>
        <button id="defend-speed" title="Battle speed">${this.sim?.speed ?? 1}×</button>`;
      el.querySelector<HTMLButtonElement>("#defend-abandon")!.onclick = () => {
        if (performance.now() < this.abandonArmed) {
          this.abandonArmed = 0;
          this.performance.finish('abandoned');
          this.endRun();
          return;
        }
        this.abandonArmed = performance.now() + 3000;
        this.renderControls();
        setTimeout(() => this.phase === "sim" && this.renderControls(), 3050);
      };
      this.bindSideToggle(el);
      el.querySelector<HTMLButtonElement>("#defend-speed")!.onclick = () => {
        if (!this.sim) return;
        const top = this.save.speed3 ? 3 : 2;
        this.sim.speed = this.sim.speed >= top ? 1 : this.sim.speed + 1;
        this.save.battleSpeed = this.sim.speed as 1 | 2 | 3;
        this.host.persist();
        this.renderControls();
      };
      extra.append(el.querySelector("#defend-speed")!);
    } else el.innerHTML = "";
  }

  /** Leaves the fallen city for the build phase: the summary closes and the
   * palette comes back. */
  private rebuild() {
    if (this.phase !== "over") return;
    this.stopSummoning();
    this.phase = "build";
    this.sim = null;
    this.map = null;
    this.weather = null;
    this.night = 0;
    this.picked = null;
    this.hideBanner();
    this.renderChrome();
    this.relayout();
  }

  /** The button that slides the side panel (the palette) in and out. */
  private sideToggle(label: string) {
    const open = this.phase !== "over" && this.sideOpen[this.phase];
    return `<button id="defend-side-toggle" class="defend-side-toggle" aria-pressed="${open}" aria-controls="defend-side">☰ ${label}</button>`;
  }
  private bindSideToggle(el: HTMLElement) {
    const toggle = el.querySelector<HTMLButtonElement>("#defend-side-toggle");
    if (!toggle) return;
    toggle.onclick = () => {
      if (this.phase === "over") return;
      this.sideOpen[this.phase] = !this.sideOpen[this.phase];
      if (!this.sideOpen[this.phase]) this.stopSummoning();
      toggle.setAttribute("aria-pressed", String(this.sideOpen[this.phase]));
      this.renderSide();
    };
  }

  /** Whether the next defense is held back for want of a city gate in the
   * keep's settlement (the home city's only; the Unit tester needs none). */
  private gateMissing(): boolean {
    return !this.atOutpost && !(this.testerSelected && this.testerAllowed()) && !gateReady(this.host.save().layout);
  }

  /** The population pill beside the start: people housed over room. */
  private populationPill(): HTMLElement {
    const pop = population(this.host.save());
    const pill = document.createElement("span");
    pill.className = `defend-pop${pop.free < 0 ? " over" : pop.free === 0 ? " full" : ""}`;
    pill.title = `Population ${pop.used} / ${pop.capacity}`;
    pill.setAttribute("aria-label", pill.title);
    pill.innerHTML = `${iconCanvas("population")}<b>${pop.used}/${pop.capacity}</b>`;
    installCurrencyArt(pill);
    return pill;
  }
  /** Refreshes the pill after the city changed. */
  private refreshPopulation() {
    const old = this.root.querySelector(".defend-pop");
    if (!old || this.phase !== "build") return;
    old.replaceWith(this.populationPill());
  }
  /** A placement turned away for want of room: the pill shakes. */
  private refusePopulation() {
    this.setMessage(POPULATION_FULL, 2);
    play("actionError");
    replay(this.root.querySelector(".defend-pop"), "refused");
  }

  /** Opens or closes the side panel; the board's view narrows or widens
   * with it, frame by frame, as it slides. */
  private renderSide() {
    const open = this.phase !== "over" && this.sideOpen[this.phase];
    const stage = this.stageEl ?? this.root.querySelector<HTMLElement>("#defend-stage")!;
    stage.classList.toggle("side-open", open);
    stage.classList.toggle("unit-testing", !!this.sim?.unitTester);
    (this.sideEl ?? this.root.querySelector<HTMLElement>("#defend-side")!).setAttribute("aria-hidden", String(!open));
    this.boardDirty = true;
  }

  /** DEFEND-only settings, behind the cog. */
  private renderSettings() {
    const el = this.root.querySelector<HTMLElement>("#defend-settings");
    const cog = this.root.querySelector<HTMLButtonElement>("#defend-cog");
    if (!el || !cog) return;
    el.hidden = !this.settingsOpen;
    cog.setAttribute("aria-expanded", String(this.settingsOpen));
    if (!this.settingsOpen) return;
    const side = this.save.paletteSide;
    el.innerHTML = `<small>DEFEND SETTINGS</small>
      <div class="defend-setting"><span>Palette side</span><span class="defend-seg">
        <button data-side="left" aria-pressed="${side === "left"}">Left</button><button data-side="right" aria-pressed="${side === "right"}">Right</button></span></div>
      <div class="defend-setting"><label for="defend-healthbars">${t("setting.healthbars")}</label><select id="defend-healthbars">${SETTINGS.healthbars.choices.map(([v]) => `<option value="${v}" ${(this.host.healthbars?.() ?? "action") === v ? "selected" : ""}>${t(`settings.healthbars.${v}`)}</option>`).join("")}</select></div>
      <div class="defend-setting"><span>Board view</span><button id="defend-reset-view">Reset zoom</button></div>`;
    el.querySelectorAll<HTMLButtonElement>("[data-side]").forEach((b) => {
      b.onclick = () => {
        this.save.paletteSide = b.dataset.side as "left" | "right";
        this.host.persist();
        this.renderChrome();
      };
    });
    el.querySelector<HTMLSelectElement>("#defend-healthbars")!.onchange = (event) => this.host.setHealthbars?.((event.target as HTMLSelectElement).value as HealthbarMode);
    el.querySelector<HTMLButtonElement>("#defend-reset-view")!.onclick = () => this.renderer?.resetCam();
  }

  private renderPalette() {
    this.stopSummoning();
    this.paletteItems = [];
    const el = this.root.querySelector<HTMLElement>("#defend-palette")!;
    if (this.sim?.unitTester && this.testerAllowed()) {
      el.innerHTML = `<small class="defend-palette-title">ENEMIES</small>` +
        this.testerKinds().map(kind => `<button class="defend-item defend-enemy" data-enemy="${kind}" aria-label="Summon ${ENEMIES[kind].name}" title="Summon ${ENEMIES[kind].name}"><canvas data-portrait="${kind}" width="80" height="80" aria-hidden="true"></canvas><span>${ENEMIES[kind].name}</span></button>`).join("");
      paintPortraits(el);
      el.querySelectorAll<HTMLButtonElement>("[data-enemy]").forEach(button => {
        const kind = button.dataset.enemy as EnemyKind;
        button.onpointerdown = event => {
          if (event.button !== 0 || !event.isPrimary || this.phase !== "sim") return;
          this.stopSummoning();
          // Nothing yet: a swipe through the list to scroll must not summon.
          this.summonHold = { kind, button, pointerId: event.pointerId, next: performance.now() + 350, x: event.clientX, y: event.clientY, held: false };
        };
        button.onpointermove = event => {
          const hold = this.summonHold;
          if (hold?.button === button && hold.pointerId === event.pointerId && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > TAP_SLOP) this.stopSummoning();
        };
        button.onpointerup = event => {
          const hold = this.summonHold;
          if (hold?.button === button && hold.pointerId === event.pointerId && !hold.held) this.summon(kind);
          this.stopSummoning();
        };
        button.onpointercancel = button.onpointerleave = () => this.stopSummoning();
        button.onclick = event => { if (event.detail === 0) this.summon(kind); };
        button.oncontextmenu = event => event.preventDefault();
      });
      return;
    }
    const s = this.save;
    // One entry a kind for its plain copies, and one for each path and
    // rank its upgraded copies waiting here keep.
    const room = this.phase === "build" && !this.atOutpost ? population(this.host.save()).free : Infinity;
    const crowded = (id: string) => {
      const item = id.split("~")[0] as PaletteItem;
      return isPlacedKind(item) && populationCost(item) > room;
    };
    const all: { id: string; name: string; count: number; icon: IconItem; look?: string }[] =
      this.phase === "build"
        ? PALETTE_ITEMS.filter((item) => inCategory(item, this.category) && !(this.atOutpost && (item === "mine" || item === "library"))).flatMap((item) => [
            { id: item, name: ITEM_NAMES[item], count: plainAvailable(s, item), icon: item as IconItem },
            ...keptGroups(s, item).map((g) => ({ id: `${item}~${g.path}~${g.rank}`, name: `${ITEM_NAMES[item]} · ${specialtyLabel(g)}`, count: g.count, icon: item as IconItem, look: pathLook(item, g.path, g.rank) })),
          ])
        : [
            { id: "bomb", name: "Bomb", count: s.bombs, icon: "bomb" },
            { id: "banner", name: "War banner", count: Infinity, icon: "banner" },
            { id: "necromancy", name: "Necromancy", count: Infinity, icon: "necromancy" },
            { id: "meteor", name: "Meteor strike", count: Infinity, icon: "meteor" },
            { id: "frostNova", name: "Frost nova", count: Infinity, icon: "frostNova" },
            { id: "reinforcements", name: "Reinforcements", count: Infinity, icon: "reinforcements" },
          ];
    const entries = this.host.showEmpty?.() ? all : all.filter((e) => e.count > 0);
    el.innerHTML =
      (this.phase === "build" ? this.categoryPicker() : `<small class="defend-palette-title">SKILLS</small>`) +
      entries
        .map(
          (e) =>
            `<button class="defend-item ${e.count ? "" : "empty"}${crowded(e.id) ? " crowded" : ""}" data-item="${e.id}" title="${e.name}" aria-label="${e.name}, ${e.count === Infinity ? "unlimited" : `${e.count} left`}">
              <span class="defend-item-face"><canvas width="96" height="96" data-icon="${e.icon}"${e.look ?? ""}></canvas></span><span>${e.name}</span><b>×${e.count === Infinity ? "∞" : e.count}</b></button>`,
        )
        .join("") +
      (entries.length ? "" : `<small class="defend-palette-none">None owned</small>`);
    el.querySelectorAll<HTMLCanvasElement>("canvas[data-icon]").forEach((c) => paintIcon(c, c.dataset.icon as IconItem));
    paintPathIcons(el);
    this.paletteItems = Array.from(el.querySelectorAll<HTMLButtonElement>("[data-item]"));
    for (const b of this.paletteItems) {
      b.onpointerdown = (e) => this.pressPalette(b.dataset.item!, e);
      // A long press opens the tile's upgrade tree, not the browser's menu.
      b.oncontextmenu = (e) => e.preventDefault();
    }
    this.updateSkillCooldowns();
    const picker = el.querySelector<HTMLButtonElement>("#defend-category");
    if (picker)
      picker.onclick = () => {
        this.categoriesOpen = !this.categoriesOpen;
        this.renderPalette();
      };
    el.querySelectorAll<HTMLButtonElement>("[data-category]").forEach((b) => {
      b.onclick = () => {
        this.category = b.dataset.category as PaletteCategory;
        this.categoriesOpen = false;
        this.renderPalette();
        el.scrollTop = 0;
      };
    });
  }

  /** Whether the Unit tester is open to the player: always in Developer
   * mode, otherwise once an enemy has been beaten. */
  private testerAllowed() {
    return this.host.devMode() || this.save.defeated.length > 0;
  }

  /** The enemies the Unit tester summons: every species in Developer mode,
   * otherwise those the player has beaten, in catalog order. */
  private testerKinds(): EnemyKind[] {
    const all = Object.keys(ENEMIES) as EnemyKind[];
    if (this.host.devMode()) return all;
    const beaten = new Set(this.save.defeated);
    return all.filter(k => beaten.has(k));
  }

  /** The journal's Unit tester: starts a tester run at once, its enemies open. */
  private startTester() {
    if (this.phase !== "build" || !this.testerAllowed()) return;
    this.picked = null;
    this.testerSelected = true;
    this.sideOpen.sim = true;
    this.startRun();
    // Outside Developer mode the journal is the only way in; the next
    // Start is an ordinary wave again.
    if (!this.host.devMode()) this.testerSelected = false;
    this.relayout();
  }

  /** The Unit tester's box of living enemies a kind, each `[icon] ×N`,
   * counted a few times a second; folded to its button when hidden. */
  private updateTally(force = false) {
    const board = this.boardEl ?? this.root.querySelector<HTMLElement>("#defend-board");
    let el = this.tallyEl;
    const sim = this.sim;
    if (!board || !sim?.unitTester || this.phase !== "sim") {
      el?.remove();
      this.tallyEl = null;
      this.tallyList = null;
      this.tallyNodes.clear();
      this.tallyKey = "";
      return;
    }
    const now = performance.now();
    if (!force && el && now - this.tallyAt < 200) return;
    this.tallyAt = now;
    if (!el) {
      el = document.createElement("div");
      el.id = "defend-tally";
      el.className = "defend-tally";
      el.addEventListener("click", (event) => {
        if (!(event.target as Element).closest("[data-tally-toggle]")) return;
        this.save.tallyHidden = !this.save.tallyHidden || undefined;
        this.host.persist();
        this.updateTally(true);
      });
      board.append(el);
      this.tallyEl = el;
    }
    const counts = this.tallyCounts;
    counts.clear();
    // One a body: a fortress's parts and a worm's trailing segments are its own.
    for (const e of sim.enemies) if (e.hp > 0 && !e.fortressPart && e.leader === undefined) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
    const rows = [...counts].sort((a, b) => b[1] - a[1] || ENEMIES[a[0]].name.localeCompare(ENEMIES[b[0]].name));
    const hidden = !!this.save.tallyHidden;
    const key = hidden ? "hidden" : rows.map(([k]) => k).join(",");
    if (key !== this.tallyKey) {
      const wasHidden = this.tallyKey === "hidden" || this.tallyKey === "";
      this.tallyKey = key;
      el.classList.toggle("folded", hidden);
      if (hidden || wasHidden || !this.tallyList) {
        this.tallyNodes.clear();
        this.tallyList = null;
        el.innerHTML = `<button class="defend-tally-toggle" data-tally-toggle aria-expanded="${!hidden}" aria-label="${hidden ? "Show enemy counts" : "Hide enemy counts"}" title="${hidden ? "Show enemy counts" : "Hide enemy counts"}">${DEMON_ICON}</button>` +
          (hidden ? "" : "<ul></ul>");
        this.tallyList = el.querySelector("ul");
      }
      if (!hidden && this.tallyList) {
        const ul = this.tallyList;
        for (const [k, node] of this.tallyNodes) {
          if (!counts.has(k)) { node.li.remove(); this.tallyNodes.delete(k); }
        }
        let cursor = ul.firstElementChild;
        for (const [k] of rows) {
          let node = this.tallyNodes.get(k);
          if (!node) {
            const li = document.createElement("li");
            li.dataset.tally = k;
            li.title = ENEMIES[k].name;
            const cv = document.createElement("canvas");
            cv.dataset.tallyIcon = k;
            cv.width = 24; cv.height = 24;
            cv.setAttribute("aria-hidden", "true");
            paintEnemyIcon(cv, k);
            const span = document.createElement("span");
            span.append("×");
            const b = document.createElement("b");
            span.append(b);
            li.append(cv, span);
            node = { li, b, count: -1 };
            this.tallyNodes.set(k, node);
          }
          if (node.li !== cursor) ul.insertBefore(node.li, cursor);
          else cursor = cursor.nextElementSibling;
        }
      }
    }
    if (hidden) return;
    for (const [k, n] of rows) {
      const node = this.tallyNodes.get(k);
      if (node && node.count !== n) {
        node.count = n;
        node.b.textContent = String(n);
      }
    }
  }

  private summon(kind: EnemyKind) {
    if (this.phase !== "sim" || !this.testerAllowed() || this.journal?.open || !this.testerKinds().includes(kind)) return;
    if (!this.sim?.summonEnemy(kind)) this.setMessage("Enemy limit reached. Clear enemies before summoning more.");
  }

  private repeatSummon(now: number) {
    const hold = this.summonHold;
    if (!hold) return;
    if (!this.testerAllowed() || !this.sim?.unitTester || this.sim.lost || this.journal?.open || !this.sideOpen.sim) { this.stopSummoning(); return; }
    if (now >= hold.next) { hold.held = true; this.summon(hold.kind); hold.next = now + 100; }
  }

  private stopSummoning() {
    this.summonHold = null;
  }

  private updateSkillCooldowns() {
    if (this.phase !== "sim" || !this.sim) {
      this.spellBar?.cancel();
      if (this.spellBar) this.spellBar.el.hidden = true;
      return;
    }
    // Every strike spell is always at hand, as in the Skills palette.
    if (!this.spellBar) {
      this.spellBar = new SpellBar(STRIKE_SPELLS);
      (this.boardEl ?? this.root.querySelector("#defend-board")!).append(this.spellBar.el);
    }
    this.spellBar.el.hidden = false;
    this.spellBar.update(this.sim, true, this.host.reduceMotion());
    for (const button of this.paletteItems) {
      const item = button.dataset.item, banner = item === "banner", necro = item === "necromancy", meteor = item === "meteor", frost = item === "frostNova", called = item === "reinforcements", spell = necro || meteor || frost || called;
      const left = banner ? this.sim.bannerRemaining : necro ? this.sim.necroRemaining : meteor ? this.sim.meteorRemaining : frost ? this.sim.frostRemaining : called ? this.sim.reinforceRemaining : 0;
      const cooldown = banner ? this.sim.bannerCooldown : necro ? this.sim.necroCooldown : meteor ? this.sim.meteorCooldown : frost ? this.sim.frostCooldown : called ? this.sim.reinforceCooldown : 0;
      const ready = left === 0 && (banner || spell || this.save.bombs > 0);
      const fill = cooldown ? Math.floor((1 - left / cooldown) * 100) : ready ? 100 : 0;
      const key = `${fill}:${Math.ceil(left)}:${ready}:${this.save.bombs}`;
      if (button.dataset.cooldown === key) continue;
      button.dataset.cooldown = key;
      button.classList.toggle("skill-ready", ready);
      button.classList.toggle("skill-loading", left > 0);
      button.style.setProperty("--skill-fill", `${fill}%`);
      button.disabled = !ready;
      const name = banner ? "War banner" : necro ? "Necromancy" : meteor ? "Meteor strike" : frost ? "Frost nova" : called ? "Reinforcements" : "Bomb";
      const status = left > 0 ? `Ready in ${Math.ceil(left)} seconds` : ready ? banner || spell ? "Ready" : `Ready, ${this.save.bombs} left` : "None owned";
      button.title = `${name}: ${status}`;
      button.setAttribute("aria-label", `${name}: ${status}`);
    }
  }

  /** The palette's head while building: a button naming the category on
   * show, which opens the list of them. */
  private categoryPicker() {
    const name = PALETTE_CATEGORIES.find((c) => c.id === this.category)!.name;
    const open = this.categoriesOpen;
    const list = open
      ? `<div class="defend-categories" id="defend-categories" role="menu">${PALETTE_CATEGORIES.map(
          (c) => `<button role="menuitemradio" aria-checked="${c.id === this.category}" data-category="${c.id}">${c.name}</button>`,
        ).join("")}</div>`
      : "";
    return `<button class="defend-category" id="defend-category" aria-haspopup="menu" aria-expanded="${open}" aria-controls="defend-categories" title="Show a type of building"><span aria-hidden="true">☰</span> ${name}</button>${list}`;
  }

  /** A press on palette entry `id` picks up one of it, if any are left. */
  private pressPalette(id: string, e: PointerEvent) {
    if (e.button !== 0) return;
    if (id === "bomb") return this.pressBomb(e);
    if (id === "banner" && this.sim?.bannerRemaining) return;
    if (id === "banner") return this.phase === "sim" ? this.beginDrag({ from: "banner" }, e) : undefined;
    if (id === "necromancy") return this.phase === "sim" && !this.sim?.necroRemaining ? this.beginDrag({ from: "necromancy" }, e) : undefined;
    if (id === "meteor") return this.phase === "sim" && !this.sim?.meteorRemaining ? this.beginDrag({ from: "meteor" }, e) : undefined;
    if (id === "frostNova") return this.phase === "sim" && !this.sim?.frostRemaining ? this.beginDrag({ from: "frostNova" }, e) : undefined;
    if (id === "reinforcements") return this.phase === "sim" && !this.sim?.reinforceRemaining ? this.beginDrag({ from: "reinforcements" }, e) : undefined;
    // A kept copy's entry is "kind~path~rank".
    const [item, path, rank] = id.split("~") as [PaletteItem, PathId | undefined, string | undefined];
    if (this.phase === "build" && !this.atOutpost && isPlacedKind(item) && populationCost(item) > population(this.host.save()).free) return this.refusePopulation();
    if (path) {
      if (!keptGroups(this.save, item).some((g) => g.path === path && g.rank === Number(rank))) return;
      return this.beginDrag({ from: "palette", item, wear: { path, rank: Number(rank) } }, e);
    }
    if (!plainAvailable(this.save, item)) return this.setMessage(`No ${plural(ITEM_NAMES[item].toLowerCase())} left — buy more in the Tiles tab.`);
    this.beginDrag({ from: "palette", item }, e);
  }

  private pressBomb(e: PointerEvent) {
    if (!this.save.bombs || this.phase !== "sim") return this.setMessage("No bombs left — buy more in the Tiles tab.");
    this.beginDrag({ from: "bomb" }, e);
  }

  private updateHud() {
    const el = this.hudEl ?? this.root.querySelector<HTMLElement>("#defend-hud");
    if (!el) return;
    const best = this.save.bestWave;
    if (this.phase === "build" || !this.sim) {
      this.hudSimKey = "";
      this.hudEnemiesEl = this.hudCountEl = this.hudKeepEl = null;
      const html = `<span data-drop="1">Best wave <b>${best}</b></span>`;
      if (el.dataset.html !== html) {
        el.dataset.html = el.innerHTML = html;
        this.fitHud();
      }
      return;
    }
    const sim = this.sim;
    const hp = Math.max(0, sim.keepHp()),
      max = sim.keepMaxHp();
    const hpCeil = Math.ceil(hp);
    let alive = 0;
    const enemies = sim.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.hp > 0 && !e.fortressPart) alive++;
    }
    const remaining = sim.spawnQueue.length + alive;
    this.keepBricks?.set(hp / max);
    const waveLabel = t("control.wave"), keepLabel = t("control.keep");
    const key = sim.unitTester ? `tester:${keepLabel}` : `${sim.wave}:${waveLabel}:${keepLabel}`;
    if (key !== this.hudSimKey || !this.hudCountEl || !this.hudEnemiesEl || !this.hudKeepEl) {
      this.hudSimKey = key;
      el.dataset.html = "";
      el.innerHTML = `<span class="defend-wave-status"><span>${sim.unitTester ? `<b title="Unit tester">Tester</b>` : `<small>${waveLabel} </small><b>${sim.wave}</b>`}</span><span class="defend-enemies" title="${remaining} enemies remaining" aria-label="${remaining} enemies remaining">${DEMON_ICON}<span>${remaining}</span></span></span><span class="defend-keep" title="Keep ${hpCeil} / ${max}"><small>${keepLabel}</small><span class="defend-keep-meter"><i></i></span></span>`;
      if (this.keepBricks) el.querySelector(".defend-keep i")?.replaceWith(this.keepBricks.canvas);
      this.hudEnemiesEl = el.querySelector<HTMLElement>(".defend-enemies");
      this.hudCountEl = this.hudEnemiesEl?.querySelector<HTMLElement>("span") ?? null;
      this.hudKeepEl = el.querySelector<HTMLElement>(".defend-keep");
      this.hudLastRemaining = remaining;
      this.hudLastHp = hpCeil;
      this.hudLastMax = max;
      this.fitHud();
      return;
    }
    if (remaining !== this.hudLastRemaining) {
      this.hudLastRemaining = remaining;
      this.hudCountEl.textContent = String(remaining);
      const label = `${remaining} enemies remaining`;
      this.hudEnemiesEl.title = label;
      this.hudEnemiesEl.setAttribute("aria-label", label);
    }
    if (hpCeil !== this.hudLastHp || max !== this.hudLastMax) {
      this.hudLastHp = hpCeil;
      this.hudLastMax = max;
      this.hudKeepEl.title = `Keep ${hpCeil} / ${max}`;
    }
  }

  /** Never clip the status row: when it doesn't fit, drop whole pieces
   * (weather, best, then labels) until it does. */
  private fitHud() {
    const el = this.hudEl ?? this.root.querySelector<HTMLElement>("#defend-hud");
    if (!el) return;
    const raw = el.querySelectorAll<HTMLElement>("[data-drop]");
    if (!raw.length) return;
    const pieces = Array.from(raw).sort((a, b) => Number(a.dataset.drop) - Number(b.dataset.drop));
    for (const p of pieces) p.hidden = false;
    for (const p of pieces) {
      if (el.scrollWidth <= el.clientWidth + 1) break;
      p.hidden = true;
    }
  }

  private setMessage(text: string, seconds = 3) {
    this.message = text;
    this.messageT = text ? seconds : 0;
    const el = this.root.querySelector<HTMLElement>("#defend-message");
    if (el) el.textContent = text;
  }

  /** A message worth a herald: it rises in gold (`win`) or red (`dread`). */
  private proclaim(text: string, seconds: number, mood: "win" | "dread") {
    this.setMessage(text, seconds);
    const el = this.root.querySelector<HTMLElement>("#defend-message");
    replay(el, mood === "win" ? "herald" : "dread");
    if (mood === "win") sparksOver(el, "gold");
  }

  private showBanner(html: string, kind = "") {
    const b = this.root.querySelector<HTMLElement>("#defend-banner")!;
    b.innerHTML = html;
    b.className = `defend-banner ${kind}`.trim();
    b.hidden = false;
  }
  private hideBanner() {
    const b = this.root.querySelector<HTMLElement>("#defend-banner");
    if (b) b.hidden = true;
  }

  /** Fit the stage to the space left on screen, as tall as it can be
   * without the page ever scrolling; the board's view fills what the side
   * panel leaves of it. */
  private layoutBoard() {
    if (!this.renderer) return;
    this.fitHud();
    const stage = this.stageEl ?? this.root.querySelector<HTMLElement>("#defend-stage")!;
    if (!stage.offsetParent) return;
    if (this.floatBoard(stage)) {
      this.fitView(true);
      this.draw();
      return;
    }
    const top = stage.getBoundingClientRect().top + window.scrollY;
    // 24 px below leaves room for the board frame's lower brackets.
    let height = Math.max(160, Math.floor(window.innerHeight - top - this.navHeight() - 24));
    stage.style.height = `${height}px`;
    // Whatever padding the page adds, shrink until nothing overflows.
    const over = document.documentElement.scrollHeight - window.innerHeight;
    if (over > 0) {
      height = Math.max(160, height - over - 1);
      stage.style.height = `${height}px`;
    }
    this.fitView(true);
    this.draw();
  }

  /** Matches the board's canvas to its view, which changes size as the
   * side panel slides. */
  private fitView(force = false) {
    if (!this.renderer) return;
    if (!force && !this.boardDirty && !this.sideSliding) return;
    const stage = this.stageEl ?? this.root.querySelector<HTMLElement>("#defend-stage");
    const board = this.boardEl ?? this.root.querySelector<HTMLElement>("#defend-board");
    if (!stage || !board || !stage.offsetParent) return;
    this.boardDirty = false;
    // Zoomed all the way out the field fits the canvas itself along its
    // tighter side, beside the side panel too, so no wilds show past it.
    // While the panel slides the board keeps its scale and the camera
    // zooms instead, so the city isn't repainted every frame of the slide.
    const side = this.sideEl ?? this.root.querySelector<HTMLElement>("#defend-side");
    const sliding = !!side?.getAnimations().length;
    this.sideSliding = sliding;
    this.renderer.resize(board.clientWidth, board.clientHeight, sliding);
  }

  /** The landscape layout: the board fills the window (CSS sizes it), the
   * controls floating over it. Returns whether the layout is on. */
  private floatBoard(stage: HTMLElement) {
    if (!landscape()) return false;
    stage.style.height = "";
    this.fitView(true);
    return true;
  }

  /** Lay out now, and again next frame once the new DOM has settled. */
  private relayout() {
    this.layoutBoard();
    requestAnimationFrame(() => this.layoutBoard());
  }

  private navHeight() {
    return document.querySelector("nav")?.getBoundingClientRect().height ?? 80;
  }

  // ── Map & phases ──────────────────────────────────────────────────────
  private currentMap(): CityMap {
    const layout = this.save.layout;
    // The home city's filler houses grow in as the realm does (between
    // battles only: a battle's city never changes under it).
    const density = layout.outpost ? 1 : cityDensity(this.host.save());
    if (!this.map || this.mapLayout !== layout || (this.phase === "build" && this.mapDensity !== density)) {
      const fit = fitLayout(layout);
      if (!fit.ok) throw new Error(fit.reason);
      this.map = generateCity(fit, this.save.seed, density);
      this.mapDensity = density;
      this.map.trails = { seed: this.save.seed };
      if (layout.outpost) this.map.outpost = true;
      this.mapLayout = layout;
    }
    return this.map;
  }

  /** The starting wave picker: a tap on a wave starts the next defense there. */
  private pickWave() {
    const dialog = this.root.querySelector<HTMLDialogElement>(".defend-wave-dialog")!;
    dialog.innerHTML = wavePickerHTML(this.save, this.host.devMode(), this.testerSelected);
    dialog.querySelector<HTMLButtonElement>("[data-unit-tester]")?.addEventListener("click", () => {
      const was = this.atOutpost;
      this.testerSelected = true;
      dialog.close();
      if (this.atOutpost !== was) {
        this.picked = null;
        this.closeSpecialty();
        this.renderChrome();
      } else this.renderControls();
    });
    dialog.querySelector<HTMLButtonElement>("[data-wave-close]")!.onclick = () => dialog.close();
    dialog.querySelectorAll<HTMLButtonElement>("[data-wave]").forEach((b) => {
      b.onclick = () => {
        const was = this.atOutpost;
        this.save.startWave = Number(b.dataset.wave);
        this.testerSelected = false;
        this.host.persist();
        dialog.close();
        // Into or out of the Ember Forge: the other city and its palette.
        if (this.atOutpost !== was) {
          this.picked = null;
          this.closeSpecialty();
          this.renderChrome();
        } else this.renderControls();
      };
    });
    // The zone seals jump the list to their zone's heading, and the seal of
    // the zone in view stays marked as the list scrolls.
    const list = dialog.querySelector<HTMLElement>(".wave-list")!;
    const heads = Array.from(list.querySelectorAll<HTMLElement>("[data-zone]"));
    const seals = Array.from(dialog.querySelectorAll<HTMLButtonElement>("[data-zone-jump]"));
    const markZone = () => {
      const top = list.scrollTop + 8;
      let shown = heads[0]?.dataset.zone;
      for (const h of heads) if (h.offsetTop <= top) shown = h.dataset.zone;
      for (const s of seals) s.toggleAttribute("aria-current", s.dataset.zoneJump === shown);
    };
    seals.forEach((s) => s.onclick = () => {
      const head = list.querySelector<HTMLElement>(`[data-zone="${s.dataset.zoneJump}"]`);
      if (head) list.scrollTo({ top: head.offsetTop - 2 });
    });
    if (seals.length) list.addEventListener("scroll", markZone, { passive: true });
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ block: "center" });
    markZone();
  }

  /** Offers the first-time tutorial's Defend lessons when they may show:
   * the build menu, Keep and horn before the first battle, and the enemies,
   * the Keep's strength and the skills once the first wave is on the field
   * (after its story scroll is put away). */
  private teach() {
    const tutorial = this.host.tutorial;
    if (!tutorial || !this.renderer || this.pointers.session) return;
    const q = (sel: string) => this.root.querySelector(sel);
    // The palette when it's showing, else the button that opens it.
    const side = () => {
      const aside = q("#defend-side") as HTMLElement | null;
      if (!aside || aside.offsetWidth <= 0 || aside.offsetHeight <= 0 || getComputedStyle(aside).visibility === "hidden") return q("#defend-side-toggle");
      // Around the palette's buttons, not the empty run of its strip.
      const strip = (q("#defend-palette") ?? aside).getBoundingClientRect();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const b of Array.from(aside.querySelectorAll("button"))) {
        const r = b.getBoundingClientRect();
        if (r.width <= 0 || r.right < strip.left || r.left > strip.right || r.bottom < strip.top || r.top > strip.bottom) continue;
        x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom);
      }
      if (x0 === Infinity) return aside;
      x0 = Math.max(x0, strip.left); y0 = Math.max(y0, strip.top); x1 = Math.min(x1, strip.right); y1 = Math.min(y1, strip.bottom);
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    };
    if (this.phase === "build" && !this.picked && tutorial.wants("build")) {
      tutorial.offer("build", { keep: () => this.boardBox("keep"), palette: side, tiles: () => q("#defend-upgrades"), start: () => q("#defend-start") });
    } else if (this.phase === "sim" && this.sim && !this.sim.unitTester && tutorial.wants("battle") && this.enemyBox()) {
      tutorial.offer("battle", { enemies: () => this.enemyBox(), keep: () => q(".defend-keep"), skills: side, journal: () => q("#defend-journal") });
    }
  }

  /** Where a building of `kind` stands on the screen (the first one), or
   * null when there is none or it is out of view. */
  boardBox(kind: "keep" | "mine" | "library"): Box | null {
    const r = this.renderer;
    if (!r) return null;
    const fit = fitLayout(this.save.layout);
    const f = fit.ok ? fit.structures.find((s) => s.kind === kind) : null;
    if (!f) return null;
    const a = r.toClient(f.rect.x, f.rect.y), b = r.toClient(f.rect.x + f.rect.w, f.rect.y + f.rect.h);
    return this.onBoard({ x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y });
  }

  /** Around the enemies in view on the board, or null while none are. */
  private enemyBox(): Box | null {
    const r = this.renderer, sim = this.sim;
    if (!r || !sim) return null;
    const view = this.root.querySelector("#defend-canvas")!.getBoundingClientRect();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const e of sim.enemies) {
      if (e.raidProxy || e.hp <= 0) continue;
      const p = r.toClient(e.x, e.y);
      // Well onto the field, not just stepping over its edge.
      const inset = Math.max(24, Math.min(view.width, view.height) * 0.12);
      if (p.x < view.left + inset || p.x > view.right - inset || p.y < view.top + inset || p.y > view.bottom - inset) continue;
      x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
    }
    if (x0 === Infinity) return null;
    const grow = (lo: number, hi: number) => { const m = (lo + hi) / 2, half = Math.max(28, (hi - lo) / 2 + 16); return [m - half, m + half]; };
    const [l, rr] = grow(x0, x1), [t, b] = grow(y0, y1);
    return this.onBoard({ x: l, y: t, w: rr - l, h: b - t });
  }

  /** `box` cut to the board's canvas on the screen. */
  private onBoard(box: Box): Box | null {
    const v = this.root.querySelector("#defend-canvas")!.getBoundingClientRect();
    const x0 = Math.max(v.left, box.x), y0 = Math.max(v.top, box.y);
    const x1 = Math.min(v.right, box.x + box.w), y1 = Math.min(v.bottom, box.y + box.h);
    return x1 - x0 > 4 && y1 - y0 > 4 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }

  /** In the build phase, with nothing held: a new lesson may show. */
  get idle() {
    return this.phase === "build" && !this.pointers.session && !this.picked;
  }

  /** The story opening the zone that starts at `wave`, if it has not been
   * read yet. Automated browsers (the browser checks) skip stories unless
   * they ask for them with `window.showStories`. */
  private unreadStory(wave: number): ZoneStory | null {
    if (navigator.webdriver && !(window as { showStories?: boolean }).showStories) return null;
    const story = zoneStory(wave);
    return story && !this.save.storiesSeen.includes(areaForWave(wave).id) ? story : null;
  }

  /** Unrolls a zone's story over the page, marks it read, and holds the
   * battle (if one is running) until it is put away. */
  private tellStory(story: ZoneStory, then: () => void) {
    if (this.storyOpen) return;
    const area = (Object.keys(ZONE_STORIES) as AreaId[]).find((id) => ZONE_STORIES[id] === story);
    if (area && !this.save.storiesSeen.includes(area)) {
      this.save.storiesSeen.push(area);
      this.host.persist();
    }
    this.storyOpen = true;
    new StoryScroll(story, () => {
      this.storyOpen = false;
      this.lastTime = 0;
      then();
    }, this.host.reduceMotion());
  }

  /** The victory card for a new best wave, holding the battle until it is
   * put away; then the settlers' carriage sets out and the city celebrates
   * (presentation only: everything was granted and saved already). */
  private showVictory(pay: WavePay) {
    this.victory?.close();
    const stage = this.root.querySelector<HTMLElement>("#defend-stage")!;
    this.victory = new VictoryCard(stage, pay, () => {
      this.victory = null;
      this.lastTime = 0;
      this.renderer?.festivities.welcome(pay.population, performance.now(), this.host.reduceMotion());
    }, this.host.reduceMotion());
  }

  /** "Wave N unlocked!" in gold beside the wave button's place. */
  private announceUnlock(waves: number[]) {
    const host = this.root.querySelector<HTMLElement>(".defend-right");
    if (!host) return;
    host.querySelector(".defend-unlocked")?.remove();
    const note = document.createElement("p");
    note.className = "defend-unlocked";
    note.setAttribute("role", "status");
    note.textContent = waves.length > 1 ? `Waves ${waves.join(" and ")} unlocked!` : `Wave ${waves[0]} unlocked!`;
    host.append(note);
    sparksOver(note, "gold");
    setTimeout(() => note.remove(), 3600);
  }

  private startRun() {
    this.stopSummoning();
    this.performance.finish('restarted');
    this.performance = new BattlePerformance();
    this.performanceEnd = null;
    Object.assign(window, { defendPerformance: this.performance.history });
    // A fresh city every run; upgrades bought mid-run apply next time. The
    // build phase's own city, untouched by any battle, is the very city
    // `generateCity` would make again, so it's kept, with all the art made
    // for it (a whole regeneration and repaint otherwise).
    if (this.map && this.fought.has(this.map)) this.map = null;
    const map = this.currentMap();
    this.fought.add(map);
    // The keep's guards fight in Defend, mustering where the watchmen walked.
    this.menu.dismiss();
    this.sim = new DefendSim(map, { ...this.save.levels }, (defendRandom("rolls")() * 2147483648) | 0, { ...this.bonuses(), watch: cityWatch(this.save.keepRanks) });
    this.snapAt = 0;
    restoreOrders(this.sim);
    // Kills for the side panel: tallied by the building whose shot, troop or fire landed the blow.
    const kills = (this.kills = new Map());
    this.sim.tally = (id, _damage, killed) => { if (killed) kills.set(id, (kills.get(id) ?? 0) + 1); };
    this.sim.tallyHomes = new Map();
    musterWatch(this.sim, this.renderer?.cityLife.watchmenAt() ?? []);
    this.sim.speed = Math.min(this.save.battleSpeed, this.save.speed3 ? 3 : 2);
    if (this.testerSelected && this.testerAllowed()) this.sim.startUnitTester();
    else this.sim.startAt(startingWave(this.save));
    this.phase = "sim";
    this.closeSpecialty();
    this.newRecord = 0;
    const area = areaForWave(this.sim.unitTester ? 1 : startingWave(this.save));
    this.weatherArea = area.id;
    this.weather = rollWeather(undefined, area);
    this.night = 0;
    this.renderChrome();
    if (this.sim.unitTester) return;
    const w = this.weather, sky = w.blizzard ? "A blizzard howls in. " : w.snow ? "Snow drifts in. " : w.sand ? "A sandstorm blows in. " : w.mist ? "Mist creeps over the ground. " : w.rain ? "Rain rolls in. " : "";
    this.setMessage(`${sky}Here they come! ${this.sideOpen.sim ? "Drag" : "Open Skills and drag"} a bomb onto the field, plant the war banner to rally your troops, raise the fallen with Necromancy, call down a meteor, freeze them with a Frost nova, or drop in reinforcements.`, 4);
  }

  /** Leaves the battle at the Ember Forge's border for the build phase of
   * the city that fights `wave` (the outpost or home), which becomes the
   * next starting wave. */
  private travel(wave: number) {
    void clearSnapshot();
    this.essenceAt = -Infinity;
    this.payEssence();
    this.stopSummoning();
    this.performance.finish("cleared");
    this.performanceEnd = null;
    const home = this.host.save();
    home.startWave = wave;
    this.phase = "build";
    this.sim = null;
    this.map = null;
    this.weather = null;
    this.night = 0;
    this.picked = null;
    this.host.persist();
    this.hideBanner();
    this.renderChrome();
    this.relayout();
    this.setMessage(outpostWave(wave) ? `${areaForWave(wave).name} outpost` : areaForWave(wave).name, 4);
  }

  private endRun() {
    if (!this.sim) return;
    void clearSnapshot();
    this.victory?.close();
    this.stopSummoning();
    this.performanceEnd = this.sim.lost ? 'lost' : 'abandoned';
    this.phase = "over";
    play("fallen");
    replay(this.root.querySelector("#defend-board"), "quake");
    this.picked = null;
    this.showBanner(defeatHTML({ wave: this.sim.wave, best: this.save.bestWave, record: this.newRecord, stats: this.sim.stats }), "defeat");
    this.renderChrome();
  }

  private refreshJournal() {
    const button = this.root.querySelector<HTMLButtonElement>("#defend-journal");
    if (!button) return;
    const unread = this.save.discovered.some(k => !this.save.journalRead.includes(k));
    button.setAttribute("aria-label", unread ? "Enemy journal — new enemies discovered" : "Enemy journal");
    button.title = unread ? "Enemy journal — new discoveries" : "Enemy journal";
    paintJournal(button.querySelector("canvas")!, unread);
  }

  private discoverEnemies() {
    if (!this.sim || this.sim.unitTester) return;
    const encountered = new Set(this.sim.enemies.map(e => e.kind));
    for (const k of Object.keys(ENEMIES) as EnemyKind[]) if (this.sim.slain[k] > 0) encountered.add(k);
    let changed = false;
    for (const k of encountered) if (!this.save.discovered.includes(k)) { this.save.discovered.push(k); changed = true; }
    for (const k of Object.keys(ENEMIES) as EnemyKind[]) if (this.sim.slain[k] > 0 && !this.save.defeated.includes(k)) { this.save.defeated.push(k); changed = true; }
    if (changed) { this.host.persist(); this.refreshJournal(); }
  }

  /** The sim whose Essence was last paid and how much of it. */
  private essenceSim: DefendSim | null = null;
  private essencePaid = 0;
  private essenceAt = 0;

  /** Pays the run's new Blight Essence, at most once a second (and at
   * once when the run ends); never for the Unit tester. */
  /** Every `SNAPSHOT_EVERY` seconds of battle (and once a wave is won), saves
   * the battle as it stands once the page is next idle. */
  private keepSnapshot() {
    const sim = this.sim;
    if (!sim || sim.unitTester || this.snapPending || sim.time - this.snapAt < SNAPSHOT_EVERY) return;
    this.snapPending = true;
    whenIdle(() => {
      this.snapPending = false;
      if (this.sim === sim) this.snapshotNow();
    });
  }

  /** Saves the running battle as it stands (also as the page is hidden,
   * where the app may be closed without another frame). */
  private snapshotNow() {
    const sim = this.sim;
    if (!sim || sim.unitTester || this.phase !== "sim") return;
    this.snapAt = sim.time;
    const page: BattlePage = {
      weatherArea: this.weatherArea, weather: this.weather, night: this.night, newRecord: this.newRecord,
      kills: [...this.kills], essencePaid: this.essenceSim === sim ? this.essencePaid : 0,
    };
    try { void storeSnapshot(takeSnapshot(sim, page, BUILD_ID, Date.now())); }
    catch (err) { console.warn("Battle snapshot failed", err); }
  }

  /** After a reload, offers to carry on the battle that was running. */
  private async offerResume() {
    const snap = await loadSnapshot();
    if (!snap || this.sim || this.phase !== "build") return;
    const sim = resumeSnapshot(snap, BUILD_ID);
    if (!sim) { void clearSnapshot(); return; }
    const dialog = this.root.querySelector<HTMLDialogElement>(".defend-resume-dialog");
    if (!dialog) return;
    dialog.innerHTML = `<h2 id="defend-resume-title">${t("battle.unfinished")}</h2><p>${t("control.wave")} ${snap.wave}</p>
      <div class="dialog-actions"><button type="button" class="danger" data-resume-drop>${t("control.abandon")}</button><button type="button" data-resume-go autofocus>${t("battle.resume")}</button></div>`;
    dialog.querySelector<HTMLButtonElement>("[data-resume-drop]")!.onclick = () => { dialog.close(); void clearSnapshot(); };
    dialog.querySelector<HTMLButtonElement>("[data-resume-go]")!.onclick = () => {
      dialog.close();
      if (this.sim || this.phase !== "build") return;
      this.resumeRun(sim, snap.page);
      this.relayout();
    };
    dialog.showModal();
  }

  /** Carries on a battle from its snapshot, as `startRun` would begin one. */
  private resumeRun(sim: DefendSim, page: BattlePage) {
    this.stopSummoning();
    this.performance.finish('restarted');
    this.performance = new BattlePerformance();
    this.performanceEnd = null;
    Object.assign(window, { defendPerformance: this.performance.history });
    this.menu.dismiss();
    // The battle's own city, as it stood: kept until the battle ends.
    this.map = sim.map;
    this.mapLayout = this.save.layout;
    this.fought.add(sim.map);
    this.sim = sim;
    const kills = (this.kills = new Map(page.kills));
    sim.tally = (id, _damage, killed) => { if (killed) kills.set(id, (kills.get(id) ?? 0) + 1); };
    this.essenceSim = sim;
    this.essencePaid = page.essencePaid;
    this.snapAt = sim.time;
    this.phase = "sim";
    this.closeSpecialty();
    this.newRecord = page.newRecord;
    this.weatherArea = page.weatherArea as AreaId;
    this.weather = page.weather as Weather | null;
    this.night = page.night;
    this.lastTime = 0;
    this.renderChrome();
  }

  private payEssence() {
    const sim = this.sim;
    if (!sim || sim.unitTester) return;
    if (this.essenceSim !== sim) { this.essenceSim = sim; this.essencePaid = 0; }
    const owed = sim.essence - this.essencePaid;
    const now = performance.now();
    if (owed <= 0 || (!sim.lost && now - this.essenceAt < 1000)) return;
    this.essencePaid = sim.essence;
    this.essenceAt = now;
    this.host.earnEssence?.(owed);
  }

  private handleEvents() {
    this.discoverEnemies();
    this.payEssence();
    const sim = this.sim!;
    for (const ev of sim.events.splice(0)) {
      if (ev.type === "waveCleared") {
        this.performanceEnd = 'cleared';
        const record = ev.wave > this.save.bestWave;
        // Settlers and rewards are granted and saved first, then shown.
        const r = this.host.earnWave(ev.wave);
        // Snapshot just after the wave's rewards are saved, so resuming never pays them twice.
        this.snapAt = -Infinity;
        const pay = "";
        if (r.unlocked?.length) this.announceUnlock(r.unlocked);
        if (record) {
          this.newRecord = ev.wave;
          this.host.persist();
          this.proclaim(`New record — wave ${ev.wave} survived!${pay}`, 3, "win");
          play("record");
          if (!sim.unitTester && r.population > 0) this.showVictory(r);
        } else {
          this.proclaim(`Wave ${ev.wave} cleared.${pay}`, 2, "win");
          play("wave");
        }
        // Reaching a new zone for the first time holds the battle on its story.
        if (!sim.unitTester) {
          const story = this.unreadStory(ev.wave + 1);
          // The Ember Forge is fought from its outpost: the run stops at its
          // border, and the next wave starts from the other city.
          if (outpostWave(ev.wave + 1) !== !!sim.map.outpost) {
            this.travel(ev.wave + 1);
            if (story) this.tellStory(story, () => {});
            return;
          }
          if (story) this.tellStory(story, () => {});
        }
      } else if (ev.type === "waveStart") {
        if (!sim.unitTester && recordWaveReached(this.save, ev.wave)) this.host.persist();
        if (areaForWave(ev.wave).id !== this.weatherArea) {
          const area = areaForWave(ev.wave);
          this.weatherArea = area.id;
          this.weather = rollWeather(undefined, area);
          this.sim!.snowOverride = undefined;
          this.setMessage(`${area.name} · Wave ${ev.wave}`, 3);
        }
        if (isBossWave(ev.wave)) {
          this.proclaim(`Boss wave ${ev.wave}! Night falls as ${ev.wave > 10 ? `${ev.wave / 10} warlords approach` : "a warlord approaches"}…`, 4, "dread");
          play("horn");
        } else {
          play("waveDrum");
          if (!this.message) this.setMessage(`Wave ${ev.wave}`, 1.5);
        }
      } else if (ev.type === "lost") this.endRun();
    }
  }

  private draw(fit = true) {
    if (!this.renderer) return;
    const crisp = !!this.host.crispZoom?.();
    this.renderer.crisp = crisp;
    this.renderer.lightingOn = this.host.lighting?.() ?? true;
    const timed = !!this.host.frameTimes?.();
    if (timed !== this.timedSetting) { this.timedSetting = timed; this.frameTimes.toggle(timed); }
    this.renderer.maxDpr = this.host.resolution?.() ?? 0;
    const box = this.crispEl;
    if (box && box.checked !== crisp) box.checked = crisp;
    const angle = this.angleEl;
    if (angle && angle.checked !== !!this.host.angleView?.()) angle.checked = !!this.host.angleView?.();
    const flatBox = this.flatEl;
    if (flatBox && flatBox.checked !== !!this.host.flatTops?.()) flatBox.checked = !!this.host.flatTops?.();
    for (const { box: orthoBox, part } of this.orthoEls) {
      const on = !!this.host.orthogonal?.(part);
      if (orthoBox.checked !== on) orthoBox.checked = on;
    }
    if (fit) this.fitView(true);
    if (!this.renderer.canvas.width) return;
    const map = this.sim ? this.sim.map : this.currentMap();
    this.menu.position();
    const lifting = this.phase === "build" ? this.pointers.liftProgress() : null;
    setBadgeScene({ build: this.phase === "build" && !this.sim && this.sideOpen.build, mode: this.host.buildingBadges?.() ?? "build" });
    this.renderer.draw(map, this.sim, this.overlay(), {
      area: areaForWave(this.sim?.unitTester ? 1 : Math.max(this.sim?.wave ?? 1, startingWave(this.save))).id,
      torches: this.sim?.unitTester ? 0 : torchesLit(this.sim?.wave ?? startingWave(this.save), !!this.sim),
      grid: this.phase === "build" ? (this.host.gridLines?.() ?? 0) : 0,
      watchmen: cityWatch(this.save.keepRanks)?.guards ?? 0,
      gridColor: this.host.gridColor?.(),
      // Cheap (a few clock reads), and the DIOG snapshot wants every pass.
      timings: true,
      weather: this.weather,
      night: this.night,
      now: performance.now(),
      reduceMotion: this.host.reduceMotion(),
      effects: this.host.effects(),
      healthbars: this.host.healthbars?.() ?? "action",
      simpleEnemies: this.host.simpleEnemies?.() ?? false,
      simpleTroops: this.host.simpleTroops?.() ?? false,
      mergedOutlines: this.host.mergedOutlines?.() ?? true,
      hdSand: this.host.hdSand?.() ?? false,
      pixelPortals: this.host.pixelPortals?.() ?? false,
      sheen: this.host.ultraGraphics?.() ?? false,
      looks: this.looks(),
      gate: this.save.gateRanks,
      over: this.phase === "over",
      // Only the crosshairs are drawn from these: skip working out every bonus without one.
      orders: anyCrosshair(this.save.layout) ? {levels:this.save.levels,bonuses:this.bonuses()} : undefined,
      shimmer: this.phase === "build" && !this.sim && this.sideOpen.build,
      highlight: this.host.highlight?.() ?? null,
      ...(lifting ? { lifting } : {}),
      ...(this.picked ? { inspect: { id: this.picked.id, armed: this.sim ?? this.picked.armed, ...(this.aimPreview?.id === this.picked.id ? { aim: this.aimPreview } : {}) } } : {}),
      hideBanner: this.phase === "over" || (this.pointers.session?.drag.from === "banner" && !!this.pointers.session.drag.placed),
    });
  }

  /** DIOG: a tap copies the snapshot, a second tap soon after also saves it as a file. */
  private async diogTap(button: HTMLButtonElement) {
    const now = performance.now(), second = now - this.diagTap < 400;
    this.diagTap = second ? 0 : now;
    const text = JSON.stringify(this.diagnostics(), null, 1);
    const ok = second ? await saveJson(text, `towerdefense-diagnostics-${new Date().toISOString().replace(/[:.]/g, "-")}.json`) || await copyText(text) : await copyText(text);
    button.textContent = ok ? (second ? "Saved" : "Copied") : "Failed";
    clearTimeout(this.diagReset);
    this.diagReset = setTimeout(() => { button.textContent = "DIOG"; }, 1200);
  }

  /** Everything that bears on frame time, for whoever diagnoses a drop. */
  diagnostics() {
    const r = this.renderer, sim = this.sim, game = this.host.game?.();
    const wave = sim?.unitTester ? 1 : Math.max(sim?.wave ?? 1, startingWave(this.save));
    const area = areaForWave(wave), sky = worldSky();
    let view: { x0: number; y0: number; x1: number; y1: number } | null = null;
    if (r && r.canvas.width) {
      const k = r.cam.s * r.px;
      view = { x0: -r.cam.x / k, y0: -r.cam.y / k, x1: (r.canvas.width - r.cam.x) / k, y1: (r.canvas.height - r.cam.y) / k };
    }
    const round = (n: number) => Math.round(n * 1000) / 1000;
    return {
      kind: "towerdefense-diagnostics",
      takenAt: new Date().toISOString(),
      build: { version: APP_VERSION, commit: COMMIT, buildId: BUILD_ID, url: location.href.split("?")[0] },
      frames: this.diag.report(),
      wavePerformance: this.performance.history.slice(-20),
      game: {
        phase: this.phase,
        wave: sim?.wave ?? 0,
        startingWave: startingWave(this.save),
        unitTester: !!sim?.unitTester,
        area: { id: area.id, name: area.name },
        speed: sim?.speed ?? null,
        spawnQueue: sim?.spawnQueue.length ?? 0,
        lost: sim?.lost ?? false,
        buildings: (sim ? sim.map : this.currentMap()).buildings.length,
        entities: entityCounts(sim, view),
      },
      lighting: {
        lightingOn: r?.lightingOn ?? null,
        bossNight: round(this.night),
        torchesLit: sim?.unitTester ? 0 : torchesLit(sim?.wave ?? startingWave(this.save), !!sim),
        weather: this.weather,
        sky: sky ? { phase: sky.phase, daylight: round(sky.daylight), night: round(sky.night), altitude: round(sky.altitude), sunStrength: round(sky.sun.strength), clockS: Math.round(sky.time / 1000) } : null,
      },
      board: r ? {
        canvas: { w: r.canvas.width, h: r.canvas.height, cssW: r.canvas.clientWidth, cssH: r.canvas.clientHeight, megapixels: round(r.canvas.width * r.canvas.height / 1e6) },
        dpr: r.dpr, maxDpr: r.maxDpr, px: r.px, crisp: r.crisp,
        zoom: round(r.cam.s), cam: { x: Math.round(r.cam.x), y: Math.round(r.cam.y) },
        visibleCells: view ? { x0: round(view.x0), y0: round(view.y0), x1: round(view.x1), y1: round(view.y1) } : null,
      } : null,
      settings: game?.settings ?? null,
      device: deviceInfo(),
    };
  }

  /** Each structure's path look by uid: in battle, the setup it started
   * with; while building, the path it wears. */
  private looks(): Record<number, string> {
    const out: Record<number, string> = {};
    // The Mine shows its buildings at the levels raised in the Mine.
    const mine = mineLook(this.host.game?.().mine?.buildingLevels);
    if (this.sim) {
      for (const [uid, paths] of Object.entries(this.sim.bonuses.structurePaths ?? {})) {
        const kind = this.sim.map.buildings.find((b) => b.structureUid === Number(uid))?.kind;
        const look = kind ? artLook(kind, Object.values(paths)[0]?.path) : "";
        if (look) out[Number(uid)] = look;
      }
      for (const b of this.sim.map.buildings) if (b.kind === "mine" && b.structureUid !== undefined) out[b.structureUid] = mine;
      return out;
    }
    for (const st of this.save.layout.structures) {
      const look = st.kind === "mine" ? mine : artLook(st.kind, st.path);
      if (look) out[st.uid] = look;
    }
    return out;
  }

  // ── Dragging ──────────────────────────────────────────────────────────
  private overlay(): Overlay | null {
    if (this.spellBar) this.spellBar.el.hidden = this.phase !== "sim";
    const o = this.pointers.session?.overlay() ?? (this.phase === "sim" && this.sim ? this.spellBar?.overlay(this.sim) : null) ?? null;
    // An aimed meteor or nova shows its researched reach; Necromancy marks the fallen it would raise.
    if (o?.spell?.look === "meteor" && this.sim) o.spell.r = meteorReach(this.sim);
    else if (o?.spell?.look === "frost" && this.sim) o.spell.r = frostReach(this.sim);
    else if (o?.spell?.look === "reinforce" && this.sim) o.spell.spots = dropSpots(this.sim, o.spell);
    else if (o?.spell && this.sim) o.spell.souls = gravesNear(this.sim, o.spell, o.spell.r);
    // Held Necromancy shows a skull on every grave, over the board or not.
    if (this.sim?.graves.length && this.pointers.session?.drag.from === "necromancy")
      return { ...(o ?? { legal: new Set(), hover: null, ghost: null }), graves: this.sim.graves };
    return o;
  }

  private beginDrag(d: Drag, e: PointerEvent) {
    this.closeSpecialty();
    this.pointers.begin(new EditSession(d, this.save.layout, this.sim ? bannerReach(this.sim) : undefined), e);
  }

  /** Start dragging whatever buildable thing is under the pointer. Only the
   * build phase picks things up; in battle a press lifts the war banner where
   * it stands (a tap takes it down), and anywhere else moves the view. */
  private pickUp(e: PointerEvent): boolean {
    if (this.spellBar?.armed) return false;
    if (this.phase === "sim") return this.pickUpBanner(e);
    if (this.phase !== "build") return false;
    const { cx, cy, inside } = eventCell(this.renderer!, e);
    if(this.menu.placing)return false;
    const edit = inside ? EditSession.lift(this.currentMap(), this.save.layout, cx, cy, !keepMovable(this.host.save())) : null;
    if (!edit) return false;
    // A city tile lifts only once held; until then the press moves the view.
    if (edit.byTile) {
      this.pointers.pend(edit, edit.byTile, e);
      return false;
    }
    this.pointers.begin(edit, e);
    return true;
  }

  /** In battle, a press on the picked building (or on its crosshair or
   * rally flag) aims it: a Minelayer's crosshair, a troop building's rally
   * point, riding above the finger like a dragged building. Let go without
   * dragging, it is an ordinary tap. While building, a press on a building
   * moves it as usual. */
  private aimBuilding(e: PointerEvent): BoardAim | null {
    const sim = this.phase === "sim" ? this.sim : null;
    if (!sim || !this.renderer || this.menu.placing || this.spellBar?.armed) return null;
    const p = eventCell(this.renderer, e);
    if (!p.inside) return null;
    const banner = sim.warBanner;
    if (banner && !banner.flag && sim.bannerRemaining <= 0 && p.fx >= banner.x - 1 && p.fx <= banner.x + 2.2 && p.fy >= banner.y - 1.4 && p.fy <= banner.y + 1) return null;
    // Only the building already selected by a tap can be dragged from, so a
    // press on any other building pans or taps as usual.
    const b = this.picked ? sim.map.buildings[this.picked.id] : undefined;
    if (!b || !sim.intact(b)) return null;
    const controls=controlsOf(b,sim);
    if(controls==="plain" || (controls==="troops" ? this.host.dragRally?.()===false : this.host.dragCrosshair?.()===false))return null;
    const mine=controls==="shooter";
    const circle = mine ? null : deployCircle(b,sim.bonuses,sim);
    // The crosshair or flag is a handle too, so dragging it home resets the aim.
    const handle = mine ? sim.crosshairs.get(b.id) : sim.rallies.get(b.id);
    const r = b.rect;
    const onIt = p.fx >= r.x && p.fy >= r.y && p.fx <= r.x + r.w && p.fy <= r.y + r.h;
    if (!onIt && !(handle && Math.hypot(p.fx - handle.x, p.fy - handle.y) < (mine ? 0.8 : 1.2))) return null;
    const towers = circle && climbsTowers(b.kind, shootsFlat) ? sim.map.buildings.filter((t) => t.kind === "watchTower" && sim.intact(t)) : [];
    const preview = (ev: PointerEvent) => {
      const q = eventCell(this.renderer!, ev), at = { x: q.fx, y: Math.max(0, q.fy - this.pointers.raise) };
      const home=b.rect;
      const point = at.x>=home.x&&at.x<=home.x+home.w&&at.y>=home.y&&at.y<=home.y+home.h?undefined:aimPoint(b,sim,sim.map,at);
      const old = this.aimPreview;
      this.aimPreview = { id: b.id, point, since: old?.id === b.id && !old.point && !point ? old.since : performance.now() };
    };
    return {
      hold:()=>{const target=this.treeTarget(b);if(target)this.openSpecialty(target);},
      move: preview,
      // The magnifying glass centres on where the flag or crosshair rides.
      focus: (ev) => {
        const q = eventCell(this.renderer!, ev);
        return { x: q.fx, y: Math.max(0, q.fy - this.pointers.raise) };
      },
      end: (ev, commit, moved) => {
        if (!commit || !moved || this.sim !== sim || !sim.intact(b)) {
          this.aimPreview = null;
          if (commit && !moved) this.tap(ev);
          return;
        }
        preview(ev);
        const point = this.aimPreview?.point;
        this.aimPreview=null;
        const next=decodeOrders(layoutOrders(this.save.layout,b)),key=circle?"rally":"crosshair",c=center(b.rect);
        if(point)next[key]={x:point.x-c.x,y:point.y-c.y};else delete next[key];
        this.changeOrders(b,next);this.pick(b.id);play("banner");
      },
    };
  }

  /** A press on the planted war banner (its pole or cloth) lifts it. */
  private pickUpBanner(e: PointerEvent): boolean {
    const banner = this.sim?.warBanner;
    // A rally flag isn't lifted: a double tap elsewhere moves it.
    if (!banner || banner.flag || this.sim!.bannerRemaining > 0) return false;
    const { fx, fy } = eventCell(this.renderer!, e);
    // The cloth flies to the right of the pole.
    if (fx < banner.x - 1 || fx > banner.x + 2.2 || fy < banner.y - 1.4 || fy > banner.y + 1) return false;
    this.beginDrag({ from: "banner", placed: true }, e);
    return true;
  }

  /** A released drag: a bomb goes off where it lands, the war banner is
   * planted where it lands (a tap on it, or carrying it off the board, takes
   * it down), and a city element leaves its session's next layout. */
  private drop(drop: Drop) {
    if (drop.kind === "bomb") {
      if (drop.at) this.dropBomb(drop.at);
      return;
    }
    if (drop.kind === "spell") {
      const sim = this.phase === "sim" ? this.sim : null;
      if (!sim || !drop.at) return;
      if (drop.spell === "reinforcements") {
        if (!sim.castReinforcements(drop.at)) return;
        play("muster");
        this.updateSkillCooldowns();
        return;
      }
      if (drop.spell === "frostNova") {
        if (!sim.castFrostNova(drop.at)) return;
        play("nova");
        this.updateSkillCooldowns();
        return;
      }
      if (drop.spell === "meteor") {
        if (!sim.castMeteor(drop.at)) return;
        play("meteor");
        this.updateSkillCooldowns();
        return;
      }
      const raised = sim.castNecromancy(drop.at);
      if (raised < 0) return;
      play(raised ? "raise" : "hiss");
      this.setMessage(raised ? `${raised} of the fallen ${raised === 1 ? "rises" : "rise"} to fight for you.` : "No enemy fell there lately: nothing rises.", 3);
      this.updateSkillCooldowns();
      return;
    }
    if (drop.kind === "banner") {
      const sim = this.phase === "sim" ? this.sim : null;
      const drag = this.pointers.session?.drag;
      if (!sim) return;
      if (drop.at) {
        if (!sim.plantBanner(drop.at)) return;
        play("banner");
      }
      else if (drop.tap || (drag?.from === "banner" && drag.placed)) sim.plantBanner(null);
      return;
    }
    if (drop.tap) return this.pickLifted();
    this.closeSpecialty();
    const s = this.save;
    // Never more people than the city has room for (a move or a take-up always goes).
    if (!this.atOutpost && drop.layout !== s.layout && !populationAllows(s, drop.layout)) return this.refusePopulation();
    if (drop.layout !== s.layout) {
      play("place");
      this.picked = null;this.menu.dismiss(false);
    }
    // Moving keeps a building's upgrades; taking one up keeps them in the
    // palette (`setLayout`).
    const changed = drop.layout !== s.layout;
    if (changed) this.renderer?.arrive();
    setLayout(s, drop.layout);
    if (drop.message) this.setMessage(drop.message);
    if (changed) this.host.persist();
    this.renderPalette();
    if (changed) this.renderControls();
  }

  /** A tap on the board: after a lost run it starts the rebuilding;
   * otherwise it picks out the tower or troop building under it (a second
   * tap, or a tap on anything else, puts it down). */
  private tap(e: PointerEvent) {
    if (this.phase === "over") return;
    if (this.phase === "sim" && this.sim && this.spellBar?.armed) {
      const p = this.renderer!.toCell(e.clientX, e.clientY);
      if (castStrike(this.sim, this.spellBar.armed, { x: p.fx, y: p.fy })) this.spellBar.cancel();
      return;
    }
    const point=eventCell(this.renderer!,e);
    if(this.menu.tap({x:point.fx,y:point.fy}))return;
    if (this.phase === "sim" && this.rallyTap(e)) return;
    this.closeSpecialty();
    const { cx, cy, inside } = eventCell(this.renderer!, e);
    const map = this.sim ? this.sim.map : this.currentMap();
    const b = inside ? map.buildings[map.owner[cy * CELLS_W + cx]] : undefined;
    this.pickedSpike=inside?map.spikes?.find(row=>row.cells.includes(cy*CELLS_W+cx)):undefined;
    this.pick((inspectable(b)||this.pickedSpike&&b) && this.menu.building?.id !== b!.id ? b!.id : null);
  }

  /** In battle, a second tap (a third with the triple tap setting) close to
   * the one before and soon after it plants a rally flag there (free, any
   * number of times), or takes the flag away when made on it, putting back
   * whatever the first tap picked out. True when it did. */
  private rallyTap(e: PointerEvent): boolean {
    const last = this.lastTap, now = performance.now();
    const chained = !!last && now - last.at <= DOUBLE_TAP_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) <= DOUBLE_TAP_SLOP;
    // Each tap of a run is measured from the one before, and keeps what the
    // run's first tap found picked out.
    this.lastTap = { x: e.clientX, y: e.clientY, at: now, taps: chained ? last.taps + 1 : 1, picked: chained ? last.picked : this.picked };
    if (this.lastTap.taps < (this.host.tripleTapFlag?.() ? 3 : 2)) return false;
    const { fx, fy, inside } = eventCell(this.renderer!, e);
    if (!inside || !this.sim) return false;
    this.picked = this.lastTap.picked;
    this.lastTap = null;
    if (onFlag(this.sim.warBanner, fx, fy)) this.sim.liftFlag();
    else this.sim.plantFlag({ x: fx, y: fy });
    play("banner");
    // Troops answer a flag only inside their deployment range.
    const sim = this.sim, troops = sim.soldiers.filter((s) => s.hp > 0 && s.home >= 0);
    if (troops.length && !troops.some((s) => bannerFor(sim, s))) this.setMessage("Out of every troop's deployment range: none can answer the flag there.", 3);
    return true;
  }

  /** A tapped structure or ballista, lifted in the build phase and let go
   * where it stood, is picked out. */
  private pickLifted() {
    const drag=this.pointers.session?.drag,map=this.currentMap();
    this.pickedSpike=drag?.from==="spikes"?drag.spikes:undefined;
    const row=this.pickedSpike?map.spikes?.find(r=>sameGate(r,this.pickedSpike!)):undefined;
    const b=drag?.from==="structure"?map.buildings.find(b=>b.structureUid===drag.uid)
      :drag?.from==="keep"?map.buildings.find(b=>b.kind==="keep")
      :drag?.from==="ballista"?map.buildings.find(b=>b.corner?.vx===drag.corner.vx&&b.corner?.vy===drag.corner.vy)
      :drag?.from==="gate"?map.buildings.find(b=>b.gate&&sameGate(b.gate,drag.gate))
      :drag?.from==="wallBlock"?map.buildings.find(b=>b.piece&&b.rect.x===drag.wall.qx*2&&b.rect.y===drag.wall.qy*2):row?map.buildings[map.owner[row.cells[0]]]:undefined;
    this.closeSpecialty();
    if(b)this.pick(this.menu.building?.id===b.id?null:b.id);
    else if(drag?.from==="spikes")this.openSpecialty({spikes:drag.spikes});
    else this.pick(null);
  }

  /** A press held still on a palette tile or a placed building opens its
   * upgrade tree (only while building, and only for kinds that have one). */
  private hold(drag: Drag): boolean {
    if (this.phase !== "build") return false;
    const side = sideOfDrag(drag);
    if (side) {
      this.openSpecialty({ side });
      play("knock");
      return true;
    }
    const target: SpecialtyTarget | null =
      drag.from === "structure" ? { uid: drag.uid }
      : drag.from === "spikes" ? { spikes: drag.spikes }
      : drag.from === "palette" && hasTree(drag.item) ? { copy: drag.item, ...(drag.wear ? { wear: drag.wear } : {}) }
      : null;
    const kind = target && targetKind(this.save, target);
    if (!target || !kind || !hasTree(kind)) return false;
    this.openSpecialty(target);
    play("knock");
    return true;
  }

  /** Whether a building's upgrade tree can be opened from another tab
   * (Tiles' press and hold): only between battles, while building. */
  canOpenTree() {
    return this.phase === "build";
  }
  /** Opens `target`'s upgrade tree, as a press held on it here would
   * (Tiles' press and hold, once the tab has turned to Defend). */
  openTree(target: TreeTarget) {
    if (this.phase === "build") this.openSpecialty(target);
  }

  private pick(id: number | null, menu=true) {
    if(id===null)this.pickedSpike=undefined;
    if (id !== this.picked?.id) this.aimPreview = null;
    this.picked = id === null ? null : { id, armed: { levels: { ...this.save.levels }, bonuses: this.bonuses() } };
    if(menu){const b=id===null?undefined:(this.sim?.map??this.currentMap()).buildings[id];if(b)this.menu.show(b);else this.menu.dismiss(false);}

  }

  private changeOrders(b:Building,o:BuildingOrders) {
    const placed=layoutOrders(this.save.layout,b);if(!placed)return;
    for(const key of ["targetMode","rangePercent","rally","crosshair","flagOff"] as const)delete placed[key];
    Object.assign(placed,decodeOrders(o));
    if(this.sim)applyOrders(this.sim,b,decodeOrders(placed));
    else clampOrders(b,{levels:this.save.levels,bonuses:this.bonuses()},placed);
    if(this.sim) {
      const live=this.sim.orders.get(b.id)!;
      for(const key of ["rally","crosshair"] as const) {if(live[key])placed[key]=live[key];else delete placed[key];}
    }
    if(this.picked)this.picked.armed={levels:this.save.levels,bonuses:this.bonuses()};
    this.host.persist();
  }
  /** The side panel's portrait of `b`: its palette icon, in the look of the path it wears. */
  private portrait(b:Building):PanelPortrait {
    if(this.pickedSpike)return {icon:"wallSpikes"};
    if(b.kind==="gate"||b.gate)return {icon:"cityGate"};
    if(b.kind==="wallBallista")return {icon:"wallBallista"};
    if(b.piece)return {icon:"wallBlock"};
    if(!(b.kind in STRUCTURES))return {icon:"cityTile"};
    const target=this.treeTarget(b),wear=target&&"uid" in target?specialtyOf(this.save,target):undefined;
    return {icon:b.kind as IconItem,look:artLook(b.kind,wear?.path),rank:wear?.rank};
  }
  /** The side panel's small tree for `b`: the nodes it has climbed, the
   * upgrades open next and what a downgrade gives back. Null for the trees
   * that open whole (the keep's, walls', gates', the economy buildings'). */
  private panelTree(b:Building):PanelTree|null {
    const target=this.treeTarget(b),game=this.game();
    if(!target||!("uid" in target)||!game)return null;
    const kind=targetKind(this.save,target);
    if(!kind||isEconomyBuilding(kind)||sharedBranches(kind))return null;
    const wear=specialtyOf(this.save,target),nodes=buildingTree(kind,wear),here=wear?`p:${wear.path}:${wear.rank}`:`k:${kind}`;
    const face=(n:{kind?:string;path?:PathId;rank?:number})=>n.path&&n.rank?panelPathFace(n.path,n.rank):`<canvas width="32" height="32" data-icon="${n.kind}"></canvas>`;
    const climbed:PanelTree["climbed"]=[];
    for(let n=nodes.find(o=>o.id===here);n;n=n.parent?nodes.find(o=>o.id===n!.parent):undefined)
      climbed.unshift({id:n.id,face:face(n),name:n.step?stepName(n.step):ITEM_NAMES[n.kind as PaletteItem]??""});
    const free=game.settings.devMode;
    const next=nodes.filter(n=>n.state==="next"&&n.step).map(n=>({id:n.id,face:face(n.step!.type==="path"?n.step!:{kind:n.step!.to}),name:stepName(n.step!),cost:n.step!.cost,can:free||game.knowledge>=n.step!.cost}));
    return {climbed,next,back:undoTo(kind,wear,here)?undoRefund(kind,wear,here):undefined,live:this.phase==="build",have:free?Infinity:game.knowledge};
  }
  /** The side panel's tree bought node `id` for `b`. */
  private panelBuy(b:Building,id:string) {
    const target=this.treeTarget(b),game=this.game();
    if(!target||!("uid" in target)||!game||this.phase!=="build")return;
    const kind=targetKind(this.save,target),step=kind&&treeStep(kind,specialtyOf(this.save,target),id);
    if(!step)return;
    const r=upgradeBuilding(game,target,step);
    if(!r.ok)return this.setMessage(r.reason,2);
    if(step.type==="merge")this.setMessage(`Merged into a ${stepName(step)}: the other two buildings were used up.`,3);
    this.panelChanged(target.uid,!!r.waiting,step.type==="path"?"chime":"unlock",`${stepName(step)}: its size changed, so it waits in the palette to be placed again.`);
  }
  /** The side panel's Downgrade: `b` steps back down its tree, the Knowledge back. */
  private panelDowngrade(b:Building) {
    const target=this.treeTarget(b),game=this.game();
    if(!target||!("uid" in target)||!game||this.phase!=="build")return;
    const kind=targetKind(this.save,target),wear=specialtyOf(this.save,target);
    if(!kind)return;
    const r=undoUpgrade(game,target,wear?`p:${wear.path}:${wear.rank}`:`k:${kind}`);
    if(!r.ok)return this.setMessage(r.reason,2);
    this.panelChanged(target.uid,!!r.waiting,"coin","Downgraded: no room where it stood, so it waits in the palette.");
  }
  /** After the side panel changed structure `uid`: save, play, redraw, and pick it again. */
  private panelChanged(uid:number,waiting:boolean,cue:"chime"|"unlock"|"coin",waitNote:string) {
    this.host.spentKnowledge?.();
    const source={levels:this.save.levels,bonuses:this.bonuses()};
    for(const o of this.currentMap().buildings){const placed=layoutOrders(this.save.layout,o);if(placed)clampOrders(o,source,placed);}
    this.host.persist();
    play(cue);
    this.renderPalette();
    if(waiting){this.pick(null);this.setMessage(waitNote,3);return;}
    const b=this.currentMap().buildings.find(o=>o.structureUid===uid);
    this.pick(b?.id??null);
    if(cue!=="coin")sparksOver(this.root.querySelector<HTMLElement>(".building-panel .bp-portrait"),"arcane");
  }
  private treeTarget(b:Building):TreeTarget|null {
    if(this.pickedSpike)return {spikes:this.pickedSpike};
    if(b.structureUid!==undefined&&b.kind!=="keep")return {uid:b.structureUid};
    const side=b.kind==="keep"?"keep":b.kind==="gate"?"gate":b.kind==="wallBallista"?"ballistas":b.piece?"walls":null;
    return side?{side}:null;
  }
  private removeBuilding(b:Building) {
    if(this.phase!=="build"||b.kind==="keep")return;
    const l=this.save.layout;
    const next=this.pickedSpike?removeSpikes(l,this.pickedSpike):b.structureUid!==undefined?removeStructure(l,b.structureUid):b.corner?removeBallista(l,b.corner):b.gate?removeGate(l,b.gate):b.piece?removeWall(l,wallAtCell(l,b.rect.x,b.rect.y)!):l;
    if(next!==l)this.renderer?.arrive();
    setLayout(this.save,next);this.pick(null);this.host.persist();this.renderPalette();this.renderControls();
  }

  // ── Each building's upgrades ──────────────────────────────────────────
  /** Shows `target`'s upgrade tree: what it has been, and every branch
   * still open to it. Only while building. */
  private openSpecialty(target: TreeTarget) {
    this.menu.dismiss(false);
    if ("side" in target) {
      this.specialty = { target, picked: SIDE_UI[target.side].root };
      // The keep and a tapped ballista stay picked out; the shared trees pick nothing else.
      if (target.side === "keep") this.pick(this.currentMap().buildings.find((o) => o.kind === "keep")?.id ?? null,false);
      else if (target.side !== "ballistas") this.pick(null);
      return this.renderSpecialty(true);
    }
    const kind = targetKind(this.save, target);
    if (!kind) return this.closeSpecialty();
    const wear = specialtyOf(this.save, target);
    this.specialty = { target, picked: wear ? `p:${wear.path}:${wear.rank}` : `k:${kind}` };
    if ("uid" in target) {
      const b = this.currentMap().buildings.find((o) => o.structureUid === target.uid);
      if (b && inspectable(b)) this.pick(b.id,false);
    }
    this.renderSpecialty(true);
  }

  private closeSpecialty() {
    if (!this.specialty) return;
    this.specialty = null;
    this.renderSpecialty();
  }

  /** The panel's one set of listeners: buy, respec, close, and Escape. */
  private bindSpecialty() {
    const el = this.root.querySelector<HTMLElement>("#defend-specialty")!;
    el.addEventListener("pointerdown", (e) => e.stopPropagation());
    el.addEventListener("click", (e) => {
      const t = e.target as Element;
      if (t.closest("[data-specialty-close]")) return this.closeSpecialty();
      const smithy = t.closest<HTMLButtonElement>('[data-economy-smithy]');
      if (smithy && !smithy.disabled) return this.host.openChamber?.('smithy',smithy.dataset.economySmithy);
      const economy = t.closest<HTMLButtonElement>('[data-economy-buy]');
      if (economy && !economy.disabled) return this.upgrade(economy.dataset.economyBuy!);
      const buy = t.closest<HTMLButtonElement>("[data-ug-buy]");
      if (buy && !buy.disabled) return this.upgrade(buy.dataset.ugBuy!);
      const undo = t.closest<HTMLButtonElement>("[data-ug-undo]");
      if (undo && !undo.disabled) return this.undo(undo.dataset.ugUndo!);
      const respec = t.closest<HTMLButtonElement>("[data-ug-respec]");
      if (respec && !respec.disabled) return this.respec();
      if (t.closest("[data-ug-map]")) return this.toggleMap();
    });
    el.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        this.closeSpecialty();
      }
    });
  }

  /** Swaps the tree for its line's upgrade map, or back, standing on the
   * building's own node. */
  private toggleMap() {
    const sp = this.specialty;
    if (!sp || "side" in sp.target) return;
    sp.map = sp.map ? undefined : { picked: sp.picked };
    this.renderSpecialty();
  }

  /** The player bought tree node `id` for the panel's building. */
  private upgrade(id: string) {
    const sp = this.specialty, game = this.game();
    if (!sp || !game || this.phase !== "build") return;
    const economyKind = !("side" in sp.target) ? targetKind(this.save, sp.target) : undefined;
    if (isEconomyBuilding(economyKind)) {
      if (startEconomyResearch(game, economyKind, id, this.host.clock?.() ?? Date.now(), this.host.researchers?.() ?? 0)) {
        this.host.spentKnowledge?.();
        this.host.persist();
        play('chime');
        this.renderSpecialty();
      }
      return;
    }
    if ("side" in sp.target) {
      const tree = SIDE_UI[sp.target.side], branch = tree.step(game, id);
      if (!branch) return;
      const r = tree.buy(game, branch);
      if (!r.ok) return this.setMessage(r.reason, 2);
      this.afterChange("chime");
      return this.bought(id);
    }
    const shared = this.shared(id);
    if (shared) {
      const branch = shared.step(game, id);
      if (!branch) return;
      const r = shared.buy(game, branch);
      if (!r.ok) return this.setMessage(r.reason, 2);
      this.afterChange("chime");
      return this.bought(id);
    }
    const kind = targetKind(this.save, sp.target);
    const step = kind && treeStep(kind, specialtyOf(this.save, sp.target), id);
    if (!step) return;
    const r = upgradeBuilding(game, sp.target, step);
    if (!r.ok) return this.setMessage(r.reason, 2);
    // A palette copy is now another copy (kept on its new rank, or a new kind).
    if (r.copy) sp.target = r.copy;
    this.afterChange(step.type === "path" ? "chime" : "unlock");
    if (r.waiting) {
      // Too big for where it stood: it waits in the palette.
      this.closeSpecialty();
      this.picked = null;this.menu.dismiss(false);
      this.setMessage(`${stepName(step)}: its size changed, so it waits in the palette to be placed again.`, 3);
      return;
    }
    if (step.type === "merge") this.setMessage(`Merged into a ${stepName(step)}: the other two buildings were used up.`, 3);
    this.bought(id);
  }

  /** Node `id` was just bought: pick it and celebrate. */
  private bought(id: string) {
    const sp = this.specialty!;
    sp.picked = id;
    this.renderSpecialty();
    const node = this.root.querySelector<HTMLElement>(`#defend-specialty [data-node="${id}"]`);
    this.tree?.burst(id);
    replay(node, "bought");
    sparksOver(node, "arcane");
  }

  /** Respec, free: every Knowledge point back, the building back to its root. */
  private respec() {
    const sp = this.specialty, game = this.game();
    if (!sp || !game || this.phase !== "build") return;
    const tree = "side" in sp.target ? SIDE_UI[sp.target.side] : targetKind(this.save, sp.target) === "repairShop" ? sharedBranches("repairShop") : undefined;
    const r = tree ? tree.respec(game) : respecBuilding(game, sp.target as SpecialtyTarget);
    this.wentBack(r, "Respecced", tree?.root);
  }

  /** Undoes tree node `id` and every upgrade after it, free, their Knowledge back. */
  private undo(id: string) {
    const sp = this.specialty, game = this.game();
    if (!sp || !game || this.phase !== "build") return;
    if ("side" in sp.target) {
      const tree = SIDE_UI[sp.target.side], back = tree.undo(game, id);
      if (!back) return;
      // Stand on the rank below it, or the root.
      return this.wentBack(tree.undoRank(game, back), "Undone", back.rank > 1 ? `q:${back.id}:${back.rank - 1}` : tree.root);
    }
    const shared = this.shared(id);
    if (shared) {
      const back = shared.undo(game, id);
      if (!back) return;
      return this.wentBack(shared.undoRank(game, back), "Undone", back.rank > 1 ? `q:${back.id}:${back.rank - 1}` : shared.root);
    }
    this.wentBack(undoUpgrade(game, sp.target, id), "Undone");
  }

  /** The shared branches node `id` of the panel's building is on (the
   * Revolutionary's), if it is one of theirs. */
  private shared(id: string): SideUi | undefined {
    const sp = this.specialty;
    if (!sp || "side" in sp.target || !id.startsWith("q:")) return undefined;
    const kind = targetKind(this.save, sp.target);
    return kind ? sharedBranches(kind) : undefined;
  }

  /** The picked node `id` was tapped again: buy it when it is next, or,
   * when it is owned, sell everything after it (undo the one grown from
   * it; on a side tree's root, every rank), staying on it. */
  private again(id: string) {
    const sp = this.specialty, game = this.game();
    if (!sp || !game || this.phase !== "build") return;
    if(!("side" in sp.target)&&isEconomyBuilding(targetKind(this.save,sp.target)))return this.upgrade(id);
    if ("side" in sp.target) {
      const tree = SIDE_UI[sp.target.side];
      if (tree.step(game, id)) return this.upgrade(id);
      const beyond = tree.beyond(game, id);
      if (!beyond) return;
      if ("all" in beyond) return this.respec();
      const back = tree.undo(game, beyond.undo);
      if (!back) return;
      return this.wentBack(tree.undoRank(game, back), "Sold", id);
    }
    const shared = this.shared(id);
    if (shared) {
      if (shared.step(game, id)) return this.upgrade(id);
      const beyond = shared.beyond(game, id), back = beyond && "undo" in beyond ? shared.undo(game, beyond.undo) : undefined;
      if (back) this.wentBack(shared.undoRank(game, back), "Sold", id);
      return;
    }
    const kind = targetKind(this.save, sp.target);
    if (!kind) return;
    const wear = specialtyOf(this.save, sp.target);
    if (treeStep(kind, wear, id)) return this.upgrade(id);
    const beyond = treeBeyond(kind, wear, id);
    if (beyond) this.wentBack(undoUpgrade(game, sp.target, beyond), "Sold", id);
  }

  /** After a respec or an undo: save, redraw, and stand on where it went back to. */
  private wentBack(r: { ok: true; kind?: string; waiting?: boolean; copy?: unknown } | { ok: false; reason: string }, what: string, at?: string) {
    const sp = this.specialty!;
    if (!r.ok) {
      this.setMessage(r.reason, 2);
      return this.renderSpecialty();
    }
    if ("copy" in r && r.copy) sp.target = r.copy as SpecialtyTarget;
    this.afterChange("coin");
    if ("waiting" in r && r.waiting) {
      this.closeSpecialty();
      this.picked = null;this.menu.dismiss(false);
      this.setMessage(`${what}: no room where it stood, so it waits in the palette.`, 3);
      return;
    }
    const wear = "side" in sp.target ? undefined : specialtyOf(this.save, sp.target);
    sp.picked = at ?? (wear ? `p:${wear.path}:${wear.rank}` : `k:${r.kind}`);
    this.renderSpecialty();
    sparksOver(this.root.querySelector<HTMLElement>("#defend-specialty .ug-alloc"), "gold");
  }

  /** After the building changed: save, pay, play, and redraw the palette and pick. */
  private afterChange(cue: "chime" | "unlock" | "coin") {
    const sp = this.specialty!;
    this.host.spentKnowledge?.();
    const source={levels:this.save.levels,bonuses:this.bonuses()};
    for(const b of this.currentMap().buildings){const o=layoutOrders(this.save.layout,b);if(o)clampOrders(b,source,o);}
    this.host.persist();
    play(cue);
    this.renderPalette();
    if (this.picked) this.pick(this.currentMap().buildings.find((o) => "uid" in sp.target && o.structureUid === sp.target.uid)?.id ?? this.picked.id,false);
  }

  /** Draws the upgrade tree (`focus`: move the keyboard into it). */
  private renderSpecialty(focus = false) {
    const el = this.root.querySelector<HTMLElement>("#defend-specialty");
    if (!el) return;
    const sp = this.specialty, game = this.game();
    const kind = !sp ? undefined : "side" in sp.target ? sp.target.side : targetKind(this.save, sp.target);
    if (!sp || !kind || !game || this.phase === "over") {
      if (sp) this.specialty = null;
      this.treeCircle?.destroy();
      this.treeCircle = null;
      this.tree?.destroy();
      this.tree = null;
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    const side = "side" in sp.target ? SIDE_UI[sp.target.side] : undefined;
    const wear = side ? undefined : specialtyOf(this.save, sp.target as SpecialtyTarget);
    const name = side ? side.name : kind === "wallSpikes" ? "Wall spikes" : ITEM_NAMES[kind as PaletteItem];
    if (!this.tree) {
      el.className = "defend-specialty upgrade-tree";
      el.innerHTML = `<header class="ug-top">
          <div class="ug-alloc" data-ug-ignore><small>ALLOCATED</small><b></b><button class="ug-respec" data-ug-respec></button></div>
          <div class="ug-title"><small>UPGRADE TREE</small><b></b></div>
          <button class="ug-map-toggle" data-ug-map data-ug-ignore></button>
          <button class="spec-close" data-specialty-close aria-label="Close" data-ug-ignore>×</button></header>
        <div class="ug-host"></div>
        <div class="ug-card" data-ug-ignore aria-live="polite"></div>`;
      el.hidden = false;
      this.tree = new UpgradeGraph(el.querySelector<HTMLElement>(".ug-host")!, {
        reduceMotion: () => this.host.reduceMotion(),
        paint: (n) => {
          const current=this.specialty&&!("side" in this.specialty.target)?targetKind(this.save,this.specialty.target):undefined;
          if(isEconomyBuilding(current)){n.setAttribute('aria-label',economyLabel(current,n.dataset.node!));n.title=economyLabel(current,n.dataset.node!);}
          n.querySelectorAll<HTMLCanvasElement>("canvas[data-icon]").forEach((c) => paintIcon(c, c.dataset.icon as IconItem));
          paintPathIcons(n);
        },
        onPick: (id) => {
          if (!this.specialty) return;
          // The map is read only: a tap only picks.
          if (this.specialty.map) {
            this.specialty.map.picked = id;
            return this.renderSpecialty();
          }
          // A second tap on the picked node buys it, or sells everything after it.
          if (this.specialty.picked === id) return this.again(id);
          this.specialty.picked = id;
          this.renderSpecialty();
        },
      });
      if (!this.host.reduceMotion()) replay(el, "spec-open");
    }
    this.treeCircle ??= new MagicCircle();
    this.treeCircle.attach(el.querySelector<HTMLElement>(".ug-host")!);
    this.treeCircle.set(specialtyCircle(kind, wear, this.save.keepRanks, this.save.wallRanks, this.save.gateRanks, this.save.ballistaRanks, this.save.revolutionaryRanks, this.save.shadowRanks, this.save.nanoRanks, this.save.chronoRanks, this.save.repairRanks));
    const plainKind = kind as PaletteKind;
    const economy = isEconomyBuilding(kind);
    const spent = economy ? economyAllocated(game,kind) : side ? side.allocated(game) : plainKind === "repairShop" ? sharedBranches(plainKind)!.allocated(game) : treeAllocated(plainKind, wear);
    const plain = side ? !side.owned(game) : spent === 0 && (plainKind === "wallSpikes" || rootOf(plainKind) === plainKind);
    el.setAttribute("aria-label", `Upgrade tree: ${name}`);
    el.querySelector(".ug-title b")!.textContent = name;
    el.querySelector(".ug-alloc b")!.textContent = `✦ ${spent.toLocaleString("en")}`;
    el.querySelector(".ug-alloc")!.setAttribute("title", `${spent.toLocaleString("en")} Knowledge spent on ${side ? side.whom : "this building"}: all of it comes back with a respec`);
    const respec = el.querySelector<HTMLButtonElement>(".ug-respec")!;
    respec.disabled = plain;
    respec.textContent = "Respec · free";
    respec.title = plain ? "Nothing allocated yet" : side ? `Get all ${spent.toLocaleString("en")} Knowledge back and ${side.plain}` : `Get all ${spent.toLocaleString("en")} Knowledge back and turn it back into ${plainKind === "wallSpikes" ? "a plain row of spikes" : `${mergedFrom(plainKind) ? "three" : "a"} ${ITEM_NAMES[rootOf(plainKind)]}${mergedFrom(plainKind) ? "s, two of them waiting in the palette" : ""}`}`;
    const mapBtn = el.querySelector<HTMLButtonElement>(".ug-map-toggle")!;
    mapBtn.hidden = economy || !!side || kind === "repairShop";
    mapBtn.textContent = sp.map ? "Tree" : "Map";
    mapBtn.title = sp.map ? "Back to this building's upgrade tree" : "Every upgrade discovered by buildings of its line";
    el.classList.toggle("mapping", !!sp.map && !side);
    el.querySelector(".ug-title small")!.textContent = sp.map && !side ? "UPGRADE MAP" : "UPGRADE TREE";
    el.querySelector(".ug-alloc small")!.textContent = sp.map && !side ? "DISCOVERED" : "ALLOCATED";
    respec.hidden = economy || !!sp.map && !side;
    if (sp.map && !side) return this.renderMap(el, plainKind, wear);
    const shared = side ? undefined : this.shared(sp.picked);
    el.querySelector(".ug-card")!.innerHTML = economy ? economyCard(game,kind,sp.picked,this.host.researchers?.()??0) : side ? side.card(game, sp.picked) : shared ? shared.card(game, sp.picked) : treeCardHtml(game, plainKind, wear, sp.picked);
    if(economy)el.querySelector('.ug-alloc')!.setAttribute('title',`${spent} Knowledge invested in ${name} research`);
    this.tree.set(side ? side.graph(game) : graftedGraph(game, plainKind, wear), sp.picked);
    if(this.phase!=="build")el.querySelectorAll<HTMLButtonElement>("[data-ug-buy],[data-ug-undo],[data-ug-respec],[data-economy-buy]").forEach(button=>button.disabled=true);
    if (focus) el.querySelector<HTMLElement>(".ug-buy:not(:disabled), [data-specialty-close]")?.focus({ preventScroll: true });
  }

  /** The upgrade map of the building's whole line: every upgrade any
   * building of it has reached (every one in Developer mode), what this one
   * has in gold. */
  private renderMap(el: HTMLElement, kind: PaletteKind, wear: ReturnType<typeof specialtyOf>) {
    const sp = this.specialty!, game = this.game()!;
    const found = foundNodes(this.save), all = this.host.devMode();
    const here = new Set(buildingTree(kind, wear).filter((n) => n.state === "owned").map((n) => n.id));
    const line = kind === "wallSpikes" ? "Wall spikes" : ITEM_NAMES[rootOf(kind)];
    const count = mapCount(kind, found);
    el.setAttribute("aria-label", `Upgrade map: ${line}`);
    el.querySelector(".ug-title b")!.textContent = `${line} line`;
    el.querySelector(".ug-alloc b")!.textContent = `${count.found} / ${count.total}`;
    el.querySelector(".ug-alloc")!.setAttribute("title", `${count.found} of the ${count.total} upgrades of the ${line} line discovered${all ? " (Developer mode shows them all)" : ""}`);
    el.querySelector(".ug-card")!.innerHTML = mapCardHtml(game, kind, found, here, sp.map!.picked);
    this.tree!.set(mapGraph(kind, found, here, all), sp.map!.picked, mapWeb(kind));
  }

  private placeSpecialty() {
    // The tree fills the board; it only steps aside while something is carried.
    const el = this.root.querySelector<HTMLElement>("#defend-specialty");
    if (el && !el.hidden) el.classList.toggle("carrying", !!this.pointers.session?.overlay());
  }


  private dropBomb(at: { x: number; y: number }) {
    if (!this.bombsLive()) return;
    this.sim!.dropBomb(at.x, at.y);
    this.save.bombs--;
    this.host.persist();
    this.renderPalette();
  }

  /** Whether a bomb can go off: in battle, with one left. */
  private bombsLive() {
    return !!this.sim && this.phase === "sim" && this.save.bombs > 0;
  }
}
