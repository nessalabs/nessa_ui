import { Node as TiptapNode } from "@tiptap/core"
import { ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react"
import { closeHistory } from "@tiptap/pm/history"
import { ReplaceStep } from "@tiptap/pm/transform"
import type { Node as ProseMirrorNode } from "@tiptap/pm/model"
import { AllSelection, Plugin, PluginKey, Selection, TextSelection, type EditorState } from "@tiptap/pm/state"
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view"
import type * as React from "react"
import { acrossChip, bareChipEdges, chipNode, chipNodeName, recognizeWords } from "./chat-composer-chip-model"
import type { ChatComposerChip } from "./chat-composer-editor"

const chipKey = new PluginKey<ChipState>("composerChip")
const caretText = "\u200b"

interface ChipState {
  /** The last change wrote something, so a word it finished may become a chip. */
  typed: boolean
  /** Counts anchors that were written in: each is replaced by a clean one. */
  written: number
}

const anchors = new WeakMap<Node, () => number | undefined>()

/** Gives the caret real text to stand in where only a chip would be. */
function caretAnchor(_view: EditorView, getPos: () => number | undefined) {
  // An element, because only an element is recognized as the view's own when the text around it is read back.
  const anchor = document.createElement("span")
  anchor.append(caretText)
  anchors.set(anchor, getPos)
  return anchor
}

/**
 * Moves what an input method, dictation or autocorrect wrote into an anchor to
 * the document. It is left alone until it is whole: a composition whose text
 * node changes underneath it starts again and leaves its first letter behind.
 */
function takeFromAnchor(view: EditorView) {
  if (view.isDestroyed) return
  const node = view.dom.ownerDocument.getSelection()?.focusNode
  const anchor = node?.nodeType === Node.TEXT_NODE ? node.parentNode : node
  const pos = anchor ? anchors.get(anchor)?.() : undefined
  const text = anchor?.textContent?.replaceAll(caretText, "")
  if (pos === undefined || !text) return
  const tr = view.state.tr.insertText(text, pos)
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + text.length)).setMeta(chipKey, "written").scrollIntoView())
}

function decorate(state: EditorState): DecorationSet {
  const decorations: Decoration[] = []
  for (const pos of bareChipEdges(state.doc)) {
    decorations.push(Decoration.widget(pos, caretAnchor, { raw: true, side: -1, key: `chip-caret-${chipKey.getState(state)?.written}` }))
  }
  const { from, to } = state.selection
  if (from !== to) {
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.type.name === chipNodeName) decorations.push(Decoration.node(pos, pos + 1, { "data-chip-selected": "" }))
    })
  }
  return DecorationSet.create(state.doc, decorations)
}

function moveTo(view: EditorView, head: number, anchor = head) {
  const { doc } = view.state
  view.dispatch(view.state.tr.setSelection(new TextSelection(doc.resolve(anchor), doc.resolve(head))).scrollIntoView())
}

const touchesChip = (state: EditorState) => {
  const { $from, $to } = state.selection
  return [$from.nodeBefore, $from.nodeAfter, $to.nodeBefore, $to.nodeAfter].some((node) => node?.type.name === chipNodeName)
}

function isRtl(view: EditorView, pos: number): boolean {
  const line = view.domAtPos(pos).node
  const element = line instanceof Element ? line : line.parentElement
  return element !== null && getComputedStyle(element).direction === "rtl"
}

const rtlLetter = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u

/** Whether a message opens or closes in text, also in a list or a quote, rather than in a rule, a picture or a table. */
function edgeIsText(doc: ProseMirrorNode, edge: "firstChild" | "lastChild"): boolean {
  let node = doc[edge]
  while (node && !node.isTextblock && !node.type.spec.tableRole) node = node[edge]
  return node?.isTextblock === true
}

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform)

