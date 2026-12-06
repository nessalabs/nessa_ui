import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import {
  anchorAt,
  growWindow,
  layoutWindow,
  rowsBetween,
  settleWindow,
  spaceFor,
  topFor,
  type WindowAnchor,
  type WindowLayout,
  type WindowRange,
} from "./virtual-window"

test("rows start after the heights and gaps above them", () => {
  const layout = layoutWindow(["a", "b", "c"], new Map([["b", 50]]), 20, 4)
  assert.deepEqual([...layout.starts], [0, 24, 78, 102])
  assert.equal(layout.total, 98)
  assert.deepEqual(rowsBetween(layout, 30, 80), { start: 1, end: 3 })
  assert.equal(spaceFor(layout, 0, 2), 74)
})

test("a row added above leaves the anchored row where it was on screen", () => {
  const before = layoutWindow(["b", "c"], new Map(), 100, 0)
  const anchor = anchorAt(before, 130, null)!
  assert.deepEqual(anchor, { key: "c", edge: "top", offset: -30 })
  const after = layoutWindow(["a", "b", "c"], new Map([["a", 70]]), 100, 0)
  assert.equal(topFor(after, anchor), 200)
})

test("a row is held by its bottom while it grows at its top", () => {
  const before = layoutWindow(["b"], new Map([["b", 300]]), 100, 0)
  const anchor = anchorAt(before, 120, "b")!
  assert.equal(anchor.edge, "bottom")
  const after = layoutWindow(["a", "b"], new Map([["a", 50], ["b", 380]]), 100, 0)
  assert.equal(topFor(after, anchor), 250)
})

test("a stand-in that leaves is replaced by the first row of its group, where it started", () => {
  const before = layoutWindow(["s0", "s1", "s2"], new Map(), 100, 0, ["0", "1", "2"])
  const anchor = anchorAt(before, 70, null)!
  assert.deepEqual(anchor, { key: "s1", edge: "top", offset: 30, group: "1" })
  const after = layoutWindow(
    ["u0", "a0", "u1", "a1", "s2"],
    new Map([["u0", 40], ["a0", 500], ["u1", 40], ["a1", 700]]),
    100,
    0,
    ["0", "0", "1", "1", "2"],
  )
  assert.equal(topFor(after, anchor), 510)
  assert.equal(topFor(layoutWindow(["x"], new Map(), 100, 0, ["9"]), anchor), null)
})

test("the reader's place is the first row starting on screen, not one half above it", () => {
  const layout = layoutWindow(["a", "b", "c"], new Map([["a", 300], ["b", 200]]), 100, 0)
  assert.deepEqual(anchorAt(layout, 120, null), { key: "b", edge: "top", offset: 180 })
  assert.deepEqual(anchorAt(layout, 300, null), { key: "b", edge: "top", offset: 0 })
  assert.deepEqual(anchorAt(layout, 120, "a"), { key: "a", edge: "bottom", offset: 180 })
  assert.deepEqual(anchorAt(layout, 550, null), { key: "c", edge: "top", offset: -50 })
})

test("a row held by its bottom that leaves hands its bottom to the first row of its group", () => {
  const before = layoutWindow(["s0", "r1"], new Map([["r1", 300]]), 100, 0, ["0", "1"])
  const anchor = anchorAt(before, 150, "r1")!
  assert.deepEqual(anchor, { key: "r1", edge: "bottom", offset: 250, group: "1" })
  const after = layoutWindow(["s0", "u1"], new Map([["u1", 360]]), 100, 0, ["0", "1"])
  assert.equal(topFor(after, anchor), 210)
})

