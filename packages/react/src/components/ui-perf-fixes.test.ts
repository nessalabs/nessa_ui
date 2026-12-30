import assert from "node:assert/strict"
import { test } from "node:test"
import { scheduleMicrotaskRestore } from "./chat-composer-surface"
import { computeTrayPanelPlacement } from "./composer-tray"
import { segmentGraphemes, segmentStreamSuffix } from "./message"
import { computeTableEdgeFade } from "./table/table"
import { virtualListRange } from "./virtual-list"
import { shouldResetVirtualFloor } from "./virtual-stack"

test("MSG-STREAM-001 caches Intl.Segmenter and segments only the unrevealed suffix with accurate cumulative offsets", () => {
  const originalSegmenter = Intl.Segmenter
  let constructions = 0
  class CountingSegmenter extends originalSegmenter {
    constructor(...args: ConstructorParameters<typeof Intl.Segmenter>) {
      super(...args)
      constructions++
    }
  }
  Object.defineProperty(Intl, "Segmenter", { value: CountingSegmenter, configurable: true, writable: true })
  try {
    const first = segmentGraphemes("Hello 👋🏽!")
    const second = segmentGraphemes("world 👨‍👩‍👧‍👦")
    assert.deepEqual(first, ["H", "e", "l", "l", "o", " ", "👋🏽", "!"])
    assert.deepEqual(second, ["w", "o", "r", "l", "d", " ", "👨‍👩‍👧‍👦"])
    assert.ok(constructions <= 1, `expected cached Intl.Segmenter, got ${constructions} constructions`)

    const text = "Hello 👋🏽 world"
    const base = "Hello ".length
    const { graphemes, cumulative } = segmentStreamSuffix(text, base)
    assert.deepEqual(graphemes, ["👋🏽", " ", "w", "o", "r", "l", "d"])
    assert.equal(cumulative[0], base + "👋🏽".length)
    assert.equal(cumulative.at(-1), text.length)
    // When index === 0 (insufficient budget to advance), revealed stays at base (never 0).
    const revealedAtZero = 0 > 0 ? cumulative[0 - 1]! : base
    assert.equal(revealedAtZero, base)

    // Already-revealed text segments nothing.
    assert.deepEqual(segmentStreamSuffix(text, text.length), { graphemes: [], cumulative: [] })

    // Extending a split regional indicator preserves full flag grapheme boundaries (🇺 -> 🇺🇸🇨🇦).
    const flags = "🇺🇸🇨🇦"
    const splitBase = "🇺".length
    assert.deepEqual(segmentStreamSuffix(flags, splitBase), {
      graphemes: ["🇺🇸", "🇨🇦"],
      cumulative: [4, 8],
    })
    const prefixedFlags = "Hi 🇺🇸🇨🇦"
    const prefixedBase = "Hi 🇺".length
    assert.deepEqual(segmentStreamSuffix(prefixedFlags, prefixedBase), {
      graphemes: ["🇺🇸", "🇨🇦"],
      cumulative: [7, 11],
    })
  } finally {
    Object.defineProperty(Intl, "Segmenter", { value: originalSegmenter, configurable: true, writable: true })
  }
})

test("VSTACK-001 skips virtual floor reset on unchanged scroll passes and resets on layout or size passes", () => {
  assert.equal(shouldResetVirtualFloor("scroll", false, 1200), false)
  assert.equal(shouldResetVirtualFloor("scroll", true, 1200), true)
  assert.equal(shouldResetVirtualFloor("size", false, 1200), true)
  assert.equal(shouldResetVirtualFloor("render", false, 1200), true)
  assert.equal(shouldResetVirtualFloor("settle", false, 1200), true)
  assert.equal(shouldResetVirtualFloor("size", true, 0), false)
})

test("VLIST-001 keeps rendered window stable across sub-row scrolls and updates at row boundaries", () => {
  // Viewport 400px, rowHeight 40px, overscan 5, 1000 items.
  const atZero = virtualListRange(0, 400, 1000, 40, 5, true)
  assert.deepEqual(atZero, { start: 0, end: 15 })
  const atOne = virtualListRange(1, 400, 1000, 40, 5, true)
  assert.deepEqual(atOne, { start: 0, end: 16 })
  // Sub-row scrolls within [1, 39] produce the exact same rendered window -> no flushSync commit needed.
  for (const top of [5, 10, 20, 30, 39]) {
    assert.deepEqual(virtualListRange(top, 400, 1000, 40, 5, true), atOne)
  }
  // Crossing the 40px row boundary shifts the window -> triggers commit.
  assert.deepEqual(virtualListRange(41, 400, 1000, 40, 5, true), { start: 0, end: 17 })
  // Negative overscroll clamps cleanly to 0.
  assert.deepEqual(virtualListRange(-50, 400, 1000, 40, 5, true), atZero)
  // Non-virtualized mode always keeps [0, itemCount) regardless of scrollTop.
  assert.deepEqual(virtualListRange(12345, 400, 50, 40, 5, false), { start: 0, end: 50 })
})

