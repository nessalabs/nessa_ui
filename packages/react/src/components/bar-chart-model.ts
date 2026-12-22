/** @responsibility Computes a bar chart's shares, the bar under a position, and where a key moves its cursor. */

/**
 * Each value as a share of the largest, 0–1. A value that is negative or not
 * finite reads as zero, and when nothing is above zero every share is zero.
 * O(n) time and space.
 *
 * @param values - The bars' values, in order.
 * @returns One share per value, in the same order.
 */
export function barShares(values: readonly number[]): number[] {
  const drawn = values.map((value) =>
    Number.isFinite(value) && value > 0 ? value : 0,
  )
  const most = drawn.reduce((high, value) => Math.max(high, value), 0)
  return drawn.map((value) => (most === 0 ? 0 : value / most))
}

/**
 * The bar whose column holds a position along the plot. Columns split the
 * plot evenly, and a position past either end reads as the bar at that end.
 *
 * @param fraction - How far along the plot, 0 at the first bar and 1 at the last.
 * @param count - How many bars there are.
 * @returns The bar's index, or null when there are no bars.
 */
export function barAt(fraction: number, count: number): number | null {
  if (count <= 0 || !Number.isFinite(fraction)) return null
  return Math.min(count - 1, Math.max(0, Math.floor(fraction * count)))
}

/** What a key does to the cursor: a bar to move to, `null` to clear it, or `undefined` when the key is not the chart's. */
export type BarCursorMove = number | null | undefined

/**
 * Where a key moves the cursor. Arrows step one bar and stop at the ends,
 * Home and End jump, and Escape clears. With no bar shown, stepping starts
 * from the last bar, which is the newest.
 *
 * @param key - The key, as `KeyboardEvent.key` names it.
 * @param current - The bar shown now, or null.
 * @param count - How many bars there are.
 * @param rtl - Whether the bars run right to left.
 * @returns The move, or undefined for a key the chart leaves alone.
 */
export function barAfterKey(
  key: string,
  current: number | null,
  count: number,
  rtl = false,
): BarCursorMove {
  if (key === "Escape") return current === null ? undefined : null
  if (count <= 0) return undefined
  const last = count - 1
  const from = Math.min(current ?? last, last)
  switch (key) {
    case "Home":
      return 0
    case "End":
      return last
    case "ArrowDown":
      return Math.max(0, from - 1)
    case "ArrowUp":
      return Math.min(last, from + 1)
    case "ArrowLeft":
      return rtl ? Math.min(last, from + 1) : Math.max(0, from - 1)
    case "ArrowRight":
      return rtl ? Math.max(0, from - 1) : Math.min(last, from + 1)
    default:
      return undefined
  }
}
