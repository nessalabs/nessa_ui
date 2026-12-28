"use client"

/** @responsibility The half of ToolCallDiff that needs Pierre's engine: parsing the two file versions into a diff and rendering it. Split out so the engine is fetched by the first diff on screen rather than imported by everything the barrel exports. */

import * as React from "react"
import { parseDiffFromFile, processFile } from "@pierre/diffs"
import { FileDiff } from "@pierre/diffs/react"
import type { SupportedLanguages } from "@pierre/diffs"

import { wholePatch } from "@/lib/diff-patch"
import { narrowDiffToLines, type LineRange } from "@/lib/diff-lines"

export interface ToolCallDiffSurfaceProps {
  from: string
  to: string
  name: string
  language?: string
  options: React.ComponentProps<typeof FileDiff>["options"]
  lines?: { range: LineRange; side: "old" | "new" }
  /** The changed lines alone, as unified-diff hunks; stands in for `from` and `to`. */
  patch?: string
}

/**
 * Parses and renders one diff.
 *
 * The parse lives here rather than in ToolCallDiff because it is the other
 * half of the same dependency: `parseDiffFromFile` and `FileDiff` both come
 * from `@pierre/diffs`, and splitting them would leave the caller holding a
 * static import of the package this module exists to defer.
 */
function ToolCallDiffSurface({
  from,
  to,
  name,
  language,
  options,
  lines,
  patch,
}: ToolCallDiffSurfaceProps) {
  const start = lines?.range.start
  const end = lines?.range.end
  const side = lines?.side
  const fileDiff = React.useMemo(() => {
    const lang =
      language !== undefined ? (language as SupportedLanguages) : undefined
    const parsed = patch === undefined ? undefined : processFile(wholePatch(name, patch))
    const whole =
      parsed === undefined
        ? parseDiffFromFile(
            { name, contents: from, ...(lang !== undefined && { lang }) },
            { name, contents: to, ...(lang !== undefined && { lang }) },
          )
        : { ...parsed, name, ...(lang !== undefined && { lang }) }
    return start === undefined || end === undefined || side === undefined
      ? whole
      : narrowDiffToLines(whole, { start, end }, side)
  }, [from, language, name, patch, to, start, end, side])
  // React may detach and attach a mounted component again (StrictMode does
  // it on every mount in development, and so does a tree hidden and shown).
  // Pierre's FileDiff then makes a new instance on the same element, and one
  // that finds the old instance's code in the shadow root takes it for HTML
  // rendered on a server and draws nothing. Each detach leaves the shadow
  // root empty, so an attach always draws.
  const host = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    const element = host.current
    return () => {
      for (const container of element?.children ?? [])
        container.shadowRoot?.replaceChildren()
    }
  }, [])
  return (
    <div ref={host} className="contents">
      <FileDiff fileDiff={fileDiff} options={options} />
    </div>
  )
}

export { ToolCallDiffSurface }
