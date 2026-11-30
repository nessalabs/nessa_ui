export type TreePathChange = { type: "add"; path: string } | { type: "remove"; path: string; recursive?: boolean }

function folders(paths: readonly string[]) {
  const found = new Set<string>()
  for (const path of paths) {
    const parts = path.split("/")
    for (let end = 1; end < parts.length; end += 1) found.add(`${parts.slice(0, end).join("/")}/`)
  }
  return found
}

export function treePathChanges(before: readonly string[], after: readonly string[]): TreePathChange[] {
  const next = new Set(after)
  const previous = new Set(before)
  const nextFolders = folders(after)
  const goneFolders = [...folders(before)].filter((folder) => !nextFolders.has(folder))
  const insideGone = (path: string) => goneFolders.some((folder) => path.startsWith(folder))
  const topGone = goneFolders.filter((folder) => !goneFolders.some((other) => other !== folder && folder.startsWith(other)))
  return [
    ...topGone.map((path): TreePathChange => ({ type: "remove", path, recursive: true })),
    ...before
      .filter((path) => !next.has(path) && !insideGone(path))
      .map((path): TreePathChange => ({ type: "remove", path })),
    ...after.filter((path) => !previous.has(path)).map((path): TreePathChange => ({ type: "add", path })),
  ]
}

export function applyTreePathChanges(paths: readonly string[], changes: readonly TreePathChange[]): string[] {
  let result = [...paths]
  for (const change of changes) {
    if (change.type === "add") result.push(change.path)
    else if (change.recursive) result = result.filter((path) => !path.startsWith(change.path))
    else result = result.filter((path) => path !== change.path)
  }
  return result
}
