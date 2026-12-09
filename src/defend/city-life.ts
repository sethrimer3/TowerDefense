/** Noncombat city residents. Their paths, threats and lights never enter
 * DefendSim, its spatial indexes, targeting, casualties, saves or RNG.
 * In a Defend battle whose sim has the keep's guards (`Bonuses.watch`,
 * `city-watch.ts`), the watchmen hand over to them: they muster the battle's
 * guards where they stand (`watchmenAt`), stay out of sight while it lasts
 * and follow the guards about, so they walk on from where the guards were.
 * They keep to the park fences (`fenced`): into a fenced park and out of it
 * only through its gate, or where the battle has broken the fence. */
import { CellType, type Building, type CityMap } from './citygen.ts';
import { CELL_COUNT, CELLS_W, CELLS_H, cellIndex, cellInBounds, sideCells, hash01 } from './grid.ts';
import { cellAt, cellCenter, findPath } from './pathing.ts';
import type { DefendSim } from './sim.ts';
import { boulderPlan } from './forest.ts';
import { gatePassage } from './gates.ts';
import { PERSON_TORCH_STRENGTH, torchLevel } from './city-torches.ts';
import type { FenceSection } from './fences.ts';
export type Resident = {
  id: number; role: 'townsfolk' | 'watchman'; x: number; y: number; size: number;
  mode: 'indoors' | 'walk' | 'shelter' | 'escape' | 'gone'; hidden: boolean;
  path: number[]; wait: number; turn: number; target?: number; exit?: {x:number;y:number};
};
type Door = { building: Building; cell: number; x: number; y: number };
export const CITY_LIFE = { townsfolk: 16, watchmen: 6, speed: .8, run: 2.4, threat: 6, outside: 5, stroll: .3 } as const;
export class CityLife {
  readonly people: Resident[] = [];
  readonly solid = new Uint8Array(CELL_COUNT);
  private inside = new Uint8Array(CELL_COUNT);
  private threats = new Uint8Array(CELL_COUNT);
  private map: CityMap | null = null;
  private sim: DefendSim | null = null;
  private version = '';
  private doors: Door[] = [];
  private interior: number[] = [];
  private exterior: number[] = [];
  /** Open park cells inside the walls, for a stroll. */
  private parks: number[] = [];
  /** Each cell's fenced park (its first fence's index + 1), 0 outside one. */
  private zone = new Int32Array(CELL_COUNT);
  /** Fence sections by the park cell and the cell beyond them. */
  private rails = new Map<number, FenceSection>();
  private fences: readonly FenceSection[] | null = null;
  private readonly stepOk = (from: number, to: number) => this.crossable(from, to);
  private clock = 0;
  private sampled = -Infinity;
  private enemyPresent = false;
  private canExit = false;
  private routeBudget = 0;
  private watchmen: number | undefined;
  /** Whether the sim's guards stand in for the watchmen. */
  private fighting = false;