for (let seed = 1; seed <= 200; seed += 1) {
  test(`reads replacing stand-ins in any order hold the reader's place (seed ${seed})`, () => {
    const random = mulberry32(seed)
    const turns = 12 + Math.floor(random() * 30)
    const read = new Set<number>()
    const sizes = new Map<string, number>()
    for (let turn = 0; turn < turns; turn += 1) {
      sizes.set(`u${turn}`, 20 + Math.floor(random() * 80))
      sizes.set(`a${turn}`, 40 + Math.floor(random() * 900))
    }
    const lay = () => {
      const keys: string[] = []
      const groups: string[] = []
      for (let turn = 0; turn < turns; turn += 1)
        for (const key of read.has(turn) ? [`u${turn}`, `a${turn}`] : [`s${turn}`]) {
          keys.push(key)
          groups.push(String(turn))
        }
      return layoutWindow(keys, sizes, 300, 8, groups)
    }
    let layout = lay()
    let top = Math.floor(random() * layout.total)
    for (let step = 0; step < 20 && read.size < turns; step += 1) {
      const anchor = anchorAt(layout, top, null)!
      const at = layout.starts[layout.index.get(anchor.key)!]!
      const from = Math.floor(random() * turns)
      const count = 1 + Math.floor(random() * 10)
      for (let turn = from; turn > from - count && turn >= 0; turn -= 1) read.add(turn)
      layout = lay()
      const next = topFor(layout, anchor)!
      const index = layout.index.get(anchor.key) ?? layout.groupStart.get(anchor.group!)!
      assert.equal(layout.starts[index]! - next, at - top, `step ${step}: place held`)
      top = Math.max(0, Math.min(next, layout.total))
      if (random() < 0.3) top = Math.floor(random() * layout.total)
    }
  })
}

/**
 * The model's rules (`TranscriptWindow.tla`) replayed against the real pass in
 * random order: a page, a measure, a row growing, the reader scrolling, the
 * read starting and ending. A screen is the content between its top and
 * bottom; rows not drawn take the space the layout gives them.
 */
function mulberry32(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface World {
  all: string[]
  first: number
  size: Map<string, number>
  ink: Map<string, number>
  measured: Map<string, number>
  layout: WindowLayout
  drawn: { start: number; end: number } | null
  top: number
  settledTop: number | null
  anchor: WindowAnchor | null
  pinned: boolean
  byReader: boolean
  /** The host holds the end still (a disclosure opening): follow it later. */
  held: boolean
  growsUp: string | null
  paged: boolean
  clamped: boolean
  seen: { key: string; at: number; ink: boolean } | null
  goal: WindowRange | null
}

const H = 300
const GAP = 8
const REACH = 200

const keysOf = (world: World) => world.all.slice(world.first)

/** Where each row really is: drawn rows at their own height, others at the layout's. */
function screen(world: World) {
  const keys = keysOf(world)
  const starts = new Map<string, number>()
  const heights = new Map<string, number>()
  let at = 0
  keys.forEach((key, index) => {
    starts.set(key, at)
    const drawn = world.drawn !== null && index >= world.drawn.start && index < world.drawn.end
    const height = drawn ? world.size.get(key)! : world.layout.sizes[index]!
    heights.set(key, height)
    at += height + GAP
  })
  return { starts, heights, total: Math.max(0, at - GAP) }
}

const endTop = (world: World) => Math.max(0, screen(world).total - H)

/** The component's pass, run until it draws nothing new. */
function settle(world: World) {
  for (let round = 0; round < 12; round += 1) {
    const before = world.layout
    const keys = keysOf(world)
    let changed = false
    if (world.drawn)
      for (let index = world.drawn.start; index < world.drawn.end; index += 1) {
        const key = keys[index]!
        if (world.measured.get(key) !== world.size.get(key)) {
          world.measured.set(key, world.size.get(key)!)
          changed = true
        }
      }
    if (changed) world.layout = layoutWindow(keys, world.measured, 100, GAP)
    const result = settleWindow({
      layout: world.layout,
      before,
      anchor: world.anchor,
      top: world.top,
      settledTop: world.settledTop,
      following: world.pinned,
      byReader: world.byReader,
      threshold: 24,
      holdEnd: world.held,
      endTop: () => endTop(world),
      growsUp: world.growsUp,
      height: H,
      reach: REACH,
      drawn: world.drawn,
    })
    world.top = Math.min(Math.max(0, result.top), endTop(world))
    // The scroller cannot go above its top or past its end: a place that
    // would need to is held as near as it can be.
    if (world.top !== result.top) world.clamped = true
    world.settledTop = world.top
    world.byReader = false
    world.anchor = result.anchor
    world.pinned = result.following
    world.goal = result.goal
    if (result.draw === null) return
    world.drawn = result.draw
  }
  assert.fail("the pass did not settle")
}

/**
 * What the reader sees once the screen has drawn: every row on screen is
 * drawn, so its content is what is held from here.
 */
function seeTop(world: World) {
  const { starts, heights } = screen(world)
  const keys = keysOf(world)
  const crossing = keys.findIndex((row) => starts.get(row)! + heights.get(row)! > world.top)
  const at = crossing < 0 ? keys.length - 1 : crossing
  const next =
    keys[at] !== world.growsUp && starts.get(keys[at]!)! < world.top && at + 1 < keys.length
  const key = keys[next ? at + 1 : at]!
  world.seen = { key, at: world.top - starts.get(key)! - world.ink.get(key)!, ink: true }
}

function check(world: World, step: string) {
  const { starts, heights } = screen(world)
  const keys = keysOf(world)
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index]!
    const top = starts.get(key)!
    const visible = top < world.top + H && top + heights.get(key)! > world.top
    if (visible)
      assert.ok(
        world.drawn && index >= world.drawn.start && index < world.drawn.end,
        `${step}: row ${key} is on screen but not drawn`,
      )
  }
  if (world.drawn)
    for (let index = world.drawn.start; index < world.drawn.end; index += 1)
      assert.equal(world.layout.sizes[index], world.size.get(keys[index]!), `${step}: drawn row measured`)
  if (world.clamped) return
  if (world.pinned && step.startsWith("scroll")) return
  if (world.pinned && !world.held) assert.ok(Math.abs(world.top - endTop(world)) < 0.5, `${step}: end followed`)
  else if (world.seen) {
    const at = starts.get(world.seen.key)! + (world.seen.ink ? world.ink.get(world.seen.key)! : 0) + world.seen.at
    assert.ok(Math.abs(at - world.top) < 0.5, `${step}: place held (${at} vs ${world.top})`)
  }
}

