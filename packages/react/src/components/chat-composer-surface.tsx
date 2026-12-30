"use client"

import * as React from "react"
import type { Editor, Extensions, JSONContent } from "@tiptap/core"
import { EditorContent, NodeViewWrapper, useEditor, type NodeViewProps } from "@tiptap/react"
import { closeHistory } from "@tiptap/pm/history"
import { EditorState, Selection, TextSelection } from "@tiptap/pm/state"
import { Fragment, Slice, type Node as ProseMirrorNode } from "@tiptap/pm/model"
import { cn } from "@/lib/utils"
import { ChatComposerChipView } from "./chat-composer-editor-chip"
import { createChipExtension, maybeChip, opensMessage } from "./chat-composer-chip-extension"
import { chipNode, chipNodeName, recognizeWords } from "./chat-composer-chip-model"
import { chipForWord } from "./chat-composer-chips"
import { ChatComposerContext, scanTriggerToken, type ChatComposerInputAdapter } from "./chat-composer"
import type { ChatComposerChip, ChatComposerContent, ChatComposerEditorHandle, ChatComposerEditorProps } from "./chat-composer-editor"

/** Where parsed text comes from: a draft this editor wrote, or text put in at the caret. */
export interface ComposerSource {
  /** A draft that this format's `write` made. */
  draft: boolean
  /** The text lands inside a line and holds none of its own. */
  inLine: boolean
}

/** What one kind of draft is made of. The surface owns everything else: chips, clipboard, triggers and the draft handle. */
export interface ComposerFormat {
  /** Blocks, marks, history and keys. `submitsOnEnter` is asked at the time of the key. */
  extensions: (submitsOnEnter: () => boolean) => Extensions
  /** Reads draft text into a document. Words like NESSACHIP…END stand for chips and stay words. */
  read: (editor: Editor, source: string, from: ComposerSource) => JSONContent
  /** Writes a document, whose chips are such words, as draft text. */
  write: (editor: Editor, document: JSONContent) => string
}

/** An empty structured block already has visible formatting; only plain input needs a hint. */
function showsPlaceholder(editor: Editor): boolean {
  const { doc } = editor.state
  return doc.childCount === 1 && doc.firstChild?.type.name === "paragraph" && doc.firstChild.content.size === 0
}

export const ChipCallbacks = React.createContext<Pick<ChatComposerEditorProps, "onChipPress" | "onChipHoverChange" | "disabled">>({})

function SurfaceChipView({ node, editor }: NodeViewProps) {
  const callbacks = React.useContext(ChipCallbacks)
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
  return <NodeViewWrapper as="span" className="inline-flex max-w-full" contentEditable={false} data-slot="chat-composer-chip-host" data-chip-id={node.attrs.chip.id}>
    <ChatComposerChipView chip={node.attrs.chip} onPress={callbacks.onChipPress} onHoverChange={callbacks.onChipHoverChange} />
  </NodeViewWrapper>
}

