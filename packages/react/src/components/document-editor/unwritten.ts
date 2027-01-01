/** One block of a document: a heading of a level, a block that says something, or an empty line. */
export type OutlineBlock = { readonly heading: number } | "content" | "empty"

/** Whether a heading's section waits for its text, and whether it is the first one that does. */
export type Unwritten = "next" | "later"

/**
 * Finds the headings whose whole section, subsections included, holds no text yet.
 * The title that starts a document is never one. O(n) for n blocks.
 */
export function unwrittenSections(blocks: readonly OutlineBlock[]): ReadonlyMap<number, Unwritten> {
  const waiting = new Set<number>()
  let open: { at: number; level: number }[] = []
  let started = false
  blocks.forEach((block, at) => {
    if (block === "empty") return
    const title = !started && block !== "content" && block.heading === 1
    started = true
    if (title) return
    if (block === "content") {
      for (const heading of open) waiting.delete(heading.at)
      open = []
      return
    }
    while (open.length && open[open.length - 1]!.level >= block.heading) open.pop()
    open.push({ at, level: block.heading })
    waiting.add(at)
  })
  return new Map([...waiting].map((at, index) => [at, index ? "later" : "next"]))
}
