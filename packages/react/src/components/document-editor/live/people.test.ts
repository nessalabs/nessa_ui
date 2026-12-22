import assert from "node:assert/strict"
import { test } from "node:test"
import { eachPerson, personColors } from "./people"

const ids = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `person-${index}` }))

test("LIVE-EDIT-018 up to eight people have eight colors, whatever order they are listed in", () => {
  for (let count = 1; count <= 8; count++) {
    const colors = personColors(ids(count))
    assert.equal(new Set(colors.values()).size, count)
    assert.deepEqual(colors, personColors([...ids(count)].reverse()))
  }
  for (const color of personColors(ids(40)).values()) assert.ok(color >= 1 && color <= 8)
})

test("LIVE-EDIT-018 a person with several windows is listed once, by the window with a caret", () => {
  const at = new Uint8Array([1])
  const people = [
    { key: "a1", id: "a", name: "Ada", kind: "person" as const },
    { key: "b1", id: "b", name: "Bo", kind: "agent" as const },
    { key: "a2", id: "a", name: "Ada", kind: "person" as const, at },
  ]
  assert.deepEqual(eachPerson(people).map(person => person.key), ["a2", "b1"])
})
