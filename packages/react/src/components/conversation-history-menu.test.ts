/** @responsibility Checks every transition of a ConversationHistory row's action menu: only a choice in an open menu runs an action, a confirming action runs only on its second choice, and opening never carries a confirmation over. */

import assert from "node:assert/strict"
import { test } from "node:test"

import {
  actionConfirms,
  closedRowMenu,
  rowMenuStep,
  type RowMenuAction,
  type RowMenuEvent,
  type RowMenuState,
} from "./conversation-history-menu"

const archive: RowMenuAction = { id: "archive" }
const remove: RowMenuAction = { id: "delete", tone: "destructive" }
const mute: RowMenuAction = { id: "mute", confirm: true }
const plainDestructive: RowMenuAction = { id: "wipe", tone: "destructive", confirm: false }
const actions = [archive, remove, mute, plainDestructive]

const states: RowMenuState[] = [
  closedRowMenu,
  { kind: "open", confirming: null },
  ...actions.map((action): RowMenuState => ({ kind: "open", confirming: action.id })),
]
const events: RowMenuEvent[] = [
  { type: "open" },
  { type: "close" },
  ...actions.map((action): RowMenuEvent => ({ type: "choose", action })),
]

test("confirmation defaults to destructive, and an action can say otherwise", () => {
  assert.equal(actionConfirms(archive), false)
  assert.equal(actionConfirms(remove), true)
  assert.equal(actionConfirms(mute), true)
  assert.equal(actionConfirms(plainDestructive), false)
})

test("every state and event: what runs, and where the menu lands", () => {
  for (const state of states)
    for (const event of events) {
      const { state: next, run } = rowMenuStep(state, event)
      const where = `${JSON.stringify(state)} + ${JSON.stringify(event)}`
      if (event.type === "open") {
        assert.deepEqual(next, { kind: "open", confirming: null }, where)
        assert.equal(run, null, where)
        continue
      }
      if (event.type === "close" || state.kind === "closed") {
        assert.deepEqual(next, closedRowMenu, where)
        assert.equal(run, null, where)
        continue
      }
      const { action } = event
      const runs = !actionConfirms(action) || state.confirming === action.id
      if (runs) {
        assert.deepEqual(next, closedRowMenu, where)
        assert.equal(run, action.id, where)
      } else {
        assert.deepEqual(next, { kind: "open", confirming: action.id }, where)
        assert.equal(run, null, where)
      }
    }
})

test("no sequence runs a confirming action on a single choice", () => {
  // Every sequence of up to four events from closed: a confirming action
  // runs only right after a choice of that same action in the same menu.
  const walk = (state: RowMenuState, previous: RowMenuEvent | null, depth: number) => {
    if (depth === 0) return
    for (const event of events) {
      const { state: next, run } = rowMenuStep(state, event)
      if (run !== null) {
        assert.equal(event.type, "choose")
        const action = actions.find((each) => each.id === run)!
        if (actionConfirms(action))
          assert.deepEqual(previous, { type: "choose", action }, `ran ${run} without asking`)
      }
      walk(next, event, depth - 1)
    }
  }
  walk(closedRowMenu, null, 4)
})
