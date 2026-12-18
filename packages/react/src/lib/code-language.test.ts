import { describe, expect, it } from "vitest"
import { guessCodeLanguage } from "./code-language"

describe("guessCodeLanguage", () => {
  it.each([
    ['{"name": "nessa", "private": true}', "json"],
    ['"script": { "command": "bash pull.sh" },\n"pulledAt": "2026-12-18T22:35:53Z"', "json"],
    ["python3 build_dashboard.py --rows rows.json", "bash"],
    ["$ pnpm install\n$ pnpm test", "bash"],
    ["git status\ngit add -A", "bash"],
    ["def main():\n    print('hi')", "python"],
    ["from pathlib import Path\nPath('.').glob('*')", "python"],
    ["import { x } from './x'\nexport const y = x", "typescript"],
    ["const total: number = 4", "typescript"],
    ["<div class=\"a\">hi</div>", "html"],
    ["name: build\non:\n  push:\n    branches: [main]", "yaml"],
  ])("reads %j as %s", (code, language) => {
    expect(guessCodeLanguage(code)).toBe(language)
  })

  it.each(["", "Just some words in a box.", "45.9 s average\n10 slow"])(
    "leaves %j unguessed",
    (code) => {
      expect(guessCodeLanguage(code)).toBeUndefined()
    },
  )
})
