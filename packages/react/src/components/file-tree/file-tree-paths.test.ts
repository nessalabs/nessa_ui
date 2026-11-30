import assert from "node:assert/strict"
import test from "node:test"

import { applyTreePathChanges, treePathChanges, type TreePathChange } from "./file-tree-paths"

const universe = ["a.md", "docs/b.md", "docs/c.md", "docs/deep/d.md", "img/e.png", "img/raw/f.png"]

function subsets() {
  const all: string[][] = []
  for (let mask = 0; mask < 1 << universe.length; mask += 1) all.push(universe.filter((_, index) => mask & (1 << index)))
  return all
}

function folderSet(paths: readonly string[]) {
  return new Set(paths.flatMap((path) => path.split("/").slice(0, -1).map((_, i, parts) => `${parts.slice(0, i + 1).join("/")}/`)))
}

function check(diff: typeof treePathChanges) {
  for (const before of subsets())
    for (const after of subsets()) {
      const changes = diff(before, after)
      const result = applyTreePathChanges(before, changes)
      if (JSON.stringify([...result].sort()) !== JSON.stringify([...after].sort())) return `files ${before} -> ${after}`
      const kept = folderSet(after)
      for (const change of changes)
        if (change.type === "remove" && change.recursive && kept.has(change.path)) return `removed kept folder ${change.path}`
      const left = folderSet(before)
      for (const folder of left)
        if (!kept.has(folder) && !changes.some((c: TreePathChange) => c.type === "remove" && folder.startsWith(c.path) && c.path.endsWith("/")))
          return `left empty folder ${folder}`
    }
  return null
}

test("every pair of path lists: the changes turn one into the other and drop emptied folders", () => {
  assert.equal(check(treePathChanges), null)
})

test("negative control: removing only files leaves emptied folders behind", () => {
  const filesOnly: typeof treePathChanges = (before, after) =>
    treePathChanges(before, after).filter((change) => !change.path.endsWith("/")).concat(
      before.filter((p) => !after.includes(p) && treePathChanges(before, after).some((c) => c.path.endsWith("/") && p.startsWith(c.path))).map((path) => ({ type: "remove" as const, path })),
    )
  assert.match(check(filesOnly) ?? "", /left empty folder/)
})
