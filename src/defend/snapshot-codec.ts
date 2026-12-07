/** A generic object-graph codec for battle snapshots (`battle-snapshot.ts`).
 *
 * `encodeGraph` flattens everything reachable from a root into a table of
 * entries, one per object, so shared references and cycles come back as the
 * same object. Plain objects, arrays, `Map`s, `Set`s and typed arrays are
 * kept as they are; a class instance keeps its class by the name it is
 * registered under in `classes`, so its methods come back too. A function is
 * dropped (decoded as `undefined`) unless it is a seeded stream from
 * `grid.ts`'s `resumableRng`, whose position is kept; whoever owns the closures
 * rebuilds them after decoding. Weak maps and sets, and the named side
 * tables passed in (`side-tables.ts`), keep their entries for the objects
 * saved; entries for anything else are dropped.
 *
 * The result holds only primitives, plain objects, arrays and typed arrays,
 * so the browser can store it in IndexedDB as it is (a structured clone,
 * which keeps `undefined`, `NaN` and `-0`), and `decodeGraph` turns it back. */

import { resumableRng, rngPosition } from "./grid.ts";

export type ClassTable = Readonly<Record<string, abstract new (...args: never[]) => unknown>>;

/** A reference to entry `r` of the table. */
type Ref = { r: number };
type Entry =
  | { a: unknown[] }
  | { o: Record<string, unknown>; c?: string }
  | { m: unknown[] }
  | { s: unknown[] }
  | { t: ArrayBufferView }
  | { f: number }
  | { w: "map" | "set"; e: unknown[] };

/** `side`: each side table's entries (key, value, key, value…), by name. */
export type EncodedGraph = { root: unknown; table: Entry[]; side: Record<string, unknown[]> };

export class SnapshotError extends Error {}

export function encodeGraph(
  root: unknown, classes: ClassTable, skip?: ReadonlyMap<object, readonly string[]>,
  sides: ReadonlyMap<string, WeakMap<object, unknown>> = new Map(),
): EncodedGraph {
  const names = new Map<unknown, string>();
  for (const [name, ctor] of Object.entries(classes)) names.set(ctor.prototype, name);
  const ids = new Map<object, number>();
  const table: Entry[] = [];
  const pending: object[] = [];
  const ref = (v: unknown): unknown => {
    if (v === null || (typeof v !== "object" && typeof v !== "function")) return v;
    let id = ids.get(v as object);
    if (id === undefined) {
      id = table.length;
      ids.set(v as object, id);
      table.push(null as never);
      pending.push(v as object);
    }
    return { r: id } satisfies Ref;
  };
  // Weak maps and sets can't be listed, so each is asked about every plain
  // object and class instance saved (the only things used as their keys).
  type Weak = { weak: WeakMap<object, unknown> | WeakSet<object>; pairs: unknown[]; scanned: number; entry?: number; name?: string };
  const weaks: Weak[] = [...sides].map(([name, weak]) => ({ weak, pairs: [], scanned: 0, name }));
  const keyed: boolean[] = [];
  const rootRef = ref(root);
  let next = 0;
  for (let more = true; more; ) {
    for (; next < pending.length; next++) {
      const v = pending[next];
      let entry: Entry;
      keyed[next] = false;
      if (typeof v === "function") {
        const state = rngPosition(v as () => number);
        entry = { f: state === undefined ? NaN : state };
      } else if (Array.isArray(v)) {
        const a = new Array(v.length);
        for (let i = 0; i < v.length; i++) a[i] = ref(v[i]);
        entry = { a };
      } else if (ArrayBuffer.isView(v)) {
        if (v.byteOffset !== 0 || v.byteLength !== v.buffer.byteLength) throw new SnapshotError("typed array view into a larger buffer");
        entry = { t: (v as unknown as { slice(): ArrayBufferView }).slice() };
      } else if (v instanceof Map) {
        const m: unknown[] = [];
        for (const [k, x] of v) m.push(ref(k), ref(x));
        entry = { m };
      } else if (v instanceof Set) {
        const s: unknown[] = [];
        for (const x of v) s.push(ref(x));
        entry = { s };
      } else if (v instanceof WeakMap || v instanceof WeakSet) {
        const w: Weak = { weak: v, pairs: [], scanned: 0, entry: next };
        weaks.push(w);
        entry = { w: v instanceof WeakMap ? "map" : "set", e: w.pairs };
      } else {
        const proto = Object.getPrototypeOf(v);
        const c = proto === Object.prototype || proto === null ? undefined : names.get(proto);
        if (proto !== Object.prototype && proto !== null && c === undefined) throw new SnapshotError(`unregistered class ${proto?.constructor?.name ?? "?"}`);
        const o: Record<string, unknown> = {};
        const omit = skip?.get(v);
        for (const k of Object.keys(v)) if (!omit?.includes(k)) o[k] = ref((v as Record<string, unknown>)[k]);
        entry = c === undefined ? { o } : { o, c };
        keyed[next] = true;
      }
      table[next] = entry;
    }
    more = false;
    for (const w of weaks) {
      const upTo = pending.length;
      for (let i = w.scanned; i < upTo; i++) {
        if (!keyed[i] || !w.weak.has(pending[i])) continue;
        if (w.weak instanceof WeakMap) w.pairs.push({ r: i }, ref(w.weak.get(pending[i])));
        else w.pairs.push({ r: i });
      }
      w.scanned = upTo;
    }
    if (next < pending.length) more = true;
  }
  const side: Record<string, unknown[]> = {};
  for (const w of weaks) if (w.name !== undefined && w.pairs.length) side[w.name] = w.pairs;
  return { root: rootRef, table, side };
}

