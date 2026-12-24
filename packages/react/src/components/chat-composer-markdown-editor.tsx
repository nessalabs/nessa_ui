"use client"

import * as React from "react"
import { Extension, textblockTypeInputRule, type NodeViewProps, type Editor, type JSONContent } from "@tiptap/core"
import { EditorContent, NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor } from "@tiptap/react"
import { closeHistory } from "@tiptap/pm/history"
import { Plugin, PluginKey, Selection } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import { Slice, type Node as ProseMirrorNode } from "@tiptap/pm/model"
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
import { ChatComposerChipView } from "./chat-composer-editor-chip"
import { createChipExtension, maybeChip, opensMessage } from "./chat-composer-chip-extension"
import { blockMarks, chipNode, chipNodeName, markdownLiteral, recognizeWords } from "./chat-composer-chip-model"
import { chipForWord, type ChipRule } from "./chat-composer-chips"
import { ChatComposerContext, requestComposerSubmit, scanTriggerToken, type ChatComposerInputAdapter } from "./chat-composer"
import type { ChatComposerChip, ChatComposerContent, ChatComposerEditorHandle, ChatComposerEditorProps } from "./chat-composer-editor"

/** An empty structured block already has visible formatting; only plain input needs a hint. */
function showsPlaceholder(editor: Editor): boolean {
  const { doc } = editor.state
  return doc.childCount === 1 && doc.firstChild?.type.name === "paragraph" && doc.firstChild.content.size === 0
}

const MarkdownChipCallbacks = React.createContext<Pick<ChatComposerEditorProps, "onChipPress" | "onChipHoverChange" | "disabled">>({})

function MarkdownChipView({ node, editor }: NodeViewProps) {
  const callbacks = React.useContext(MarkdownChipCallbacks)
  // The caret was placed while this pill was still an empty box. WebKit keeps
  // drawing it there until the selection is set again.
  React.useLayoutEffect(() => {
    if (editor.isDestroyed || !editor.view.hasFocus() || editor.view.composing) return
    const selection = editor.view.dom.ownerDocument.getSelection()
    if (!selection?.isCollapsed || selection.rangeCount === 0) return
    const range = selection.getRangeAt(0)
    selection.removeAllRanges()
    selection.addRange(range)
  }, [editor])
  return <NodeViewWrapper as="span" className="inline-flex max-w-full" contentEditable={false} data-chip-id={node.attrs.chip.id}>
    <ChatComposerChipView chip={node.attrs.chip} onPress={callbacks.onChipPress} onHoverChange={callbacks.onChipHoverChange} />
  </NodeViewWrapper>
}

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
  const { disabled } = React.useContext(MarkdownChipCallbacks)
  return <NodeViewWrapper data-slot="chat-composer-code-block" className="my-2">
    <CodeEditor language={node.attrs.language || "text"} disabled={disabled}
      onLanguageChange={(language) => updateAttributes({ language: language === "text" ? "" : language })}>
      <pre className="m-0 min-h-14 bg-transparent!"><NodeViewContent<"code"> as="code" className={node.attrs.language ? `language-${node.attrs.language}` : undefined} /></pre>
    </CodeEditor>
  </NodeViewWrapper>
}

/** Stands for a literal `<` while Markdown is parsed, so a pasted tag stays text instead of vanishing as HTML. */
const literalAngle = "\ue000"
/** Marks the start of text pasted inside a line, where `#` or `1.` is not a new block. */
const lineText = "\ue001"
const chipToken = /NESSACHIP[a-f0-9]+END/g
const textToken = /NESSATEXT[a-f0-9]+END/g
const mintToken = (kind: string) => `NESSA${kind}${crypto.randomUUID().replaceAll("-", "")}END`

/** What this page's composers last copied, so a paste of the same text keeps its chips; `plain` is its text for a code block. */
let lastCopied: { text: string; plain: string; slice: { content?: JSONContent[] } | null } | null = null

/** Rewrites every text run; `rewrite` answers with the nodes that replace it, told whether it stands in a code block. */
function mapText(node: JSONContent, rewrite: (node: JSONContent, block: boolean) => JSONContent[]): JSONContent {
  if (!node.content) return node
  return { ...node, content: node.content.flatMap((child) => child.type === "text"
    ? rewrite(child, node.type === "codeBlock")
    : [mapText(child, rewrite)]) }
}

const marksOf = (node: JSONContent) => node.marks ?? []
const isCode = (node: JSONContent) => marksOf(node).some((mark) => mark.type === "code")
/** The character each kind of formatting is written with, which cannot stand beside it as itself. */
const formattingMarks: Record<string, string> = { bold: "*", italic: "*", strike: "~", code: "`" }

