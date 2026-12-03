import * as React from "react"

/**
 * What a reader chose inside a row that may unmount: a trace they opened, a
 * card they picked, a page of attachments they turned to. A list that draws
 * only the rows near the screen (VirtualStack) unmounts the others, and state
 * held by a component in the row would go with it, so scrolling away and back
 * would undo the reader's choice. Held here instead, it lives in a store the
 * list owns, by row, for as long as the row is listed.
 *
 * Outside any scope the state is the component's own, as with `useState`.
 */
export interface KeptStore {
  /** Values by row key, then by name. */
  readonly rows: Map<string, Map<string, unknown>>
}

interface Scope {
  readonly store: KeptStore
  readonly row: string
  readonly prefix: string
}

const KeptScope = React.createContext<Scope | null>(null)

/** A new, empty store: one per list, made by the list that unmounts its rows. */
export function keptStore(): KeptStore {
  return { rows: new Map() }
}

/** Forgets every row not listed in `keys`. */
export function pruneKept(store: KeptStore, keys: readonly string[]): void {
  if (store.rows.size === 0) return
  const listed = new Set(keys)
  for (const row of store.rows.keys()) if (!listed.has(row)) store.rows.delete(row)
}

/** The scope one row's content keeps its state in. Used by the list that owns the store. */
export function KeptRow({
  store,
  row,
  children,
}: {
  store: KeptStore
  row: string
  children: React.ReactNode
}) {
  const scope = React.useMemo(() => ({ store, row, prefix: "" }), [store, row])
  return <KeptScope.Provider value={scope}>{children}</KeptScope.Provider>
}

/**
 * Names a part of a row, so two parts that keep state under the same names
 * (two traces in one message) keep it apart. Outside a row it does nothing.
 */
export function KeptState({ name, children }: { name: string; children: React.ReactNode }) {
  const outer = React.useContext(KeptScope)
  const scope = React.useMemo(
    () => (outer ? { ...outer, prefix: `${outer.prefix}${name}/` } : null),
    [outer, name],
  )
  return <KeptScope.Provider value={scope}>{children}</KeptScope.Provider>
}

/**
 * `useState` that outlives its row being unmounted while the row is still
 * listed. `name` must be unique among the state kept in the same row and
 * part; inside no row the state is the component's own.
 */
export function useKeptState<T>(
  name: string,
  initial: T | (() => T),
): [T, (next: T | ((was: T) => T)) => void] {
  const scope = React.useContext(KeptScope)
  const own = React.useRef<Map<string, unknown> | null>(null)
  const [, rerender] = React.useReducer((count: number) => count + 1, 0)
  const key = scope ? `${scope.prefix}${name}` : name
  const held = valuesFor(scope, own)
  if (!held.has(key)) held.set(key, typeof initial === "function" ? (initial as () => T)() : initial)
  const value = held.get(key) as T
  const set = React.useCallback(
    (next: T | ((was: T) => T)) => {
      const map = valuesFor(scope, own)
      const was = map.get(key) as T
      const now = typeof next === "function" ? (next as (was: T) => T)(was) : next
      if (Object.is(was, now)) return
      map.set(key, now)
      rerender()
    },
    [scope, key],
  )
  return [value, set]
}

function valuesFor(
  scope: Scope | null,
  own: React.RefObject<Map<string, unknown> | null>,
): Map<string, unknown> {
  if (!scope) return (own.current ??= new Map())
  let row = scope.store.rows.get(scope.row)
  if (!row) {
    row = new Map()
    scope.store.rows.set(scope.row, row)
  }
  return row
}