export function decodeGraph<T>(graph: EncodedGraph, classes: ClassTable, sides: ReadonlyMap<string, WeakMap<object, unknown>> = new Map()): T {
  const { table } = graph;
  const objects: unknown[] = new Array(table.length);
  // First make every object, empty, so references can be filled in any order.
  for (let i = 0; i < table.length; i++) {
    const e = table[i];
    if ("a" in e) objects[i] = new Array(e.a.length);
    else if ("o" in e) {
      if (e.c !== undefined && !Object.hasOwn(classes, e.c)) throw new SnapshotError(`unknown class ${e.c}`);
      objects[i] = Object.create(e.c === undefined ? Object.prototype : classes[e.c].prototype);
    } else if ("m" in e) objects[i] = new Map();
    else if ("s" in e) objects[i] = new Set();
    else if ("t" in e) objects[i] = (e.t as unknown as { slice(): ArrayBufferView }).slice();
    else if ("f" in e) objects[i] = Number.isNaN(e.f) ? undefined : resumableRng(0, e.f);
    else objects[i] = e.w === "map" ? new WeakMap() : new WeakSet();
  }
  const val = (v: unknown) => (v !== null && typeof v === "object" ? objects[(v as Ref).r] : v);
  const fill = (weak: WeakMap<object, unknown> | WeakSet<object>, pairs: unknown[]) => {
    if (weak instanceof WeakMap) for (let j = 0; j < pairs.length; j += 2) weak.set(val(pairs[j]) as object, val(pairs[j + 1]));
    else for (const k of pairs) weak.add(val(k) as object);
  };
  for (let i = 0; i < table.length; i++) {
    const e = table[i];
    if ("a" in e) { const a = objects[i] as unknown[]; for (let j = 0; j < e.a.length; j++) a[j] = val(e.a[j]); }
    else if ("o" in e) { const o = objects[i] as Record<string, unknown>; for (const k in e.o) o[k] = val(e.o[k]); }
    else if ("m" in e) { const m = objects[i] as Map<unknown, unknown>; for (let j = 0; j < e.m.length; j += 2) m.set(val(e.m[j]), val(e.m[j + 1])); }
    else if ("s" in e) { const s = objects[i] as Set<unknown>; for (const x of e.s) s.add(val(x)); }
    else if ("w" in e) fill(objects[i] as WeakMap<object, unknown> | WeakSet<object>, e.e);
  }
  for (const [name, pairs] of Object.entries(graph.side)) {
    const table = sides.get(name);
    if (table) fill(table, pairs);
  }
  return val(graph.root) as T;
}
