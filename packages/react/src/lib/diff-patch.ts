const hunkHead = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/

/** A side with no lines is placed at the line before it, also when it lost its lines to a cut. */
function start(told: string | undefined, count: string | undefined, kept: number): number {
  const line = Number(told)
  return kept === 0 && count !== "0" ? line - 1 : line
}

/**
 * A unified diff of one file from its hunks alone, as code hosts answer
 * them: file headers are added, and each hunk's counts are taken from the
 * lines it holds, so hunks cut off after a whole line still read.
 */
function wholePatch(name: string, hunks: string): string {
  const out = [`--- a/${name}`, `+++ b/${name}`]
  let head: RegExpExecArray | null = null
  let rows: string[] = []
  const flush = () => {
    if (head === null) return
    let before = 0
    let after = 0
    for (const row of rows) {
      if (row[0] !== "+" && row[0] !== "\\") before += 1
      if (row[0] !== "-" && row[0] !== "\\") after += 1
    }
    if (rows.length > 0) {
      out.push(
        `@@ -${start(head[1], head[2], before)},${before} +${start(head[3], head[4], after)},${after} @@${head.input.slice(head[0].length)}`,
      )
      for (const row of rows) out.push(row)
    }
    rows = []
  }
  const lines = hunks.split("\n")
  if (lines.at(-1) === "") lines.pop()
  for (const line of lines) {
    const next = line[0] === "@" ? hunkHead.exec(line) : null
    if (next !== null) {
      flush()
      head = next
    } else if (head !== null) rows.push(line === "" ? " " : line)
  }
  flush()
  return `${out.join("\n")}\n`
}

export { wholePatch }
