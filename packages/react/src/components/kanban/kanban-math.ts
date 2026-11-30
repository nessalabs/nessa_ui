"use client"

/** @responsibility Pure list math for the kanban board: insertion-index and drop-indicator geometry from card rectangles or from a fixed row pitch, the window a virtual column draws, the answer a column's accepts rule gives, and the column-map transform a settled move produces. */

/** The vertical extent of one card, in any consistent coordinate space. */
interface KanbanCardExtent {
  top: number
  height: number
}

/** A settled card move reported to the board consumer. */
interface KanbanMove {
  /** The card that moved. */
  cardId: string
  /** The column the card left. */
  fromColumn: string
  /** The column the card landed in. */
  toColumn: string
  /**
   * The card's position in the target column, counted with the moved card
   * already removed from its source position.
   */
  index: number
}

/**
 * Restricts a number to a closed range.
 *
 * @param value - The number to restrict.
 * @param min - The smallest allowed value.
 * @param max - The largest allowed value.
 * @returns The value moved inside the range.
 */
function clampKanbanNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max) + 0
}

/**
 * Computes where a pointer would insert a card into a column: the number of
 * cards whose vertical midpoint sits above the pointer.
 *
 * @param cards - The column's card extents in visual order, excluding the
 * card being moved.
 * @param pointerY - The pointer's position in the same coordinate space.
 * @returns The insertion index, from 0 through `cards.length`.
 */
function kanbanInsertionIndex(
  cards: readonly KanbanCardExtent[],
  pointerY: number,
): number {
  let index = 0

  for (const card of cards) {
    if (pointerY > card.top + card.height / 2) {
      index += 1
    }
  }

  return index
}

/**
 * Computes where the opened slot begins for an insertion index — the top
 * of the space the cards part to make, which is where the moved card would
 * come to rest.
 *
 * @param cards - The column's card extents in visual order, excluding the
 * card being moved.
 * @param index - The insertion index, from 0 through `cards.length`.
 * @param emptyTop - The slot position when the column has no cards.
 * @param spacing - The gap the column keeps between cards.
 * @returns The slot's top in the cards' coordinate space.
 */
function kanbanGapTop(
  cards: readonly KanbanCardExtent[],
  index: number,
  emptyTop: number,
  spacing: number,
): number {
  if (cards.length === 0) {
    return emptyTop
  }

  const clamped = clampKanbanNumber(Math.round(index), 0, cards.length)

  // Every card from the insertion point down shifts to open the slot, so
  // the slot starts exactly where the first shifted card sits now.
  if (clamped < cards.length) {
    return cards[clamped].top
  }

  const last = cards[cards.length - 1]

  return last.top + last.height + spacing
}

/** The move a column's `accepts` rule is asked about while a card is over it. */
interface KanbanAcceptsMove {
  /** The card being moved. */
  cardId: string
  /** The column the card started in. */
  fromColumn: string
  /** The column the card is over, whose rule is being asked. */
  toColumn: string
}

/**
 * Whether a column takes cards dropped into it. `true` accepts and `false`
 * closes the column outright. A function is asked about each move while
 * the card is over the column: it returns `true` to accept, `false` to
 * refuse, or a string to refuse with that string as the reason.
 */
type KanbanColumnAccepts =
  | boolean
  | ((move: KanbanAcceptsMove) => boolean | string)

/** What a column's accepts rule answered for one move. */
type KanbanAcceptsVerdict =
  | { accepted: true }
  | { accepted: false; reason: string | null }

/**
 * Asks a column's accepts rule about a move. A card's own column always
 * takes it back, so the rule is never asked about the column the card
 * started in.
 *
 * @param accepts - The column's rule.
 * @param move - The card, its source column, and the column it is over.
 * @returns Whether the column accepts, and the reason when the rule
 * refused with one (an empty string counts as no reason).
 */