  /** `watchmen`: how many watchmen walk the city (the keep's City watch);
   * absent, a few by the city's size. */
  sync(map: CityMap, sim: DefendSim | null, forest: boolean, watchmen?: number) {
    const fresh = map !== this.map || watchmen !== this.watchmen;
    // A building placed, moved or taken up while building regenerates the
    // city: its people carry on where they are, not all sent back indoors.
    const edited = fresh && !!this.map && watchmen === this.watchmen && !sim && !this.sim ? this.people.slice() : null;
    this.watchmen = watchmen;
    const fighting = !!sim?.bonuses.watch;
    if (this.fighting && !fighting) for (const p of this.people) if (p.role === 'watchman' && p.mode === 'walk' && p.hidden) { p.hidden = false; p.path = []; p.wait = .5; }
    this.fighting = fighting;
    const key = `${sim?.mapVersion ?? -1}:${forest}`;
    if (!fresh && sim === this.sim && key === this.version) return;
    this.map = map; this.sim = sim; this.version = key;
    this.solid.fill(0); this.interior = []; this.exterior = []; this.parks = [];
    for (let i=0;i<CELL_COUNT;i++) this.solid[i] = map.type[i] === CellType.WATER || map.type[i] === CellType.HOUSE || map.type[i] === CellType.STRUCT || map.type[i] === CellType.WALL ? 1 : 0;
    if (sim) this.solid.set(sim.ownSolid);
    for (const b of map.buildings) if (b.kind === 'gate') for (const i of b.cells) this.solid[i] = 0;
    if (forest) for (const b of boulderPlan(map)) for (const i of b.cells) this.solid[i] = 1;
    this.canExit = map.buildings.some(b => b.kind === 'gate' && !b.woodGate && (!sim || sim.intact(b)));
    this.inside.set(this.solid);
    for (let i=0;i<CELL_COUNT;i++) {
      if (!map.city[i]) this.inside[i] = 1;
      if (!this.solid[i] && map.city[i]) this.interior.push(i);
      if (!this.solid[i] && map.city[i] && map.type[i] === CellType.PARK) this.parks.push(i);
    }
    this.doors = [];
    for (const b of map.buildings) {
      if (b.hidden || b.kind === 'wall' || b.kind === 'gate' || b.kind === 'wallBallista' || (sim && !sim.intact(b))) continue;
      const cells = sideCells(b.rect).filter(i => !this.inside[i]);
      cells.sort((a,b) => (map.type[b] === CellType.ROAD ? 1 : 0) - (map.type[a] === CellType.ROAD ? 1 : 0));
      if (cells.length) this.doors.push({building:b,cell:cells[0],...cellCenter(cells[0])});
    }
    if (this.canExit) {
      const nearWall = new Uint8Array(CELL_COUNT);
      for (const b of map.buildings) if (b.kind === 'wall' && !b.fence) {
        const x=b.rect.x,y=b.rect.y;
        for(let dy=-CITY_LIFE.outside;dy<=CITY_LIFE.outside;dy++) for(let dx=-CITY_LIFE.outside;dx<=CITY_LIFE.outside;dx++)
          if(cellInBounds(x+dx,y+dy)) nearWall[cellIndex(x+dx,y+dy)]=1;
      }
      for(let i=0;i<CELL_COUNT;i++) if(nearWall[i]&&!map.city[i]&&!this.solid[i]&&map.type[i]===CellType.OUT) this.exterior.push(i);
    }
    if (fresh) {
      this.people.length = 0;
      if (!edited) { this.clock = 0; this.sampled = -Infinity; }
      if (!this.doors.length) return;
      const citizens = Math.min(CITY_LIFE.townsfolk, Math.max(2, Math.ceil(this.doors.length / 3)));
      const guards = watchmen ?? Math.min(CITY_LIFE.watchmen, Math.max(2, Math.ceil(this.doors.length / 12)));
      for(let n=0;n<citizens+guards;n++) {
        const d=this.doors[n%this.doors.length], role=n<citizens?'townsfolk':'watchman';
        const was=edited?.find(p=>p.id===900000+n&&p.role===role);
        // One still on open ground walks on; one the edit built over goes
        // in at a door.
        if(was && (was.mode==='indoors' || (cellInBounds(was.x,was.y) && !this.solid[cellAt(was.x,was.y)]))) {
          this.people.push(was.mode==='indoors' ? {...was,x:d.x,y:d.y,path:[]} : {...was,path:[],wait:0});
          continue;
        }
        this.people.push({id:900000+n,role,x:d.x,y:d.y,size:.35,mode:'indoors',hidden:true,path:[],wait:edited?.5+n*.1:n*.35,turn:0});
      }
    } else for(const p of this.people) { p.path=[]; p.wait=0; }
  }

