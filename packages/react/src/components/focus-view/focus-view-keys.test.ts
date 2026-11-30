import assert from "node:assert/strict"
import test from "node:test"

import { focusViewCommand, type FocusViewKey } from "./focus-view-keys"

const codes = ["KeyS", "KeyC", "KeyB", "Escape", "KeyI"]
const flags = [false, true]

function* everyKey(): Generator<FocusViewKey> {
  for (const code of codes)
    for (const altKey of flags)
      for (const metaKey of flags)
        for (const ctrlKey of flags)
          for (const shiftKey of flags) yield { code, altKey, metaKey, ctrlKey, shiftKey }
}

test("only ⌥⌘S and ⌥⌘C act, and each only when its part is there", () => {
  let acted = 0
  for (const sidebar of flags)
    for (const sideChat of flags)
      for (const key of everyKey()) {
        const command = focusViewCommand(key, { sidebar, sideChat })
        const exact = key.altKey && key.metaKey && !key.ctrlKey && !key.shiftKey
        const expected =
          exact && key.code === "KeyS" && sidebar
            ? "toggleSidebar"
            : exact && key.code === "KeyC" && sideChat
              ? "toggleSideChat"
              : null
        assert.equal(command, expected, JSON.stringify({ key, sidebar, sideChat }))
        if (command) acted += 1
      }
  assert.equal(acted, 4)
})

test("the physical key decides, so ⌥ turning S into ß on a Mac still toggles", () => {
  assert.equal(
    focusViewCommand({ code: "KeyS", altKey: true, metaKey: true, ctrlKey: false, shiftKey: false }, { sidebar: true, sideChat: false }),
    "toggleSidebar",
  )
})
