import assert from "node:assert/strict"
import test from "node:test"

import {
  emptyFileLoads,
  fileSignature,
  requestFileLoad,
  retainFileLoads,
  settleFileLoad,
  type FileLoads,
  type FileSource,
} from "./file-loads"
import { activateFileTab, closeFileTab, openFileTab, pruneFileTabs, type FileTabs } from "./file-tabs"

const ids = ["a", "b", "c"]
const subsets = [[], ["a"], ["b"], ["a", "c"], ["a", "b", "c"]].map((each) => new Set(each))

type TabStep =
  | { type: "open" | "activate" | "close"; id: string }
  | { type: "prune"; keep: ReadonlySet<string> }

const tabSteps: TabStep[] = [
  ...ids.flatMap((id) => (["open", "activate", "close"] as const).map((type) => ({ type, id }))),
  ...subsets.map((keep) => ({ type: "prune" as const, keep })),
]

interface TabRules {
  open: typeof openFileTab
  activate: typeof activateFileTab
  close: typeof closeFileTab
  prune: typeof pruneFileTabs
}

const rules: TabRules = { open: openFileTab, activate: activateFileTab, close: closeFileTab, prune: pruneFileTabs }

function applyTab(tabs: FileTabs, step: TabStep, use: TabRules): FileTabs {
  if (step.type === "prune") return use.prune(tabs, step.keep)
  return use[step.type](tabs, step.id)
}

function tabProblem(before: FileTabs, step: TabStep, after: FileTabs): string | null {
  if (new Set(after.open).size !== after.open.length) return "a tab opened twice"
  if ((after.active === null) !== (after.open.length === 0)) return "active and open disagree about being empty"
  if (after.active !== null && !after.open.includes(after.active)) return `active ${after.active} is not open`
  if (step.type === "open" && after.active !== step.id) return "an opened file is not the active one"
  if (step.type === "close") {
    if (after.open.includes(step.id)) return "a closed tab stayed open"
    const at = before.open.indexOf(step.id)
    if (at >= 0 && before.active !== step.id && after.active !== before.active) return "closing another tab moved the active one"
    if (at >= 0 && before.active === step.id && after.open.length > 0 && after.active !== after.open[Math.min(at, after.open.length - 1)]) {
      return "closing the active tab did not move to its neighbour"
    }
  }
  if (step.type === "prune" && after.open.some((id) => !step.keep.has(id))) return "a removed file kept its tab"
  return null
}

function exploreTabs(use: TabRules, depth: number) {
  const seen = new Set<string>()
  let frontier: FileTabs[] = [{ open: [], active: null }]
  for (let d = 0; d < depth; d += 1) {
    const next: FileTabs[] = []
    for (const tabs of frontier)
      for (const step of tabSteps) {
        const after = applyTab(tabs, step, use)
        const problem = tabProblem(tabs, step, after)
        if (problem) return { problem, states: seen.size }
        const key = JSON.stringify(after)
        if (!seen.has(key)) {
          seen.add(key)
          next.push(after)
        }
      }
    frontier = next
  }
  return { problem: null, states: seen.size }
}

test("tabs: every reachable state keeps one active tab among the open ones, and close moves to the neighbour", () => {
  const { problem, states } = exploreTabs(rules, 7)
  assert.equal(problem, null)
  assert.equal(states, 1 + 3 * 1 + 6 * 2 + 6 * 3)
})

test("tabs negative control: a close that keeps the active id leaves active pointing at a closed tab", () => {
  const broken: TabRules = {
    ...rules,
    close: (tabs, id) => ({ ...tabs, open: tabs.open.filter((each) => each !== id) }),
  }
  assert.match(exploreTabs(broken, 4).problem ?? "", /not open|empty/)
})

interface World {
  loads: FileLoads
  versions: Record<string, number>
  pending: { id: string; request: number }[]
  latest: Record<string, number | undefined>
}

type LoadStep =
  | { type: "request" | "retry" | "edit" | "fail" | "succeed" | "late"; id: string }
  | { type: "retain"; keep: ReadonlySet<string> }

const loadSteps: LoadStep[] = [
  ...ids.flatMap((id) =>
    (["request", "retry", "edit", "fail", "succeed", "late"] as const).map((type) => ({ type, id })),
  ),
  ...subsets.map((keep) => ({ type: "retain" as const, keep })),
]

const source = (world: World, id: string): FileSource => ({
  id,
  path: `${id}.md`,
  mimeType: "text/markdown",
  size: 12,
  version: String(world.versions[id]!),
})

type Settle = typeof settleFileLoad

