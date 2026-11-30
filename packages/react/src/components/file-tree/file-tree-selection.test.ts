import assert from "node:assert/strict"
import test from "node:test"

import { treeSelectionIntent, treeSelectionMatches } from "./file-tree-selection"

const files = new Set(["docs/a.md", "docs/b.md", "c.ts"])
const folders = ["docs"]
const everyPath = [...files, ...folders]

type Intent = typeof treeSelectionIntent

interface World {
  selected: string | null
  tree: readonly string[]
  accepts: boolean
  picks: string[]
}

type Step =
  | { type: "host"; path: string | null }
  | { type: "click"; path: string }
  | { type: "add"; path: string }
  | { type: "clear" }
  | { type: "selectAll" }
  | { type: "accepts"; value: boolean }

function settle(world: World, intent: Intent): World {
  const decision = intent(world.tree, world.selected, files)
  if (decision.type === "ignore") return world
  let next = world
  if (decision.type === "pick") {
    next = {
      ...next,
      picks: [...next.picks, decision.path],
      selected: next.accepts ? decision.path : next.selected,
    }
  }
  return { ...next, tree: next.selected === null ? [] : [next.selected] }
}

function step(world: World, s: Step, intent: Intent): World {
  switch (s.type) {
    case "host":
      return { ...world, selected: s.path, tree: s.path === null ? [] : [s.path] }
    case "click":
      return settle({ ...world, tree: [s.path] }, intent)
    case "add":
      return settle({ ...world, tree: [...world.tree.filter((p) => p !== s.path), s.path] }, intent)
    case "clear":
      return settle({ ...world, tree: [] }, intent)
    case "selectAll":
      return settle({ ...world, tree: [...folders, ...files] }, intent)
    case "accepts":
      return { ...world, accepts: s.value }
  }
}

const steps: Step[] = [
  { type: "host", path: null },
  ...[...files].map((path): Step => ({ type: "host", path })),
  ...everyPath.map((path): Step => ({ type: "click", path })),
  ...everyPath.map((path): Step => ({ type: "add", path })),
  { type: "clear" },
  { type: "selectAll" },
  { type: "accepts", value: false },
  { type: "accepts", value: true },
]

function explore(intent: Intent, depth: number, check: (before: World, s: Step, after: World) => string | null) {
  const start: World = { selected: null, tree: [], accepts: true, picks: [] }
  const seen = new Set<string>()
  let frontier = [start]
  let states = 0
  for (let d = 0; d < depth; d += 1) {
    const next: World[] = []
    for (const world of frontier) {
      for (const s of steps) {
        const after = step(world, s, intent)
        const problem = check(world, s, after)
        if (problem) return { problem, states }
        const key = JSON.stringify({ ...after, picks: after.picks.length > 0 ? after.picks.at(-1) : null })
        if (seen.has(key)) continue
        seen.add(key)
        states += 1
        next.push({ ...after, picks: after.picks.slice(-1) })
      }
    }
    frontier = next
  }
  return { problem: null, states }
}

function invariants(before: World, s: Step, after: World): string | null {
  if (!treeSelectionMatches(after.tree, after.selected)) {
    return `tree ${JSON.stringify(after.tree)} left apart from selected ${after.selected} after ${JSON.stringify(s)}`
  }
  const newPicks = after.picks.slice(before.picks.length)
  for (const pick of newPicks) {
    if (!files.has(pick)) return `picked a folder ${pick}`
    if (pick === before.selected) return `re-picked the selected ${pick}`
  }
  if (s.type === "click" && files.has(s.path) && s.path !== before.selected && newPicks.length !== 1) {
    return `a click on ${s.path} reported nothing`
  }
  if (s.type === "selectAll" && newPicks.length > 0) return `selecting everything picked ${newPicks[0]}`
  return null
}

test("the tree always settles on the host's selection, and only a new file is reported", () => {
  const { problem, states } = explore(treeSelectionIntent, 6, invariants)
  assert.equal(problem, null)
  assert.ok(states > 20)
})

test("negative control: ignoring a folder or an emptied selection leaves the tree apart from the host", () => {
  const ignoring: Intent = (tree, selected, known) => {
    const decision = treeSelectionIntent(tree, selected, known)
    return decision.type === "restore" ? { type: "ignore" } : decision
  }
  const { problem } = explore(ignoring, 4, invariants)
  assert.match(problem ?? "", /left apart/)
})

test("negative control: reporting every change re-picks the selected file", () => {
  const eager: Intent = (tree) => {
    const last = tree.at(-1)
    return last ? { type: "pick", path: last } : { type: "restore" }
  }
  const { problem } = explore(eager, 4, invariants)
  assert.match(problem ?? "", /picked a folder|re-picked/)
})

test("negative control: taking the last selected path as the click picks a file on select all", () => {
  const lastWins: Intent = (tree, selected, known) => {
    const last = tree.at(-1) ?? null
    if (last !== null && last !== selected && known.has(last)) return { type: "pick", path: last }
    return treeSelectionIntent(tree, selected, known)
  }
  const { problem } = explore(lastWins, 4, invariants)
  assert.match(problem ?? "", /selecting everything picked/)
})
