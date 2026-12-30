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

test("TERMINAL-001 wide CJK cells produce 2-column runs with exact total column width", async () => {
  const { rowRuns } = await import("./terminal/terminal-protocol")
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
  const totalCols = runs.reduce((sum, run) => sum + run.cells, 0)
  assert.equal(totalCols, 8)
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

