import { AREAS } from "./areas.ts";
import { AREA_ENEMIES } from "./area-enemies.ts";
import { BLIGHT_SHIPS, ENEMIES, type EnemyKind } from "./catalog.ts";

/** The enemy journal's button: a bestiary bound in oxblood leather, a
 * skull with burning eyes on its cover and gold on its corners, outlined in
 * black; a wax seal marked "!" while there are new enemies to read about.
 * Drawn on a 20 × 20 canvas shown at twice that. */
const COVER = [
  "GhhhhhhhhhG",
  "CCCKKKKKCCC",
  "CCKWWWWWKCC",
  "CKWWWWWWwKC",
  "CKWKKWKKwKC",
  "CKWKEWKEwKC",
  "CKWWWKWWwKC",
  "CCKWWWWwKCC",
  "CCKWKWKwKCC",
  "CCCKKKKKCCC",
  "CCCCCCCCCCC",
  "cCCCCCCCCCc",
  "GcccccccccG"
];
const BAND_ROWS = [2, 6, 10];
const BOOK = [
  "KKKKKKKKKKKKKK..",
  ...COVER.map((row, i) => `K${BAND_ROWS.includes(i) ? "s" : "S"}${row}K${i === 0 ? "K." : `${i % 2 ? "p" : "P"}K`}`),
  "KKKKKKKKKKKKKKPK",
  ".KPPPPPPPPPPPPpK",
  "..KKKKKKKKKKKKKK"
];
const SEAL = [
  ".KKKKK.",
  "KRRWRRK",
  "KRRWRRK",
  "KRRWRrK",
  "KRRRRrK",
  "KRRWRrK",
  ".KrrrK.",
  "..KKK.."
];
const JOURNAL_COLOURS: Record<string, string> = {
  K: "#0b0706", C: "#6e2b22", c: "#4f1d17", h: "#93432f", S: "#3a1410", s: "#c9973f",
  G: "#e8b955", P: "#ead8a8", p: "#b39869", W: "#ece3c7", w: "#a89c7c", E: "#ff5a2a",
  R: "#d42e28", r: "#82130f"
};

function paintRows(c: CanvasRenderingContext2D, rows: string[], x0: number, y0: number) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const colour = JOURNAL_COLOURS[row[x]];
      if (!colour) continue;
      c.fillStyle = colour;
      c.fillRect(x0 + x, y0 + y, 1, 1);
    }
  });
}

export function paintJournal(canvas: HTMLCanvasElement, unread: boolean) {
  const c = canvas.getContext("2d")!;
  c.clearRect(0, 0, 20, 20);
  paintRows(c, BOOK, 1, 2);
  if (unread) paintRows(c, SEAL, 13, 0);
}

/** Every species in the catalog, for the journal with all its entries unlocked. */
export const allEnemyKinds = () => Object.keys(ENEMIES) as EnemyKind[];

/** The journal's Unit tester button: absent with nothing to summon,
 * disabled mid-battle. */
export type JournalTester = "none" | "ready" | "busy";