/** Which end of the line a key goes to: Home and End, and on a Mac ⌘ with an arrow or Control with A and E. */
function lineKey(event: KeyboardEvent, rtl: boolean): -1 | 1 | null {
  if (event.altKey) return null
  if (!event.ctrlKey && !event.metaKey) return event.key === "Home" ? -1 : event.key === "End" ? 1 : null
  if (!isMac()) return null
  if (event.metaKey) return event.key === "ArrowLeft" ? (rtl ? 1 : -1) : event.key === "ArrowRight" ? (rtl ? -1 : 1) : null
  return event.key === "a" ? -1 : event.key === "e" ? 1 : null
}

/** Engines lose their way between chips when asked for the end of a line, so it is read from where the line is drawn. */
function goToLineEdge(view: EditorView, direction: -1 | 1, extend: boolean, rtl: boolean): boolean {
  const { selection, doc } = view.state
  const { $head } = selection
  let chips = false
  $head.parent.forEach((node) => { chips ||= node.type.name === chipNodeName })
  if (!chips) return false
  const block = view.nodeDOM($head.before())
  if (!(block instanceof HTMLElement)) return false
  // Between two lines the browser alone knows which of them the caret is on.
  if (view.coordsAtPos($head.pos, -1).top !== view.coordsAtPos($head.pos, 1).top && $head.nodeBefore && $head.nodeAfter) return false
  const box = block.getBoundingClientRect()
  const caret = view.coordsAtPos($head.pos)
  const left = (direction < 0) === rtl ? box.right - 1 : box.left + 1
  const pos = view.posAtCoords({ left, top: (caret.top + caret.bottom) / 2 })?.pos
  if (pos === undefined || pos < $head.start() || pos > $head.end()) return false
  const { nodeBefore, nodeAfter } = doc.resolve(pos)
  // Between words the browser also knows which of two lines a wrapped position belongs to.
  const wrapped = nodeBefore?.isText && nodeAfter
  if (wrapped && !touchesChip(view.state)) return false
  // Before the space that wraps, since after it the caret is drawn on the next line.
  const edge = wrapped && direction > 0 && /\s$/.test(nodeBefore.text ?? "") ? pos - 1 : pos
  moveTo(view, edge, extend ? selection.anchor : edge)
  return true
}

/**
 * Reads the caret from the page when it moved since the last change was read.
 * Browsers announce a move only after the next key can already have come in,
 * and what is decided here is decided from the document's own selection.
 */
function readCaret(view: EditorView) {
  if (view.composing) return
  const { domObserver } = view as unknown as { domObserver: { flush(): void } }
  domObserver.flush()
}

/**
 * An arrow on a selected message goes to its start or end. Just after a focus the
 * view draws its old selection again, which would undo the browser's own move.
 * The browser alone knows where an arrow leads in text written from right to left,
 * and how the caret gets past a rule, a picture or a table.
 */
