import assert from "node:assert/strict"
import { test } from "node:test"

import { barAfterKey, barAt, barShares } from "./bar-chart-model"

test("shares are measured against the largest value", () => {
  assert.deepEqual(barShares([1, 4, 2]), [0.25, 1, 0.5])
  assert.deepEqual(barShares([]), [])
})

test("values that cannot be drawn read as zero", () => {
  assert.deepEqual(barShares([0, 0]), [0, 0])
  assert.deepEqual(barShares([-3, Number.NaN, Number.POSITIVE_INFINITY, 2]), [0, 0, 0, 1])
})

test("many values do not overflow the call stack", () => {
  assert.equal(barShares(Array.from({ length: 300_000 }, () => 1)).length, 300_000)
})

test("every position lands on a bar that exists", () => {
  for (let count = 1; count <= 12; count += 1) {
    for (let step = -4; step <= 44; step += 1) {
      const at = barAt(step / 40, count)
      assert.ok(at !== null && at >= 0 && at < count)
    }
    for (let index = 0; index < count; index += 1) {
      assert.equal(barAt((index + 0.5) / count, count), index)
    }
  }
  assert.equal(barAt(0.5, 0), null)
  assert.equal(barAt(Number.NaN, 3), null)
})

test("every key from every state stays on a bar, clears, or is left alone", () => {
  const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "Escape", "Tab", "a"]
  for (let count = 0; count <= 5; count += 1) {
    const states = [null, ...Array.from({ length: count + 2 }, (_, index) => index)]
    for (const current of states) {
      for (const key of keys) {
        for (const rtl of [false, true]) {
          const next = barAfterKey(key, current, count, rtl)
          if (key === "Tab" || key === "a") assert.equal(next, undefined)
          else if (key === "Escape") assert.equal(next, current === null ? undefined : null)
          else if (count === 0) assert.equal(next, undefined)
          else assert.ok(typeof next === "number" && next >= 0 && next < count)
        }
      }
    }
  }
})

test("arrows reach every bar, and follow the reading direction", () => {
  let at: number | null = null
  const seen = new Set<number>()
  for (let step = 0; step < 10; step += 1) {
    const next = barAfterKey("ArrowLeft", at, 5)
    assert.ok(typeof next === "number")
    seen.add(next)
    at = next
  }
  assert.deepEqual([...seen], [3, 2, 1, 0])
  assert.equal(barAfterKey("ArrowLeft", 2, 5, true), 3)
  assert.equal(barAfterKey("ArrowRight", 2, 5, true), 1)
})
