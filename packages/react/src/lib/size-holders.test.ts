import assert from "node:assert/strict"
import { test } from "node:test"

import { holdSizes, releaseSizes, sizeHolders } from "./size-holders"

type Step = "render" | "commit" | "unmount"
type Event = { readonly step: Step; readonly stack: number }

const STACKS = [0, 1, 2]
const STEPS: readonly Step[] = ["render", "commit", "unmount"]
const DEPTH = 7

/** Every interleaving of up to DEPTH renders, commits and unmounts of three stacks sharing one store. */
function* histories(depth: number): Generator<readonly Event[]> {
  yield []
  if (depth === 0) return
  for (const rest of histories(depth - 1))
    for (const stack of STACKS) for (const step of STEPS) yield [...rest, { step, stack }]
}

type Life = { committed: boolean; declined: boolean; holds: boolean }

/**
 * Replays VirtualStack: a stack renders (reading the store unless it declined
 * it), then commits, where it asks to hold the store before its first pass
 * writes; it writes the store only while it holds it, and an unmount
 * releases. After every step at most one mounted stack writes the store, and
 * a stack that declined never writes it.
 */
test("a shared size store has at most one writer in every interleaving", () => {
  let checked = 0
  for (const history of histories(DEPTH)) {
    const store = new Map<string, number>()
    const holders = sizeHolders<Map<string, number>, number>()
    const lives = new Map<number, Life>()
    for (const { step, stack } of history) {
      const life = lives.get(stack)
      if (step === "render") {
        if (!life) lives.set(stack, { committed: false, declined: false, holds: false })
      } else if (step === "commit") {
        if (!life || life.committed) continue
        life.committed = true
        life.holds = holdSizes(holders, store, stack)
        life.declined = !life.holds
      } else {
        if (!life) continue
        if (life.committed) releaseSizes(holders, store, stack)
        lives.delete(stack)
      }
      const writers = [...lives].filter(([, each]) => each.committed && each.holds)
      assert.ok(writers.length <= 1, `two writers after ${JSON.stringify(history)}`)
      for (const [each, state] of lives) {
        if (state.declined) assert.equal(state.holds, false, `stack ${each} declined yet writes`)
        if (state.holds) assert.equal(holders.get(store), each, `stack ${each} writes unheld`)
      }
      if (writers.length === 0) assert.equal(holders.get(store), undefined, "a store held by no mounted stack")
      checked++
    }
  }
  assert.ok(checked > 100_000)
})

test("a stack replacing the holder in one commit holds the store it rendered from", () => {
  const store = new Map<string, number>()
  const holders = sizeHolders<Map<string, number>, string>()
  assert.equal(holdSizes(holders, store, "pane"), true)
  releaseSizes(holders, store, "pane")
  assert.equal(holdSizes(holders, store, "beside"), true)
  assert.equal(holdSizes(holders, store, "third"), false)
  releaseSizes(holders, store, "third")
  assert.equal(holders.get(store), "beside", "a non-holder cannot free it")
})
