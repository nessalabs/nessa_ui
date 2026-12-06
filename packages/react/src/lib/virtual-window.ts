/**
 * The arithmetic of a window over a long list of rows whose heights are only
 * known once drawn: where each row starts, which rows a stretch of the scroll
 * covers, and how to keep what the reader was looking at in the same place
 * when rows above it change. Pure, so the rules the component follows are the
 * rules the tests replay (`virtual-window.test.ts`).
 *
 * Positions are in the list's own coordinates: 0 is the top of its first row.
 * A row's height is its measured height when it has been drawn, and the
 * estimate until then. Rows are separated by `gap`.
 */

/** Where every row starts, from one set of heights. */
export interface WindowLayout {
  readonly keys: readonly string[]
  /** `starts[i]` is row i's top; `starts[keys.length]` is the bottom of the last row plus a gap. */
  readonly starts: Float64Array
  readonly sizes: Float64Array
  readonly gap: number
  /** The height assumed for a row not measured yet. */
  readonly estimate: number
  /** The whole list's height, last gap excluded. */
  readonly total: number
  readonly index: ReadonlyMap<string, number>
  /** Each row's group, when rows are grouped: rows that stand for the same thing. */
  readonly groups?: readonly (string | undefined)[]
  /** The first row of each group. */
  readonly groupStart: ReadonlyMap<string, number>
}

export function layoutWindow(
  keys: readonly string[],
  measured: ReadonlyMap<string, number>,
  estimate: number,
  gap: number,
  groups?: readonly (string | undefined)[],
): WindowLayout {
  const starts = new Float64Array(keys.length + 1)
  const sizes = new Float64Array(keys.length)
  const index = new Map<string, number>()
  const groupStart = new Map<string, number>()
  let at = 0
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i]!
    index.set(key, i)
    const group = groups?.[i]
    if (group !== undefined && !groupStart.has(group)) groupStart.set(group, i)
    const size = measured.get(key) ?? estimate
    starts[i] = at
    sizes[i] = size
    at += size + gap
  }
  starts[keys.length] = at
  return {
    keys,
    starts,
    sizes,
    gap,
    estimate,
    total: keys.length === 0 ? 0 : at - gap,
    index,
    ...(groups ? { groups } : {}),
    groupStart,
  }
}

/** The mean measured height, or `fallback` before anything has been measured. */
export function estimateFrom(measured: ReadonlyMap<string, number>, fallback: number): number {
  if (measured.size === 0) return fallback
  let sum = 0
  for (const size of measured.values()) sum += size
  return sum / measured.size
}

/** The first row whose bottom is below `y`, or the row count when none is. */
function firstEndingBelow(layout: WindowLayout, y: number): number {
  let low = 0
  let high = layout.keys.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (layout.starts[middle]! + layout.sizes[middle]! > y) high = middle
    else low = middle + 1
  }
  return low
}

/** The rows `[start, end)` that overlap the stretch `[from, to)`. */
export function rowsBetween(
  layout: WindowLayout,
  from: number,
  to: number,
): { readonly start: number; readonly end: number } {
  const start = firstEndingBelow(layout, from)
  let end = start
  while (end < layout.keys.length && layout.starts[end]! < to) end += 1
  return { start, end }
}

/**
 * What the reader is looking at: the first row that starts on the screen,
 * held by one of its edges at a distance from the screen's top. A row cut
 * by the top edge is only held when nothing starts after it, or when it is
 * the row `growsUp` names, so a row above that changes size never moves
 * the words below it.
 *
 * A row is held by its top, so it can grow downward (a reply streaming, a
 * tool opening) without moving. The row `growsUp` names is held by its
 * bottom: its own earlier part is being read in above what is shown, and
 * only its bottom stays where the reader saw it.
 *
 * A row can stand in for something drawn later as other rows (a turn not
 * read yet, then read): those rows share its group, and when the held row
 * is gone the first row of its group takes its place, starting where it did.
 */
export interface WindowAnchor {
  readonly key: string
  readonly edge: "top" | "bottom"
  /** The held edge's position minus the screen's top, in list coordinates. */
  readonly offset: number
  readonly group?: string
}

