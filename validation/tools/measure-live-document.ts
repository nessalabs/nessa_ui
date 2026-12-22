#!/usr/bin/env node
/**
 * Measures typing in a live document of 420 blocks, first alone and then
 * beside five others who type eight characters a second each. It prints how
 * long frames took and how much main-thread work each one held, and fails when
 * one frame in twenty misses the next paint, or when
 * the editor and the room end with different text.
 *
 * Run it with `pnpm measure:live-document`. Set CHROMIUM_PATH to use a browser
 * that Playwright did not install, and PROFILE=1 to list the slowest functions.
 */

import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

import { build } from "esbuild"

const here = path.dirname(fileURLToPath(import.meta.url))
const react = path.join(here, "../../packages/react")
const { chromium } = createRequire(path.join(here, "../../apps/storybook/package.json"))("playwright") as { chromium: Chromium }

/** The slice of Playwright this script drives. */
interface Chromium {
  launch(options: { executablePath?: string }): Promise<{ newPage(options: object): Promise<Page>; close(): Promise<void> }>
}
interface Page {
  context(): { newCDPSession(page: Page): Promise<{ send(method: string, options?: object): Promise<unknown> }> }
  goto(url: string): Promise<unknown>
  waitForSelector(selector: string): Promise<unknown>
  waitForTimeout(milliseconds: number): Promise<void>
  getByText(text: string): { first(): { click(): Promise<void> } }
  keyboard: { press(key: string): Promise<void> }
  evaluate(expression: string): Promise<unknown>
}

const KEYS = 100
const BUDGET = 1000 / 60

interface Profile {
  nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number }; children?: number[] }[]
  samples: number[]
  timeDeltas: number[]
}

const folder = mkdtempSync(path.join(tmpdir(), "live-document-"))
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  await build({
    entryPoints: [path.join(here, "live-document-page.tsx")], outfile: path.join(folder, "page.js"),
    bundle: true, format: "esm", jsx: "automatic", minify: !process.env.PROFILE, logLevel: "error",
    alias: { "@": path.join(react, "src") }, nodePaths: [path.join(react, "node_modules")],
    define: { "process.env.NODE_ENV": '"production"' },
  })
  execFileSync("pnpm", ["exec", "tailwindcss", "-i", "./src/styles.css", "-o", path.join(folder, "page.css"), "--minify"], { cwd: react, stdio: "ignore" })
  const script = readFileSync(path.join(folder, "page.js"), "utf8").replaceAll("</script", "<\\/script")
  writeFileSync(path.join(folder, "index.html"), `<!doctype html><link rel="stylesheet" href="page.css"><body data-nessa-root><div id="root"></div><script type="module">${script}</script>`)

  const page = await browser.newPage({ viewport: { width: 900, height: 800 } })
  await page.goto(pathToFileURL(path.join(folder, "index.html")).href)
  await page.waitForSelector("[contenteditable=true]")
  await page.waitForTimeout(500)
  await page.getByText("Section 2 line 2").first().click()
  await page.keyboard.press("End")
  const cdp = await page.context().newCDPSession(page)
  await cdp.send("Performance.enable")
  if (process.env.PROFILE) await cdp.send("Profiler.enable")

  let late = false
  for (const others of [false, true]) {
    await page.evaluate(`window.__others(${others})`)
    await page.waitForTimeout(300)
    await page.evaluate("window.__count()")
    if (others && process.env.PROFILE) await cdp.send("Profiler.start")
    const before = await work(cdp)
    for (let key = 0; key < KEYS; key++) {
      await page.keyboard.press("abcdefgh "[key % 9])
      await page.waitForTimeout(40)
    }
    const spent = await work(cdp) - before
    const gaps = (await page.evaluate("window.__gaps()") as number[]).sort((left, right) => left - right)
    const at = (part: number) => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * part))].toFixed(1)
    process.stdout.write(`${others ? "beside five others" : "alone"}: frames ${at(0.5)} ms in the middle, ${at(0.95)} ms at 95%, ${at(1)} ms at most; ${(spent / gaps.length).toFixed(1)} ms of work a frame\n`)
    late ||= Number(at(0.95)) > BUDGET * 1.5
    if (others && process.env.PROFILE) slowest((await cdp.send("Profiler.stop") as { profile: Profile }).profile)
  }
  await page.evaluate("window.__others(false)")
  await page.waitForTimeout(500)
  const same = await page.evaluate("window.__same()")
  if (!same) process.stdout.write("the editor and the room hold different text\n")
  if (late || !same) process.exitCode = 1
} finally {
  await browser.close()
  rmSync(folder, { recursive: true })
}

async function work(cdp: { send(method: string): Promise<unknown> }) {
  const { metrics } = await cdp.send("Performance.getMetrics") as { metrics: { name: string; value: number }[] }
  return metrics.find(metric => metric.name === "TaskDuration")!.value * 1000
}

function slowest({ nodes, samples, timeDeltas }: Profile) {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const own = new Map<number, number>()
  samples.forEach((id, index) => own.set(id, (own.get(id) ?? 0) + timeDeltas[index] / 1000))
  const total = new Map<string, number>()
  const self = new Map<string, number>()
  const visit = (id: number, above: ReadonlySet<string>): number => {
    const { callFrame, children = [] } = byId.get(id)!
    const name = `${callFrame.functionName || "(anonymous)"}:${callFrame.lineNumber}`
    let spent = own.get(id) ?? 0
    self.set(name, (self.get(name) ?? 0) + spent)
    for (const child of children) spent += visit(child, new Set([...above, name]))
    if (!above.has(name)) total.set(name, (total.get(name) ?? 0) + spent)
    return spent
  }
  visit(nodes[0].id, new Set())
  for (const [title, times] of [["own time", self], ["with callees", total]] as const) {
    const rows = [...times].sort((left, right) => right[1] - left[1]).slice(0, title === "own time" ? 25 : 60)
    process.stdout.write(`${title}\n${rows.map(([name, spent]) => `${spent.toFixed(0).padStart(6)} ${name}`).join("\n")}\n`)
  }
}