for (let seed = 1; seed <= 300; seed += 1) {
  test(`random order of pages, measures, growth and scrolling holds the model's rules (seed ${seed})`, () => {
    const random = mulberry32(seed)
    const count = 40
    const all = Array.from({ length: count }, (_, index) => `m${index}`)
    const size = new Map(all.map((key) => [key, 40 + Math.floor(random() * 400)]))
    const world: World = {
      all,
      first: count - 4,
      size,
      ink: new Map(all.map((key) => [key, 0])),
      measured: new Map(),
      layout: layoutWindow([], new Map(), 100, GAP),
      drawn: null,
      top: 0,
      settledTop: null,
      anchor: null,
      pinned: true,
      byReader: false,
      held: false,
      growsUp: null,
      paged: false,
      clamped: false,
      seen: null,
      goal: null,
    }
    world.layout = layoutWindow(keysOf(world), world.measured, 100, GAP)
    world.drawn = { start: 0, end: keysOf(world).length }
    settle(world)
    check(world, "open")
    for (let step = 0; step < 60; step += 1) {
      const pick = random()
      let name: string
      if (pick < 0.05 && world.pinned && !world.held) {
        // A disclosure opens at the end: the host holds the end, and the
        // reader's place is held instead while rows change size.
        name = "hold"
        world.held = true
      } else if (pick < 0.1 && world.held) {
        // The motion is over: where the reader is decides whether they follow.
        name = "release"
        world.held = false
        world.pinned = endTop(world) - world.top < 24
        world.settledTop = world.top
      } else if (pick < 0.35) {
        name = "scroll"
        world.top = Math.floor(random() * (endTop(world) + 1))
        world.byReader = true
      } else if (pick < 0.4 && world.pinned && !world.held && !world.growsUp && world.top > 0) {
        name = "clamp"
        const keys = keysOf(world)
        const key = keys[keys.length - 1]!
        const shrink = Math.min(world.size.get(key)! - 10, 1 + Math.floor(random() * 60))
        world.size.set(key, world.size.get(key)! - shrink)
        world.top = Math.min(world.top, endTop(world))
        if (random() < 0.5) world.size.set(key, world.size.get(key)! + shrink + Math.floor(random() * 300))
        const followed = world.pinned
        world.clamped = false
        settle(world)
        assert.equal(world.pinned, followed, `clamp at step ${step}: still following`)
        check(world, `${name} at step ${step}`)
        continue
      } else if (pick < 0.5 && world.first > 0 && !world.growsUp) {
        name = "read"
        world.growsUp = world.all[world.first]!
        world.anchor = anchorAt(world.layout, world.top, world.growsUp)
        continue
      } else if (pick < 0.6 && world.growsUp && world.paged) {
        // The read is over: the host stops holding the first row by its bottom.
        world.growsUp = null
        world.paged = false
        world.anchor = anchorAt(world.layout, world.top, null)
        continue
      } else if (pick < 0.62 && world.drawn && world.goal) {
        // Time between frames: the next rows ahead are drawn, then measured.
        name = "ahead"
        const step = growWindow(world.layout, world.drawn, world.goal, H / 4)
        if (step === null) continue
        assert.ok(step.start <= world.drawn.start && step.end >= world.drawn.end, "a step keeps what is drawn")
        world.drawn = step
      } else if (pick < 0.7 && world.growsUp && !world.paged) {
        name = "page"
        world.paged = true
        const head = world.all[world.first]!
        const grown = Math.floor(random() * 3) * 60
        world.size.set(head, world.size.get(head)! + grown)
        world.ink.set(head, world.ink.get(head)! + grown)
        const added = 1 + Math.floor(random() * Math.min(3, world.first))
        const shift = added
        world.first -= added
        world.layout = layoutWindow(keysOf(world), world.measured, 100, GAP)
        if (world.drawn) world.drawn = { start: world.drawn.start + shift, end: world.drawn.end + shift }
      } else {
        name = "grow"
        if (world.growsUp) continue
        const keys = keysOf(world)
        const index = world.drawn ? world.drawn.end - 1 : keys.length - 1
        const key = keys[index]!
        world.size.set(key, world.size.get(key)! + 30 + Math.floor(random() * 200))
      }
      world.clamped = false
      settle(world)
      if (name === "scroll" || name === "hold") seeTop(world)
      check(world, `${name} at step ${step}`)
    }
  })
}

