"use client"

import type * as React from "react"
import { Extension, Node, type JSONContent } from "@tiptap/core"
import { history, redo, undo } from "@tiptap/pm/history"
import { Plugin } from "@tiptap/pm/state"

import { requestComposerSubmit, type ChatComposerAttachmentKind } from "./chat-composer"
import type { ChipRule } from "./chat-composer-chips"
import { ComposerSurface, type ComposerFormat } from "./chat-composer-surface"

/** One chip in a ChatComposerEditor: identity, label, and presentation. */
export interface ChatComposerChip {
  id: string
  /** The visible chip label; also the default plain-text serialization. */
  label: string
  /** Selects the built-in leading icon and is exposed as `data-kind` for styling. */
  kind?: ChatComposerAttachmentKind
  /** Replaces the kind's built-in leading icon; any node works, e.g. an avatar `<img>`. */
  icon?: React.ReactNode
  /** Serialized into plain-text content in place of the chip. Defaults to the label. */
  textValue?: string
  /** Extends the chip's classes, e.g. a custom text color. */
  className?: string
}

/** One run of a ChatComposerEditor's content: plain text or an atomic chip. */
export type ChatComposerContentPart =
  | { type: "text"; text: string }
  | {
      type: "chip"
      chip: {
        id: string
        label: string
        kind?: ChatComposerAttachmentKind
        textValue: string
      }
    }

/** A ChatComposerEditor's serialized content. */
export interface ChatComposerContent {
  /** The plain-text serialization; each chip contributes its textValue. */
  text: string
  parts: ChatComposerContentPart[]
}

/** The imperative surface of a ChatComposerEditor. */
export interface ChatComposerEditorHandle {
  focus: () => void
  /**
   * Gives focus with these characters selected, or the caret there when `end` is left out. They are counted as a text
   * box counts its own: a line break is one, and a pill is as long as its word.
   */
  select: (start: number, end?: number) => void
  /** Where the caret is, counted as `select` counts. It is the end of a selection, and stays known without focus. */
  caret: () => number
  /** Empties the editor and reports the empty content. */
  clear: () => void
  /** Inserts an atomic chip at the caret, followed by a space. */
  insertChip: (chip: ChatComposerChip) => void
  /** Inserts draft text at the caret, without moving focus. */
  insertText: (text: string) => void
  getContent: () => ChatComposerContent
}

export interface ChatComposerEditorProps
  extends Omit<React.ComponentProps<"div">, "children" | "onChange" | "ref"> {
  ref?: React.Ref<ChatComposerEditorHandle>
  placeholder?: string
  disabled?: boolean
  /** Caps the editor's height in CSS pixels before it scrolls; the composer's own maxHeight takes over when set. Defaults to 240. */
  maxHeight?: number
  /** Shows the native scrollbar when the editor overflows. Hidden by default — the content still scrolls, chat-surface style. */
  scrollbar?: boolean
  /** Initial draft and ordered chips, restored once on mount without adding spaces. Remount to edit a different draft. */
  defaultContent?: ChatComposerContent
  /**
   * Which words become pills, and what each shows: `[...githubChips, skillChip, fileChip, yourOwn]`.
   * The first rule that matches a word is used. Words are looked at when they are pasted, restored, or finished
   * with a space. The draft keeps the word itself, so what is sent is the same with or without the pill.
   */
  chips?: readonly ChipRule[]
  /**
   * The draft's text, when the host holds it, as with any controlled input: give back what `onContentChange` reported
   * in the same update. Any other text starts a new draft, with the caret after it and nothing to undo. Chips the host
   * inserted come back as their text unless a rule in `chips` draws them.
   */
  value?: string
  /** Reports the serialized content after every edit, chip insertion, or chip removal. */
  onContentChange?: (content: ChatComposerContent) => void
  /**
   * Receives a chip when the user presses it, so the host can offer actions.
   * Chip press and hover are pointer affordances on inline text — the
   * declared inline-text exception to the interactive target contract —
   * so hosts must keep an equivalent keyboard path to the same actions
   * (chips remain keyboard-deletable via Backspace).
   */
  onChipPress?: (chip: ChatComposerChip) => void
  /**
   * Receives the hovered chip and its element on pointer enter, and
   * `(null, null)` on leave, so the host can anchor hover surfaces such as a
   * contact card or preview.
   */
  onChipHoverChange?: (
    chip: ChatComposerChip | null,
    element: HTMLElement | null,
  ) => void
  /**
   * Receives pasted plain text at least `pasteAttachmentMinLength` characters
   * long instead of inserting it, so the host can insert a chip (via the
   * editor handle) or store it elsewhere. Shorter pastes insert as plain
   * text. Omit to keep every paste inline.
   */
  onPasteAttachment?: (text: string) => void
  /** The minimum pasted-text length that `onPasteAttachment` captures. Defaults to 500. */
  pasteAttachmentMinLength?: number
  /**
   * Receives files from a paste that carried no plain text (for example a
   * copied screenshot), so the host can attach them. Without it, pasted
   * file payloads are ignored; text content is never affected. Dropped
   * files belong to FileDropZone — wrap the composer in one, or pass the
   * composer's `fileDrop` prop — so one surface owns every drop.
   */
  onPasteFiles?: (files: readonly File[]) => void
}

const Lines = Node.create({ name: "doc", topNode: true, content: "paragraph+" })
const Line = Node.create({
  name: "paragraph", content: "inline*",
  parseHTML: () => [{ tag: "p" }],
  renderHTML: () => ["p", 0],
})
const Text = Node.create({ name: "text", group: "inline" })

/** Text as it is typed: every character is itself, and each line is a paragraph. */
const plainFormat: ComposerFormat = {
  extensions: (submitsOnEnter) => [
    Lines, Line, Text,
    Extension.create({
      name: "composerKeys", priority: 1100,
      addProseMirrorPlugins() {
        // Any Enter but Shift+Enter sends, whatever else is held.
        return [history(), new Plugin({ props: { handleKeyDown: (view, event) => {
          if (event.key !== "Enter") return false
          if (event.shiftKey || !submitsOnEnter()) return this.editor.commands.splitBlock()
          requestComposerSubmit(view.dom.closest("form"))
          return true
        } } })]
      },
      addKeyboardShortcuts() {
        const step = (command: typeof undo) => () => { command(this.editor.state, this.editor.view.dispatch); return true }
        return { "Mod-z": step(undo), "Shift-Mod-z": step(redo), "Mod-y": step(redo) }
      },
    }),
  ],
  read: (_editor, source) => ({
    type: "doc",
    content: source.split(/\r\n?|\n/).map((line) => ({ type: "paragraph", content: line ? [{ type: "text", text: line }] : [] })),
  }),
  write: (_editor, document) => (document.content ?? []).map((line: JSONContent) => (line.content ?? []).map((run) => run.text ?? "").join("")).join("\n"),
}

/**
 * Renders a plain message input where attachments are inline chips: each is
 * one character of the text around it, drawn as a pill, and surfaces press
 * actions via `onChipPress`. Chips come from the imperative handle (typically
 * after a ChatComposerTrigger selection) or from words the `chips` rules
 * answer for. Nothing typed or pasted is formatted. Enter submits per the
 * composer's submitOnEnter (new line otherwise); Shift+Enter always starts a
 * new line. HTML events run on the container (currentTarget); id, ARIA and
 * keyboard/input attributes belong to the inner textbox.
 */
function ChatComposerEditor(props: ChatComposerEditorProps) {
  return <ComposerSurface format={plainFormat} slot="chat-composer-plain-editor" {...props} />
}

export { ChatComposerEditor }