/** Props shared with the plain editor, with Markdown parsing and serialization semantics. */
export interface ChatComposerMarkdownEditorProps extends ChatComposerEditorProps {
  /** Initial Markdown draft and ordered chips, restored once on mount without adding spaces. Remount to edit a different draft. */
  defaultContent?: ChatComposerContent
  /**
   * Which words become pills, and what each shows: `[...githubChips, skillChip, fileChip, yourOwn]`.
   * The first rule that matches a word is used. Words are looked at when they are pasted, restored, or finished
   * with a space. The draft keeps the word itself, so what is sent is the same with or without the pill.
   */
  chips?: readonly ChipRule[]
  /** Layout and presentation classes for the editor container. */
  className?: string
  /** React styles for the editor container, including dimensions and spacing. */
  style?: React.CSSProperties
}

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
  const context = React.useContext(ChatComposerContext)
  const latest = React.useRef({ props, context })
  latest.current = { props, context }
  const recognize = React.useCallback((word: string, first: boolean) => chipForWord(latest.current.props.chips ?? [], word, first), [])
  const extensions = React.useMemo(() => [
    StarterKit.configure({ codeBlock: false, trailingNode: false, link: false, hardBreak: { keepMarks: false } }),
    Link.extend({
      // Text typed after a link is not part of it: the address would not follow.
      inclusive: false,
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
    createChipExtension(MarkdownChipView, recognize),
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
            if (latest.current.context.submitOnEnter) return submit()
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
  ], [])
  const editor = useEditor({
    extensions, immediatelyRender: false,
    editable: !props.disabled,
    editorProps: {
      clipboardTextSerializer: (slice) => {
        const plain = slice.content.textBetween(0, slice.content.size, "\n", (leaf) => leaf.attrs.chip?.textValue ?? leaf.attrs.chip?.label ?? "\n")
        const only = slice.content.childCount === 1 ? slice.content.firstChild : null
        // Part of a code block is copied as its characters, not as a block of its own.
        const text = only?.type.name === "codeBlock" && slice.openStart > 0 ? plain : readContent({ type: "doc", content: slice.content.toJSON() }).text
        lastCopied = { text, plain, slice: slice.toJSON() }
        return text
      },
      handleDOMEvents: {
        keydown: (view, event) => {
          // Escape belongs to the surrounding pane/dialog rather than node selection.
          if (event.key === "Escape" && !event.isComposing) return true
          const { empty, from, $from } = view.state.selection
          if (event.isComposing || event.key !== "Backspace" || !empty || from !== 1 || $from.parent.type.name !== "paragraph") return false
          const removers = view.dom.closest("form")?.querySelectorAll<HTMLButtonElement>('[data-slot="chat-composer-attachments"] [data-slot="chat-composer-attachment-remove"]')
          const trailing = removers?.item(removers.length - 1)
          if (!trailing) return false
          event.preventDefault()
          if (!event.repeat) trailing.click()
          return true
        },
      },
      handlePaste: (_view, event) => {
        const { onPasteAttachment, pasteAttachmentMinLength = 500, onPasteFiles } = latest.current.props
        const text = event.clipboardData?.getData("text/plain") ?? ""
        if (text && _view.state.selection.$from.parent.type.name === "codeBlock") {
          _view.dispatch(_view.state.tr.insertText(text === lastCopied?.text ? lastCopied.plain : text))
          return true
        }
        if (text && onPasteAttachment && text.length >= pasteAttachmentMinLength) onPasteAttachment(text)
        else if (text) insertMarkdown(text)
        else onPasteFiles?.(Array.from(event.clipboardData?.files ?? []))
        return true
      },
      handleDrop: (view, event) => {
        if (event.dataTransfer?.files.length) return true
        if (view.dragging) return false
        const text = event.dataTransfer?.getData("text/plain")
        if (!text) return true
        const current = editorRef.current
        const point = current?.view.posAtCoords({ left: event.clientX, top: event.clientY })
        if (point) current?.commands.setTextSelection(point.pos)
        if (current?.state.selection.$from.parent.type.name === "codeBlock") current.view.dispatch(current.state.tr.insertText(text))
        else insertMarkdown(text)
        return true
      },
    },
    onUpdate: ({ editor: current }) => {
      current.view.dom.dataset.empty = String(showsPlaceholder(current))
      latest.current.props.onContentChange?.(readContent())
    },
  })
  const editorRef = React.useRef(editor)
  editorRef.current = editor

  const initialContent = React.useRef(props.defaultContent)
  const initialized = React.useRef(false)
  React.useLayoutEffect(() => {
    if (!editor?.markdown || initialized.current) return
    initialized.current = true
    const content = initialContent.current
    if (!content) return
    const chips = new Map<string, ChatComposerChip>()
    const source = content.parts.length ? content.parts.map((part) => {
      if (part.type === "text") return part.text
      const token = mintToken("CHIP")
      chips.set(token, part.chip)
      return token
    }).join("") : content.text
    editor.chain().setContent(parseMarkdown(source, { chips, draft: true }), { emitUpdate: false }).command(({ tr }) => { tr.setMeta("addToHistory", false); return true }).run()
    editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  }, [editor])

  /**
   * Parses Markdown into the document's shape, with its tokens and recognized words as chips and its tags as text.
   * A `draft` this editor wrote may hold the two tags its serializer falls back to; anywhere else they are text.
   */
  function parseMarkdown(source: string, { chips, opens = true, draft = false }: { chips?: ReadonlyMap<string, ChatComposerChip>; opens?: boolean; draft?: boolean }): JSONContent {
    const tags = draft ? /<(?!https?:|mailto:|\/?(?:em|strong)>)/g : /<(?!https?:|mailto:)/g
    const marked = editorRef.current!.markdown!.parse(source.replace(tags, literalAngle))
    const parsed: JSONContent = JSON.parse(JSON.stringify(marked).replaceAll(literalAngle, "<").replace(lineText, ""))
    let first = opens
    const text = (node: JSONContent, value: string): JSONContent[] => value ? [{ ...node, text: value }] : []
    return mapText(parsed, (node, block) => {
      const value = node.text ?? ""
      if (block) {
        first = false
        // A code block holds only characters, so a chip in it is its text.
        return text(node, value.replace(chipToken, (token) => chips?.get(token)?.textValue ?? chips?.get(token)?.label ?? token))
      }
      const nodes: JSONContent[] = []
      let offset = 0
      const words = (run: string) => {
        const parts = recognizeWords(run, (word, opening) => maybeChip(marksOf(node), word) ? recognize(word, opening) : null, first)
        if (run.trim()) first = false
        for (const part of parts) {
          nodes.push(...(part.chip ? [{ type: chipNodeName, attrs: { chip: part.chip }, marks: marksOf(node).filter((mark) => mark.type !== "link") }] : text(node, part.text)))
        }
      }
      for (const match of value.matchAll(chipToken)) {
        const chip = chips?.get(match[0])
        if (!chip) continue
        words(value.slice(offset, match.index))
        nodes.push({ type: chipNodeName, attrs: { chip }, marks: node.marks })
        first = false
        offset = match.index + match[0].length
      }
      words(value.slice(offset))
      return nodes
    })
  }

  /** Inserts Markdown where the caret is: its first and last lines join the line it lands in. */
  function insertMarkdown(source: string) {
    const current = editorRef.current
    if (!current?.markdown) return
    const { schema, selection, tr } = current.state
    let slice: Slice
    if (source === lastCopied?.text) {
      // A pasted chip is another chip: it takes an identity of its own.
      const renew = (node: JSONContent): JSONContent => node.type === chipNodeName
        ? { ...node, attrs: { chip: { ...node.attrs?.chip, id: crypto.randomUUID() } } }
        : { ...node, content: node.content?.map(renew) }
      slice = Slice.fromJSON(schema, { ...lastCopied.slice, content: lastCopied.slice?.content?.map(renew) })
    } else {
      const inLine = selection.$from.parentOffset > 0 && !source.includes("\n")
      const doc = schema.nodeFromJSON(parseMarkdown(inLine ? lineText + source : source, { opens: opensMessage(current.state.doc, selection.from) }))
      const joins = (node: ProseMirrorNode | null) => node?.type.name === "paragraph" ? 1 : 0
      slice = new Slice(doc.content, joins(doc.firstChild), joins(doc.lastChild))
    }
    current.view.dispatch(closeHistory(tr.replaceSelection(slice).scrollIntoView()))
  }

  /** Serializes through the Markdown schema, retaining ordered chip parts and raw payloads. */
  function readContent(document?: JSONContent): ChatComposerContent {
    const current = editorRef.current
    if (!current?.markdown) return { text: "", parts: [] }
    const chips = new Map<string, ChatComposerChip>()
    const texts = new Map<string, string>()
    // The serializer escapes every special character and entity; text it never sees comes back as it was typed.
    const visit = (node: JSONContent, block = blockMarks("")): JSONContent => {
      if (node.type === "codeBlock") return node
      if (node.type === chipNodeName && node.attrs) {
        const token = mintToken("CHIP")
        chips.set(token, node.attrs.chip)
        return { type: "text", text: token, marks: node.marks }
      }
      if (node.type === "text" && node.text && !isCode(node)) {
        // Spaces around a run decide where bold and italic may close, so they stay in sight.
        const run = node.text.trim()
        const at = node.text.length - node.text.trimStart().length
        if (!/[\\`*_[\]~&<>:]/.test(run)) return node
        const token = mintToken("TEXT")
        // An address on its own is its own link: sent as pasted, not as `[address](address)`.
        const address = node.marks?.find((mark) => mark.type === "link")?.attrs?.href === node.text
        texts.set(token, address ? run : markdownLiteral(run, block))
        if (address) return { ...node, text: token, marks: node.marks?.filter((mark) => mark.type !== "link") }
        return { ...node, text: node.text.slice(0, at) + token + node.text.slice(at + run.length) }
      }
      if (!node.content) return node
      const inline = node.content.some((child) => child.type === "text" || child.type === chipNodeName)
      const marks = inline ? blockMarks(
        node.content.map((child) => child.text ?? (child.type === "hardBreak" ? "\n" : "\ufffc")).join(""),
        node.content.flatMap((child) => marksOf(child).map((mark) => formattingMarks[mark.type] ?? "")),
      ) : block
      return { ...node, content: node.content.map((child) => visit(child, marks)) }
    }
    const markdown = current.markdown.serialize(visit(document ?? current.getJSON())).replace(textToken, (token) => texts.get(token) ?? token)
    const parts: ChatComposerContent["parts"] = []
    let offset = 0
    for (const match of markdown.matchAll(chipToken)) {
      const chip = chips.get(match[0])
      if (!chip) continue
      if (match.index > offset) parts.push({ type: "text", text: markdown.slice(offset, match.index) })
      parts.push({ type: "chip", chip: { ...chip, textValue: chip.textValue ?? chip.label } })
      offset = match.index + match[0].length
    }
    if (offset < markdown.length) parts.push({ type: "text", text: markdown.slice(offset) })
    return { text: parts.map((part) => part.type === "text" ? part.text : part.chip.textValue).join(""), parts }
  }

  React.useImperativeHandle<ChatComposerEditorHandle | null, ChatComposerEditorHandle | null>(props.ref, () => editor ? ({
    focus: () => { editor?.commands.focus() },
    clear: () => { editor?.commands.clearContent() },
    insertText: (text) => { if (!latest.current.props.disabled) insertMarkdown(text) },
    insertChip: (chip) => {
      if (latest.current.props.disabled) return
      const { state, view } = editor
      const spaced = /^\s/.test(state.selection.$to.nodeAfter?.text ?? "")
      const nodes = [chipNode(state.schema, chip), ...(spaced ? [] : [state.schema.text(" ")])]
      const { from, to } = state.selection
      const tr = closeHistory(state.tr.replaceWith(from, to, nodes))
      // The caret is past the space either way, ready for the next word.
      const end = tr.mapping.map(to) + (spaced ? 1 : 0)
      view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(end), -1)).scrollIntoView())
      view.focus()
    },
    getContent: readContent,
  }) : null, [editor])

  React.useLayoutEffect(() => {
    if (!editor) return
    const token = (trigger: string) => {
      const { empty, $from, from } = editor.state.selection
      if (!empty || !$from.parent.isTextblock) return null
      const text = $from.parent.textBetween(0, $from.parentOffset, "", "\ufffc")
      const found = scanTriggerToken(text, text.length, trigger)
      return found ? { start: from - text.length + found.start, query: found.query } : null
    }
    const adapter: ChatComposerInputAdapter = {
      element: editor.view.dom,
      readToken: (trigger) => { const value = token(trigger); return value ? { key: String(value.start), query: value.query } : null },
      hasTokenAnchor: (trigger, key) => { const start = Number(key); return start >= 0 && start + trigger.length <= editor.state.doc.content.size && editor.state.doc.textBetween(start, start + trigger.length) === trigger },
      replaceToken: (trigger, replacement) => { const found = token(trigger); if (found) editor.chain().focus().insertContentAt({ from: found.start, to: editor.state.selection.from }, replacement ? { type: "text", text: replacement } : []).run() },
      insertText: (text) => { editor.chain().focus().insertContent({ type: "text", text }).run() },
      deleteBackward: () => { editor.commands.focus(); editor.view.dom.ownerDocument.execCommand("delete") },
    }
    context.registerInput(adapter)
    return () => context.registerInput(null)
  }, [editor, context.registerInput])

  const { defaultContent: _defaultContent, chips: _chips, className, style, maxHeight = 240, scrollbar = false, disabled, placeholder, "aria-label": label, ref: _ref, onContentChange: _change, onChipPress: _press, onChipHoverChange: _hover, onPasteAttachment: _pasteAttachment, pasteAttachmentMinLength: _minPaste, onPasteFiles: _files, onPaste, onDrop, onKeyDown, onPasteCapture, onDropCapture, onKeyDownCapture, ...rest } = props
  const textboxKeys = new Set(["id", "title", "tabIndex", "spellCheck", "autoCapitalize", "autoCorrect", "autoComplete", "inputMode", "lang", "dir"])
  const textboxAttributes = Object.fromEntries(Object.entries(rest).filter(([key]) => key.startsWith("aria-") || key.startsWith("data-") || textboxKeys.has(key)).map(([key, value]) => [key.toLowerCase(), value == null ? "" : String(value)]))
  const containerProps = Object.fromEntries(Object.entries(rest).filter(([key]) => !key.startsWith("aria-") && !key.startsWith("data-") && !textboxKeys.has(key)))
  const attributesKey = JSON.stringify(textboxAttributes)
  const cap = context.constrained ? (style?.maxHeight ?? (context.composerMaxHeight === undefined ? maxHeight : undefined)) : maxHeight
  React.useLayoutEffect(() => {
    if (!editor) return
    editor.setEditable(!disabled, false)
    editor.setOptions({ editorProps: { attributes: {
      ...JSON.parse(attributesKey),
      "data-slot": "chat-composer-editor", role: "textbox", "aria-label": label ?? "Message", "aria-multiline": "true", "aria-disabled": String(!!disabled),
      "data-placeholder": placeholder ?? "", "data-empty": String(showsPlaceholder(editor)),
      class: cn("relative [&[data-empty=true]]:before:absolute [&[data-empty=true]]:before:pointer-events-none [&[data-empty=true]]:before:text-muted-foreground [&[data-empty=true]]:before:content-[attr(data-placeholder)] min-w-0 w-full overflow-y-auto whitespace-pre-wrap break-words border-0 bg-transparent px-1 py-1 font-sans nessa-text-4 text-foreground outline-none",
        "[&_p]:min-h-[1lh] [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_h1]:text-[1.428571em] [&_h2]:text-[1.285714em] [&_h3]:text-[1.142857em] [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_h4]:font-semibold [&_h5]:font-semibold [&_h6]:font-semibold [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-3 [&_a]:underline [&_code]:rounded [&_code]:bg-muted [&_code]:font-mono [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:whitespace-pre-wrap [&_pre_code]:block [&_pre_code]:bg-transparent [&_pre_code]:rounded-none [&_table]:w-full [&_td]:border [&_td]:border-hairline [&_td]:p-2 [&_th]:border [&_th]:border-hairline [&_th]:p-2 [&_th]:bg-muted [&_ul[data-type=taskList]]:list-none [&_ul[data-type=taskList]]:pl-0 [&_li[data-type=taskItem]]:flex [&_li[data-type=taskItem]]:gap-2",
        !scrollbar && "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden", context.constrained ? "min-h-0 max-h-full" : "min-h-14", disabled && "cursor-not-allowed opacity-50"),
    } } })
    const dom = editor.view.dom
    dom.style.maxHeight = "inherit"
    dom.style.height = "100%"
  }, [editor, disabled, label, placeholder, context.constrained, context.size, scrollbar, attributesKey])
  const chipCallbacks = React.useMemo(() => ({ onChipPress: props.onChipPress, onChipHoverChange: props.onChipHoverChange, disabled: props.disabled }), [props.onChipPress, props.onChipHoverChange, props.disabled])
  return <MarkdownChipCallbacks.Provider value={chipCallbacks}><EditorContent editor={editor} data-slot="chat-composer-markdown-editor" className={cn("min-w-0 flex-1", context.constrained && "min-h-0 overflow-hidden", className)} style={{ maxHeight: cap, ...style }} {...containerProps} onPasteCapture={(event) => { onPasteCapture?.(event); if (!event.defaultPrevented) onPaste?.(event) }} onDropCapture={(event) => { onDropCapture?.(event); if (!event.defaultPrevented) onDrop?.(event) }} onKeyDownCapture={(event) => { onKeyDownCapture?.(event); if (!event.defaultPrevented) onKeyDown?.(event) }} /></MarkdownChipCallbacks.Provider>
}