  /** The park fences as the renderer keeps them (`Fences.sections`),
   * broken or not: no one walks through a standing section. */
  fenced(sections: readonly FenceSection[]) {
    if (sections === this.fences) return;
    this.fences = sections; this.zone.fill(0); this.rails.clear();
    const map = this.map, park = (i: number) => !!map && (map.type[i] === CellType.PARK || map.type[i] === CellType.WATER);
    sections.forEach((sec, n) => {
      const c = cellAt((sec.x1 + sec.x2) / 2, (sec.y1 + sec.y2) / 2);
      if (sec.out !== undefined && sec.out >= 0) this.rails.set(c * CELL_COUNT + sec.out, sec);
      if (this.zone[c] || !park(c)) return;
      const cells = [c]; this.zone[c] = n + 1;
      for (let h = 0; h < cells.length; h++) {
        const x = cells[h] % CELLS_W, y = (cells[h] - x) / CELLS_W;
        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          if (!cellInBounds(x + dx, y + dy)) continue;
          const k = cellIndex(x + dx, y + dy);
          if (!this.zone[k] && park(k)) { this.zone[k] = n + 1; cells.push(k); }
        }
      }
    });
    for (const p of this.people) p.path = [];
  }
  /** Whether a step between neighbouring cells crosses no standing fence:
   * within one side of it, or straight through its gate or a break. */
  private crossable(from: number, to: number) {
    const a = this.zone[from], b = this.zone[to];
    if (a === b) return true;
    if (a && b) return false;
    const d = Math.abs(to - from);
    if (d !== 1 && d !== CELLS_W) return false;
    const sec = a ? this.rails.get(from * CELL_COUNT + to) : this.rails.get(to * CELL_COUNT + from);
    return !sec || sec.broken;
  }

  private danger(p: {x:number;y:number}) {
    const r=CITY_LIFE.threat;
    for(let y=Math.max(0,Math.floor(p.y-r));y<=Math.min(CELLS_H-1,Math.floor(p.y+r));y++)
      for(let x=Math.max(0,Math.floor(p.x-r));x<=Math.min(CELLS_W-1,Math.floor(p.x+r));x++)
        if(this.threats[cellIndex(x,y)] && (x+.5-p.x)**2+(y+.5-p.y)**2 <= r*r) return {x:x+.5,y:y+.5};
    return null;
  }

  update(dt: number, time: number, night: boolean, reduced: boolean, enemies: readonly {x:number;y:number;hp:number;raidProxy?:boolean;burrow?:number}[]) {
    if (!this.map) return;
    dt=Math.min(.15,Math.max(0,dt)); this.clock+=dt;
    if(this.clock-this.sampled>=.1 || this.sampled<0) {
      this.sampled=this.clock; this.threats.fill(0); this.enemyPresent=false;
      for(const e of enemies) if(e.hp>0&&!e.raidProxy&&!e.burrow) {
        this.enemyPresent=true;
        if(cellInBounds(e.x,e.y)) this.threats[cellAt(e.x,e.y)]=1;
      }
    }
    this.routeBudget=6;
    if(this.fighting) this.follow();
    for(const p of this.people) {
      if(this.fighting && p.role==='watchman') continue;
      const outside=!this.map.city[cellAt(p.x,p.y)], danger=this.danger(p);
      if(!p.hidden && p.mode!=='escape' && p.mode!=='shelter' && (danger || (p.role==='townsfolk' && this.enemyPresent))) {
        p.path=[];
        if(reduced) {p.hidden=true;p.mode='indoors';p.wait=5;continue;}
        if (!(outside && danger ? this.escape(p,danger) : this.shelter(p))) continue;
      }
      if(reduced) continue;
      p.wait-=dt;
      if(p.mode==='gone') {
        if(!this.enemyPresent && p.wait<=0 && this.doors.length) {
          const d=this.doors[p.id%this.doors.length];p.x=d.x;p.y=d.y;p.mode='indoors';p.wait=2;
        }
        continue;
      }
      if(p.hidden) {
        if(p.wait>0 || (p.role==='townsfolk'&&this.enemyPresent) || this.danger(p)) continue;
        if(this.pick(p)) p.hidden=false;
        continue;
      }
      this.walk(p,dt);
      if(p.path.length) continue;
      if(p.mode==='escape'&&p.exit) {
        const dx=p.exit.x-p.x,dy=p.exit.y-p.y,d=Math.hypot(dx,dy),step=Math.min(d,CITY_LIFE.run*dt);
        if(d){p.x+=dx/d*step;p.y+=dy/d*step;}
        if(p.x<-.5||p.x>CELLS_W+.5||p.y<-.5||p.y>CELLS_H+.5){p.mode='gone';p.hidden=true;p.wait=20;}
      } else if(p.mode==='shelter' || (p.role==='townsfolk' && p.target!==undefined)) {
        const door=this.doors.find(d=>d.building.id===p.target);
        if(!door || Math.hypot(door.x-p.x,door.y-p.y)>.7) {this.shelter(p);continue;}
        p.hidden=true;p.mode='indoors';p.wait=2+hash01(p.id,p.turn++,2801)*7;
      } else if(p.wait<=0) this.pick(p);
    }
  }

  private route(p: Resident, target: {x:number;y:number}, mask: Uint8Array) {
    if(this.routeBudget--<=0) return false;
    const path=findPath(mask,p,target,{maxCost:CELL_COUNT,maxNodes:4000,step:this.fences?.length?this.stepOk:undefined});
    if(!path) return false;
    p.path=path;return true;
  }
  private pick(p: Resident) {
    const seed=hash01(p.id,p.turn++,2802);
    if(p.role==='townsfolk') {
      // Now and then a stroll in a park, in by its gate.
      if(this.parks.length && hash01(p.id,p.turn,2803)<CITY_LIFE.stroll) {
        const to=cellCenter(this.parks[Math.floor(seed*this.parks.length)]);
        if(this.route(p,to,this.inside)){delete p.target;p.mode='walk';p.wait=2+seed*4;return true;}
      }
      for(let k=0;k<3 && this.doors.length;k++) {
        const d=this.doors[(Math.floor(seed*this.doors.length)+k)%this.doors.length];
        if(Math.hypot(d.x-p.x,d.y-p.y)<.5)continue;
        if(this.route(p,d,this.inside)){p.target=d.building.id;p.mode='walk';p.wait=1;return true;}
      }
    } else {
      // Watchmen patrol day and night alike: inside the walls or, through a gate, round them.
      const outside=this.canExit&&this.exterior.length&&seed<.45;
      const cells=outside?this.exterior:this.interior;
      for(let k=0;k<3&&cells.length;k++) {
        const i=cells[(Math.floor(seed*cells.length)+k*31)%cells.length], to=cellCenter(i);
        if(this.danger(to))continue;
        if(this.route(p,to,outside||!this.map!.city[cellAt(p.x,p.y)]?this.solid:this.inside)){delete p.target;p.mode='walk';p.wait=1+seed*3;return true;}
      }
    }
    if(p.role==='townsfolk' && this.doors.length===1 && this.interior.length) {
      const to=cellCenter(this.interior[Math.floor(seed*this.interior.length)]);
      if(this.route(p,to,this.inside)){delete p.target;p.mode='walk';p.wait=1;return true;}
    }
    p.wait=1;return false;
  }
  private shelter(p: Resident) {
    const doors=this.doors.slice().sort((a,b)=>(a.x-p.x)**2+(a.y-p.y)**2-((b.x-p.x)**2+(b.y-p.y)**2));
    for(const d of doors.slice(0,4)) if(this.route(p,d,this.map!.city[cellAt(p.x,p.y)]?this.inside:this.solid)) {p.mode='shelter';p.target=d.building.id;return true;}
    p.wait=.2;return false;
  }
  private escape(p: Resident, threat: {x:number;y:number}) {
    const x=Math.max(.5,Math.min(CELLS_W-.5,p.x)),y=Math.max(.5,Math.min(CELLS_H-.5,p.y));
    const exits=[{x:.5,y,exit:{x:-2,y}},{x:CELLS_W-.5,y,exit:{x:CELLS_W+2,y}},{x,y:.5,exit:{x,y:-2}},{x,y:CELLS_H-.5,exit:{x,y:CELLS_H+2}}];
    const ax=p.x-threat.x,ay=p.y-threat.y,ad=Math.hypot(ax,ay)||1;
    const score=(e:{x:number;y:number})=>Math.hypot(e.x-p.x,e.y-p.y)-2*((e.x-p.x)*ax+(e.y-p.y)*ay)/ad;
    exits.sort((a,b)=>score(a)-score(b));
    for(const e of exits) if(this.route(p,e,this.solid)){p.mode='escape';p.exit=e.exit;return true;}
    // Retry on the next update if geometry or the per-frame route budget blocks us.
    p.wait=.1;return false;
  }
  private walk(p: Resident, dt: number) {
    let left=dt*(p.mode==='escape'||p.mode==='shelter'?CITY_LIFE.run:CITY_LIFE.speed);
    for(let n=0;n<4&&p.path.length&&left>0;n++) {
      const cell=p.path[0];if(this.solid[cell]){p.path=[];return;}
      const to=cellCenter(cell),dx=to.x-p.x,dy=to.y-p.y,d=Math.hypot(dx,dy);
      if(d<=left){p.x=to.x;p.y=to.y;p.path.shift();left-=d;}
      else {p.x+=dx/d*left;p.y+=dy/d*left;left=0;}
    }
  }
  /** Puts the watchmen where the sim's guards are (hidden, the guards drawn
   * instead); a watchman whose guard fell goes indoors for a while. */
  private follow() {
    const guards=this.sim?.soldiers.filter(s=>s.kind==='watchman'&&s.hp>0)??[];
    let n=0;
    for(const p of this.people) if(p.role==='watchman') {
      const g=guards[n++];
      p.path=[];
      if(g){p.x=g.x;p.y=g.y;p.hidden=true;p.mode='walk';}
      else if(p.mode==='walk'){p.hidden=true;p.mode='indoors';p.wait=5;}
    }
  }
  /** Where the watchmen out on their rounds stand, for the battle's guards to muster at. */
  watchmenAt() { return this.visible.filter(p=>p.role==='watchman').map(p=>({x:p.x,y:p.y})); }
  get visible() { return this.people.filter(p=>!p.hidden); }
  nearGate(b: Building) {return this.people.some(p=>!p.hidden&&gatePassage(b,p,this.solid));}
  lights(time: number) {return this.visible.map(p=>({id:p.id,x:p.x+.2,y:p.y-.15,r:4.5,k:PERSON_TORCH_STRENGTH*torchLevel(time,p.id)})).filter(l=>l.k>0);}
}