/**
 * Every small list, screen position and drawn run: the pass draws what the
 * screen shows and nothing else new, and drawing ahead from there reaches the
 * goal one side at a time without ever dropping a row, after which the pass
 * asks for nothing more.
 */
test("the pass draws only the screen, and drawing ahead reaches the goal", () => {
  const reach = 6
  const height = 4
  let cases = 0
  for (let count = 1; count <= 6; count += 1)
    for (let shape = 0; shape < 2 ** count; shape += 1) {
      const keys = Array.from({ length: count }, (_, index) => `r${index}`)
      const measured = new Map(keys.map((key, index) => [key, shape & (1 << index) ? 5 : 1]))
      for (const gap of [0, 1]) {
        const layout = layoutWindow(keys, measured, 1, gap)
        const ranges: (WindowRange | null)[] = [null]
        for (let start = 0; start <= count; start += 1)
          for (let end = start; end <= count; end += 1) ranges.push({ start, end })
        for (let top = 0; top <= Math.max(0, layout.total - height); top += 1)
          for (const drawn of ranges) {
            cases += 1
            const pass = (from: WindowRange | null) =>
              settleWindow({
                layout,
                before: layout,
                anchor: null,
                top,
                settledTop: top,
                following: false,
                byReader: false,
                threshold: 0,
                holdEnd: false,
                endTop: () => Math.max(0, layout.total - height),
                growsUp: null,
                height,
                reach,
                drawn: from,
              })
            const result = pass(drawn)
            assert.equal(result.top, top)
            const now = result.draw ?? drawn!
            const visible = rowsBetween(layout, top, top + height)
            const wide = rowsBetween(layout, top - reach * 2, top + height + reach * 2)
            const where = `${count} rows, shape ${shape}, gap ${gap}, top ${top}, drawn ${JSON.stringify(drawn)}`
            assert.ok(now.end > now.start, `${where}: something drawn`)
            assert.ok(now.start <= visible.start && now.end >= visible.end, `${where}: screen drawn`)
            for (let index = now.start; index < now.end; index += 1) {
              const before = drawn !== null && index >= drawn.start && index < drawn.end
              const shown = index >= visible.start && index < visible.end
              assert.ok(before || shown, `${where}: row ${index} drawn ahead in the pass`)
              assert.ok(shown || (index >= wide.start && index < wide.end), `${where}: row ${index} kept too far out`)
            }
            let at = now
            const goal = result.goal!
            for (let steps = 0; ; steps += 1) {
              assert.ok(steps <= count, `${where}: drawing ahead ends`)
              const step = growWindow(layout, at, goal, height / 4)
              if (step === null) break
              assert.ok(step.start <= at.start && step.end >= at.end, `${where}: a step keeps what is drawn`)
              assert.ok(step.start < at.start || step.end > at.end, `${where}: a step draws something`)
              assert.ok(step.start === at.start || step.end === at.end, `${where}: a step grows one side`)
              assert.ok(step.start >= goal.start && step.end <= goal.end || step.start === at.start && step.end <= goal.end || step.end === at.end && step.start >= goal.start, `${where}: a step stays in the goal`)
              at = step
            }
            assert.ok(at.start <= goal.start && at.end >= goal.end, `${where}: the goal is drawn`)
            assert.equal(pass(at).draw, null, `${where}: nothing more to draw once ahead`)
          }
      }
    }
  assert.ok(cases > 10_000)
})

