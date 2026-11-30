/** @responsibility Verifies the kanban list math: insertion indexes follow card midpoints (measured or at a fixed pitch), indicator positions land in the right gaps, virtual windows stay bounded, accepts rules answer as documented, and applied moves transform column maps correctly. */

import assert from "node:assert/strict"
import { describe, test } from "node:test"

import {
  applyKanbanMove,
  kanbanAcceptsVerdict,
  kanbanGapTop,
  kanbanInsertionIndex,
  kanbanVirtualInsertionIndex,
  kanbanVirtualRange,
} from "./kanban-math"

const cards = [
  { top: 0, height: 40 },
  { top: 48, height: 40 },
  { top: 96, height: 40 },
]

describe("kanbanInsertionIndex", () => {
  test("inserts before the first card above its midpoint", () => {
    assert.equal(kanbanInsertionIndex(cards, 10), 0)
  })

  test("inserts between cards when past a midpoint", () => {
    assert.equal(kanbanInsertionIndex(cards, 30), 1)
    assert.equal(kanbanInsertionIndex(cards, 80), 2)
  })

  test("inserts after the last card below everything", () => {
    assert.equal(kanbanInsertionIndex(cards, 500), 3)
  })

  test("an empty column always inserts at zero", () => {
    assert.equal(kanbanInsertionIndex([], 123), 0)
  })
})

describe("kanbanGapTop", () => {
  test("opens the slot above the first card for index zero", () => {
    assert.equal(kanbanGapTop(cards, 0, 0, 8), 0)
  })

  test("opens the slot where the first shifted card sits", () => {
    // Card 1 currently sits at 48; it shifts down and the slot takes its
    // place, so the slot begins exactly there.
    assert.equal(kanbanGapTop(cards, 1, 0, 8), 48)
    assert.equal(kanbanGapTop(cards, 2, 0, 8), 96)
  })

  test("opens the slot one spacing below the last card at the end", () => {
    assert.equal(kanbanGapTop(cards, 3, 0, 8), 144)
  })

  test("uses the empty-column position when there are no cards", () => {
    assert.equal(kanbanGapTop([], 0, 6, 8), 6)
  })

  test("clamps an out-of-range index", () => {
    assert.equal(kanbanGapTop(cards, 99, 0, 8), 144)
  })
})

describe("applyKanbanMove", () => {
  const columns = {
    todo: ["a", "b", "c"],
    doing: ["d"],
    done: [],
  }

  test("moves a card between columns at the given index", () => {
    const next = applyKanbanMove(columns, {
      cardId: "b",
      fromColumn: "todo",
      toColumn: "doing",
      index: 1,
    })

    assert.deepEqual(next.todo, ["a", "c"])
    assert.deepEqual(next.doing, ["d", "b"])
    assert.deepEqual(next.done, [])
  })

  test("reorders within one column using the removed-first index", () => {
    const next = applyKanbanMove(columns, {
      cardId: "a",
      fromColumn: "todo",
      toColumn: "todo",
      index: 2,
    })

    assert.deepEqual(next.todo, ["b", "c", "a"])
  })

  test("a move back to the original position is a no-op reorder", () => {
    const next = applyKanbanMove(columns, {
      cardId: "b",
      fromColumn: "todo",
      toColumn: "todo",
      index: 1,
    })

    assert.deepEqual(next.todo, ["a", "b", "c"])
  })

  test("clamps an out-of-range target index", () => {
    const next = applyKanbanMove(columns, {
      cardId: "a",
      fromColumn: "todo",
      toColumn: "done",
      index: 99,
    })

    assert.deepEqual(next.done, ["a"])
  })

  test("does not mutate the source map", () => {
    applyKanbanMove(columns, {
      cardId: "a",
      fromColumn: "todo",
      toColumn: "doing",
      index: 0,
    })

    assert.deepEqual(columns.todo, ["a", "b", "c"])
    assert.deepEqual(columns.doing, ["d"])
  })
})

