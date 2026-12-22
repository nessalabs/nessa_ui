import assert from "node:assert/strict"
import { test } from "node:test"
import { screenStep, type Screen, type ScreenEvent } from "./waiting"

type Step = typeof screenStep

interface World {
  readonly screen: Screen
  /** Whether the screen shows what the text reads as. */
  readonly same: boolean
  readonly inside: boolean
  readonly broken: string
}

const yesNo = [false, true]
const events: readonly ScreenEvent[] = [
  ...yesNo.flatMap(says => yesNo.map(inside => ({ type: "typed", says, inside }) as const)),
  ...yesNo.map(inside => ({ type: "moved", inside }) as const),
  ...yesNo.map(touching => ({ type: "others", touching }) as const),
  { type: "stopped" },
]

function next(step: Step, world: World, event: ScreenEvent): World {
  const [screen, draw] = step(world.screen, event)
  const inside = "inside" in event ? event.inside : world.inside
  const changed = event.type === "typed" ? event.says : world.same
  const same = draw || changed
  const broken = draw && event.type === "typed" && event.inside ? "OwnKeyNeverDraws"
    : event.type === "others" && event.touching && !same ? "OthersAreSeen"
      : event.type === "stopped" && !same ? "ShowsTheTextInTheEnd"
        : draw && world.same && event.type !== "typed" ? "DrawsOnlyWhatDiffers"
          : (screen === "written") !== same ? "WaitingIsWhatDiffers"
            : !same && !inside ? "WaitsOnlyAroundTheCaret" : ""
  return { screen, same, inside, broken }
}

/** Visits every state that any order of events can reach. Returns the rules that break. */
function brokenBy(step: Step) {
  const seen = new Set<string>()
  const broken = new Set<string>()
  const todo: World[] = [{ screen: "written", same: true, inside: false, broken: "" }]
  for (let world = todo.pop(); world; world = todo.pop()) {
    if (world.broken) { broken.add(world.broken); continue }
    const key = JSON.stringify(world)
    if (seen.has(key)) continue
    seen.add(key)
    todo.push(...events.map(event => next(step, world!, event)))
  }
  return { broken: [...broken], states: seen.size }
}

test("LIVE-EDIT-020 what is being made waits on the screen, and nowhere else", () => {
  assert.deepEqual(brokenBy(screenStep), { broken: [], states: 3 })
})

test("LIVE-EDIT-020 the model finds a step that draws too early or too late", () => {
  const mistakes: [rule: string, step: Step][] = [
    ["OwnKeyNeverDraws", (screen, event) => event.type === "typed" ? ["written", !event.says] : screenStep(screen, event)],
    ["OthersAreSeen", (screen, event) => event.type === "others" ? [screen, false] : screenStep(screen, event)],
    ["ShowsTheTextInTheEnd", (screen, event) => event.type === "stopped" ? [screen, false] : screenStep(screen, event)],
    ["WaitsOnlyAroundTheCaret", (screen, event) => event.type === "moved" ? [screen, false] : screenStep(screen, event)],
    ["WaitingIsWhatDiffers", (screen, event) => event.type === "typed" && !event.says && event.inside ? ["written", false] : screenStep(screen, event)],
    ["DrawsOnlyWhatDiffers", (screen, event) => event.type === "moved" && !event.inside ? ["written", true] : screenStep(screen, event)],
  ]
  for (const [rule, step] of mistakes) assert.ok(brokenBy(step).broken.includes(rule), rule)
})