/**
 * The package entry is the only way npm consumers reach these helpers (there
 * is no subpath export), so everything this module exports is exported there
 * too, as it is in the registry item.
 */
test("the package entry exports everything this module does", () => {
  const own = readFileSync(new URL("./virtual-window.ts", import.meta.url), "utf8")
  const entry = readFileSync(new URL("../index.ts", import.meta.url), "utf8")
  const block = entry.match(/export \{([^}]*)\} from "\.\/lib\/virtual-window"/)
  assert.ok(block, "the package entry exports from virtual-window")
  const listed = new Set(block[1]!.split(",").map((name) => name.trim().replace(/^type /, "")).filter(Boolean))
  const names = [...own.matchAll(/^export (?:function|interface|type|const) (\w+)/gm)].map((match) => match[1]!)
  assert.ok(names.length > 0)
  for (const name of names) assert.ok(listed.has(name), `${name} is not exported from the package entry`)
})

test("the end stops being followed only by the reader's input, and is followed again where the content leaves the reader at it", () => {
  const keys = ["a", "b", "c"]
  const layout = layoutWindow(keys, new Map(keys.map((key) => [key, 100])), 100, 0)
  const end = 200
  const pass = (top: number, settledTop: number, following: boolean, byReader: boolean) =>
    settleWindow({
      layout,
      before: layout,
      anchor: null,
      top,
      settledTop,
      following,
      byReader,
      threshold: 24,
      holdEnd: false,
      endTop: () => end,
      growsUp: null,
      height: 100,
      reach: 100,
      drawn: { start: 0, end: 3 },
    })
  const lowered = pass(100, 200, true, false)
  assert.equal(lowered.following, true)
  assert.equal(lowered.top, end)
  const scrolled = pass(100, 200, true, true)
  assert.equal(scrolled.following, false)
  assert.equal(scrolled.top, 100)
  const stayed = pass(100, 100, false, false)
  assert.equal(stayed.following, false)
  const atEnd = pass(190, 190, false, false)
  assert.equal(atEnd.following, true)
  assert.equal(atEnd.top, end)
  const moved = pass(60, 100, false, false)
  assert.equal(moved.following, false)
  assert.equal(moved.top, 60)
})
