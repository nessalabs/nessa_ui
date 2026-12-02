/**
 * How many pills, from the start, fit a row `room` wide with `gap` between
 * them. When they do not all fit, room is kept for the "+N" pill (`stack`
 * wide) after the ones that do. Every pill keeps its place in the order:
 * the ones that fit come first, the rest go to the stack.
 */
export function pillsThatFit(
  widths: readonly number[],
  gap: number,
  room: number,
  stack: number,
): number {
  const whole = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, widths.length - 1)
  if (whole <= room + 0.5) return widths.length
  let used = 0
  let fit = 0
  while (fit < widths.length && used + widths[fit]! + gap + stack <= room + 0.5) {
    used += widths[fit]! + gap
    fit++
  }
  return fit
}

/**
 * Whether a pill the person removed stays off the tray: only while its item
 * is at the version it was removed at.
 */
export function stillRemoved(
  removed: ReadonlyMap<string, string | number | undefined>,
  value: string,
  version: string | number | undefined,
): boolean {
  return removed.has(value) && removed.get(value) === version
}

/**
 * Where focus goes when the item at `at` leaves: the first usable item
 * after it, else the nearest usable one before it, else nothing (the caller
 * picks its own fallback). The leaving item itself is never picked.
 */
export function nextFocus<T>(
  items: readonly T[],
  at: number,
  usable: (item: T) => boolean,
): T | undefined {
  for (let index = at + 1; index < items.length; index++)
    if (usable(items[index]!)) return items[index]
  for (let index = Math.min(at, items.length) - 1; index >= 0; index--)
    if (usable(items[index]!)) return items[index]
  return undefined
}