describe("kanbanVirtualInsertionIndex", () => {
  // The same column laid out as extents: 40px cards, 8px gaps, from 12.
  const virtualExtents = Array.from({ length: 50 }, (_, index) => ({
    top: 12 + index * 48,
    height: 40,
  }))

  test("agrees with the extent-based rule at every position", () => {
    for (let y = -60; y <= 12 + 50 * 48 + 60; y += 1) {
      assert.equal(
        kanbanVirtualInsertionIndex(y, 12, 40, 8, 50),
        kanbanInsertionIndex(virtualExtents, y),
        `y = ${y}`,
      )
    }
  })

  test("a card counts only once the position is strictly past its midpoint", () => {
    // Card 0's midpoint is 12 + 20 = 32.
    assert.equal(kanbanVirtualInsertionIndex(32, 12, 40, 8, 50), 0)
    assert.equal(kanbanVirtualInsertionIndex(32.5, 12, 40, 8, 50), 1)
  })

  test("clamps to the column's ends", () => {
    assert.equal(kanbanVirtualInsertionIndex(-1e6, 0, 40, 8, 3000), 0)
    assert.equal(kanbanVirtualInsertionIndex(1e9, 0, 40, 8, 3000), 3000)
  })

  test("an empty column always inserts at zero", () => {
    assert.equal(kanbanVirtualInsertionIndex(500, 0, 40, 8, 0), 0)
  })

  test("a scrolled list reads the position in content space", () => {
    // 1,000 cards scrolled by 24,000px: a pointer 30px into the view sits
    // at content y 24,030, just past card 500's midpoint (24,000 + 20).
    assert.equal(kanbanVirtualInsertionIndex(24_000 + 30, 0, 40, 8, 1000), 501)
  })
})

describe("kanbanVirtualRange", () => {
  test("draws the cards in view plus overscan", () => {
    // 48px pitch, 480px view at the top: cards 0-9 in view, 3 overscan.
    assert.deepEqual(kanbanVirtualRange(0, 480, 48, 3000, 3), {
      start: 0,
      end: 13,
    })
  })

  test("stays the same size anywhere in a long column", () => {
    for (const scrollTop of [0, 4_800, 48_000, 100_000, 143_520]) {
      const { start, end } = kanbanVirtualRange(scrollTop, 480, 48, 3000, 3)

      assert.ok(end - start <= 10 + 1 + 2 * 3, `scrollTop = ${scrollTop}`)
      assert.ok(start <= Math.floor(scrollTop / 48))
    }
  })

  test("clamps at the end of the column", () => {
    assert.deepEqual(kanbanVirtualRange(1e7, 480, 48, 20, 3), {
      start: 20,
      end: 20,
    })
  })

  test("an empty column draws nothing", () => {
    assert.deepEqual(kanbanVirtualRange(0, 480, 48, 0, 3), { start: 0, end: 0 })
  })
})

describe("kanbanAcceptsVerdict", () => {
  const move = { cardId: "a", fromColumn: "todo", toColumn: "done" }

  test("plain booleans accept or refuse without a reason", () => {
    assert.deepEqual(kanbanAcceptsVerdict(true, move), { accepted: true })
    assert.deepEqual(kanbanAcceptsVerdict(false, move), {
      accepted: false,
      reason: null,
    })
  })

  test("a function is asked about the move", () => {
    const asked: unknown[] = []

    kanbanAcceptsVerdict((candidate) => {
      asked.push(candidate)
      return true
    }, move)

    assert.deepEqual(asked, [move])
  })

  test("a string refuses and is the reason", () => {
    assert.deepEqual(kanbanAcceptsVerdict(() => "Done is locked", move), {
      accepted: false,
      reason: "Done is locked",
    })
    assert.deepEqual(kanbanAcceptsVerdict(() => "", move), {
      accepted: false,
      reason: null,
    })
    assert.deepEqual(kanbanAcceptsVerdict(() => false, move), {
      accepted: false,
      reason: null,
    })
  })

  test("a card's own column always takes it back, without asking", () => {
    let calls = 0
    const verdict = kanbanAcceptsVerdict(
      () => {
        calls += 1
        return "never"
      },
      { cardId: "a", fromColumn: "todo", toColumn: "todo" },
    )

    assert.deepEqual(verdict, { accepted: true })
    assert.equal(calls, 0)
    assert.deepEqual(
      kanbanAcceptsVerdict(false, { cardId: "a", fromColumn: "x", toColumn: "x" }),
      { accepted: true },
    )
  })
})