function applyLoad(world: World, step: LoadStep, settle: Settle): World {
  switch (step.type) {
    case "request":
    case "retry": {
      const { loads, request } = requestFileLoad(world.loads, source(world, step.id), step.type === "retry")
      if (request === null) return world
      return {
        ...world,
        loads,
        pending: [...world.pending, { id: step.id, request }],
        latest: { ...world.latest, [step.id]: request },
      }
    }
    case "edit": {
      const versions = { ...world.versions, [step.id]: (world.versions[step.id]! + 1) % 3 }
      const next = { ...world, versions }
      const loads = retainFileLoads(world.loads, ids.map((id) => source(next, id)))
      return { ...next, loads, latest: loads.byId.has(step.id) ? world.latest : { ...world.latest, [step.id]: undefined } }
    }
    case "retain": {
      const loads = retainFileLoads(world.loads, ids.filter((id) => step.keep.has(id)).map((id) => source(world, id)))
      const latest = Object.fromEntries(ids.map((id) => [id, loads.byId.has(id) ? world.latest[id] : undefined]))
      return { ...world, loads, latest }
    }
    case "fail":
    case "succeed":
    case "late": {
      const mine = world.pending.filter((each) => each.id === step.id)
      const answer = step.type === "late" ? mine[0] : mine.at(-1)
      if (!answer) return world
      const outcome =
        step.type === "fail"
          ? { ok: false as const, message: "gone" }
          : { ok: true as const, file: new File([String(answer.request)], `${answer.request}`) }
      return {
        ...world,
        loads: settle(world.loads, step.id, answer.request, outcome),
        pending: world.pending.filter((each) => each !== answer),
      }
    }
  }
}

function loadProblem(world: World): string | null {
  for (const [id, load] of world.loads.byId) {
    if (load.request !== world.latest[id]) return `${id} shows request ${load.request}, not its latest ${world.latest[id]}`
    if (load.state === "ready" && load.file.name !== String(load.request)) return `${id} shows another request's bytes`
    if (load.signature !== fileSignature(source(world, id))) return `${id} shows bytes for an older version of the file`
  }
  return null
}

function exploreLoads(settle: Settle, depth: number) {
  const seen = new Set<string>()
  let frontier: World[] = [{ loads: emptyFileLoads, versions: { a: 0, b: 0, c: 0 }, pending: [], latest: {} }]
  for (let d = 0; d < depth; d += 1) {
    const next: World[] = []
    for (const world of frontier)
      for (const step of loadSteps) {
        const after = applyLoad(world, step, settle)
        const problem = loadProblem(after)
        if (problem) return { problem: `${problem} after ${JSON.stringify(step)}`, states: seen.size }
        const key = JSON.stringify({
          byId: [...after.loads.byId].map(([id, load]) => [id, load.state, load.request - (after.latest[id] ?? 0), load.signature]),
          versions: after.versions,
          pending: after.pending.map((each) => [each.id, each.request === after.latest[each.id]]),
        })
        if (!seen.has(key)) {
          seen.add(key)
          next.push(after)
        }
      }
    frontier = next
  }
  return { problem: null, states: seen.size }
}

test("loads: an answer shows only if it answers the latest request for that file as it is now", () => {
  const { problem, states } = exploreLoads(settleFileLoad, 6)
  assert.equal(problem, null)
  assert.ok(states > 500, `${states} states`)
})

test("loads negative control: applying answers in arrival order shows an older request's bytes", () => {
  const arrivalOrder: Settle = (loads, id, request, outcome) => {
    const current = loads.byId.get(id)
    if (!current) return loads
    const byId = new Map(loads.byId)
    byId.set(id, outcome.ok
      ? { state: "ready", request, signature: current.signature, file: outcome.file }
      : { state: "error", request, signature: current.signature, message: outcome.message })
    return { ...loads, byId }
  }
  assert.match(exploreLoads(arrivalOrder, 5).problem ?? "", /not its latest/)
})

test("loads negative control: keeping answers across a file change shows bytes for its older version", () => {
  const keepAcrossChange = (world: World, step: LoadStep): World =>
    step.type === "edit" ? { ...world, versions: { ...world.versions, [step.id]: (world.versions[step.id]! + 1) % 3 } } : applyLoad(world, step, settleFileLoad)
  let frontier: World[] = [{ loads: emptyFileLoads, versions: { a: 0, b: 0, c: 0 }, pending: [], latest: {} }]
  let found: string | null = null
  for (let d = 0; d < 3 && !found; d += 1) {
    const next: World[] = []
    for (const world of frontier)
      for (const step of loadSteps) {
        const after = keepAcrossChange(world, step)
        found ??= loadProblem(after)
        next.push(after)
      }
    frontier = next.slice(0, 4000)
  }
  assert.match(found ?? "", /older version/)
})
