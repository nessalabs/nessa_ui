"use client"

import * as React from "react"
import { TextApi, type Descendant } from "platejs"
import type { PlateEditor } from "platejs/react"
import { DocumentSurface, type DocumentBinding, type DocumentBindingListener, type DocumentEditorHandle, type DocumentEditorProps } from "./document-editor"
import { isInlinePicture } from "./document-editor/image-source"
import { BrowserCaret } from "./document-editor/live/browser-caret"
import { browserClock } from "./document-editor/live/browser-clock"
import { LiveCarets, type Reveal } from "./document-editor/live/live-carets"
import { LiveDocument, liveStatus, type LiveStatus } from "./document-editor/live/live-document"
import { liveStart } from "./document-editor/live/live-state"
import { readDocument } from "./document-editor/live/markdown"
import { livePlugins } from "./document-editor/live/syntax"
import type { LivePerson } from "./document-editor/live/people"
import type { DocSession } from "./document-editor/live/session"
import { byteOffset, unitIndex } from "./document-editor/source-map"

export interface LiveDocumentEditorHandle extends Omit<DocumentEditorHandle, "replaceMarkdown"> {
  /** Brings a person's caret into view and shows their name. */
  showPerson(person: Pick<LivePerson, "key">): void
}

export interface LiveDocumentEditorProps extends Omit<DocumentEditorProps, "defaultMarkdown" | "ref"> {
  /** The shared document. A new session object joins again. */
  session: DocSession
  /** Markdown to show until the document is joined. */
  markdown?: string
  /** Reports everyone else who is here when someone comes or goes, or gains or loses a caret. */
  onPeople?: (people: readonly LivePerson[]) => void
  /** Reports whether the document is joined, connected and may be written. */
  onStatus?: (status: LiveStatus) => void
  ref?: React.Ref<LiveDocumentEditorHandle>
}

/** Follows one shared document with whichever editor shows it. */
export class LiveBinding implements DocumentBinding {
  opened?: { readonly live: LiveDocument; readonly editor: PlateEditor; readonly caret: BrowserCaret }
  readonly remarkPlugins = livePlugins
  private readonly listeners = new Set<() => void>()
  private readOnly = false
  private last: string

