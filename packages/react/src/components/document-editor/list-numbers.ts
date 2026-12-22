import { normalizeListStart } from "@platejs/list"
import type { Operation, SlateEditor, TElement } from "platejs"

/** Keeps Plate from counting the items after a changed one, each from within the one before it. That runs out of stack in a list of some hundred items. */
export const countsOneItem = { getNextEntry: () => undefined }

/** Counts the items of a list one after another once a change is applied. Belongs with `countsOneItem`. O(n) in the items after the change. */
export function countItems({ editor, tf: { apply } }: { editor: SlateEditor; tf: { apply: (operation: Operation) => void } }) {
  let counting = false
  return {
    transforms: {
      apply(operation: Operation) {
        apply(operation)
        if (counting || !operation.type.endsWith("_node")) return
        counting = true
        try {
          const { path, newPath } = operation as { path: number[]; newPath?: number[] }
          for (const changed of newPath && operation.type === "move_node" ? [path, newPath] : [path]) countFrom(editor, changed)
        } finally {
          counting = false
        }
      },
    },
  }
}

/** A run of items ends with the first block beside them that is none. */
function countFrom(editor: SlateEditor, path: readonly number[]) {
  if (!path.length) return
  const parent = path.slice(0, -1)
  const first = path[parent.length]
  const itemAt = (index: number) => {
    const holder = parent.length ? editor.api.node(parent)?.[0] as TElement | undefined : editor
    const node = holder?.children?.[index] as TElement | undefined
    return node?.listStyleType ? node : undefined
  }
  let index = itemAt(first) ? first : first + 1
  for (let item = itemAt(index); item; item = itemAt(++index)) normalizeListStart(editor, [item, [...parent, index]])
}
