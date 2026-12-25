import { BaseBlockquotePlugin, BaseBoldPlugin, BaseCodePlugin, BaseH1Plugin, BaseH2Plugin, BaseH3Plugin, BaseH4Plugin, BaseH5Plugin, BaseH6Plugin, BaseItalicPlugin, BaseStrikethroughPlugin } from "@platejs/basic-nodes"
import { BaseCodeBlockPlugin } from "@platejs/code-block"
import { BaseIndentPlugin, setIndent } from "@platejs/indent"
import { BaseLinkPlugin } from "@platejs/link"
import { BaseListPlugin, toggleList } from "@platejs/list"
import { MarkdownPlugin } from "@platejs/markdown"
import { BaseTablePlugin } from "@platejs/table"
import { createSlateEditor, createSlatePlugin, type SlateEditor } from "platejs"
import { countItems, countsOneItem } from "../list-numbers"
import { documentRemarkPlugins } from "../remark"

/** Creates the document editor without a browser, for tests. */
export function headlessEditor(): SlateEditor {
  return createSlateEditor({
    plugins: [
      BaseBlockquotePlugin, BaseBoldPlugin, BaseCodePlugin, BaseItalicPlugin, BaseStrikethroughPlugin,
      BaseH1Plugin, BaseH2Plugin, BaseH3Plugin, BaseH4Plugin, BaseH5Plugin, BaseH6Plugin,
      BaseCodeBlockPlugin, BaseIndentPlugin, BaseLinkPlugin, BaseListPlugin.configure({ options: { getSiblingListOptions: countsOneItem } }).overrideEditor(countItems), BaseTablePlugin,
      createSlatePlugin({ key: "img", node: { isElement: true, isVoid: true } }),
      MarkdownPlugin.configure({ options: { remarkPlugins: documentRemarkPlugins } }),
    ],
  }) as SlateEditor
}

/** A small repeatable source of random numbers. */
export function chance(seed: number) {
  let state = seed >>> 0
  const next = () => {
    state = state + 0x6d2b79f5 >>> 0
    let mixed = Math.imul(state ^ state >>> 15, 1 | state)
    mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed
    return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296
  }
  return { next, below: (limit: number) => Math.floor(next() * limit), pick: <T,>(items: readonly T[]) => items[Math.floor(next() * items.length)] }
}

export const sampleDocuments = [
  "# Trip to Lisbon\n\nWe land on *Friday* and stay **three nights**.\n\n- Pack flat shoes\n- Book the tram\n  - Line 28\n- [ ] Ask Maya\n\n> Bring sun cream.\n\nThe end.\n",
  "Plan\n====\n\n* one\n* two\n\n  loose\n\n1. first\n2. second\n\n| Day | Who |\n| :-- | --: |\n| Fri | Tom |\n| Sat |  |\n\n```js\nconst a = 1\n\nconst b = 2\n```\n\nafter\n",
  "Emoji 😀👩‍👩‍👧 and 日本語 and العربية.\n\nSoft\nwrapped line  \nhard break.\n\n---\n\n<div class=\"x\">\n**raw**\n</div>\n\n[ref]: https://a.b \"T\"\n\nSee [ref] and [^1] and ![pic](https://a.b/c.png).\n\n[^1]: a note\n",
  "",
  "one line",
  "\n\n  Indented start\n\n\n\nmany blanks\n\n\n",
  "- a\n\n  ```js\n  x\n  y\n  ```\n\n  | h | i |\n  | - | - |\n  | c |  |\n- b\n\n  second\n\n1. ```\n   z\n   ```\n2. - deep\n3. > said\n",
  "[![badge](https://a.b/c.svg)](https://a.b) and [text ![pic](https://a.b/d.png) more](https://a.b)\n\n1. one\n1. two\n\n   more\n7. three\n\n    code after a list\n\ntext\n",
  "- [ ] done\n- [ ]\n- [x]\n  - [ ] below\n",
  "- Pack\n- Book\n  - &#8203;\n\n> said\n>\n> &#8203;\n\n3. one\n\n   ```sh\n   run\n   ```\n\n4. two\n   > quoted\n5. three\n   - under\n",
  "Windows\r\nlines\r\n\r\n- a\r\n- b\r\n",
]

/** How many random stories a property test tells. Set LIVE_EDIT_SEEDS for a longer run. */
export const seeds = Number(process.env.LIVE_EDIT_SEEDS ?? 100)

export const words = ["x", " ", "word ", "*", "_a_", "**", "#", "- ", "1. ", "`", "[", "](", "😀", "é", "日", "<b>", "|", "\\", "&amp;", "http://a.b "]

/** Makes one change a person could make. */
export function randomEdit(editor: SlateEditor, random: ReturnType<typeof chance>) {
  const leaves = [...editor.api.nodes({ at: [], match: node => typeof (node as { text?: unknown }).text === "string" })]
    .filter(([, path]) => !["hr", "img"].includes((editor.api.parent(path)?.[0] as { type?: string })?.type ?? ""))
  if (!leaves.length) return
  const [leaf, path] = random.pick(leaves)
  const offset = random.below((leaf as { text: string }).text.length + 1)
  editor.tf.select({ path, offset })
  const kind = random.below(14)
  if (kind < 6) editor.tf.insertText(random.pick(words))
  else if (kind === 6) editor.tf.insertBreak()
  else if (kind === 7) editor.tf.deleteBackward("character")
  else if (kind === 8) editor.tf.deleteForward("character")
  else if (kind === 9) {
    const [other, otherPath] = random.pick(leaves)
    editor.tf.select({ anchor: { path, offset }, focus: { path: otherPath, offset: random.below((other as { text: string }).text.length + 1) } })
    if (random.next() < 0.5) editor.tf.toggleMark(random.pick(["bold", "italic", "code"]))
    else if (random.next() < 0.4) editor.tf.deleteFragment()
  } else if (kind === 10) editor.tf.setNodes({ type: random.pick(["p", "h2", "h3"]) }, { match: node => (node as { type?: string }).type === "p" })
  else if (kind > 11) setIndent(editor, { offset: kind === 12 ? 1 : -1 })
  else toggleList(editor, { listStyleType: random.pick(["disc", "decimal", "todo"]) })
}
