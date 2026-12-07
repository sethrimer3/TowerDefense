/** Side tables: `WeakMap`s that keep a battle's per-unit (or per-battle)
 * state outside the objects themselves. Made with `sideTable`, they are
 * listed by name so a battle snapshot (`snapshot-codec.ts`) carries their
 * entries for whatever it saves. A cache that is simply remade on demand
 * stays a plain `WeakMap`. */

const tables = new Map<string, WeakMap<object, unknown>>();

export function sideTable<K extends object, V>(name: string): WeakMap<K, V> {
  // A module evaluated again (hot reload) replaces its table under the same name.
  const table = new WeakMap<K, V>();
  tables.set(name, table as WeakMap<object, unknown>);
  return table;
}

/** Every side table, by name. */
export const SIDE_TABLES: ReadonlyMap<string, WeakMap<object, unknown>> = tables;
