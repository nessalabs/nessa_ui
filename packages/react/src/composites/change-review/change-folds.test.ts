import assert from "node:assert/strict"
import test from "node:test"

import {
  anyFoldOpen,
  foldModes,
  foldReducer,
  foldStateFor,
  initialFoldState,
  isFoldOpen,
  type FoldEvent,
  type FoldState,
} from "./change-folds"

const files = ["a", "b", "c"] as const
const parts: readonly (readonly string[])[] = [["a", "b"], ["c"], files]

const alphabet: FoldEvent[] = [
  ...foldModes.flatMap((mode) =>
    files.flatMap((path) => [true, false].map((open) => ({ type: "setOpen", mode, path, open }) as FoldEvent)),
  ),
  ...foldModes.flatMap((mode) =>
    parts.flatMap((paths) => [true, false].map((open) => ({ type: "setAll", mode, paths, open }) as FoldEvent)),
  ),
  ...files.flatMap((path) => [true, false].map((reviewed) => ({ type: "reviewed", path, reviewed }) as FoldEvent)),
]

type Reducer = (state: FoldState, event: FoldEvent) => FoldState

function snapshot(state: FoldState) {
  return Object.fromEntries(foldModes.map((mode) => [mode, files.map((path) => isFoldOpen(state, mode, path))]))
}

function expected(before: FoldState, event: FoldEvent, mode: (typeof foldModes)[number], path: string): boolean {
  const was = isFoldOpen(before, mode, path)
  switch (event.type) {
    case "setOpen":
      return event.mode === mode && event.path === path ? event.open : was
    case "setAll":
      return event.mode === mode && event.paths.includes(path) ? event.open : was
    case "reviewed":
      return event.path === path ? !event.reviewed : was
  }
}

function check(reducer: Reducer, depth: number): string | null {
  let frontier: FoldState[] = [initialFoldState]
  const seen = new Set([JSON.stringify(snapshot(initialFoldState))])
  for (let step = 0; step < depth; step++) {
    const next: FoldState[] = []
    for (const state of frontier) {
      for (const event of alphabet) {
        const after = reducer(state, event)
        for (const mode of foldModes) {
          for (const path of files) {
            if (isFoldOpen(after, mode, path) !== expected(state, event, mode, path)) {
              return `${JSON.stringify(event)} left ${path} in ${mode} ${isFoldOpen(after, mode, path) ? "open" : "closed"}`
            }
          }
          const open = anyFoldOpen(after, mode, files)
          if (open !== files.some((path) => isFoldOpen(after, mode, path))) return "anyFoldOpen disagrees"
        }
        const key = JSON.stringify(snapshot(after))
        if (!seen.has(key)) {
          seen.add(key)
          next.push(after)
        }
      }
    }
    frontier = next
  }
  return seen.size === 2 ** (files.length * foldModes.length) ? null : `reached ${seen.size} states`
}

test("every reachable fold state obeys the rules, and every state is reachable", () => {
  assert.equal(check(foldReducer, 6), null)
})

test("every file starts open in every mode", () => {
  for (const mode of foldModes) for (const path of files) assert.equal(isFoldOpen(initialFoldState, mode, path), true)
})

test("control: a review that folds only the Diff mode is caught", () => {
  const mutant: Reducer = (state, event) =>
    event.type === "reviewed"
      ? foldReducer(state, { type: "setOpen", mode: "diff", path: event.path, open: !event.reviewed })
      : foldReducer(state, event)
  assert.notEqual(check(mutant, 6), null)
})

test("control: a part's Collapse all that folds every file is caught", () => {
  const mutant: Reducer = (state, event) =>
    event.type === "setAll" ? foldReducer(state, { ...event, paths: files }) : foldReducer(state, event)
  assert.notEqual(check(mutant, 6), null)
})

test("control: a fold that leaks into the other mode is caught", () => {
  const mutant: Reducer = (state, event) =>
    event.type === "setOpen"
      ? foldModes.reduce((s, mode) => foldReducer(s, { ...event, mode }), state)
      : foldReducer(state, event)
  assert.notEqual(check(mutant, 6), null)
})

test("a review starts with the files already reviewed folded in every mode", () => {
  const state = foldStateFor(["b"])
  for (const mode of foldModes) {
    assert.equal(isFoldOpen(state, mode, "a"), true)
    assert.equal(isFoldOpen(state, mode, "b"), false)
  }
})
