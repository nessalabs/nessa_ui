import assert from "node:assert/strict"
import { test } from "node:test"

import { holdSizes, releaseSizes, sizeHolders } from "./size-holders"

type Store = "A" | "B"
type Event =
  | { readonly step: "render"; readonly stack: number; readonly store: Store }
  | { readonly step: "commit" | "pass" | "unmount"; readonly stack: number }

const STACKS = [0, 1, 2]
const DEPTH = 5

const EVENTS: readonly Event[] = STACKS.flatMap((stack) => [
  { step: "render", stack, store: "A" } as const,
  { step: "render", stack, store: "B" } as const,
  { step: "commit", stack } as const,
  { step: "pass", stack } as const,
  { step: "unmount", stack } as const,
])

function* histories(depth: number): Generator<readonly Event[]> {
  yield []
  if (depth === 0) return
  for (const rest of histories(depth - 1)) for (const event of EVENTS) yield [...rest, event]
}

type Life = {
  rendered: Store
  committed: Store | null
  declined: Store | null
  writes: Store | "own"
}

/**
 * Replays VirtualStack over two host stores: a render may name either store
 * and may never commit; a commit releases the store it held, then holds the
 * one it rendered unless it declined it, and points its passes at what it
 * holds or at its own store; a pass, which may run between a render and its
 * commit, writes where the last commit pointed it. After every step each pass
 * writes a store its stack holds, so no two mounted stacks write one store.
 */
test("a pass writes only a store its stack holds, in every interleaving", () => {
  let checked = 0
  for (const history of histories(DEPTH)) {
    const stores = { A: new Map<string, number>(), B: new Map<string, number>() }
    const holders = sizeHolders<Map<string, number>, number>()
    const lives = new Map<number, Life>()
    for (const event of history) {
      const life = lives.get(event.stack)
      if (event.step === "render") {
        if (life) life.rendered = event.store
        else lives.set(event.stack, { rendered: event.store, committed: null, declined: null, writes: "own" })
        continue
      }
      if (!life) continue
      if (event.step === "commit") {
        if (life.committed === life.rendered) continue
        if (life.writes !== "own") releaseSizes(holders, stores[life.writes], event.stack)
        life.committed = life.rendered
        if (life.declined === life.rendered) life.writes = "own"
        else if (holdSizes(holders, stores[life.rendered], event.stack)) life.writes = life.rendered
        else {
          life.declined = life.rendered
          life.writes = "own"
        }
      } else if (event.step === "pass") {
        if (life.committed === null) continue
        if (life.writes !== "own")
          assert.equal(holders.get(stores[life.writes]), event.stack, `stack ${event.stack} writes unheld after ${JSON.stringify(history)}`)
      } else {
        if (life.writes !== "own") releaseSizes(holders, stores[life.writes], event.stack)
        lives.delete(event.stack)
      }
      for (const name of ["A", "B"] as const) {
        const writers = [...lives].filter(([, each]) => each.writes === name)
        assert.ok(writers.length <= 1, `two writers of ${name} after ${JSON.stringify(history)}`)
        assert.equal(holders.get(stores[name]), writers[0]?.[0], `${name} held by no writer`)
      }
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
