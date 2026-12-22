import { ElementApi, TextApi, type Descendant, type SlateEditor, type TElement } from "platejs"
import { differing } from "./splices"

const derived = new Set(["id", "listStart"])
const unwritten = new Set([...derived, "children", "text"])

/** Writes what a node is, leaving out what the editor works out by itself. */
export function keyOf(node: Descendant): string {
  const props = Object.entries(node).filter(([key, value]) => key !== "children" && !derived.has(key) && value !== undefined).sort(([left], [right]) => left < right ? -1 : 1)
  return JSON.stringify(props) + (TextApi.isText(node) ? "" : `[${(node.children as Descendant[]).map(keyOf).join()}]`)
}

function propsOf(node: Descendant): Record<string, unknown> {
  return Object.fromEntries(Object.entries(node).filter(([key, value]) => !unwritten.has(key) && value !== undefined))
}

/** Pairs equal items in order: the ends first, then the longest common run of the rest when it is small. */
function pairs(left: readonly string[], right: readonly string[]): [number, number][] {
  const result: [number, number][] = []
  let head = 0
  while (head < left.length && head < right.length && left[head] === right[head]) result.push([head, head++])
  let tail = 0
  while (tail < Math.min(left.length, right.length) - head && left[left.length - 1 - tail] === right[right.length - 1 - tail]) tail++
  const rows = left.length - head - tail
  const columns = right.length - head - tail
  if (rows && columns && rows * columns <= 40_000) {
    const best = Array.from({ length: rows + 1 }, () => new Uint32Array(columns + 1))
    for (let row = rows - 1; row >= 0; row--) for (let column = columns - 1; column >= 0; column--)
      best[row][column] = left[head + row] === right[head + column] ? best[row + 1][column + 1] + 1 : Math.max(best[row + 1][column], best[row][column + 1])
    for (let row = 0, column = 0; row < rows && column < columns;) {
      if (left[head + row] === right[head + column]) result.push([head + row++, head + column++])
      else if (best[row + 1][column] >= best[row][column + 1]) row++
      else column++
    }
  }
  for (let index = tail; index > 0; index--) result.push([left.length - index, right.length - index])
  return result
}

/** Tells whether one node can become the other without being replaced. */
function sameKind(left: Descendant, right: Descendant) {
  if (TextApi.isText(left) || TextApi.isText(right))
    return TextApi.isText(left) && TextApi.isText(right) && keyOf({ ...left, text: "" }) === keyOf({ ...right, text: "" })
  return left.type === right.type
}

/**
 * Changes the nodes at `parent[index…]` from what `before` showed to what `after` shows, one small operation at a time.
 * Nodes that are equal in `before` and `after` are left as the person has them.
 * O(n) in the nodes, and O(a·b) for a run of a changed nodes that became b.
 */
export function mergeNodes(editor: SlateEditor, parent: number[], index: number, held: readonly Descendant[], before: readonly Descendant[], after: readonly Descendant[]) {
  const base = before.length === held.length ? before : held
  const matched = pairs(base.map(keyOf), after.map(keyOf))
  let at = index
  let left = 0
  let right = 0
  const change = (toLeft: number, toRight: number) => {
    while (left < toLeft || right < toRight) {
      const path = [...parent, at]
      if (left < toLeft && right < toRight && sameKind(held[left], after[right])) {
        update(editor, path, held[left], base[left], after[right])
        left++
        right++
        at++
      } else if (left < toLeft && (toLeft - left > toRight - right || right >= toRight)) {
        editor.tf.apply({ type: "remove_node", path, node: held[left++] })
      } else {
        editor.tf.apply({ type: "insert_node", path, node: structuredClone(after[right++]) })
        at++
      }
    }
  }
  for (const [toLeft, toRight] of matched) {
    change(toLeft, toRight)
    left++
    right++
    at++
  }
  change(held.length, after.length)
}

function update(editor: SlateEditor, path: number[], held: Descendant, before: Descendant, after: Descendant) {
  if (TextApi.isText(held) || TextApi.isText(after)) {
    if (!TextApi.isText(held) || !TextApi.isText(after)) return
    const splice = differing(held.text, after.text)
    if (!splice) return
    if (splice.remove) editor.tf.apply({ type: "remove_text", path, offset: splice.at, text: held.text.slice(splice.at, splice.at + splice.remove) })
    if (splice.insert) editor.tf.apply({ type: "insert_text", path, offset: splice.at, text: splice.insert })
    return
  }
  const old = propsOf(held)
  const next = propsOf(after)
  const properties: Record<string, unknown> = {}
  const newProperties: Record<string, unknown> = {}
  for (const key of new Set([...Object.keys(old), ...Object.keys(next)])) {
    if (JSON.stringify(old[key]) === JSON.stringify(next[key])) continue
    if (key in old) properties[key] = old[key]
    if (key in next) newProperties[key] = next[key]
  }
  if (Object.keys(properties).length || Object.keys(newProperties).length) editor.tf.apply({ type: "set_node", path, properties, newProperties })
  const base = ElementApi.isElement(before) && before.type === held.type ? before.children : held.children
  mergeNodes(editor, path, 0, held.children as Descendant[], base as Descendant[], (after as TElement).children as Descendant[])
}
