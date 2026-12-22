"use client"

import * as React from "react"
import { TextApi, type Descendant } from "platejs"
import type { PlateEditor } from "platejs/react"
import { DocumentSurface, type DocumentBinding, type DocumentEditorHandle, type DocumentEditorProps } from "./document-editor"
import { BrowserCaret } from "./document-editor/live/browser-caret"
import { browserClock } from "./document-editor/live/browser-clock"
import { LiveCarets, type Reveal } from "./document-editor/live/live-carets"
import { LiveDocument, type LiveStatus } from "./document-editor/live/live-document"
import type { DocPerson, DocSession } from "./document-editor/live/session"
import { byteOffset, unitIndex } from "./document-editor/source-map"

export interface LiveDocumentEditorHandle extends Omit<DocumentEditorHandle, "replaceMarkdown"> {
  /** Brings a person's caret into view and shows their name. */
  showPerson(person: Pick<DocPerson, "key">): void
}

export interface LiveDocumentEditorProps extends Omit<DocumentEditorProps, "defaultMarkdown" | "ref"> {
  /** The shared document. A new session object joins again. */
  session: DocSession
  /** Markdown to show until the document is joined. */
  markdown?: string
  /** Reports everyone else who is here when someone comes or goes, or gains or loses a caret. */
  onPeople?: (people: readonly DocPerson[]) => void
  /** Reports whether the document is joined, connected and may be written. */
  onStatus?: (status: LiveStatus) => void
  ref?: React.Ref<LiveDocumentEditorHandle>
}

/** Follows one shared document with whichever editor shows it. */
class LiveBinding implements DocumentBinding {
  opened?: { readonly live: LiveDocument; readonly editor: PlateEditor; readonly caret: BrowserCaret }
  private readonly listeners = new Set<() => void>()

  constructor(private readonly session: DocSession, private readonly first: string | undefined) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  open(editor: PlateEditor, onPictureLeftOut: () => void) {
    const caret = new BrowserCaret(editor)
    const live = new LiveDocument({ editor, clock: browserClock, markdown: this.first, hearCaret: () => caret.hear() })
    const history = { undo: () => live.undo(), redo: () => live.redo() }
    Object.assign(editor, history)
    const { insertFragment } = editor.tf
    Object.assign(editor.tf, history, {
      insertFragment: ((fragment, options) => {
        const kept = withoutPictures(fragment)
        if (JSON.stringify(kept) !== JSON.stringify(fragment)) onPictureLeftOut()
        if (kept.length) insertFragment(kept as typeof fragment, options)
      }) satisfies typeof insertFragment,
    })
    const stop = live.subscribe(() => this.tell())
    const unwatch = caret.watch()
    this.opened = { live, editor, caret }
    const leave = live.join(this.session)
    this.tell()
    return () => {
      leave()
      stop()
      unwatch()
      this.opened = undefined
    }
  }

  get markdown() {
    return this.opened?.live.markdown ?? this.first ?? ""
  }

  changed() {
    this.opened?.live.changed()
  }

  composing(composing: boolean) {
    this.opened?.live.composing(composing)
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
    : node.type === "img" && String(node.url).startsWith("data:") ? []
      : [{ ...node, children: withoutPictures(node.children as Descendant[]) } as Descendant])
}

const joining: LiveStatus = { phase: "joining", status: "away", canWrite: false }
const nobody: readonly DocPerson[] = []

/** Edits one Markdown document together with everyone else who has it open. */
export function LiveDocumentEditor({ session, markdown, onPeople, onStatus, readOnly, ref, ...props }: LiveDocumentEditorProps) {
  const [first] = React.useState(markdown)
  const binding = React.useMemo(() => new LiveBinding(session, first), [session, first])
  const status = React.useSyncExternalStore(binding.subscribe, () => binding.opened?.live.status ?? joining, () => joining)
  const people = React.useSyncExternalStore(binding.subscribe, () => binding.opened?.live.people ?? nobody, () => nobody)
  const opened = React.useSyncExternalStore(binding.subscribe, () => binding.opened, () => undefined)
  const [reveal, setReveal] = React.useState<Reveal>()
  const surface = React.useRef<DocumentEditorHandle>(null)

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

  return <DocumentSurface {...props} ref={surface} defaultMarkdown={first} binding={binding} readOnly={readOnly || !status.canWrite}
    overlay={opened && <LiveCarets live={opened.live} editor={opened.editor} reveal={reveal} onDrawn={opened.caret.drew} />} />
}

export type { LiveStatus }