export function anchorAt(
  layout: WindowLayout,
  top: number,
  growsUp: string | null,
): WindowAnchor | null {
  if (layout.keys.length === 0) return null
  const crossing = Math.min(firstEndingBelow(layout, top), layout.keys.length - 1)
  const index =
    layout.keys[crossing] === growsUp ||
    layout.starts[crossing]! >= top ||
    crossing + 1 >= layout.keys.length
      ? crossing
      : crossing + 1
  const key = layout.keys[index]!
  const edge = key === growsUp ? "bottom" : "top"
  const group = layout.groups?.[index]
  return {
    key,
    edge,
    offset: edgeOf(layout, index, edge) - top,
    ...(group === undefined ? {} : { group }),
  }
}

function edgeOf(layout: WindowLayout, index: number, edge: WindowAnchor["edge"]): number {
  return layout.starts[index]! + (edge === "bottom" ? layout.sizes[index]! : 0)
}

/**
 * Where the screen's top must be for `anchor` to sit where it was: its row,
 * or once that is gone the first row of its group, starting where the held
 * edge was. Null when neither is listed.
 */
export function topFor(layout: WindowLayout, anchor: WindowAnchor): number | null {
  const index = layout.index.get(anchor.key)
  if (index !== undefined) return edgeOf(layout, index, anchor.edge) - anchor.offset
  const first = anchor.group === undefined ? undefined : layout.groupStart.get(anchor.group)
  if (first === undefined) return null
  return edgeOf(layout, first, anchor.edge) - anchor.offset
}

/**
 * Space standing in for the rows `[from, to)` while they are not drawn: their
 * heights and the gaps between them, less the one gap the stand-in itself
 * gets from the list.
 */
export function spaceFor(layout: WindowLayout, from: number, to: number): number {
  if (to <= from) return 0
  return layout.starts[to]! - layout.starts[from]! - layout.gap
}

/** What one layout pass is given. Positions are in list coordinates. */
export interface WindowPass {
  /** The layout with every drawn row at its measured height. */
  readonly layout: WindowLayout
  /** The layout the screen's position was last settled against. */
  readonly before: WindowLayout
  readonly anchor: WindowAnchor | null
  /** The screen's top now. */
  readonly top: number
  /** The screen's top the last pass left, or null before the first. */
  readonly settledTop: number | null
  /** Whether the reader was following the end when the last pass settled. */
  readonly following: boolean
  /** How close to the end a reader must stop to be following it. */
  readonly threshold: number
  /** Something the host is doing holds the end still: hold the reader's place now, follow later. */
  readonly holdEnd: boolean
  /** The screen's top that shows the scroller's end, read once the stand-ins have their new heights. */
  readonly endTop: () => number
  /** The screen's top that showed the end the last pass left, or null before the first. */
  readonly settledEnd?: number | null
  /** The row being read in at its top, held by its bottom (`anchorAt`). */
  readonly growsUp: string | null
  readonly height: number
  /** How far past each edge of the screen rows are drawn. */
  readonly reach: number
  /** The drawn rows `[start, end)`, by index in `layout`, or null when none are known. */
  readonly drawn: WindowRange | null
}

/** A run of rows `[start, end)`, by index in a layout. */
export interface WindowRange {
  readonly start: number
  readonly end: number
}

/** What one layout pass decides. */
export interface WindowSettle {
  /** Where the screen's top goes. */
  readonly top: number
  readonly following: boolean
  /**
   * The rows to draw now, when they differ from what is drawn: what is drawn
   * plus the rows on screen, so nothing the reader can see is missing. Rows
   * further out are left to `growWindow`, so a pass that runs while the
   * reader scrolls draws only what the screen shows.
   */
  readonly draw: WindowRange | null
  /** The rows the position wants drawn once there is time: the screen and `reach` past each edge. */
  readonly goal: WindowRange | null
  /**
   * What the next change must hold: taken again only when the pass settled
   * (nothing to draw differently), so a change is always held against what
   * the reader last saw.
   */
  readonly anchor: WindowAnchor | null
}

