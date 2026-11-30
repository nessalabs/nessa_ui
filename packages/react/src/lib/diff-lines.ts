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
 * side, or the old side for a deleted file), so the rest folds into the
 * diff's collapsed context. Returns the diff unchanged when no hunk touches
 * the range.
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
  const hunks = kept.map((hunk) => {
    const next = { ...hunk, collapsedBefore: hunk.additionLineIndex - previousEnd }
    previousEnd = hunk.additionLineIndex + hunk.additionCount
    return next
  })
  return { ...diff, hunks }
}

export { narrowDiffToLines }