export function journalHTML(discovered: EnemyKind[], tester: JournalTester = "none"): string {
  const entries = [...discovered].sort((a, b) => ENEMIES[a].cost - ENEMIES[b].cost || ENEMIES[a].name.localeCompare(ENEMIES[b].name));
  const groups = AREAS.map(area => {
    const roster = new Set(AREA_ENEMIES[area.id]);
    // Authored opening enemies do not enter the legacy procedural roster.
    if (area.id === "moss") { roster.add("darkling"); roster.add("miniDarkling"); roster.add("blightSpider"); roster.add("lesserBlightBlob"); roster.add("blightBlob"); roster.add("greaterBlightBlob"); roster.add("vastBlightBlob"); roster.add("lesserBlightCore"); roster.add("blightCore"); roster.add("greaterBlightCore"); roster.add("largeDarkling"); roster.add("majorDarkling"); roster.add("significantDarkling"); roster.add("blightWorm"); roster.add("blightDart"); roster.add("blightPrism"); roster.add("greaterBlightPrism"); roster.add("blightCannon"); roster.add("blightLance"); roster.add("blightFortress"); roster.add("blightPlasmaFortress"); }
    if (area.id === "moss") for (const kind of Object.keys(BLIGHT_SHIPS) as EnemyKind[]) roster.add(kind);
    if (area.id === "drowned") { roster.add("darkBlade"); roster.add("lesserDarkBlade"); roster.add("blightSlime"); roster.add("significantDarkling"); }
    if (area.id === "desert") { roster.add("smallBlightWorm"); roster.add("mediumBlightWorm"); roster.add("blightWorm"); }
    // Raised and hatched enemies belong beside their parent species.
    if (roster.has("necromancer")) roster.add("skeleton");
    if (roster.has("ashPhoenix")) roster.add("phoenixEgg");
    for (const kind of [...roster]) {
      const child = ENEMIES[kind].splits?.into;
      if (child) roster.add(child);
    }
    return { area, entries: entries.filter(k => roster.has(k)) };
  }).filter(group => group.entries.length);
  return `<h2 id="defend-journal-title">Enemy journal</h2><p>${entries.length} enemies discovered</p>
    <div class="defend-journal-entries">${entries.length ? groups.map(({ area, entries }) => `<section class="defend-journal-zone" style="--area-dark:${area.dark}" data-zone="${area.id}"><h3 class="defend-journal-zone-title">${area.name}</h3>${entries.map(k => {
      const d = ENEMIES[k];
      const notes: string[] = [d.flying ? "Flies over walls." : "Travels on the ground."];
      if (d.description) notes.push(d.description);
      if (d.regeneration) notes.push(`Regenerates ${d.regeneration} HP per battle second, up to its maximum health.`);
      if (d.fortress) notes.push(`Walking structure with ${d.fortress.legs} legs and ${d.fortress.turrets} rooftop weapons. Legs take air and ground attacks; turrets are always air targets. With at least three legs the body is invulnerable and untargetable. Losing all but two legs crashes it down in dust; after landing, ground attacks on the body deal their full damage separately to every surviving turret. Each lost leg slows movement; one leg can drag it, no legs immobilize it. Dragging leaves temporary rubble. Destroy every turret to destroy the whole fortress; the chassis and armor have no separate life.`);
      if (d.chainLength) notes.push(`${d.chainLength} individually damageable segments; cuts create independent worms.`);
      if (d.splits) notes.push(`Hatches ${d.splits.count} ${ENEMIES[d.splits.into].name}s when killed.`);
      if (d.shield) notes.push(`Shields itself and nearby enemies against ranged damage within ${d.shield.radius} cells. ${Number.isFinite(d.shield.hp) ? `${d.shield.hp.toLocaleString()} shield HP; shatters when depleted.` : "Permanent shield; only melee damage gets through."}`);
      if (d.poison) notes.push(`Poison cloud reaches ${d.poison.radius} cells. ${d.poison.lethal ? "Instantly kills player units on contact." : `${d.poison.damage} damage every 0.1 seconds to player units.`} The cloud leaves buildings unharmed and does not block ranged attacks.`);
      if (d.siege) notes.push(`Self-driving siege engine: no crew, it rolls toward the keep and stops to shoot whatever blocks its way from ${d.siege.range} cells, the keep once it is in range${d.siege.people ? ", and your people before either" : ", or your people when nothing else is"}. It never fights hand to hand.`);
      if (d.boat) {
        notes.push(`Magic boat: sails toward the keep in a pool of conjured water ${d.boat.water} cells round its hull, which dries up in a trail behind it.`);
        notes.push("In winter its wake freezes. Ice persists until fire or explosions melt it, blocks rebuilding, and makes those on foot slide and skid farther from blasts. Meltwater then dries away.");
        notes.push(d.boat.decorativeWater
          ? "Its water is purely visual: it does not sink buildings, hurt units, extinguish fires or block splash damage. The boat rams buildings and walls in its way, and the keep, with ordinary damage."
          : `Its water sinks every house and structure it reaches${d.boat.keep ? ", every wall stone, and the keep itself, ending the defense at once" : d.boat.walls ? " and every wall stone; it rams the keep" : "; it rams the walls and the keep"}. The water hurts only fire mages, puts out fires and stops splash damage: blasts in it fizzle, and anyone standing in it is safe from blasts. Bring arrows, blades and lightning.`);
      }
      if (d.unyielding) notes.push("Cannot be frozen or pushed back. Sweeps a wide crescent with its sword.");
      const tactics: Partial<Record<EnemyKind, string>> = {
        iceGolem: "A slow, heavy ice guardian. Takes double damage from fire, burning ground and explosions; arrows, melee and lightning deal normal damage.",
        iceCube: "Slides only horizontally or vertically, turning sharply. Leaves persistent ice that makes ground units skid and blocks rebuilding. Fire and explosions melt the trail. Its own slide cannot be bent by blast impulses.",
        siegeBeetle: "Front armor takes only 25% damage; attacks from behind deal 150%. Surround it.",
        burrowingMole: "Tunnels beneath walls as a dirt mound, then surfaces on a city street. Cannot be hurt underground; maintain an interior garrison.",
        necromancer: "Raises up to four nearby corpses as weaker skeletons, one every three seconds. Kill the necromancer first.",
        skeleton: "A weak raised enemy. Cannot be raised again.",
        bannerCaptain: "Nearby enemies gain 25% speed and 30% damage within four cells. Auras do not stack; target the captain.",
        mirrorKnight: "Reflects 40% of incoming arrow, cannon shell and fireball damage back to its shooter. Melee is not reflected.",
        leechSwarm: "Heals for damage dealt to player units, up to its maximum health. Use burst damage or area attacks.",
        ashPhoenix: "Leaves a destructible egg on its first death. The egg revives it after five seconds; destroy it first. Can revive only once.",
        phoenixEgg: "Destroy this egg before its five-second hatch finishes.",
        rollingCannon: "Lobs an iron ball that bursts on landing. Cheap and fragile; archers outrange it.",
        ballista: "Its bolt runs through every soldier and civilian on its line, then strikes the building behind.",
        fireworkLauncher: "Fires a volley of six rockets that scatter round its mark and burst in showers of sparks.",
        trebuchet: "Hurls a boulder from eleven cells, far past most defenses, crushing walls in a wide burst. Slow to reload; meet it outside the walls.",
        bombard: "A huge iron cannon on a heavy sledge whose shells blow open whole stretches of wall. Very tough.",
        rocketBattery: "Looses sixteen rockets at once over a wide area from ten cells. Kill it before it reaches range.",
        blinkImp: "Telegraphs a destination for 0.6 seconds, then jumps up to three cells. Use layered defenses."
      };
      if (tactics[k]) notes.push(tactics[k]!);
      if (k === "dragon") notes.push("Breathes flame in a five-cell cone.");
      if (k === "bombOrc") notes.push("Carries dynamite and explodes on contact in a two-cell radius.");
      if (k === "bombBird") notes.push("Dives for 0.6 seconds, then explodes in a 2.5-cell radius. Kill it before it lands.");
      if (k === "voidSparrow") notes.push("Creates a black hole 1.5 tiles across: 300 damage every half-second for eight seconds.");
      return `<article><canvas class="defend-journal-portrait" data-portrait="${k}" width="80" height="80" aria-hidden="true"></canvas><div><h3>${d.name}</h3><p class="defend-journal-stats">Difficulty ${d.cost.toLocaleString()} · HP ${(d.fortress ? d.fortress.turrets * d.fortress.partHp : d.hp).toLocaleString()} · Attack ${d.damage} · Speed ${d.speed}</p><p>${notes.join(" ")}</p></div></article>`;
    }).join("")}</section>`).join("") : ""}</div>
    <div class="dialog-actions">${tester === "none" ? "" : `<button data-journal-tester${tester === "busy" ? ` disabled title="Not during a battle"` : ""}>Unit tester</button>`}<button data-journal-close autofocus>Close journal</button></div>`;
}
