const hunkHead = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/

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
        `@@ -${head[1]},${before} +${head[3]},${after} @@${head.input.slice(head[0].length)}`,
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
