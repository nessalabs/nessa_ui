import assert from "node:assert/strict"
import { test } from "node:test"

import { chipForWord, fileChip, githubChips, skillChip, type ChipRule } from "./chat-composer-chips"

const rules = [...githubChips, skillChip, fileChip]
const label = (word: string, first = false) => chipForWord(rules, word, first)?.label ?? null
const github = "https://github.com/nessalabs/nessa_ui"

test("the ready-made rules name what a link, a skill or a file points at", () => {
  for (const [word, shown] of [
    [`${github}/pull/21`, "nessa_ui #21"],
    [`${github}/pull/21/files#diff-1`, "nessa_ui #21"],
    [`${github}/issues/7?a=b`, "nessa_ui #7"],
    [`${github}/commit/a19377d43619ef8f5602d515b0e575379bfc23a6`, "nessa_ui a19377d"],
    [`${github}/blob/main/src/app.tsx#L4`, "app.tsx"],
    [github, "nessalabs/nessa_ui"],
    ["@src/composer.tsx", "composer.tsx"],
    ["@composer.tsx", "composer.tsx"],
  ] as const) {
    assert.equal(label(word), shown, word)
    assert.equal(chipForWord(rules, word, false)?.textValue, word)
  }
})

test("anything else stays text", () => {
  for (const word of ["word", "@someone", "@types/node", "a@b.ts", "@", "/", "@.ts", "https://example.com/a/b/pull/1", "https://github.com/", "https://github.com/nessalabs", `${github}/pull/new`, `${github}/pull`, `${github}/tree/main`, `${github}.`, "https://github.com.evil.example/a/b/pull/1", `x${github}`]) {
    assert.equal(label(word), null, word)
  }
})

test("a skill is a command, so it stands first in the message", () => {
  assert.equal(label("/code-review", true), "code-review")
  assert.equal(label("/plugin:skill", true), "plugin:skill")
  assert.equal(label("/code-review"), null)
  assert.equal(label("/usr/bin", true), null)
})

test("a rule of one's own is a pattern and a label, and the first that answers is used", () => {
  const ticket: ChipRule = { pattern: /https:\/\/tickets\.example\/(\w+-\d+)/g, icon: "T", label: ([, id]) => id }
  const chip = () => chipForWord([ticket, ...rules], "https://tickets.example/NES-12", false)
  assert.deepEqual([chip()?.label, chip()?.icon, chip()?.label], ["NES-12", "T", "NES-12"])
  assert.equal(chipForWord([ticket], "https://tickets.example/NES-12/more", false), null)
  const silent: ChipRule = { pattern: /.+/, label: () => null }
  assert.equal(chipForWord([silent, ticket], "https://tickets.example/NES-12", false)?.label, "NES-12")
})