const chipToken = /NESSACHIP[a-f0-9]+END/g
const wordToken = /NESSAWORD[a-f0-9]+END/g
/** What may stand around a word: formatting and punctuation. */
const wrapping = new Set("*_~\"'“”‘’(){}.,;:!?")
/** Inside a word these can only be code, a link, a table, an escape or formatting that has to be read. */
const formatting = /[`|[\]\\*~<>]/
/** Replaces each word of a source that formatting does not touch, given without what stands around it. */
function replaceBareWords(source: string, replace: (word: string) => string | null): string {
  return source.replace(/\S+/g, (run) => {
    let start = 0
    let end = run.length
    while (start < end && wrapping.has(run[start]!)) start++
    while (end > start && wrapping.has(run[end - 1]!)) end--
    const word = run.slice(start, end)
    const replaced = word && !formatting.test(word) ? replace(word) : null
    return replaced === null ? run : run.slice(0, start) + replaced + run.slice(end)
  })
}
/** A word no draft holds by chance, to stand for something while the text around it is read or written. */
export const mintToken = (kind: string) => `NESSA${kind}${crypto.randomUUID().replaceAll("-", "")}END`

/** What this page's composers last copied, so a paste of the same text keeps its chips; `plain` is its text for a code block. */
let lastCopied: { format: ComposerFormat; text: string; plain: string; slice: { content?: JSONContent[] } | null } | null = null

/** Rewrites every text run; `rewrite` answers with the nodes that replace it, told whether it stands in a code block. */
function mapText(node: JSONContent, rewrite: (node: JSONContent, block: boolean) => JSONContent[]): JSONContent {
  if (!node.content) return node
  return { ...node, content: node.content.flatMap((child) => child.type === "text"
    ? rewrite(child, node.type === "codeBlock")
    : [mapText(child, rewrite)]) }
}

const marksOf = (node: JSONContent) => node.marks ?? []

/** How much of the text a node inside a line stands for. */
const lengthOf = (node: ProseMirrorNode) =>
  node.isText ? node.nodeSize : (node.attrs.chip?.textValue ?? node.attrs.chip?.label ?? " ").length

/** Where a character of the text stands in the document; one inside a chip's word is after the chip. */
function positionAt(doc: ProseMirrorNode, offset: number): number {
  let left = offset
  let found: number | null = null
  let last = 0
  doc.descendants((node, pos) => {
    if (found !== null) return false
    if (node.isTextblock) {
      if (last > 0) left--
      last = pos + 1
      if (left <= 0) found = last
      return true
    }
    if (!node.isInline) return true
    const length = lengthOf(node)
    last = pos + node.nodeSize
    if (left <= length) found = node.isText ? pos + left : last
    left -= length
    return false
  })
  return found ?? last
}

/** How many characters of the text come before a place in the document. */
function offsetAt(doc: ProseMirrorNode, position: number): number {
  let offset = 0
  let lines = 0
  doc.descendants((node, pos) => {
    if (pos >= position) return false
    if (node.isTextblock) {
      if (lines++ > 0) offset++
      return true
    }
    if (!node.isInline) return true
    offset += node.isText ? Math.min(lengthOf(node), position - pos) : lengthOf(node)
    return false
  })
  return offset
}

/** Native events a host's bubble handler stopped, which it saw while they were still on their way down. */
const stopped = new WeakSet<Event>()
/** Runs a host's handler before the editor's, which it may prevent. Stopping the event still only shields what is around the composer. */
function early<Event extends React.SyntheticEvent>(name: "Paste" | "Drop" | "KeyDown", capture?: (event: Event) => void, bubble?: (event: Event) => void) {
  return {
    [`on${name}Capture`]: (event: Event) => {
      capture?.(event)
      if (event.defaultPrevented || event.isPropagationStopped() || !bubble) return
      const stop = event.stopPropagation
      event.stopPropagation = () => { stopped.add(event.nativeEvent) }
      bubble(event)
      event.stopPropagation = stop
    },
    [`on${name}`]: (event: Event) => { if (stopped.has(event.nativeEvent)) event.stopPropagation() },
  }
}

/** Schedules a restore callback in a microtask outside React's commit lifecycle and returns a cancel handle. */
export function scheduleMicrotaskRestore(run: () => void): () => void {
  let cancelled = false
  queueMicrotask(() => {
    if (!cancelled) run()
  })
  return () => { cancelled = true }
}

/** The editor both composers share, over the format of its draft. */
export function ComposerSurface({ format, slot, ...props }: ChatComposerEditorProps & { format: ComposerFormat; slot: string }) {
  const context = React.useContext(ChatComposerContext)
  const latest = React.useRef({ props, context })
  latest.current = { props, context }
  const recognize = React.useCallback((word: string, first: boolean) => chipForWord(latest.current.props.chips ?? [], word, first), [])
  const extensions = React.useMemo(() => [
    ...format.extensions(() => latest.current.context.submitOnEnter),
    createChipExtension(SurfaceChipView, recognize),
  ], [format, recognize])
  /** The chip a draft came back with right before the caret, whose word may be half typed. */
  const unfinished = React.useRef<string | null>(null)
  /** A press is giving the editor focus, and places the caret itself. */
  const pressing = React.useRef(false)
  /** The draft's text as the host last heard or gave it. */
  const shown = React.useRef("")
  const initialized = React.useRef(false)
  const [edits, countEdit] = React.useReducer((count: number) => count + 1, 0)
  const editor = useEditor({
    extensions,
    // Ready with the first effect, as any input is. Next hydrates markup that was made without it.
    immediatelyRender: typeof window !== "undefined" && !("next" in window),
    editable: !props.disabled,
    editorProps: {
      clipboardTextSerializer: (slice) => {
        const plain = slice.content.textBetween(0, slice.content.size, "\n", (leaf) => leaf.attrs.chip?.textValue ?? leaf.attrs.chip?.label ?? "\n")
        const only = slice.content.childCount === 1 ? slice.content.firstChild : null
        // Part of a code block is copied as its characters, not as a block of its own.
        const text = only?.type.name === "codeBlock" && slice.openStart > 0 ? plain : readContent({ type: "doc", content: slice.content.toJSON() }).text
        lastCopied = { format, text, plain, slice: slice.toJSON() }
        return text
      },
      handleDOMEvents: {
        // A host's text waits for the input method, whose last word the editor reads just after this.
        compositionend: () => { setTimeout(countEdit, 50); return false },
        mousedown: () => {
          pressing.current = true
          setTimeout(() => { pressing.current = false })
          return false
        },
        // Focus given by code or a key brings the caret back to where it was at once, before the next letter.
        focus: (view) => {
          if (!pressing.current) view.focus()
          return false
        },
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
      handleTextInput: (view, from, to, text) => {
        const before = view.state.doc.resolve(from).nodeBefore
        const chip = before?.attrs.chip as ChatComposerChip | undefined
        if (from !== to || !before || !chip || chip.id !== unfinished.current || !/^[\p{L}\p{N}_./-]/u.test(text)) return false
        // A chip the host put in stands for more than its word, and stays.
        const word = chip.textValue ?? ""
        const drawn = recognize(word, true)
        if (!drawn || drawn.label !== chip.label || drawn.kind !== chip.kind) return false
        // The word goes on: it is text again until it is finished.
        view.dispatch(view.state.tr.replaceWith(from - 1, from, view.state.schema.text(word + text, before.marks)).scrollIntoView())
        return true
      },
      handlePaste: (_view, event) => {
        const { onPasteAttachment, pasteAttachmentMinLength = 500, onPasteFiles } = latest.current.props
        const text = event.clipboardData?.getData("text/plain") ?? ""
        if (text && _view.state.selection.$from.parent.type.spec.code) {
          _view.dispatch(_view.state.tr.insertText(text === lastCopied?.text ? lastCopied.plain : text))
          return true
        }
        if (text && onPasteAttachment && text.length >= pasteAttachmentMinLength) onPasteAttachment(text)
        else if (text) insertDraft(text)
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
        if (current?.state.selection.$from.parent.type.spec.code) current.view.dispatch(current.state.tr.insertText(text))
        else insertDraft(text)
        return true
      },
    },
    onUpdate: ({ editor: current }) => {
      initialized.current = true
      unfinished.current = null
      current.view.dom.dataset.empty = String(showsPlaceholder(current))
      const content = readContent()
      shown.current = content.text
      latest.current.props.onContentChange?.(content)
      if (latest.current.props.value !== undefined) countEdit()
    },
  })
  const editorRef = React.useRef(editor)
  editorRef.current = editor

  /** Remembers the chip the caret was put right after, in a draft that was being typed elsewhere. */
  function noteUnfinished(current: Editor) {
    const { empty, $from } = current.state.selection
    unfinished.current = empty ? $from.nodeBefore?.attrs.chip?.id ?? null : null
  }

  /** Starts over with another draft: the caret is after it, and undo does not reach the one before. */
  function restore(current: Editor, content: ChatComposerContent) {
    const chips = new Map<string, ChatComposerChip>()
    const source = content.parts.length ? content.parts.map((part) => {
      if (part.type === "text") return part.text
      const token = mintToken("CHIP")
      chips.set(token, part.chip)
      return token
    }).join("") : content.text
    current.commands.setContent(parseDraft(source, { draft: true, inLine: false }, { chips }), { emitUpdate: false })
    const { doc, plugins } = current.state
    current.view.updateState(EditorState.create({ doc, plugins, selection: Selection.atEnd(doc) }))
    noteUnfinished(current)
    current.view.dom.dataset.empty = String(showsPlaceholder(current))
  }

  /** The host's text, on its way in. */
  const arriving = React.useRef<(() => void) | null>(null)
  /** Puts text that is on its way in now, for a host that asks about it or places the caret in it. */
  function settle() {
    const run = arriving.current
    arriving.current = null
    run?.()
  }
  function arrive(run: () => void) {
    arriving.current = run
    const cancel = scheduleMicrotaskRestore(settle)
    return () => {
      cancel()
      if (arriving.current === run) arriving.current = null
    }
  }

  const initialContent = React.useRef(props.defaultContent)
  React.useLayoutEffect(() => {
    if (!editor || initialized.current) return
    const initial = initialContent.current
    if (!initial || latest.current.props.value !== undefined) {
      initialized.current = true
      return
    }
    // Tiptap's ReactRenderer calls flushSync when mounting node views after
    // EditorContent has initialized; deferring to a microtask keeps restore
    // before paint while staying outside React's commit lifecycle.
    return arrive(() => {
      if (editor.isDestroyed || initialized.current) return
      initialized.current = true
      if (latest.current.props.value === undefined) restore(editor, initial)
    })
  }, [editor])

  // As with any controlled input, once an edit has been answered the draft is the host's text.
  const { value } = props
  React.useLayoutEffect(() => {
    if (!editor || value === undefined || value === shown.current || editor.view.composing) return
    return arrive(() => {
      if (editor.isDestroyed || editor.view.composing) return
      if (latest.current.props.value !== value || value === shown.current) return
      shown.current = value
      restore(editor, { text: value, parts: [] })
    })
  }, [editor, value, edits])

  /** Reads draft text into the document's shape, with its tokens and the words the rules answer for as chips. */
  function parseDraft(source: string, from: ComposerSource, { chips, opens = true }: { chips?: ReadonlyMap<string, ChatComposerChip>; opens?: boolean }): JSONContent {
    // A word the rules answer for is only itself: `__init__` in a path is not bold. It is out of sight while the format reads.
    const kept = new Map<string, string>()
    const hidden = replaceBareWords(source, (word) => {
      if (!recognize(word, true)) return null
      const token = mintToken("WORD")
      kept.set(token, JSON.stringify(word).slice(1, -1))
      return token
    })
    const parsed: JSONContent = JSON.parse(JSON.stringify(format.read(editorRef.current!, hidden, from)).replace(wordToken, (token) => kept.get(token) ?? token))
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

  /** Inserts draft text where the caret is: its first and last lines join the line it lands in. */
  function insertDraft(source: string) {
    const current = editorRef.current
    if (!current) return
    const { schema, selection, tr } = current.state
    let slice: Slice
    if (source === lastCopied?.text && lastCopied.format === format) {
      // A pasted chip is another chip: it takes an identity of its own.
      const renew = (node: JSONContent): JSONContent => node.type === chipNodeName
        ? { ...node, attrs: { chip: { ...node.attrs?.chip, id: crypto.randomUUID() } } }
        : { ...node, content: node.content?.map(renew) }
      slice = Slice.fromJSON(schema, { ...lastCopied.slice, content: lastCopied.slice?.content?.map(renew) })
    } else {
      const inLine = selection.$from.parentOffset > 0 && !source.includes("\n")
      const doc = schema.nodeFromJSON(parseDraft(source, { draft: false, inLine }, { opens: opensMessage(current.state.doc, selection.from) }))
      const joins = (node: ProseMirrorNode | null) => node?.type.name === "paragraph" ? 1 : 0
      slice = new Slice(doc.content, joins(doc.firstChild), joins(doc.lastChild))
    }
    current.view.dispatch(closeHistory(tr.replaceSelection(slice).scrollIntoView()))
  }

  /** Reads the draft's text, with its chips in order and their whole payloads. */
  function readContent(document?: JSONContent): ChatComposerContent {
    const current = editorRef.current
    if (!current) return { text: "", parts: [] }
    const chips = new Map<string, ChatComposerChip>()
    const visit = (node: JSONContent): JSONContent => {
      if (node.type === chipNodeName && node.attrs) {
        const token = mintToken("CHIP")
        chips.set(token, node.attrs.chip)
        return { type: "text", text: token, marks: node.marks }
      }
      return node.content ? { ...node, content: node.content.map(visit) } : node
    }
    const written = format.write(current, visit(document ?? current.getJSON()))
    const parts: ChatComposerContent["parts"] = []
    let offset = 0
    for (const match of written.matchAll(chipToken)) {
      const chip = chips.get(match[0])
      if (!chip) continue
      if (match.index > offset) parts.push({ type: "text", text: written.slice(offset, match.index) })
      parts.push({ type: "chip", chip: { ...chip, textValue: chip.textValue ?? chip.label } })
      offset = match.index + match[0].length
    }
    if (offset < written.length) parts.push({ type: "text", text: written.slice(offset) })
    return { text: parts.map((part) => part.type === "text" ? part.text : part.chip.textValue).join(""), parts }
  }

  React.useImperativeHandle<ChatComposerEditorHandle | null, ChatComposerEditorHandle | null>(props.ref, () => editor ? ({
    focus: () => { editor?.commands.focus() },
    select: (start, end = start) => {
      settle()
      const { doc, tr } = editor.state
      editor.view.dispatch(tr.setSelection(TextSelection.between(doc.resolve(positionAt(doc, start)), doc.resolve(positionAt(doc, end)))).scrollIntoView())
      noteUnfinished(editor)
      editor.view.focus()
    },
    caret: () => { settle(); return offsetAt(editor.state.doc, editor.state.selection.to) },
    clear: () => { settle(); editor?.commands.clearContent() },
    insertText: (text) => { if (latest.current.props.disabled) return; settle(); insertDraft(text) },
    insertChip: (chip) => {
      if (latest.current.props.disabled) return
      settle()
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
    getContent: () => { settle(); return readContent() },
  }) : null, [editor])

  React.useLayoutEffect(() => {
    if (!editor) return
    const token = (trigger: string) => {
      const { empty, $from, from } = editor.state.selection
      if (!empty || !$from.parent.isTextblock) return null
      // A token may open right after a chip, as after a space.
      const text = $from.parent.textBetween(0, $from.parentOffset, "", " ")
      const found = scanTriggerToken(text, text.length, trigger)
      return found ? { start: from - text.length + found.start, query: found.query } : null
    }
    /** Puts characters in, each line a paragraph of its own. */
    const type = (text: string, from: number, to: number) => {
      const { schema, tr } = editor.state
      const lines = text.split(/\r\n?|\n/).map((line) => schema.nodes.paragraph!.create(null, line ? schema.text(line) : null))
      editor.view.focus()
      editor.view.dispatch((lines.length > 1 ? tr.replace(from, to, new Slice(Fragment.from(lines), 1, 1)) : tr.insertText(text, from, to)).scrollIntoView())
    }
    const adapter: ChatComposerInputAdapter = {
      element: editor.view.dom,
      readToken: (trigger) => { const value = token(trigger); return value ? { key: String(value.start), query: value.query } : null },
      hasTokenAnchor: (trigger, key) => { const start = Number(key); return start >= 0 && start + trigger.length <= editor.state.doc.content.size && editor.state.doc.textBetween(start, start + trigger.length) === trigger },
      replaceToken: (trigger, replacement) => {
        const found = token(trigger)
        if (found) type(replacement, found.start, editor.state.selection.from)
      },
      insertText: (text) => type(text, editor.state.selection.from, editor.state.selection.to),
      deleteBackward: () => { editor.commands.focus(); editor.view.dom.ownerDocument.execCommand("delete") },
    }
    context.registerInput(adapter)
    return () => context.registerInput(null)
  }, [editor, context.registerInput])

  const { defaultContent: _defaultContent, value: _value, chips: _chips, className, style, maxHeight = 240, scrollbar = false, disabled, placeholder, "aria-label": label, ref: _ref, onContentChange: _change, onChipPress: _press, onChipHoverChange: _hover, onPasteAttachment: _pasteAttachment, pasteAttachmentMinLength: _minPaste, onPasteFiles: _files, onPaste, onDrop, onKeyDown, onPasteCapture, onDropCapture, onKeyDownCapture, ...rest } = props
  const textboxKeys = new Set(["id", "title", "tabIndex", "spellCheck", "autoCapitalize", "autoCorrect", "autoComplete", "inputMode", "enterKeyHint", "lang", "dir"])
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
      class: cn("relative [&[data-empty=true]]:before:absolute [&[data-empty=true]]:before:pointer-events-none [&[data-empty=true]]:before:text-muted-foreground [&[data-empty=true]]:before:content-[attr(data-placeholder)] min-w-0 w-full overflow-y-auto whitespace-pre-wrap! break-words border-0 bg-transparent px-1 py-1 font-sans nessa-text-4 text-foreground outline-none",
        "[&_p]:min-h-[1lh] [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_h1]:text-[1.428571em] [&_h2]:text-[1.285714em] [&_h3]:text-[1.142857em] [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_h4]:font-semibold [&_h5]:font-semibold [&_h6]:font-semibold [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-3 [&_a]:underline [&_code]:rounded [&_code]:bg-muted [&_code]:font-mono [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:whitespace-pre-wrap [&_pre_code]:block [&_pre_code]:bg-transparent [&_pre_code]:rounded-none [&_table]:w-full [&_td]:border [&_td]:border-hairline [&_td]:p-2 [&_th]:border [&_th]:border-hairline [&_th]:p-2 [&_th]:bg-muted [&_ul[data-type=taskList]]:list-none [&_ul[data-type=taskList]]:pl-0 [&_li[data-type=taskItem]]:flex [&_li[data-type=taskItem]]:gap-2",
        !scrollbar && "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden", context.constrained ? "min-h-0 max-h-full" : "min-h-14", disabled && "cursor-not-allowed opacity-50"),
    } } })
    const dom = editor.view.dom
    dom.style.maxHeight = "inherit"
    dom.style.height = "100%"
  }, [editor, disabled, label, placeholder, context.constrained, context.size, scrollbar, attributesKey])
  const chipCallbacks = React.useMemo(() => ({ onChipPress: props.onChipPress, onChipHoverChange: props.onChipHoverChange, disabled: props.disabled }), [props.onChipPress, props.onChipHoverChange, props.disabled])
  return <ChipCallbacks.Provider value={chipCallbacks}><EditorContent editor={editor} data-slot={slot} className={cn("min-w-0 flex-1", context.constrained && "min-h-0 overflow-hidden", className)} style={{ maxHeight: cap, ...style }} {...containerProps} {...early("Paste", onPasteCapture, onPaste)} {...early("Drop", onDropCapture, onDrop)} {...early("KeyDown", onKeyDownCapture, onKeyDown)} /></ChipCallbacks.Provider>
}
