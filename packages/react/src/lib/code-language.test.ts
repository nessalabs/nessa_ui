import assert from "node:assert/strict"
import test from "node:test"
import { guessCodeLanguage } from "./code-language"

const guessed: readonly [string, string][] = [
  ['{"name": "nessa", "private": true}', "json"],
  ['"script": { "command": "bash pull.sh" },\n"pulledAt": "2026-12-18T22:35:53Z"', "json"],
  ["python3 build_dashboard.py --rows rows.json", "bash"],
  ["$ pnpm install\n$ pnpm test", "bash"],
  ["git status\ngit add -A", "bash"],
  ['export PATH="$HOME/bin:$PATH"\npnpm install', "bash"],
  ["def main():\n    print('hi')", "python"],
  ["from pathlib import Path\nPath('.').glob('*')", "python"],
  ["import { x } from './x'\nexport const y = x", "typescript"],
  ["export const x = 1", "typescript"],
  ["const total: number = 4", "typescript"],
  ['<div class="a">hi</div>', "html"],
  ["name: build\non:\n  push:\n    branches: [main]", "yaml"],
]

for (const [code, language] of guessed)
  test(`reads ${JSON.stringify(code)} as ${language}`, () => {
    assert.equal(guessCodeLanguage(code), language)
  })

for (const code of ["", "Just some words in a box.", "45.9 s average\n10 slow"])
  test(`leaves ${JSON.stringify(code)} unguessed`, () => {
    assert.equal(guessCodeLanguage(code), undefined)
  })

test("reads a long class line without a colon in linear time", () => {
  const started = performance.now()
  assert.equal(guessCodeLanguage(`class ${"a".repeat(40_000)}`), undefined)
  assert.ok(performance.now() - started < 200)
})
