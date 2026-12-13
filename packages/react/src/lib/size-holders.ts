/**
 * Who writes a size store a host hands to a VirtualStack.
 *
 * A store's heights are true at one width only, and the stack that measures
 * into it replaces any height that differs from what it draws. Two mounted
 * stacks writing one store at different widths (the same list open in two
 * places) each overwrite the other's heights on every pass, and each pass
 * renders again: an update loop. So a store has one writer at a time.
 *
 * The states, per store, are free or held by one stack. Reading needs no
 * hold: a stack renders from the host's store until it declines it. Its hold
 * is asked in its commit, before its first pass writes: one that finds the
 * store free holds it; one that finds it held by another declines it and
 * measures into its own store for as long as it is mounted, even after the
 * holder leaves. Releasing frees a store only for the stack that holds it.
 * Pure, so the rules the component follows are the rules
 * `size-holders.test.ts` replays over every interleaving of renders, commits
 * and unmounts.
 */

/** The holder of each store a host handed out, by store. */
export type SizeHolders<Store extends object, Holder> = WeakMap<Store, Holder>

export function sizeHolders<Store extends object, Holder>(): SizeHolders<Store, Holder> {
  return new WeakMap()
}

/** Whether `holder` may write `store` now: the store is free or already its own. */
export function maySize<Store extends object, Holder>(
  holders: SizeHolders<Store, Holder>,
  store: Store,
  holder: Holder,
): boolean {
  const held = holders.get(store)
  return held === undefined || held === holder
}

/**
 * Takes `store` for `holder` when it is free. Returns whether `holder` holds
 * it now; false means another stack does and `holder` keeps its own store.
 */
export function holdSizes<Store extends object, Holder>(
  holders: SizeHolders<Store, Holder>,
  store: Store,
  holder: Holder,
): boolean {
  if (!maySize(holders, store, holder)) return false
  holders.set(store, holder)
  return true
}

/** Frees `store` if `holder` holds it; a stack that never held it changes nothing. */
export function releaseSizes<Store extends object, Holder>(
  holders: SizeHolders<Store, Holder>,
  store: Store,
  holder: Holder,
): void {
  if (holders.get(store) === holder) holders.delete(store)
}
