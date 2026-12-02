#!/usr/bin/env node
/**
 * Measures what the shared size observer costs on the hot paths: a hover
 * attribute, typing, a streaming append and a toolbar toggle, each once per
 * frame on a 3,000-row page with 24 subscribers. Each workload runs once with
 * nobody subscribed and once with everyone subscribed, and the difference in
 * Chromium's own style, layout and script time is the observer's cost.
 *
 * Run it with `pnpm measure:size-observer`. It prints a table and checks
 * nothing: it is the evidence behind #116 item 2, kept so the numbers can be
 * taken again when the observer's triggers change.
 */

import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { build } from "esbuild"

const here = path.dirname(fileURLToPath(import.meta.url))
// Playwright is the Storybook app's dependency, pinned there to the version
// its browsers were installed for; borrowing it keeps one pin.
const { chromium } = createRequire(
  path.join(here, "../../apps/storybook/package.json"),
)("playwright") as { chromium: Chromium }

/** The slice of Playwright this script drives. */
interface Chromium {
  launch(): Promise<{
    newPage(): Promise<Page>
    close(): Promise<void>
  }>
}
interface Page {
  context(): { newCDPSession(page: Page): Promise<CdpSession> }
  setContent(html: string): Promise<void>
  addScriptTag(options: { content: string }): Promise<unknown>
  evaluate(expression: string): Promise<unknown>
  close(): Promise<void>
}
interface CdpSession {
  send(method: "Performance.enable"): Promise<unknown>
  send(method: "Performance.getMetrics"): Promise<{
    metrics: { name: string; value: number }[]
  }>
}
const FRAMES = 300
const RUNS = 5
const workloads = ["hover", "typing", "streaming", "toggling"] as const

const bundle = await build({
  entryPoints: [path.join(here, "size-observer-page.mjs")],
  bundle: true,
  format: "iife",
  write: false,
  logLevel: "silent",
})
const script = bundle.outputFiles[0]!.text

type Metrics = Record<string, number>

const browser = await chromium.launch()
try {
  const rows: string[] = []
  for (const workload of workloads) {
    const totals = { off: [] as Metrics[], on: [] as Metrics[] }
    let reports = 0
    for (let run = 0; run < RUNS; run += 1) {
      for (const mode of ["off", "on"] as const) {
        const page = await browser.newPage()
        const cdp = await page.context().newCDPSession(page)
        await cdp.send("Performance.enable")
        await page.setContent("<!doctype html><body></body>")
        await page.addScriptTag({ content: script })
        if (mode === "on") await page.evaluate("window.__subscribe()")
        // Let the first reports and layouts settle before counting.
        await page.evaluate("window.__run('hover', 10)")
        const before = await metrics(cdp)
        const count = (await page.evaluate(
          `window.__run('${workload}', ${FRAMES})`,
        )) as number
        const after = await metrics(cdp)
        if (mode === "on") reports = count
        totals[mode].push(diff(after, before))
        await page.close()
      }
    }
    const off = median(totals.off)
    const on = median(totals.on)
    const perFrame = (m: Metrics, key: string) => (m[key]! * 1000) / FRAMES
    const cell = (key: string) =>
      `${perFrame(off, key).toFixed(3)} → ${perFrame(on, key).toFixed(3)}`
    rows.push(
      `| ${workload} | ${reports} | ${cell("RecalcStyleDuration")} | ${cell("LayoutDuration")} | ${cell("ScriptDuration")} |`,
    )
  }
  process.stdout.write(
    `Size observer cost, ${FRAMES} frames, median of ${RUNS} runs, ms per frame (no subscribers → 24 subscribers)\n\n` +
      "| workload | reports | style | layout | script |\n| --- | --- | --- | --- | --- |\n" +
      rows.join("\n") +
      "\n",
  )
} finally {
  await browser.close()
}

async function metrics(cdp: CdpSession): Promise<Metrics> {
  const { metrics } = await cdp.send("Performance.getMetrics")
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]))
}

function diff(after: Metrics, before: Metrics): Metrics {
  const out: Metrics = {}
  for (const key of Object.keys(after)) out[key] = after[key]! - (before[key] ?? 0)
  return out
}

function median(samples: Metrics[]): Metrics {
  const out: Metrics = {}
  for (const key of Object.keys(samples[0]!)) {
    const values = samples.map((s) => s[key]!).sort((a, b) => a - b)
    out[key] = values[Math.floor(values.length / 2)]!
  }
  return out
}
