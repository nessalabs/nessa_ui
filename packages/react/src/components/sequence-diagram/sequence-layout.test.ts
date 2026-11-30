import assert from "node:assert/strict"
import test from "node:test"

import { layoutSequence, sequenceMetrics } from "./sequence-layout"

const actors = [
  { id: "a", label: "A" },
  { id: "b", label: "B" },
]

test("a self-step on the last actor widens the diagram to hold its label", () => {
  const label = "Update workspace and settle every pane"
  const layout = layoutSequence({ actors, steps: [{ from: "b", to: "b", label }] })
  const { loop, labelGap, labelAdvance } = sequenceMetrics
  const arrow = layout.arrows[0]!
  assert.ok(layout.width >= arrow.x1 + loop + labelGap + label.length * labelAdvance)
})

test("without self-steps the width is one column per actor", () => {
  const layout = layoutSequence({ actors, steps: [{ from: "a", to: "b", label: "go" }] })
  assert.equal(layout.width, 2 * sequenceMetrics.column)
})
