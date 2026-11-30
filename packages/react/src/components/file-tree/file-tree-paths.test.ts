import assert from "node:assert/strict"
import test from "node:test"

import { treeFolders, treePathChanges, type TreePathChange } from "./file-tree-paths"

const universe = ["a.md", "docs/", "docs/b.md", "docs/deep/d.md", "img/raw/", "img/raw/f.png", "notes/"]

interface Store {
  files: Set<string>
  folders: Set<string>
}

function storeOf(paths: readonly string[]): Store {
  return { files: new Set(paths.filter((path) => !path.endsWith("/"))), folders: treeFolders(paths) }
}

function apply(store: Store, change: TreePathChange): Store | string {
  const files = new Set(store.files)
  const folders = new Set(store.folders)
  if (change.type === "add") {
    if (files.has(change.path) || folders.has(change.path)) return `add of existing ${change.path}`
    for (const folder of treeFolders([change.path])) folders.add(folder)
    if (!change.path.endsWith("/")) files.add(change.path)
    return { files, folders }
  }
  if (change.path.endsWith("/")) {
    if (!folders.has(change.path)) return `remove of missing ${change.path}`
    const holds = [...files, ...folders].some((path) => path !== change.path && path.startsWith(change.path))
    if (holds && !change.recursive) return `non-recursive remove of non-empty ${change.path}`
    for (const path of [...files]) if (path.startsWith(change.path)) files.delete(path)
    for (const path of [...folders]) if (path.startsWith(change.path)) folders.delete(path)
    return { files, folders }
  }
  if (!files.has(change.path)) return `remove of missing ${change.path}`
  files.delete(change.path)
  return { files, folders }
}

const same = (left: Set<string>, right: Set<string>) => JSON.stringify([...left].sort()) === JSON.stringify([...right].sort())

function check(diff: typeof treePathChanges) {
  const lists: string[][] = []
  for (let mask = 0; mask < 1 << universe.length; mask += 1) lists.push(universe.filter((_, index) => mask & (1 << index)))
  for (const before of lists)
    for (const after of lists) {
      let store: Store | string = storeOf(before)
      for (const change of diff(before, after)) {
        store = apply(store as Store, change)
        if (typeof store === "string") return `${store}: ${before} -> ${after}`
      }
      const wanted = storeOf(after)
      if (!same(store.files, wanted.files) || !same(store.folders, wanted.folders)) return `wrong tree: ${before} -> ${after}`
    }
  return null
}

test("every pair of path lists, folder entries included: each change applies and the tree ends as the new list", () => {
  assert.equal(check(treePathChanges), null)
})

test("negative control: treating a folder entry as a plain path removes a folder that still holds files", () => {
  const plain: typeof treePathChanges = (before, after) => [
    ...before.filter((path) => !after.includes(path)).map((path) => ({ type: "remove" as const, path })),
    ...after.filter((path) => !before.includes(path)).map((path) => ({ type: "add" as const, path })),
  ]
  assert.match(check(plain) ?? "", /non-recursive remove|add of existing|remove of missing|wrong tree/)
})
