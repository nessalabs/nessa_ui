export type TreeSelectionIntent =
  | { type: "ignore" }
  | { type: "pick"; path: string }
  | { type: "restore" }

export function treeSelectionIntent(
  treeSelection: readonly string[],
  selected: string | null,
  files: ReadonlySet<string>,
): TreeSelectionIntent {
  const added = treeSelection.filter((path) => path !== selected)
  if (added.length === 1 && files.has(added[0]!)) return { type: "pick", path: added[0]! }
  if (treeSelectionMatches(treeSelection, selected)) return { type: "ignore" }
  return { type: "restore" }
}

export function treeSelectionMatches(
  treeSelection: readonly string[],
  selected: string | null,
): boolean {
  if (selected === null) return treeSelection.length === 0
  return treeSelection.length === 1 && treeSelection[0] === selected
}
