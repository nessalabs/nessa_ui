import type { FileDiffMetadata, Hunk } from "@pierre/diffs"

export interface LineRange {
  start: number
  end: number
}

function hunkSpan(hunk: Hunk, side: "old" | "new"): LineRange {
  return side === "new"
    ? { start: hunk.additionStart, end: hunk.additionStart + Math.max(hunk.additionCount, 1) - 1 }
    : { start: hunk.deletionStart, end: hunk.deletionStart + Math.max(hunk.deletionCount, 1) - 1 }
}

/**
 * Keeps only the hunks of a whole-file diff that touch `lines` (on the new
 * side, or the old side for a deleted file). The result is a partial diff:
 * the lines between kept hunks may hold dropped changes, so they fold and
 * never expand as if they were unchanged context. Returns the diff
 * unchanged when no hunk touches the range.
 */
function narrowDiffToLines(
  diff: FileDiffMetadata,
  lines: LineRange,
  side: "old" | "new",
): FileDiffMetadata {
  const kept = diff.hunks.filter((hunk) => {
    const span = hunkSpan(hunk, side)
    return span.start <= lines.end && span.end >= lines.start
  })
  if (kept.length === 0 || kept.length === diff.hunks.length) return diff
  let previousEnd = 0
  let unifiedLineCount = 0
  let splitLineCount = 0
  const hunks = kept.map((hunk) => {
    const linesBefore = hunk.additionCount === 0 ? hunk.additionStart : hunk.additionStart - 1
    const collapsedBefore = Math.max(linesBefore - previousEnd, 0)
    previousEnd = linesBefore + hunk.additionCount
    const next: Hunk = {
      ...hunk,
      collapsedBefore,
      unifiedLineStart: unifiedLineCount + collapsedBefore,
      splitLineStart: splitLineCount + collapsedBefore,
    }
    unifiedLineCount += collapsedBefore + hunk.unifiedLineCount
    splitLineCount += collapsedBefore + hunk.splitLineCount
    return next
  })
  return { ...diff, isPartial: true, hunks, unifiedLineCount, splitLineCount }
}

export { narrowDiffToLines }