function leaveWholeMessage(view: EditorView, event: KeyboardEvent): boolean {
  const { doc } = view.state
  if ((event.key !== "ArrowLeft" && event.key !== "ArrowRight") || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return false
  if (!edgeIsText(doc, "firstChild") || !edgeIsText(doc, "lastChild")) return false
  const start = Selection.atStart(doc).from
  const end = Selection.atEnd(doc).to
  if (isRtl(view, end) || rtlLetter.test(doc.textContent)) return false
  moveTo(view, event.key === "ArrowLeft" ? start : end)
  return true
}

/** Arrow keys step over a chip in one press, by letter and by word, and extend a selection over it. */
function stepOverChip(view: EditorView, event: KeyboardEvent): boolean {
  if (event.isComposing) return false
  const { selection, doc } = view.state
  if (selection instanceof AllSelection) return leaveWholeMessage(view, event)
  if (!(selection instanceof TextSelection)) return false
  const rtl = isRtl(view, selection.head)
  const lineEdge = lineKey(event, rtl)
  if (lineEdge) return goToLineEdge(view, lineEdge, event.shiftKey, rtl)
  if ((event.key !== "ArrowLeft" && event.key !== "ArrowRight") || event.metaKey) return false
  const direction = (event.key === "ArrowLeft") === rtl ? 1 : -1
  const byWord = event.altKey || event.ctrlKey
  if (!selection.empty && !event.shiftKey) {
    if (byWord || !touchesChip(view.state)) return false
    moveTo(view, direction < 0 ? selection.from : selection.to)
    return true
  }
  const head = acrossChip(doc, selection.head, direction, byWord)
  if (head === null) return false
  moveTo(view, head, event.shiftKey ? selection.anchor : head)
  return true
}

/** Edits next to a chip are made in the document, never in the browser's idea of where the caret is. */
function editBesideChip(view: EditorView, event: InputEvent): boolean {
  if (view.composing || event.isComposing) return false
  readCaret(view)
  const { state } = view
  const { from, to, empty } = state.selection
  if (event.inputType === "insertText" && event.data && touchesChip(state)) {
    const text = event.data
    const insert = () => state.tr.insertText(text, from, to).scrollIntoView()
    if (!view.someProp("handleTextInput", (handle) => handle(view, from, to, text, insert))) view.dispatch(insert())
    event.preventDefault()
    return true
  }
  const deletion = /^delete(Content|Word)(Backward|Forward)$/.exec(event.inputType)
  if (!deletion || !empty) return false
  const edge = acrossChip(state.doc, from, deletion[2] === "Backward" ? -1 : 1, deletion[1] === "Word")
  if (edge === null) return false
  view.dispatch(state.tr.delete(Math.min(from, edge), Math.max(from, edge)).scrollIntoView())
  event.preventDefault()
  return true
}

/** Presses on a chip put the caret at its nearer edge, and a drag from there selects as it does from text. */
function pressChip(view: EditorView, event: MouseEvent): boolean {
  if (event.button !== 0 || !(event.target instanceof Element)) return false
  const host = event.target.closest("[data-chip-id]")
  if (!host || !view.dom.contains(host)) return false
  const at = view.posAtDOM(host, 0)
  const pos = view.state.doc.nodeAt(at)?.type.name === chipNodeName ? at : at - 1
  if (view.state.doc.nodeAt(pos)?.type.name !== chipNodeName) return false
  event.preventDefault()
  view.focus()
  if (event.detail > 1) {
    moveTo(view, pos + 1, pos)
    return true
  }
  const box = host.getBoundingClientRect()
  const rtl = getComputedStyle(host).direction === "rtl"
  const edge = (event.clientX > box.left + box.width / 2) !== rtl ? pos + 1 : pos
  moveTo(view, edge, event.shiftKey ? view.state.selection.anchor : edge)
  const { ownerDocument } = view.dom
  const drag = (move: MouseEvent) => {
    if (view.isDestroyed || !(move.buttons & 1)) return stop()
    const head = view.posAtCoords({ left: move.clientX, top: move.clientY })?.pos
    if (head === undefined || head === view.state.selection.head) return
    if (view.state.doc.resolve(head).parent.isTextblock) moveTo(view, head, view.state.selection.anchor)
  }
  const stop = () => {
    ownerDocument.removeEventListener("mousemove", drag)
    ownerDocument.removeEventListener("mouseup", stop)
  }
  ownerDocument.addEventListener("mousemove", drag)
  ownerDocument.addEventListener("mouseup", stop)
  return true
}

/** Whether nothing but space comes before a position. */
export function opensMessage(doc: ProseMirrorNode, pos: number): boolean {
  return doc.textBetween(0, pos, "", "\ufffc").trim() === ""
}

/** A word in code is only characters, and one inside a link with another address would lose that address. */
export function maybeChip(marks: readonly { type: string | { name: string }; attrs?: Record<string, unknown> }[], word: string): boolean {
  return marks.every(({ type, attrs }) => {
    const name = typeof type === "string" ? type : type.name
    return name !== "code" && (name !== "link" || attrs?.href === word)
  })
}

/** Turns the word a space or a new line just finished into its chip, as a step of its own to undo. */
function chipFinishedWord(view: EditorView, recognize: RecognizeChip) {
  const { state } = view
  const { empty, $from } = state.selection
  if (!empty || view.composing || !chipKey.getState(state)?.typed) return
  const { nodeBefore } = $from
  if (nodeBefore && nodeBefore.type.name !== "hardBreak" && !/\s$/.test(nodeBefore.text ?? "")) return
  const $end = nodeBefore ? state.doc.resolve($from.pos - 1) : Selection.findFrom(state.doc.resolve($from.before()), -1, true)?.$head
  if (!$end || $end.parent.type.spec.code) return
  const end = $end.pos
  const word = $end.nodeBefore?.text?.split(/\s/).at(-1)
  if (!word || !maybeChip($end.nodeBefore?.marks ?? [], word)) return
  // Formatting that changes inside a word says it is more than a name.
  const $start = state.doc.resolve(end - word.length)
  if ($start.nodeBefore?.isText && !/\s$/.test($start.nodeBefore.text ?? "")) return
  const marks = $end.nodeBefore!.marks.filter((mark) => mark.type.name !== "link")
  const parts = recognizeWords(word, recognize, opensMessage(state.doc, end - word.length))
  const tr = state.tr
  let at = end - word.length
  for (const { text, chip } of parts) {
    if (chip) tr.replaceWith(tr.mapping.map(at), tr.mapping.map(at + text.length), chipNode(state.schema, chip).mark(marks))
    at += text.length
  }
  if (tr.docChanged) view.dispatch(closeHistory(tr))
}

/** Answers with the chip that stands for a word, or null when it is only a word. `first` is true for the first word of the message. */
export type RecognizeChip = (word: string, first: boolean) => ChatComposerChip | null | undefined

/**
 * A chip as one character of the text around it: drawn as a pill, stepped over,
 * selected, deleted and undone like a letter, and never holding the caret.
 */
export function createChipExtension(view: React.ComponentType<ReactNodeViewProps>, recognize: RecognizeChip) {
  return TiptapNode.create({
    name: chipNodeName, group: "inline", inline: true, atom: true, selectable: false, draggable: false,
    addAttributes: () => ({ chip: { default: null } }),
    // Never adopt chip identities from pasted HTML or Markdown.
    parseHTML: () => [],
    renderHTML: ({ node }) => ["span", { "data-chip-id": node.attrs.chip.id }, node.attrs.chip.label],
    renderMarkdown: (node) => node.attrs?.chip.textValue ?? node.attrs?.chip.label ?? "",
    // One character for input rules too, so formatting typed around a chip closes over it.
    extendNodeSchema: (extension) => extension.name === chipNodeName ? { leafText: () => "\ufffc" } : {},
    addNodeView: () => ReactNodeViewRenderer(view, { stopEvent: () => false }),
    addProseMirrorPlugins: () => [new Plugin<ChipState>({
      key: chipKey,
      state: {
        init: () => ({ typed: false, written: 0 }),
        apply: (tr, value) => ({
          typed: ((value.typed && tr.getMeta("appendedTransaction") !== undefined) || tr.steps.some((step) => step instanceof ReplaceStep && step.slice.size > 0)) && tr.getMeta("history$") === undefined && tr.getMeta("addToHistory") !== false,
          written: value.written + (tr.getMeta(chipKey) === "written" ? 1 : 0),
        }),
      },
      view: () => ({ update: (current, previous) => { if (!current.state.doc.eq(previous.doc)) chipFinishedWord(current, recognize) } }),
      props: {
        decorations: decorate,
        handleKeyDown: stepOverChip,
        handleDOMEvents: {
          keydown: (current) => { readCaret(current); return false },
          beforeinput: editBesideChip,
          mousedown: pressChip,
          input: (current, event) => { if (!(event as InputEvent).isComposing) takeFromAnchor(current); return false },
          // The engine would write into what is selected and leave the chips in it standing.
          compositionstart: (current) => {
            const { from, to } = current.state.selection
            let chips = false
            current.state.doc.nodesBetween(from, to, (node) => { chips ||= node.type.name === chipNodeName })
            if (chips && from !== to) current.dispatch(current.state.tr.deleteSelection())
            return false
          },
          compositionend: (current) => { queueMicrotask(() => takeFromAnchor(current)); return false },
        },
      },
    })],
  })
}
