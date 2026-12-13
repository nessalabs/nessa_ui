import assert from "node:assert/strict"
import { test } from "node:test"

import { holdSizes, maySize, releaseSizes, sizeHolders } from "./size-holders"

type Event = { readonly kind: "mount" | "unmount"; readonly stack: number }

const STACKS = [0, 1, 2]
const DEPTH = 7

/** Every order of up to DEPTH mounts and unmounts of three stacks sharing one store. */
function* histories(depth: number): Generator<readonly Event[]> {
  yield []
  if (depth === 0) return
  for (const rest of histories(depth - 1)) {
    for (const stack of STACKS) {
      yield [...rest, { kind: "mount", stack }]
      yield [...rest, { kind: "unmount", stack }]
    }
  }
}

/**
 * Replays the component's use of the holders: a mount asks to hold the store
 * once and keeps the answer for its life; an unmount releases. The invariant
 * after every step: at most one mounted stack writes the shared store, and a
 * stack never starts writing it mid-life.
 */
test("a shared size store has at most one mounted writer in every order", () => {
  let checked = 0
  for (const history of histories(DEPTH)) {
    const store = new Map<string, number>()
    const holders = sizeHolders<Map<string, number>, number>()
    const writes = new Map<number, boolean>()
    for (const event of history) {
      if (event.kind === "mount") {
        if (writes.has(event.stack)) continue
        writes.set(event.stack, holdSizes(holders, store, event.stack))
      } else {
        if (!writes.has(event.stack)) continue
        releaseSizes(holders, store, event.stack)
        writes.delete(event.stack)
      }
      const writers = [...writes].filter(([, shared]) => shared).map(([stack]) => stack)
      assert.ok(writers.length <= 1, `two writers after ${JSON.stringify(history)}`)
      for (const [stack, shared] of writes)
        assert.equal(
          maySize(holders, store, stack),
          shared || writers.length === 0,
          `stack ${stack} reads the store as its answer said, after ${JSON.stringify(history)}`,
        )
      checked++
    }
  }
  assert.ok(checked > 100_000)
})

test("the store is free again once its holder leaves, and a newcomer holds it", () => {
  const store = new Map<string, number>()
  const holders = sizeHolders<Map<string, number>, string>()
  assert.equal(holdSizes(holders, store, "pane"), true)
  assert.equal(holdSizes(holders, store, "beside"), false)
  releaseSizes(holders, store, "beside")
  assert.equal(maySize(holders, store, "beside"), false, "a non-holder cannot free it")
  releaseSizes(holders, store, "pane")
  assert.equal(holdSizes(holders, store, "again"), true)
})
