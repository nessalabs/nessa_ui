import assert from "node:assert/strict"
import { test } from "node:test"
import { liveStart, liveStep, mayWrite, type LiveEvent, type LiveState, type LiveStep } from "./live-state"

type Step = (state: LiveState, event: LiveEvent) => LiveStep

interface World {
  readonly live: LiveState
  readonly room: readonly string[]
  readonly shown: readonly string[]
  readonly told: readonly string[]
  readonly typed: readonly string[]
  readonly sent: readonly string[]
  readonly writer: number
  readonly joins: number
  readonly remote: number
  readonly local: number
  readonly framed: boolean
  readonly over: boolean
  readonly access: number
  readonly closed: number
  readonly unread: number
  readonly broken: string
}

const bytes = (names: readonly string[]) => new TextEncoder().encode(names.join(","))
const names = (update: Uint8Array) => new TextDecoder().decode(update).split(",").filter(Boolean)
const union = (left: readonly string[], right: readonly string[]) => [...new Set([...left, ...right])].sort()

const start: World = {
  live: liveStart, room: ["start"], shown: [], told: [], typed: [], sent: [], writer: 0,
  joins: 0, remote: 0, local: 0, framed: false, over: false, access: 0, closed: 0, unread: 0, broken: "",
}

function run(step: Step, world: World, event: LiveEvent): World {
  const composing = world.live.composing
  const [live, effects] = step(world.live, event)
  let next: World = { ...world, live }
  for (const effect of effects) {
    if (world.over) next = { ...next, broken: "NothingAfterTheEnd" }
    if (effect.do === "begin") next = { ...next, shown: names(effect.update), writer: effect.writer }
    else if (effect.do === "write-as") next = { ...next, writer: effect.writer }
    else if (effect.do === "show") {
      if (composing) next = { ...next, broken: "NothingShownWhileComposing" }
      next = { ...next, shown: union(next.shown, effect.updates.flatMap(names)), framed: false }
    }
    else if (effect.do === "send") next = { ...next, sent: [...next.sent, ...names(effect.update)] }
    else if (effect.do === "schedule") next = { ...next, framed: true }
    else next = { ...next, shown: [] }
  }
  return next
}

function moves(step: Step, world: World): readonly [string, World][] {
  const list: [string, World][] = []
  const add = (name: string, next: World) => list.push([name, next])
  const { live } = world
  if (world.joins < 3) for (const startOver of [false, true]) for (const canWrite of [false, true]) {
    if (!world.joins && startOver) continue
    const room = startOver ? [`again${world.joins}`] : union(world.room, world.sent)
    const joined = { writer: world.joins + 1, canWrite, update: bytes(room), startOver }
    const fresh = startOver ? { room, sent: [], typed: [], told: room } : { room, told: union(world.told, room) }
    add(`joined${startOver ? " over" : ""}${canWrite ? "" : " reading"}`, run(step, { ...world, ...fresh, joins: world.joins + 1 }, { type: "joined", joined }))
  }
  if (world.joins && world.remote < 2) {
    const change = `r${world.remote}`
    const next = { ...world, room: union(world.room, [change]), told: union(world.told, [change]), remote: world.remote + 1 }
    add("changed", run(step, next, { type: "changed", update: bytes([change]) }))
  }
  if (mayWrite(live) && world.local < 2) {
    const change = `l${world.local}`
    const next = { ...world, shown: union(world.shown, [change]), typed: [...world.typed, change], local: world.local + 1 }
    add("typed", run(step, next, { type: "typed", update: bytes([change]) }))
  }
  if (world.access < 2 && world.joins) add("access", run(step, { ...world, access: world.access + 1 }, { type: "access", canWrite: !live.canWrite }))
  if (world.closed < 2) add("read only", run(step, { ...world, closed: world.closed + 1 }, { type: "read-only", readOnly: !live.readOnly }))
  if (live.phase === "open" && !world.unread) add("unreadable", run(step, { ...world, unread: 1 }, { type: "unreadable" }))
  add("composing", run(step, world, { type: "composing", composing: !live.composing }))
  if (world.framed) add("frame", run(step, { ...world, framed: false }, { type: "frame" }))
  if (!world.over) {
    add("no access", { ...run(step, world, { type: "ended", reason: "no_access" }), over: true })
    add("left", { ...run(step, world, { type: "left" }), over: true })
  }
  return list
}