  constructor(private readonly session: DocSession, first = "") {
    this.last = first
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  read(editor: PlateEditor, markdown: string) {
    return readDocument(editor, markdown).flatMap(block => block.nodes)
  }

  /** Shows the document for reading only, whatever the session allows. */
  showReadOnly(readOnly: boolean) {
    this.readOnly = readOnly
    this.opened?.live.readOnly(readOnly)
  }

  open(editor: PlateEditor, { pictureLeftOut, markdownChanged }: DocumentBindingListener) {
    const caret = new BrowserCaret(editor)
    const live = new LiveDocument({ editor, clock: browserClock, markdown: this.last, hearCaret: () => caret.hear() })
    const prevUndo = editor.undo
    const prevRedo = editor.redo
    const prevTfUndo = editor.tf.undo
    const prevTfRedo = editor.tf.redo
    const prevWithNewBatch = editor.tf.withNewBatch
    const { insertFragment } = editor.tf
    const history = { undo: () => live.undo(), redo: () => live.redo() }
    Object.assign(editor, history)
    Object.assign(editor.tf, history, {
      withNewBatch: (change: () => void) => live.alone(change),
      insertFragment: ((fragment, options) => {
        const kept = withoutPictures(fragment)
        if (JSON.stringify(kept) !== JSON.stringify(fragment)) pictureLeftOut()
        if (kept.length) insertFragment(kept as typeof fragment, options)
      }) satisfies typeof insertFragment,
    })
    let { edition } = live
    const stop = live.subscribe(() => {
      if (edition !== live.edition) markdownChanged()
      edition = live.edition
      this.tell()
    })
    const unwatch = caret.watch()
    const page = editor.api.toDOMNode(editor)
    const composing = ({ type }: Event) => live.composing(type === "compositionstart")
    const endComposing = () => live.composing(false)
    page?.addEventListener("compositionstart", composing)
    page?.addEventListener("compositionend", composing)
    page?.addEventListener("compositioncancel", endComposing)
    page?.addEventListener("blur", endComposing)
    this.opened = { live, editor, caret }
    live.readOnly(this.readOnly)
    const leave = live.join(this.session)
    this.tell()
    return () => {
      leave()
      this.last = live.markdown
      stop()
      unwatch()
      page?.removeEventListener("compositionstart", composing)
      page?.removeEventListener("compositionend", composing)
      page?.removeEventListener("compositioncancel", endComposing)
      page?.removeEventListener("blur", endComposing)
      editor.undo = prevUndo
      editor.redo = prevRedo
      editor.tf.undo = prevTfUndo
      editor.tf.redo = prevTfRedo
      editor.tf.withNewBatch = prevWithNewBatch
      editor.tf.insertFragment = insertFragment
      this.opened = undefined
    }
  }

  get markdown() {
    return this.opened?.live.markdown ?? this.last
  }

  changed() {
    this.opened?.live.changed()
  }

  redrawing() {
    this.opened?.caret.hear()
  }

  spanOf(start: { path: number[]; offset: number }, end: { path: number[]; offset: number }) {
    const { markdown } = this
    const view = this.opened?.live.view
    const from = view?.placeOf(start, "before") ?? 0
    const to = view?.placeOf(end) ?? 0
    return from < to ? { start: byteOffset(markdown, from), end: byteOffset(markdown, to) } : undefined
  }

  rangeOf(span: { start: number; end: number }) {
    const { markdown } = this
    const view = this.opened?.live.view
    const [anchor, focus] = [span.start, span.end].map(bytes => {
      const place = unitIndex(markdown, bytes)
      return place === undefined ? undefined : view?.pointAt(place)
    })
    return anchor && focus ? { anchor, focus } : undefined
  }

  private tell() {
    for (const listener of this.listeners) listener()
  }
}

/** Leaves out pictures that are written into the text, which are too large to send. */
function withoutPictures(nodes: readonly Descendant[]): Descendant[] {
  return nodes.flatMap(node => TextApi.isText(node) ? [node]
    : node.type === "img" && isInlinePicture(node.url) ? []
      : [{ ...node, children: withoutPictures(node.children as Descendant[]) } as Descendant])
}

const joining = liveStatus(liveStart)
const nobody: readonly LivePerson[] = []

/** Edits one Markdown document together with everyone else who has it open. */
export function LiveDocumentEditor({ session, markdown, onPeople, onStatus, readOnly, ref, ...props }: LiveDocumentEditorProps) {
  const [joined, setJoined] = React.useState({ session, markdown, turn: 0 })
  if (joined.session !== session) setJoined({ session, markdown, turn: joined.turn + 1 })
  const binding = React.useMemo(() => new LiveBinding(joined.session, joined.markdown), [joined])
  const status = React.useSyncExternalStore(binding.subscribe, () => binding.opened?.live.status ?? joining, () => joining)
  const people = React.useSyncExternalStore(binding.subscribe, () => binding.opened?.live.people ?? nobody, () => nobody)
  const opened = React.useSyncExternalStore(binding.subscribe, () => binding.opened, () => undefined)
  const [reveal, setReveal] = React.useState<Reveal>()
  const surface = React.useRef<DocumentEditorHandle>(null)

  React.useLayoutEffect(() => binding.showReadOnly(!!readOnly), [binding, readOnly])

  const told = React.useRef({ onPeople, onStatus })
  React.useLayoutEffect(() => { told.current = { onPeople, onStatus } }, [onPeople, onStatus])
  React.useEffect(() => { told.current.onPeople?.(people) }, [people])
  React.useEffect(() => { told.current.onStatus?.(status) }, [status])

  React.useImperativeHandle(ref, () => ({
    getMarkdown: () => binding.markdown,
    getSelectedText: () => surface.current?.getSelectedText() ?? "",
    focus: () => surface.current?.focus(),
    getSelectionSource: () => surface.current?.getSelectionSource(),
    getSourceDomRange: span => surface.current?.getSourceDomRange(span),
    showPerson: ({ key }) => setReveal({ key }),
  }), [binding])

  return <DocumentSurface {...props} key={joined.turn} ref={surface} defaultMarkdown={joined.markdown} binding={binding} readOnly={!status.canWrite}
    overlay={opened && <LiveCarets live={opened.live} editor={opened.editor} reveal={reveal} onDrawn={opened.caret.drew} />} />
}

export type { LivePerson, LiveStatus }
