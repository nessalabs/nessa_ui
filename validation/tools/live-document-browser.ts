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

/** The slice of Playwright these scripts drive. */
interface Chromium {
  launch(options: { executablePath?: string }): Promise<{ newPage(options: object): Promise<LivePage>; close(): Promise<void> }>
}

export interface LivePage {
  context(): { newCDPSession(page: LivePage): Promise<{ send(method: string, options?: object): Promise<unknown> }> }
  goto(url: string): Promise<unknown>
  on(event: "pageerror", listener: (error: Error) => void): void
  waitForSelector(selector: string): Promise<unknown>
  waitForTimeout(milliseconds: number): Promise<void>
  getByText(text: string): { first(): { click(): Promise<void> } }
  keyboard: { press(key: string): Promise<void>; type(text: string): Promise<void> }
  evaluate(expression: string): Promise<unknown>
}

/** Builds a page of this folder for production and opens it. Set CHROMIUM_PATH to use a browser that Playwright did not install. */
export async function withLiveDocument(entry: string, run: (page: LivePage) => Promise<void>, { minify = true } = {}) {
  const folder = mkdtempSync(path.join(tmpdir(), "live-document-"))
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  try {
    await build({
      entryPoints: [path.join(here, entry)], outfile: path.join(folder, "page.js"),
      bundle: true, format: "esm", jsx: "automatic", minify, logLevel: "error",
      alias: { "@": path.join(react, "src") }, nodePaths: [path.join(react, "node_modules")],
      define: { "process.env.NODE_ENV": '"production"' },
    })
    execFileSync("pnpm", ["exec", "tailwindcss", "-i", "./src/styles.css", "-o", path.join(folder, "page.css"), "--minify"], { cwd: react, stdio: "ignore" })
    execFileSync("pnpm", ["exec", "tailwindcss", "-i", "./src/document-editor.css", "-o", path.join(folder, "editor.css"), "--minify"], { cwd: react, stdio: "ignore" })
    const script = readFileSync(path.join(folder, "page.js"), "utf8").replaceAll("</script", "<\\/script")
    writeFileSync(path.join(folder, "index.html"), `<!doctype html><link rel="stylesheet" href="page.css"><link rel="stylesheet" href="editor.css"><body data-nessa-root><div id="root"></div><script type="module">${script}</script>`)
    const page = await browser.newPage({ viewport: { width: 900, height: 800 } })
    await page.goto(pathToFileURL(path.join(folder, "index.html")).href)
    await run(page)
  } finally {
    await browser.close()
    rmSync(folder, { recursive: true })
  }
}
