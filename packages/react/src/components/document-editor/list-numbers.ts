import { normalizeListStart } from "@platejs/list"
import { PathApi, type Operation, type SlateEditor, type TElement } from "platejs"

/** Keeps Plate from counting the items after a changed one, each from within the one before it. That runs out of stack in a list of some hundred items. */
export const countsOneItem = { getNextEntry: () => undefined }

/** Counts the items of a list one after another once all changes made together are applied, before anything else is put in order. Belongs with `countsOneItem`. O(n) in the items after the first change. */
export function countItems({ editor, api: { shouldNormalize }, tf: { apply, normalizeNode } }: { editor: SlateEditor; api: { shouldNormalize: SlateEditor["api"]["shouldNormalize"] }; tf: { apply: (operation: Operation) => void; normalizeNode: SlateEditor["tf"]["normalizeNode"] } }) {
  let counting = false
  let changed: number[][] = []
  let counted = 0
  return {
    api: {
      /** Slate gives up after so many rounds for each change it was told of, and does not know of the items counted since. */
      shouldNormalize(options: Parameters<typeof shouldNormalize>[0]) {
        if (!options.iteration) counted = 0
        return shouldNormalize({ ...options, initialDirtyPathsLength: options.initialDirtyPathsLength + counted })
      },
    },
    transforms: {
      apply(operation: Operation) {
        if (!counting && operation.type.endsWith("_node")) {
          const { path, newPath } = operation as { path: number[]; newPath?: number[] }
          const beside = [path, ...operation.type === "move_node" && newPath ? [newPath] : []]
          changed = firstOfEach([...changed.flatMap(each => { const moved = PathApi.transform(each, operation); return moved ? [moved] : [] }), ...beside])
        }
        apply(operation)
      },
      normalizeNode(...given: Parameters<typeof normalizeNode>) {
        if (!counting && changed.length) {
          const from = changed
          changed = []
          counting = true
          try {
            editor.tf.withoutNormalizing(() => from.forEach(path => { counted += countFrom(editor, path) }))
          } finally {
            counting = false
          }
        }
        normalizeNode(...given)
      },
    },
  }
}

/** Keeps the first of the paths that stand beside each other. */
function firstOfEach(paths: readonly number[][]) {
  const first = new Map<string, number[]>()
  for (const path of paths) {
    const parent = path.slice(0, -1).join()
    const known = first.get(parent)
    if (path.length && (!known || path.at(-1)! < known.at(-1)!)) first.set(parent, path)
  }
  return [...first.values()]
}

/** Returns how many items it looked at. A run of items ends with the first block beside them that is none. */
function countFrom(editor: SlateEditor, path: readonly number[]) {
  if (!path.length) return 0
  const parent = path.slice(0, -1)
  const first = path[parent.length]
  const itemAt = (index: number) => {
    const holder = parent.length ? editor.api.node(parent)?.[0] as TElement | undefined : editor
    const node = holder?.children?.[index] as TElement | undefined
    return node?.listStyleType ? node : undefined
  }
  const from = itemAt(first) ? first : first + 1
  let index = from
  for (let item = itemAt(index); item; item = itemAt(++index)) normalizeListStart(editor, [item, [...parent, index]])
  return index - from
}
