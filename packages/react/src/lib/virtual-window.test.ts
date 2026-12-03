import assert from "node:assert/strict"
import { test } from "node:test"

import {
  anchorAt,
  layoutWindow,
  rowsBetween,
  settleWindow,
  spaceFor,
  topFor,
  type WindowAnchor,
  type WindowLayout,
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
  const anchor = anchorAt(before, 130, false)!
  assert.deepEqual(anchor, { key: "c", edge: "top", offset: -30 })
  const after = layoutWindow(["a", "b", "c"], new Map([["a", 70]]), 100, 0)
  assert.equal(topFor(after, anchor), 200)
})

test("the first row is held by its bottom while it grows at its top", () => {
  const before = layoutWindow(["b"], new Map([["b", 300]]), 100, 0)
  const anchor = anchorAt(before, 120, true)!
  assert.equal(anchor.edge, "bottom")
  const after = layoutWindow(["a", "b"], new Map([["a", 50], ["b", 380]]), 100, 0)
  assert.equal(topFor(after, anchor), 250)
})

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
  growsUp: boolean
  paged: boolean
  clamped: boolean
  seen: { key: string; at: number; ink: boolean } | null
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
      threshold: 24,
      holdEnd: false,
      endTop: () => endTop(world),
      firstGrowsUp: world.growsUp,
      height: H,
      reach: REACH,
      drawn: world.drawn,
    })
    world.top = Math.min(Math.max(0, result.top), endTop(world))
    // The scroller cannot go above its top or past its end: a place that
    // would need to is held as near as it can be.
    if (world.top !== result.top) world.clamped = true
    world.settledTop = world.top
    world.anchor = result.anchor
    world.pinned = result.following
    if (result.draw === null) return
    world.drawn = result.draw
  }
  assert.fail("the pass did not settle")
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
  if (world.pinned) assert.ok(Math.abs(world.top - endTop(world)) < 0.5, `${step}: end followed`)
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
      growsUp: false,
      paged: false,
      clamped: false,
      seen: null,
    }
    world.layout = layoutWindow(keysOf(world), world.measured, 100, GAP)
    world.drawn = { start: 0, end: keysOf(world).length }
    settle(world)
    check(world, "open")
    for (let step = 0; step < 60; step += 1) {
      const pick = random()
      let name: string
      if (pick < 0.35) {
        name = "scroll"
        world.top = Math.floor(random() * (endTop(world) + 1))
      } else if (pick < 0.5 && world.first > 0 && !world.growsUp) {
        name = "read"
        world.growsUp = true
        world.anchor = anchorAt(world.layout, world.top, true)
        continue
      } else if (pick < 0.6 && world.growsUp && world.paged) {
        // The read is over: the host stops holding the first row by its bottom.
        world.growsUp = false
        world.paged = false
        world.anchor = anchorAt(world.layout, world.top, false)
        continue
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
      if (name === "scroll") {
        // What the reader sees once the scroll has drawn: every row on
        // screen is drawn, so its content is what is held from here.
        const { starts, heights } = screen(world)
        const keys = keysOf(world)
        const key = keys.find((row) => starts.get(row)! + heights.get(row)! > world.top) ?? keys.at(-1)!
        world.seen = { key, at: world.top - starts.get(key)! - world.ink.get(key)!, ink: true }
      }
      check(world, `${name} at step ${step}`)
    }
  })
}
