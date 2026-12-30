import assert from "node:assert/strict"
import test from "node:test"
import { classifyFocusLoss } from "../tools/type-live-document.ts"

test("LIVE-EDIT-020 written stories fail on focus loss while random stories are counted apart", () => {
  const written = classifyFocusLoss(false, "after Tab")
  assert.equal(written.status, "failed")
  assert.match(written.problem, /lost focus after Tab/)

  const random = classifyFocusLoss(true, "after Tab")
  assert.equal(random.status, "unfocused")
  assert.match(random.detail, /lost focus after Tab/)
})