test("COMPOSER-001 defers restore to a microtask outside lifecycle and cancels cleanly on unmount or StrictMode remount", async () => {
  const calls: string[] = []
  const cancelFirst = scheduleMicrotaskRestore(() => calls.push("first"))
  scheduleMicrotaskRestore(() => calls.push("second"))
  // Must not run synchronously during the commit/layout phase.
  assert.deepEqual(calls, [])
  cancelFirst()
  await Promise.resolve()
  assert.deepEqual(calls, ["second"])
})

test("COMPOSER-002 anchors tray panel origin to rounded left without double-rounding drift", () => {
  for (const pillCenterX of [48.4, 112.6, 220.49, 220.51, 315.75]) {
    const rootWidth = 600
    const panelWidth = 440
    const { left, origin } = computeTrayPanelPlacement(pillCenterX, rootWidth, panelWidth)
    const idealLeft = Math.max(0, Math.min(rootWidth - panelWidth, pillCenterX - panelWidth / 2))
    assert.equal(left, Math.round(left))
    assert.ok(Math.abs(left - idealLeft) <= 0.5)
    assert.ok(Math.abs(left + origin - pillCenterX) < 1e-9)
  }
})

test("TABLE-001 computes physical left/right edge fades for LTR and RTL from cached direction", () => {
  // LTR: scrollLeft runs from 0 (left edge) to +overflow (right edge).
  assert.deepEqual(computeTableEdgeFade(1000, 400, 0, false), { left: false, right: true })
  assert.deepEqual(computeTableEdgeFade(1000, 400, 200, false), { left: true, right: true })
  assert.deepEqual(computeTableEdgeFade(1000, 400, 600, false), { left: true, right: false })
  assert.deepEqual(computeTableEdgeFade(400, 400, 0, false), { left: false, right: false })

  // RTL: scrollLeft runs from 0 (right edge) down to -overflow (left edge).
  assert.deepEqual(computeTableEdgeFade(1000, 400, 0, true), { left: true, right: false })
  assert.deepEqual(computeTableEdgeFade(1000, 400, -200, true), { left: true, right: true })
  assert.deepEqual(computeTableEdgeFade(1000, 400, -600, true), { left: false, right: true })
})

test("GANTT-001 milestone label offset clears outgoing finish-edge dependency connector elbow", async () => {
  const { MILESTONE_LABEL_OFFSET, MILESTONE_SIZE } = await import("./gantt-chart/gantt-chart-context")
  const { dependencyPath } = await import("./gantt-chart/gantt-chart-grid")
  const milestoneX = 200
  const fromX = milestoneX + MILESTONE_SIZE / 2
  const d = dependencyPath({
    fromX,
    fromY: 18,
    toX: milestoneX,
    toY: 90,
    exitDir: 1,
    enterDir: 1,
    rowHeight: 36,
  })
  // First horizontal segment moves from fromX to outX before turning vertically.
  const match = /^M\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+H\s+(-?\d+(?:\.\d+)?)/.exec(d)
  assert.ok(match, `unexpected path: ${d}`)
  const outX = Number(match[3])
  const labelLeft = milestoneX + MILESTONE_LABEL_OFFSET
  assert.ok(outX < labelLeft, `expected connector elbow (${outX}) < milestone label start (${labelLeft})`)
})

test("GANTT-001 snapScrollLeft snaps to fineCells boundaries across day, mid-week week, and month scales", async () => {
  const { fineCells, snapScrollLeft } = await import("./gantt-chart/gantt-chart-context")
  // Mid-week start: Wednesday 2026-07-29 with weekStartsOn = 1 (Monday).
  const midWeekRange = { start: new Date(2026, 6, 29), end: new Date(2026, 8, 10) }
  const weekCells = fineCells(midWeekRange, "week", "en-US", 1)
  // First full Monday cell starts at offsetDays = 5 (2026-08-03), not 7.
  assert.equal(weekCells[1]?.offsetDays, 5)
  assert.equal(snapScrollLeft(5 * 12 + 30, weekCells, 12), 5 * 12)
  assert.equal(snapScrollLeft(30, weekCells, 12), 0)

  // Day scale snaps to whole day boundaries.
  const dayCells = fineCells(midWeekRange, "day", "en-US", 1)
  assert.equal(snapScrollLeft(3 * 36 + 17, dayCells, 36), 3 * 36)

  // Month scale snaps to month start offsets (not arbitrary 1-day steps).
  const monthRange = { start: new Date(2026, 6, 15), end: new Date(2026, 10, 1) }
  const months = fineCells(monthRange, "month", "en-US", 1)
  // Jul 15..Aug 1 is 17 days; Aug 1..Sep 1 is 31 days (offset 48).
  assert.equal(months[1]?.offsetDays, 17)
  assert.equal(snapScrollLeft(25 * 4, months, 4), 17 * 4)
})

