"use client"

import * as React from "react"
import { Extension, textblockTypeInputRule, type NodeViewProps, type JSONContent } from "@tiptap/core"
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import type { Node as ProseMirrorNode } from "@tiptap/pm/model"
import { useCodeSyntax, type CodeSyntaxToken } from "./code-editor-syntax"
import CodeBlock from "@tiptap/extension-code-block"
import StarterKit from "@tiptap/starter-kit"
import { Markdown } from "@tiptap/markdown"
import TaskList from "@tiptap/extension-task-list"
import TaskItem from "@tiptap/extension-task-item"
import { TableKit } from "@tiptap/extension-table"
import Image from "@tiptap/extension-image"
import Link from "@tiptap/extension-link"
import { cn } from "@/lib/utils"
import { CodeEditor } from "./code-editor"
import { blockMarks, markdownLiteral } from "./chat-composer-chip-model"
import { requestComposerSubmit } from "./chat-composer"
import { ChipCallbacks, ComposerSurface, mintToken, type ComposerFormat } from "./chat-composer-surface"
import type { ChatComposerEditorProps } from "./chat-composer-editor"

const codeSyntaxKey = new PluginKey("composerCodeSyntax")

/** Colors immutable code nodes without replacing editable DOM or changing draft content. */
function codeSyntaxPlugin() {
  const cache = new WeakMap<ProseMirrorNode, readonly CodeSyntaxToken[]>()
  return new Plugin({
    key: codeSyntaxKey,
    state: {
      init: () => 0,
      apply(tr, version) {
        const update = tr.getMeta(codeSyntaxKey) as { node: ProseMirrorNode; tokens: readonly CodeSyntaxToken[] | null } | undefined
        if (!update) return version
        if (update.tokens) cache.set(update.node, update.tokens)
        else cache.delete(update.node)
        return version + 1
      },
    },
    props: {
      decorations(state) {
        const decorations: Decoration[] = []
        state.doc.descendants((node, pos) => {
          if (node.type.name !== "codeBlock") return
          for (const token of cache.get(node) ?? []) {
            if (!token.content.length) continue
            decorations.push(Decoration.inline(pos + 1 + token.offset, pos + 1 + token.offset + token.content.length, {
              class: "nessa-code-token",
              style: `--code-light:${token.light};--code-dark:${token.dark}`,
            }))
          }
          return false
        })
        return DecorationSet.create(state.doc, decorations)
      },
    },
  })
}

/** Keeps editable code in ProseMirror while the language label stays outside the draft. */
function MarkdownCodeView({ node, editor, updateAttributes }: NodeViewProps) {
  const { tokens } = useCodeSyntax(node.textContent, node.attrs.language || "text")
  React.useEffect(() => {
    if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(codeSyntaxKey, { node, tokens }).setMeta("addToHistory", false))
  }, [editor, node, tokens])
  const { disabled } = React.useContext(ChipCallbacks)
  return <NodeViewWrapper data-slot="chat-composer-code-block" className="my-2">
    <CodeEditor language={node.attrs.language || "text"} disabled={disabled}
      onLanguageChange={(language) => updateAttributes({ language: language === "text" ? "" : language })}>
      <pre className="m-0 min-h-14 bg-transparent!"><NodeViewContent<"code"> as="code" className={cn(node.attrs.language && `language-${node.attrs.language}`)} /></pre>
    </CodeEditor>
  </NodeViewWrapper>
}

/** Two characters the source does not hold, to stand in it for others while it is parsed. */
function spareCharacters(source: string): string[] {
  const spare: string[] = []
  for (let code = 0xe000; spare.length < 2; code++) if (!source.includes(String.fromCharCode(code))) spare.push(String.fromCharCode(code))
  return spare
}
/** Whether a `<` opens a link's address, as in `[file](<my file.md>)`. */
const opensAddress = (source: string, at: number) =>
  source.startsWith("](", at - 2) && source.lastIndexOf("[", at - 2) >= 0 && /^<[^<>\n]*>(?:\)|\s)/.test(source.slice(at))
