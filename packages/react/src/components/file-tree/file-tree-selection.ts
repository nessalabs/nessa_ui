export type TreeSelectionIntent =
  | { type: "ignore" }
  | { type: "pick"; path: string }
  | { type: "restore" }

export function treeSelectionIntent(
  treeSelection: readonly string[],
  selected: string | null,
  files: ReadonlySet<string>,
): TreeSelectionIntent {
  const last = treeSelection.at(-1) ?? null
  if (last === selected && treeSelection.length <= 1) return { type: "ignore" }
  if (last !== null && last !== selected && files.has(last)) return { type: "pick", path: last }
  if (last === null && selected === null) return { type: "ignore" }
  return { type: "restore" }
}

export function treeSelectionMatches(
  treeSelection: readonly string[],
  selected: string | null,
): boolean {
  if (selected === null) return treeSelection.length === 0
  return treeSelection.length === 1 && treeSelection[0] === selected
}