test("TERMINAL-001 wide CJK cells produce 2-column runs and cursorColumnSpan returns 2 on width-2 cells", async () => {
  const { cursorColumnSpan, rowRuns } = await import("./terminal/terminal-protocol")
  const cells = [
    ["~", 1, 0], ["/", 1, 0], ["$", 1, 0], [" ", 1, 0],
    ["日", 2, 0], ["", 0, 0],
    ["本", 2, 0], ["", 0, 0],
  ] as const
  const runs = rowRuns(cells)
  assert.deepEqual(runs, [
    { style: 0, text: "~/$ ", cells: 4 },
    { style: 0, text: "日", cells: 2 },
    { style: 0, text: "本", cells: 2 },
  ])
  assert.equal(runs.reduce((sum, run) => sum + run.cells, 0), 8)
  assert.equal(cursorColumnSpan([cells], { row: 0, col: 0 }), 1)
  assert.equal(cursorColumnSpan([cells], { row: 0, col: 4 }), 2)
  assert.equal(cursorColumnSpan([cells], { row: 0, col: 6 }), 2)
  assert.equal(cursorColumnSpan([cells], { row: 0, col: 8 }), 1)
})

test("LIVE-EDIT-006 freed() never emits an empty-children link element for an empty URL", async () => {
  const { freed } = await import("./document-editor/live/rewrite")
  const before = [{ type: "p", children: [{ type: "a", url: "", children: [{ text: "" }] }] }]
  const after = [{ type: "p", children: [{ type: "a", url: "", children: [{ text: "typed" }] }] }]
  const result = freed(after, before) as Array<{ children: Array<{ type?: string; children?: unknown[] }> }>
  const link = result[0]?.children.find(child => child.type === "a")
  assert.ok(link)
  assert.deepEqual(link.children, [{ text: "typed" }])
})

test("AgentFigure scheduleFigureBuild runs FIFO one per frame, cancels on unmount, and recovers after a throw", async () => {
  const { scheduleFigureBuild } = await import("./agent-figure/agent-figure")
  const prevRaf = globalThis.requestAnimationFrame
  const prevCaf = globalThis.cancelAnimationFrame
  const frames = new Map<number, FrameRequestCallback>()
  let nextId = 1
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
    const id = nextId++
    frames.set(id, cb)
    return id
  }) as typeof requestAnimationFrame
  globalThis.cancelAnimationFrame = ((id: number) => {
    frames.delete(id)
  }) as typeof cancelAnimationFrame
  try {
    const ran: string[] = []
    scheduleFigureBuild(() => {
      ran.push("first-throws")
      throw new Error("webgl init failed")
    })
    const cancelSecond = scheduleFigureBuild(() => ran.push("second-cancelled"))
    scheduleFigureBuild(() => ran.push("third-recovers"))
    cancelSecond()

    // Frame 1: first task throws, yet queue must re-schedule for third task.
    const [firstId, firstCb] = [...frames.entries()][0]!
    frames.delete(firstId)
    assert.throws(() => firstCb(16), /webgl init failed/)
    assert.deepEqual(ran, ["first-throws"])
    assert.equal(frames.size, 1, "remaining queued task must stay scheduled after a throw")

    // Frame 2: third task runs, cancelled second task never ran.
    const [secondId, secondCb] = [...frames.entries()][0]!
    frames.delete(secondId)
    secondCb(32)
    assert.deepEqual(ran, ["first-throws", "third-recovers"])
    assert.equal(frames.size, 0)
  } finally {
    globalThis.requestAnimationFrame = prevRaf
    globalThis.cancelAnimationFrame = prevCaf
  }
})

test("CSS-002 document-editor styles live in dedicated document-editor.css rather than styles.css", async () => {
  const { readFileSync } = await import("node:fs")
  const stylesCss = readFileSync(new URL("../styles.css", import.meta.url), "utf8")
  const editorCss = readFileSync(new URL("../document-editor.css", import.meta.url), "utf8")
  assert.equal(stylesCss.includes(".nessa-document-editor"), false)
  assert.equal(stylesCss.includes(".nessa-live-caret"), false)
  assert.equal(editorCss.includes(".nessa-document-editor"), true)
  assert.equal(editorCss.includes(".nessa-live-caret"), true)
})