/**
 * One layout pass (`docs/state` model `TranscriptWindow`). A reader who moved
 * since the last pass is never pulled back: where they stopped decides
 * whether they now follow the end, and what they see becomes the anchor. How
 * far they stopped from the end is measured from the end they saw, so content
 * that grew since does not count as distance they moved; a reader that close
 * to it is following and is shown the end that grew.
 * Otherwise a reader following the end keeps it shown, unless the host holds
 * the end. Anyone else, and a held reader, has the anchor's row put back
 * where it was on screen.
 *
 * Then the rows that position needs now are chosen: every row on screen, kept
 * joined to what is drawn, and nothing beyond twice `reach` past an edge. Rows
 * the screen does not show yet are drawn ahead by `growWindow`, a few at a
 * time, so the work of drawing them is spread out instead of landing in the
 * frame the reader scrolls in.
 */
export function settleWindow(pass: WindowPass): WindowSettle {
  const { layout, before } = pass
  const moved = pass.settledTop !== null && Math.abs(pass.top - pass.settledTop) > 0.5
  let anchor = pass.anchor
  let top = pass.top
  let following = pass.following
  const seenEnd = pass.settledEnd ?? null
  // The reader's move is read against what was on screen when they made it,
  // so rows measured in this same pass still hold what they saw.
  if (moved) {
    anchor = anchorAt(before, pass.top, pass.growsUp)
    following = Math.min(pass.endTop(), seenEnd ?? Infinity) - pass.top < pass.threshold
  }
  // A held end is a place like any other: rows changing size above the
  // reader move it with them, and following the end waits for the hold.
  const grewSince = seenEnd !== null && pass.endTop() > seenEnd + 0.5
  if (following && !pass.holdEnd && (!moved || grewSince)) top = pass.endTop()
  else if (anchor) top = topFor(layout, anchor) ?? top
  if (layout.keys.length === 0)
    return { top, following, draw: pass.drawn === null ? null : { start: 0, end: 0 }, goal: null, anchor: null }
  const visible = nonEmpty(layout, rowsBetween(layout, top, top + pass.height))
  const wide = rowsBetween(layout, top - pass.reach * 2, top + pass.height + pass.reach * 2)
  const goal = nonEmpty(layout, rowsBetween(layout, top - pass.reach, top + pass.height + pass.reach))
  const next = windowFor(pass.drawn, visible, wide)
  const settled = { top, following, draw: null, goal, anchor: anchorAt(layout, top, pass.growsUp) }
  const drawn = pass.drawn
  if (drawn !== null && drawn.start === next.start && drawn.end === next.end) return settled
  return { top, following, draw: next, goal, anchor }
}

/** At least one row, the last, when the stretch is past the end of the list. */
function nonEmpty(layout: WindowLayout, range: WindowRange): WindowRange {
  const start = Math.min(range.start, layout.keys.length - 1)
  return { start, end: Math.max(range.end, start + 1) }
}

/**
 * The rows to draw now: what is drawn joined with the screen, less what lies
 * beyond `wide`. Drawn rows apart from the screen (the reader jumped) are
 * dropped for the screen alone.
 */
function windowFor(drawn: WindowRange | null, visible: WindowRange, wide: WindowRange): WindowRange {
  if (drawn === null || drawn.end <= drawn.start || drawn.end < visible.start || drawn.start > visible.end)
    return visible
  return {
    start: Math.min(visible.start, Math.max(drawn.start, wide.start)),
    end: Math.max(visible.end, Math.min(drawn.end, wide.end)),
  }
}

/**
 * One step of drawing ahead: the rows to draw next on the way from `drawn` to
 * `goal`, or null when `drawn` already holds it. A step adds rows on one side
 * only, the side with more of the goal missing (the way the reader is going),
 * until they are `chunk` tall, and always at least one row. Drawn rows are
 * never dropped here; the pass drops the ones far from the screen.
 */
export function growWindow(
  layout: WindowLayout,
  drawn: WindowRange,
  goal: WindowRange,
  chunk: number,
): WindowRange | null {
  const above = drawn.start > goal.start ? layout.starts[drawn.start]! - layout.starts[goal.start]! : 0
  const below = goal.end > drawn.end ? layout.starts[goal.end]! - layout.starts[drawn.end]! : 0
  if (above <= 0 && below <= 0) return null
  if (below >= above) {
    let end = drawn.end + 1
    while (end < goal.end && layout.starts[end]! - layout.starts[drawn.end]! < chunk) end += 1
    return { start: drawn.start, end }
  }
  let start = drawn.start - 1
  while (start > goal.start && layout.starts[drawn.start]! - layout.starts[start]! < chunk) start -= 1
  return { start, end: drawn.end }
}