function broken(world: World): string {
  if (world.broken) return world.broken
  const { live, shown, room, typed, sent, told } = world
  if (live.ended === "no_access" && shown.length) return "HiddenOnceAccessEnds"
  if (live.composing && !mayWrite(live)) return "ComposingOnlyWhileWriting"
  if (live.phase !== "open") return ""
  const known = union(room, typed)
  if (shown.some(name => !known.includes(name))) return "NothingOldAfterStartingOver"
  if (typed.join() !== sent.join()) return "EachTypedChangeHandedOverOnce"
  if (world.writer !== world.joins) return "WritesUnderTheNewestNumber"
  if (!live.waiting.length && told.some(name => !shown.includes(name))) return "NothingToldIsLost"
  if (live.waiting.length && !live.composing && !world.framed) return "WhatWaitsIsScheduled"
  return ""
}

function explore(step: Step) {
  const seen = new Set<string>()
  const reached = new Set<string>()
  let front: World[] = [start]
  while (front.length) {
    const next: World[] = []
    for (const world of front) for (const [name, after] of moves(step, world)) {
      reached.add(name)
      const rule = broken(after)
      if (rule) return { rule, states: seen.size, reached }
      const key = JSON.stringify(after, (_, value) => value instanceof Uint8Array ? names(value) : value)
      if (seen.has(key)) continue
      seen.add(key)
      next.push(after)
    }
    front = next
  }
  return { rule: "", states: seen.size, reached }
}

test("LIVE-EDIT-001 every reachable live document keeps its rules", () => {
  const { rule, states, reached } = explore(liveStep)
  assert.equal(rule, "")
  assert.ok(states > 5_000, `only ${states} states`)
  assert.equal(reached.size, 13)
})

const controls: Record<string, [string, Step]> = {
  "shows text while composing": ["NothingShownWhileComposing", (state, event) =>
    liveStep(event.type === "frame" ? { ...state, composing: false } : state, event)],
  "keeps what waited when starting over": ["NothingOldAfterStartingOver", (state, event) => {
    const [next, effects] = liveStep(state, event)
    const begins = effects.some(effect => effect.do === "begin")
    return begins && state.waiting.length ? [{ ...next, waiting: state.waiting }, [...effects, { do: "schedule" }]] : [next, effects]
  }],
  "forgets the frame after composing": ["WhatWaitsIsScheduled", (state, event) =>
    event.type === "composing" ? [liveStep(state, event)[0], []] : liveStep(state, event)],
  "keeps the old writer": ["WritesUnderTheNewestNumber", (state, event) => {
    const [next, effects] = liveStep(state, event)
    return [next, effects.filter(effect => effect.do !== "write-as")]
  }],
  "drops an update on joining again": ["NothingToldIsLost", (state, event) => {
    const [next, effects] = liveStep(state, event)
    return event.type === "joined" ? [{ ...next, waiting: [] }, effects] : [next, effects]
  }],
  "hands a change over twice": ["EachTypedChangeHandedOverOnce", (state, event) => {
    const [next, effects] = liveStep(state, event)
    return [next, event.type === "typed" ? [...effects, ...effects] : effects]
  }],
  "leaves the text after access ends": ["HiddenOnceAccessEnds", (state, event) => {
    const [next, effects] = liveStep(state, event)
    return [next, effects.filter(effect => effect.do !== "clear")]
  }],
  "goes on composing without access": ["ComposingOnlyWhileWriting", (state, event) => {
    const [next, effects] = liveStep(state, event)
    return [event.type === "access" ? { ...next, composing: state.composing } : next, effects]
  }],
  "forgets the frame when access ends mid-word": ["WhatWaitsIsScheduled", (state, event) => {
    const [next, effects] = liveStep(state, event)
    return [next, event.type === "access" ? [] : effects]
  }],
  "listens after the end": ["NothingAfterTheEnd", (state, event) =>
    liveStep(state.phase === "ended" ? { ...state, phase: "open" } : state, event)],
}

for (const [name, [rule, step]] of Object.entries(controls))
  test(`LIVE-EDIT-001 a document that ${name} breaks ${rule}`, () => assert.equal(explore(step).rule, rule))