function kanbanAcceptsVerdict(
  accepts: KanbanColumnAccepts,
  move: KanbanAcceptsMove,
): KanbanAcceptsVerdict {
  if (move.toColumn === move.fromColumn) {
    return { accepted: true }
  }

  const answer = typeof accepts === "function" ? accepts(move) : accepts

  if (answer === true) {
    return { accepted: true }
  }

  return {
    accepted: false,
    reason: typeof answer === "string" && answer !== "" ? answer : null,
  }
}

/**
 * The insertion index for a column whose cards all share one height, worked
 * out from the position alone — the same midpoint rule as
 * `kanbanInsertionIndex`, without needing an extent per card.
 *
 * @param y - The position, in the same space as `origin`.
 * @param origin - Where the first card's top sits.
 * @param itemHeight - Every card's height.
 * @param spacing - The gap between cards.
 * @param count - How many cards the column holds, without the moved card.
 * @returns The insertion index, from 0 through `count`.
 */
function kanbanVirtualInsertionIndex(
  y: number,
  origin: number,
  itemHeight: number,
  spacing: number,
  count: number,
): number {
  const pitch = itemHeight + spacing

  if (count <= 0 || pitch <= 0) {
    return 0
  }

  // Card i counts when y > origin + i * pitch + itemHeight / 2, so the
  // number of cards that count is the count of whole i strictly below this.
  const passed = (y - origin - itemHeight / 2) / pitch

  return clampKanbanNumber(passed <= 0 ? 0 : Math.ceil(passed), 0, count)
}

/**
 * The cards a virtual column draws: the ones in view plus `overscan` on
 * each side.
 *
 * @param scrollTop - How far the list has scrolled, measured from the
 * first card's top.
 * @param viewportHeight - The list's visible height.
 * @param pitch - One card's height plus the gap after it.
 * @param count - How many cards the column lays out.
 * @param overscan - Extra cards drawn on each side of the view.
 * @returns The first index drawn and the index after the last one drawn.
 */
function kanbanVirtualRange(
  scrollTop: number,
  viewportHeight: number,
  pitch: number,
  count: number,
  overscan: number,
): { start: number; end: number } {
  if (count <= 0 || pitch <= 0) {
    return { start: 0, end: 0 }
  }

  const top = Math.max(scrollTop, 0)
  const start = clampKanbanNumber(Math.floor(top / pitch) - overscan, 0, count)
  const end = clampKanbanNumber(
    Math.ceil((top + Math.max(viewportHeight, 0)) / pitch) + overscan,
    start,
    count,
  )

  return { start, end }
}

/**
 * Applies a settled move to a map of column card-id lists — the transform a
 * consumer typically wants in its `onCardMove` handler.
 *
 * @param columns - Card ids per column id.
 * @param move - The settled move.
 * @returns A new map with the card removed from its source position and
 * inserted at the move's index in the target column; the index is clamped
 * into the target list. Untouched columns keep their original arrays.
 */
function applyKanbanMove(
  columns: Readonly<Record<string, readonly string[]>>,
  move: KanbanMove,
): Record<string, string[]> {
  const next: Record<string, string[]> = {}

  for (const [columnId, cardIds] of Object.entries(columns)) {
    next[columnId] = [...cardIds]
  }

  const source = next[move.fromColumn]

  if (source) {
    const position = source.indexOf(move.cardId)

    if (position !== -1) {
      source.splice(position, 1)
    }
  }

  const target = (next[move.toColumn] ??= [])
  const index = clampKanbanNumber(Math.round(move.index), 0, target.length)

  target.splice(index, 0, move.cardId)

  return next
}

export {
  applyKanbanMove,
  clampKanbanNumber,
  kanbanAcceptsVerdict,
  kanbanGapTop,
  kanbanInsertionIndex,
  kanbanVirtualInsertionIndex,
  kanbanVirtualRange,
  type KanbanAcceptsMove,
  type KanbanAcceptsVerdict,
  type KanbanCardExtent,
  type KanbanColumnAccepts,
  type KanbanMove,
}
