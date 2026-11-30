export type TreePathChange = { type: "add"; path: string } | { type: "remove"; path: string; recursive?: boolean }

const isFolder = (path: string) => path.endsWith("/")

export function treeFolders(paths: readonly string[]): Set<string> {
  const found = new Set<string>()
  for (const path of paths) {
    const parts = path.split("/")
    const last = isFolder(path) ? parts.length - 1 : parts.length
    for (let end = 1; end < last + (isFolder(path) ? 1 : 0); end += 1) found.add(`${parts.slice(0, end).join("/")}/`)
  }
  return found
}

export function treePathChanges(before: readonly string[], after: readonly string[]): TreePathChange[] {
  const nextFiles = new Set(after.filter((path) => !isFolder(path)))
  const previousFiles = new Set(before.filter((path) => !isFolder(path)))
  const previousFolders = treeFolders(before)
  const nextFolders = treeFolders(after)
  const goneFolders = [...previousFolders].filter((folder) => !nextFolders.has(folder))
  const insideGone = (path: string) => goneFolders.some((folder) => path.startsWith(folder))
  const topGone = goneFolders.filter((folder) => !goneFolders.some((other) => other !== folder && folder.startsWith(other)))
  const newFolders = [...nextFolders].filter((folder) => !previousFolders.has(folder))
  const newFiles = [...nextFiles].filter((path) => !previousFiles.has(path))
  const filled = (folder: string) =>
    newFiles.some((path) => path.startsWith(folder)) || newFolders.some((other) => other !== folder && other.startsWith(folder))
  return [
    ...topGone.map((path): TreePathChange => ({ type: "remove", path, recursive: true })),
    ...[...previousFiles]
      .filter((path) => !nextFiles.has(path) && !insideGone(path))
      .map((path): TreePathChange => ({ type: "remove", path })),
    ...newFolders.filter((folder) => !filled(folder)).map((path): TreePathChange => ({ type: "add", path })),
    ...newFiles.map((path): TreePathChange => ({ type: "add", path })),
  ]
}
