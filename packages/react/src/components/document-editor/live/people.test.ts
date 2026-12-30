import assert from "node:assert/strict"
import { test } from "node:test"
import { colored, eachPerson } from "./people"

const people = (count: number) => Array.from({ length: count }, (_, index) => ({ key: `window-${index}`, id: `person-${index}`, name: "", kind: "person" as const }))
const colorsOf = (list: ReturnType<typeof colored>) => Object.fromEntries(list.map(({ id, color }) => [id, color]))

test("LIVE-EDIT-018 up to eight people have eight colors, whatever order they are listed in", () => {
  for (let count = 1; count <= 8; count++) {
    const list = colored(people(count), [])
    assert.equal(new Set(list.map(person => person.color)).size, count)
    assert.deepEqual(colorsOf(list), colorsOf(colored(people(count).reverse(), [])))
  }
  for (const { color } of colored(people(40), [])) assert.ok(color >= 1 && color <= 8)
})

test("LIVE-EDIT-018 a person keeps their color while others come and go", () => {
  const everyone = people(8)
  for (let first = 0; first < 8; first++) {
    const alone = colored([everyone[first]], [])
    const together = colored(everyone, alone)
    assert.equal(together[first].color, alone[0].color)
    const fewer = colored(everyone.slice(first), together)
    for (const { id, color } of fewer) assert.equal(color, colorsOf(together)[id])
  }
  const crowded = colored(people(12), [])
  assert.deepEqual(colorsOf(colored(people(12), crowded)), colorsOf(crowded))
  const stillCrowded = colored(people(12).filter(person => person.id !== "person-2"), crowded)
  for (const { id, color } of stillCrowded) assert.equal(color, colorsOf(crowded)[id])
  const collidingColor = crowded.find((person, index) => crowded.some((other, otherIndex) => otherIndex !== index && other.color === person.color))!.color
  const colliding = crowded.filter(person => person.color === collidingColor).slice(0, 2)
  const afterLeaving = colored(colliding, crowded)
  assert.equal(new Set(afterLeaving.map(person => person.color)).size, colliding.length)
})

test("LIVE-EDIT-018 a person with several windows is listed once, by the window with a caret", () => {
  const at = new Uint8Array([1])
  const windows = [
    { key: "a1", id: "a", name: "Ada", kind: "person" as const },
    { key: "b1", id: "b", name: "Bo", kind: "agent" as const },
    { key: "a2", id: "a", name: "Ada", kind: "person" as const, at },
  ]
  assert.deepEqual(eachPerson(windows).map(person => person.key), ["a2", "b1"])
})
