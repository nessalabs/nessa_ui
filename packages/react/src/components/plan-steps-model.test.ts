import assert from "node:assert/strict"
import { test } from "node:test"

import {
  foldedRange,
  newlyDone,
  planProgress,
  planStatus,
  shownStatus,
  type PlanEntry,
  type PlanEntryStatus,
} from "./plan-steps-model"

const STATUSES: PlanEntryStatus[] = ["pending", "in_progress", "done", "failed", "skipped"]

/** Every plan of up to `most` steps over every status. */
function* plans(most: number): Generator<PlanEntry[]> {
  yield []
  for (let length = 1; length <= most; length++) {
    const count = STATUSES.length ** length
    for (let code = 0; code < count; code++) {
      const steps: PlanEntry[] = []
      let rest = code
      for (let i = 0; i < length; i++) {
        steps.push({
          text: `step ${i}`,
          status: STATUSES[rest % STATUSES.length]!,
        })
        rest = Math.floor(rest / STATUSES.length)
      }
      yield steps
    }
  }
}

test("progress holds its invariants over every plan of up to five steps", () => {
  for (const steps of plans(5)) {
    for (const running of [true, false]) {
      const progress = planProgress(steps, running)
      assert.equal(progress.total, steps.length)
      assert.ok(progress.settled >= 0 && progress.settled <= progress.total)
      assert.equal(
        progress.settled,
        steps.filter((s) => s.status === "done" || s.status === "skipped").length,
      )
      assert.equal(progress.finished, steps.length > 0 && progress.settled === steps.length)
      if (progress.live >= 0) {
        assert.ok(running, "nothing is live once the agent stopped")
        assert.equal(steps[progress.live]!.status, "in_progress")
        assert.ok(steps.slice(0, progress.live).every((s) => s.status !== "in_progress"))
      }
      if (progress.failed >= 0) assert.equal(steps[progress.failed]!.status, "failed")
      if (steps.length === 0) assert.equal(progress.focus, -1)
      else {
        assert.ok(progress.focus >= 0 && progress.focus < steps.length)
        if (progress.live >= 0) assert.equal(progress.focus, progress.live)
        else if (progress.failed >= 0) assert.equal(progress.focus, progress.failed)
      }
      if (progress.finished) assert.equal(progress.focus, steps.length - 1)
    }
  }
})

test("a stopped agent draws no step as running, and changes nothing else", () => {
  for (const status of STATUSES) {
    assert.equal(shownStatus(status, true), status)
    assert.equal(shownStatus(status, false), status === "in_progress" ? "pending" : status)
  }
})

test("only a step that just became done draws its check", () => {
  for (const before of plans(3)) {
    for (const after of plans(3)) {
      const fresh = newlyDone(before, after)
      if (before.length !== after.length) {
        assert.equal(fresh.size, 0)
        continue
      }
      after.forEach((step, i) => {
        assert.equal(fresh.has(i), step.status === "done" && before[i]!.status !== "done")
      })
    }
  }
  assert.equal(newlyDone(undefined, [{ text: "a", status: "done" }]).size, 0)
})

test("a folded list shows at most its rows, keeps the focus step in view, and opens a finished plan at its start", () => {
  for (const steps of plans(6))
    for (const running of [true, false])
      for (let rows = 0; rows <= 7; rows++) {
        const progress = planProgress(steps, running)
        const { start, end } = foldedRange(progress, rows)
        assert.ok(start >= 0 && end <= steps.length && start <= end)
        assert.equal(end - start, Math.min(rows, steps.length))
        if (progress.finished) assert.equal(start, 0)
        else if (rows >= 1 && progress.focus >= 0) {
          assert.ok(progress.focus >= start && progress.focus < end)
          if (rows >= 2 && progress.focus > 0) assert.ok(progress.focus - 1 >= start)
        }
      }
})

test("a plan's own mark spins only while its agent runs and never claims done or failed it is not", () => {
  for (const steps of plans(5))
    for (const running of [true, false]) {
      const progress = planProgress(steps, running)
      const status = planStatus(steps, running)
      assert.equal(status === "failed", progress.failed >= 0 && progress.live < 0)
      assert.equal(status === "done", progress.finished && status !== "failed")
      if (status === "in_progress") assert.equal(running, true)
      if (!running) assert.notEqual(status, "in_progress")
      assert.notEqual(status, "skipped")
    }
})
