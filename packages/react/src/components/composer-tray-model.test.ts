import assert from "node:assert/strict"
import { test } from "node:test"

import { nextFocus, pillsThatFit, stillRemoved } from "./composer-tray-model"

const WIDTHS = [40, 64, 90]

/** Every row of up to five pills over a few widths. */
function* rows(most: number): Generator<number[]> {
  yield []
  for (let length = 1; length <= most; length++) {
    const count = WIDTHS.length ** length
    for (let code = 0; code < count; code++) {
      const row: number[] = []
      let rest = code
      for (let i = 0; i < length; i++) {
        row.push(WIDTHS[rest % WIDTHS.length]!)
        rest = Math.floor(rest / WIDTHS.length)
      }
      yield row
    }
  }
}

const span = (widths: readonly number[], gap: number) =>
  widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, widths.length - 1)

test("the pills shown, plus the +N pill when any are stacked, always fit the row", () => {
  const gap = 6
  const stack = 52
  for (const widths of rows(5)) {
    for (let room = 0; room <= 480; room += 13) {
      const fit = pillsThatFit(widths, gap, room, stack)
      assert.ok(fit >= 0 && fit <= widths.length)
      if (fit === widths.length) {
        assert.ok(span(widths, gap) <= room + 0.5, "all shown only when all fit")
        continue
      }
      const shown = widths.slice(0, fit)
      if (fit > 0) assert.ok(span(shown, gap) + gap + stack <= room + 0.5, "shown + stack fit")
      const one = widths.slice(0, fit + 1)
      assert.ok(
        span(one, gap) + gap + stack > room + 0.5,
        "no further pill would fit beside the stack",
      )
      assert.ok(span(widths, gap) > room + 0.5, "a stack only when the whole row does not fit")
    }
  }
})

test("more room never shows fewer pills", () => {
  for (const widths of rows(4)) {
    let before = 0
    for (let room = 0; room <= 400; room += 7) {
      const fit = pillsThatFit(widths, 6, room, 52)
      assert.ok(fit >= before, `${widths} at ${room}`)
      before = fit
    }
  }
})

test("a removed pill comes back when its item moves on, and only then", () => {
  const versions = [undefined, 1, 2, "a"] as const
  for (const at of versions) {
    for (const now of versions) {
      const removed = new Map([["plan", at]])
      assert.equal(stillRemoved(removed, "plan", now), at === now)
      assert.equal(stillRemoved(removed, "outputs", now), false)
    }
  }
})

test("focus after a removal: the first usable item after, else the nearest before, never the one leaving", () => {
  for (let length = 1; length <= 6; length++)
    for (let mask = 0; mask < 1 << length; mask++)
      for (let at = 0; at < length; at++) {
        const items = Array.from({ length }, (_, index) => index)
        const usable = (index: number) => index !== at && (mask & (1 << index)) !== 0
        const picked = nextFocus(items, at, usable)
        const after = items.filter((index) => index > at && usable(index))
        const before = items.filter((index) => index < at && usable(index))
        assert.equal(picked, after[0] ?? before.at(-1))
      }
})