/** Whether Markdown finds this whole address, and no less, where it stands without any link syntax. */
function standsAlone(address: string): boolean {
  if (!/^https?:\/\/[^\s<>]+$/.test(address) || /[?!.,:;*_~'"]$/.test(address)) return false
  return !address.endsWith(")") || address.split("(").length >= address.split(")").length
}
const chipToken = /^NESSACHIP[a-f0-9]+END$/
const textToken = /NESSATEXT[a-f0-9]+END/g

const marksOf = (node: JSONContent) => node.marks ?? []
const isCode = (node: JSONContent) => marksOf(node).some((mark) => mark.type === "code")
/** The character each kind of formatting is written with, which cannot stand beside it as itself. */
const formattingMarks: Record<string, string> = { bold: "*", italic: "*", strike: "~", code: "`" }

const markdownFormat: ComposerFormat = {
  extensions: (submitsOnEnter) => [
    StarterKit.configure({ codeBlock: false, trailingNode: false, link: false, hardBreak: { keepMarks: false } }),
    Link.extend({
      // Text typed after a link is not part of it: the address would not follow.
      inclusive: false,
      // An address with a space in it is only an address between angle brackets.
      renderMarkdown: (node, helpers) => {
        const { href = "", title } = node.attrs ?? {}
        const address = /[\s()]/.test(href) && !standsAlone(href) ? `<${href}>` : href
        return `[${helpers.renderChildren(node)}](${address}${title ? ` "${title}"` : ""})`
      },
    }).configure({ openOnClick: false, markdownLinks: true }),
    CodeBlock.extend({
      addProseMirrorPlugins() { return [...(this.parent?.() ?? []), codeSyntaxPlugin()] },
      addInputRules() {
        return [...(this.parent?.() ?? []), textblockTypeInputRule({ find: /^```$/, type: this.type })]
      },
      addNodeView: () => ReactNodeViewRenderer(MarkdownCodeView),
    }),
    Markdown,
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit,
    Image,
    Extension.create({
      name: "composerKeys", priority: 1100,
      // Formatting closes against a word. After a space the character is itself: `2 * 3 * 4` keeps its stars.
      addProseMirrorPlugins: () => [new Plugin({ props: { handleTextInput: (view, from, to, text) => {
        if (!/^[*_~]$/.test(text) || !/\s$/.test(view.state.doc.resolve(from).parent.textBetween(0, view.state.doc.resolve(from).parentOffset, "", "\ufffc"))) return false
        view.dispatch(view.state.tr.insertText(text, from, to).scrollIntoView())
        return true
      } } })],
      addKeyboardShortcuts() {
        const submit = () => { requestComposerSubmit(this.editor.view.dom.closest("form")); return true }
        const splitHeading = () => this.editor.chain().splitBlock({ keepMarks: false }).command(({ tr, dispatch }) => {
                if (dispatch) tr.setBlockType(tr.selection.from, tr.selection.to, this.editor.schema.nodes.paragraph).setStoredMarks([])
                return true
              }).run()
        const startCodeBlock = () => {
          const { empty, $from } = this.editor.state.selection
          const fence = /^(?:```|~~~)([^\s`~\ufffc]*)$/.exec($from.parent.textContent)
          if (!empty || !fence || $from.parent.type.name !== "paragraph" || $from.parentOffset !== $from.parent.content.size) return false
          return this.editor.chain().deleteRange({ from: $from.start(), to: $from.end() }).setCodeBlock({ language: fence[1] }).run()
        }
        return {
          Backspace: () => {
            const { empty, $from } = this.editor.state.selection
            if (!empty || $from.parentOffset !== 0 || $from.depth < 2) return false
            const itemDepth = $from.depth - 1
            const itemType = $from.node(itemDepth).type.name
            if ((itemType !== "listItem" && itemType !== "taskItem") || $from.index(itemDepth) !== 0) return false
            // Outdent in place before input-rule undo can restore the Markdown marker.
            return this.editor.commands.liftListItem(itemType)
          },
          "Mod-Enter": submit,
          "Ctrl-Enter": submit,
          Enter: () => {
            const { $from } = this.editor.state.selection
            if (startCodeBlock()) return true
            if ($from.parent.type.name === "heading") {
              return splitHeading()
            }
            if ($from.parent.type.name === "codeBlock" || $from.depth > 1) return false
            if (submitsOnEnter()) return submit()
            return this.editor.chain().splitBlock({ keepMarks: false }).unsetAllMarks().run()
          },
          "Shift-Enter": () => {
            if (startCodeBlock()) return true
            const { $from } = this.editor.state.selection
            if ($from.parent.type.name === "codeBlock") return this.editor.commands.insertContent("\n")
            if ($from.parent.type.name === "heading") return splitHeading()
            // Block shortcuts must see a paragraph start, not text after a hard break.
            if ($from.depth === 1 && $from.parent.type.name === "paragraph") {
              return this.editor.chain().splitBlock({ keepMarks: false }).unsetAllMarks().run()
            }
            return this.editor.chain().setHardBreak().unsetAllMarks().run()
          },
        }
      },
    }),
  ],

  // A draft this format wrote may hold the two tags its serializer falls back to; anywhere else they are text.
  read: (editor, source, { draft, inLine }) => {
    const tags = draft ? /<(?!https?:|mailto:|\/?(?:em|strong)>)/g : /<(?!https?:|mailto:)/g
    // One stands for a literal `<`, which would vanish as HTML; the other holds the start of a line where `#` or `1.` is not a new block.
    const [literalAngle, lineText] = spareCharacters(source) as [string, string]
    const marked = editor.markdown!.parse((inLine ? lineText + source : source).replace(tags, (angle, at: number, whole: string) => opensAddress(whole, at) ? angle : literalAngle))
    return JSON.parse(JSON.stringify(marked).replaceAll(literalAngle, "<").replace(lineText, ""))
  },

  write: (editor, document) => {
    const texts = new Map<string, string>()
    // The serializer escapes every special character and entity; text it never sees comes back as it was typed.
    const visit = (node: JSONContent, block = blockMarks(""), opens = false): JSONContent => {
      if (node.type === "codeBlock") return node
      if (node.type === "text" && node.text && !isCode(node)) {
        // Spaces around a run decide where bold and italic may close, so they stay in sight.
        const run = node.text.trim()
        const at = node.text.length - node.text.trimStart().length
        if (chipToken.test(node.text)) return node
        if (!/[\\`*_[\]~&<>:]/.test(run)) return node
        const token = mintToken("TEXT")
        // An address on its own is its own link: sent as pasted, not as `[address](address)`.
        const link = node.marks?.find((mark) => mark.type === "link")
        const address = link?.attrs?.href === node.text && !link?.attrs?.title && standsAlone(node.text)
        // A label ends at its first bare bracket, and a line that opens with `>` is a quote.
        texts.set(token, address ? run : (opens && run.startsWith(">") ? "\\" : "") + markdownLiteral(run, link ? { ...block, bracketed: true } : block))
        if (address) return { ...node, text: token, marks: node.marks?.filter((mark) => mark.type !== "link") }
        return { ...node, text: node.text.slice(0, at) + token + node.text.slice(at + run.length) }
      }
      if (!node.content) return node
      const inline = node.content.some((child) => child.type === "text")
      const marks = inline ? blockMarks(
        node.content.map((child) => (child.text?.replace(chipToken, "\ufffc")) ?? (child.type === "hardBreak" ? "\n" : "\ufffc")).join(""),
        node.content.flatMap((child) => marksOf(child).map((mark) => formattingMarks[mark.type] ?? "")),
      ) : block
      return { ...node, content: node.content.map((child, index, all) => visit(child, marks, inline && (index === 0 || all[index - 1]!.type === "hardBreak"))) }
    }
    return editor.markdown!.serialize(visit(document)).replace(textToken, (token) => texts.get(token) ?? token)
  },
}

/** Props shared with the plain editor, with Markdown parsing and serialization semantics. */
export type ChatComposerMarkdownEditorProps = ChatComposerEditorProps

/**
 * Structured live Markdown input for ChatComposer or PillComposer. Supports headings,
 * inline formatting, links, lists, task lists, quotes, tables and fenced code.
 * Typing three backticks creates a code block immediately; its header selects the language.
 * The shared handle inserts/parses Markdown and emits Markdown draft text with ordered
 * chip payloads. insertText preserves focus; call focus() explicitly to begin typing.
 * Shift+Enter starts a new paragraph in ordinary text, enabling block shortcuts.
 * Enter after headings starts an unformatted paragraph; lists/code
 * retain their editing keys. Mod+Enter submits. Large pastes still use the host's
 * attachment callback. The plain ChatComposerEditor remains independently usable.
 * HTML events run on the container (currentTarget); use the handle for draft content.
 * Paste/drop/key callbacks run before editor defaults and may preventDefault().
 * id, ARIA and keyboard/input attributes belong to the inner textbox.
 */
export function ChatComposerMarkdownEditor(props: ChatComposerMarkdownEditorProps) {
  return <ComposerSurface format={markdownFormat} slot="chat-composer-markdown-editor" {...props} />
}
