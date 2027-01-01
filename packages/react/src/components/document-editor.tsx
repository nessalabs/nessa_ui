"use client"

import * as React from "react"
import {
  BoldPlugin, BlockquotePlugin, H1Plugin, H2Plugin, H3Plugin, H4Plugin, H5Plugin, H6Plugin,
  ItalicPlugin, StrikethroughPlugin, CodePlugin,
} from "@platejs/basic-nodes/react"
import { CodeBlockPlugin, CodeLinePlugin } from "@platejs/code-block/react"
import { IndentPlugin } from "@platejs/indent/react"
import { LinkPlugin, useLink } from "@platejs/link/react"
import { unwrapLink, upsertLink } from "@platejs/link"
import { ListPlugin, useTodoListElement, useTodoListElementState } from "@platejs/list/react"
import { BulletedListRules, OrderedListRules, TaskListRules, getListAbove, indentList, outdentList, toggleList } from "@platejs/list"
import { MarkdownPlugin, deserializeMd, markdownToAstProcessor, serializeMd } from "@platejs/markdown"
import { TextApi, type NodeEntry } from "platejs"
import {
  Plate, PlateContent, PlateElement, PlateLeaf, ParagraphPlugin, createPlatePlugin, toPlatePlugin, useEditorReadOnly, useEditorVersion, usePlateEditor,
  type PlateEditor, type PlateElementProps, type PlateLeafProps,
} from "platejs/react"
import { Bold, ChevronDown, Strikethrough, ImagePlus, Italic, Link2, List, ListChecks, ListOrdered, Table2, Type, X } from "lucide-react"
import { Button } from "./button"
import { Dialog } from "./dialog"
import { Input } from "./input"
import { cn } from "@/lib/utils"
import { MermaidDiagram } from "./mermaid-diagram"
import { codeZeroWidthFlags, copiedText, copyCleanly } from "./document-editor/copied-text"
import { DocumentTableActions, documentTablePlugins, type DocumentTableAction } from "./document-editor/table"
import { DocumentToolButton } from "./document-editor/tool-button"
import { safeImageSource } from "./document-editor/image-source"
import { MAX_SPREADSHEET_CELLS, spreadsheetFragment } from "./document-editor/clipboard"
import { countItems, countsOneItem } from "./document-editor/list-numbers"
import { documentRemarkPlugins } from "./document-editor/remark"
import { shownToSource, sourceMapping, sourceToShown, type SourceMapping, type SourceNode, type SourceSpan } from "./document-editor/source-map"
import { unwrittenSections, type OutlineBlock, type Unwritten } from "./document-editor/unwritten"

/** Returns a fresh editable insertion block. */
const emptyParagraph = () => ({ type: "p", children: [{ text: "" }] })

/** Displays a block image, drawn by the host when it asks to, and its edit-only removal control. */
function DocumentImage(props: PlateElementProps) {
  const readOnly = useEditorReadOnly()
  const { shared, renderImage } = React.useContext(DocumentSlots)
  const source = safeImageSource(props.element.url, shared)
  const caption = props.element.caption
  const alt = Array.isArray(caption) && typeof caption[0]?.text === "string" ? caption[0].text : ""
  return (
    <PlateElement {...props} as="figure" className="nessa-document-image">
      <div contentEditable={false} tabIndex={readOnly ? undefined : 0}
        onKeyDown={event => {
          if (readOnly || !["Backspace", "Delete"].includes(event.key)) return
          event.preventDefault()
          event.stopPropagation()
          const path = props.editor.api.findPath(props.element)
          if (path) props.editor.tf.removeNodes({ at: path })
          props.editor.tf.focus()
        }}>
        {source && (renderImage ? renderImage({ src: source, alt }) : <img src={source} alt={alt} />)}
        {!readOnly && <Button type="button" size="icon" variant="secondary" className="nessa-document-image-remove" aria-label="Remove image" onClick={() => {
          const path = props.editor.api.findPath(props.element)
          if (path) props.editor.tf.removeNodes({ at: path })
          props.editor.tf.focus()
        }}><X /></Button>}
      </div>
      {props.children}
    </PlateElement>
  )
}

/** Renders link semantics with Plate's URL and click handling. */
function DocumentLink(props: PlateElementProps) {
  const { props: link } = useLink({ element: props.element as Parameters<typeof useLink>[0]["element"] })
  let href: string | undefined
  if (typeof link.href === "string") {
    try {
      const url = new URL(link.href, "https://nessa.invalid/")
      if (["http:", "https:", "mailto:", "tel:"].includes(url.protocol)) href = link.href
    } catch { /* Invalid links render as plain text. */ }
  }
  return <PlateElement {...props} as={href ? "a" : "span"} attributes={{ ...props.attributes, ...link, href }} />
}

/** Renders inline code without spelling marks. */
function DocumentInlineCode(props: PlateLeafProps) {
  return <PlateLeaf {...props} as="code" attributes={{ ...props.attributes, spellCheck: false }} />
}

/** Renders prose blocks without adding an extra paragraph inside list items. */
function DocumentParagraph(props: PlateElementProps) {
  return <PlateElement {...props} as={props.element.listStyleType ? "div" : "p"} />
}

/** Renders list markers outside the editable text, including the checklist checkbox. */
function DocumentList({ element, children }: PlateElementProps) {
  const depth = typeof element.indent === "number" ? element.indent : 1
  const ordered = element.listStyleType === "decimal"
  const todo = element.listStyleType === "todo"
  const List = ordered ? "ol" : "ul"
  const listStyleType = todo ? "none" : ordered ? (depth > 1 ? "lower-alpha" : "decimal") : (depth > 1 ? "circle" : "disc")
  return <List className="nessa-document-list" start={ordered && typeof element.listStart === "number" ? element.listStart : undefined}
    data-marker={listStyleType} style={{ "--nessa-document-list-indent": depth * 24 + "px" } as React.CSSProperties}>
    <li>{todo && <DocumentCheckbox element={element} />}{children}</li>
  </List>
}

/** Connects the checkbox to Plate while keeping it outside caret navigation. */
function DocumentCheckbox({ element }: Pick<PlateElementProps, "element">) {
  const state = useTodoListElementState({ element })
  const { checkboxProps } = useTodoListElement(state)
  const readOnly = useEditorReadOnly()
  return <span className="nessa-document-checkbox" contentEditable={false}>
    <input type="checkbox" aria-label="Checklist item" disabled={readOnly} checked={checkboxProps.checked}
      onMouseDown={checkboxProps.onMouseDown} onChange={event => checkboxProps.onCheckedChange(event.target.checked)} />
  </span>
}

interface DocumentBlockSlots extends Pick<DocumentEditorProps, "afterTitle" | "renderCodeBlock" | "renderImage"> {
  /** Others write this document, so its images load over encrypted connections only. */
  shared?: boolean
}
const DocumentSlots = React.createContext<DocumentBlockSlots>({})

type Waiting = ReadonlyMap<object, { readonly state: Unwritten; readonly writer: string }>
const nothingWaits: Waiting = new Map()
const WaitingSections = React.createContext(nothingWaits)

const headingLevel = ({ type }: PlateEditor["children"][number]) => typeof type === "string" && /^h[1-6]$/.test(type) ? Number(type[1]) : undefined

/** Tells the headings which of their sections `writer` has still to write. */
function DocumentOutline({ editor, writer, children }: { editor: PlateEditor; writer?: string; children: React.ReactNode }) {
  useEditorVersion(editor.id)
  const blocks = editor.children
  const waiting = React.useMemo(() => {
    if (!writer) return nothingWaits
    const sections = unwrittenSections(blocks.map((block): OutlineBlock => {
      const level = headingLevel(block)
      if ((level || block.type === "p" && !block.listStyleType) && !editor.api.string(block as never).trim()) return "empty"
      return level ? { heading: level } : "content"
    }))
    return new Map([...sections].map(([at, state]) => [blocks[at]!, { state, writer }]))
  }, [blocks, editor, writer])
  return <WaitingSections.Provider value={waiting}>{children}</WaitingSections.Provider>
}

/** Renders a heading, faint while its section waits to be written. */
function DocumentHeading(props: PlateElementProps) {
  const waiting = React.useContext(WaitingSections).get(props.element)
  const as = props.element.type as "h1"
  return <PlateElement {...props} as={as} attributes={{
    ...props.attributes,
    "data-unwritten": waiting?.state,
    "data-writer": waiting?.state === "next" ? waiting.writer : undefined,
  } as PlateElementProps["attributes"]} />
}

/** Renders the title and optional application metadata outside the editable heading. */
function DocumentTitle(props: PlateElementProps) {
  const { afterTitle } = React.useContext(DocumentSlots)
  return <>
    <DocumentHeading {...props} />
    {afterTitle && props.editor.children[0] === props.element && <div contentEditable={false} className="nessa-document-byline">{afterTitle}</div>}
  </>
}

/** Keeps fenced code editable and previews Mermaid using the shared renderer. */
function DocumentCode(props: PlateElementProps) {
  const readOnly = useEditorReadOnly()
  const [editingSource, setEditingSource] = React.useState(false)
  const source = editingSource && !readOnly
  const sourceButton = React.useRef<HTMLButtonElement>(null)
  const sourceField = React.useRef<HTMLPreElement>(null)
  const focusAfterToggle = React.useRef<"source" | "preview" | null>(null)
  const { editor, element } = props

  React.useLayoutEffect(() => {
    const target = focusAfterToggle.current
    if (!target || source !== (target === "source")) return
    focusAfterToggle.current = null
    if (target === "preview") {
      sourceButton.current?.focus()
      return
    }
    const path = editor.api.findPath(element)
    if (!path) return
    editor.tf.select(editor.api.start(path))
    editor.tf.focus()
  }, [editor, element, source])

  const showPreview = React.useCallback(() => {
    focusAfterToggle.current = "preview"
    editor.tf.deselect()
    setEditingSource(false)
  }, [editor])

  React.useEffect(() => {
    const field = sourceField.current
    if (!source || !field) return
    const ownerDocument = field.ownerDocument
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing || ownerDocument.activeElement !== field?.closest("[data-slate-editor]") ||
          !field?.contains(ownerDocument.getSelection()?.anchorNode ?? null)) return
      event.preventDefault()
      event.stopPropagation()
      showPreview()
    }
    ownerDocument.addEventListener("keydown", onKeyDown, true)
    return () => ownerDocument.removeEventListener("keydown", onKeyDown, true)
  }, [showPreview, source])

  const { renderCodeBlock } = React.useContext(DocumentSlots)
  const language = typeof props.element.lang === "string" ? props.element.lang : ""
  const chart = props.element.children.map(line => "children" in line && Array.isArray(line.children)
    ? line.children.map(leaf => typeof leaf.text === "string" ? leaf.text : "").join("") : "").join("\n")
  const custom = language && language !== "mermaid" ? renderCodeBlock?.(language, chart) : undefined
  if (language !== "mermaid" && !custom && !source) return <PlateElement {...props} as="pre" className="nessa-document-code" attributes={{ ...props.attributes, spellCheck: false }} />
  return <PlateElement {...props} as="figure" className="nessa-document-diagram">
    {!source && <div contentEditable={false}>{custom || <MermaidDiagram chart={chart} appearance="document" />}</div>}
    <pre ref={sourceField} className="nessa-document-code" spellCheck={false} hidden={!source}>{props.children}</pre>
    {!readOnly && <div contentEditable={false} className="nessa-document-diagram-controls" data-source-open={source || undefined}>
      <Button ref={sourceButton} type="button" size="24" variant={source ? "outline" : "plain"} onClick={() => {
        if (source) showPreview()
        else {
          focusAfterToggle.current = "source"
          setEditingSource(true)
        }
      }}>
        {source ? "Back to preview" : "Edit source"}
      </Button>
    </div>}
  </PlateElement>
}

const documentList = ListPlugin.configure({
  options: { getSiblingListOptions: countsOneItem },
  inputRules: [BulletedListRules.markdown(), OrderedListRules.markdown(), TaskListRules.markdown()],
  handlers: {
    onKeyDown: ({ editor, event }) => {
      if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey ||
        editor.api.above({ match: { type: ["td", "th"] } })) return
      const [item, path] = getListAbove(editor) ?? []
      if (!item || typeof item.indent !== "number" || typeof item.listStyleType !== "string") return
      event.preventDefault()
      if (event.shiftKey) {
        if (item.indent > 1) outdentList(editor)
      } else {
        const [previous] = editor.api.previous({ at: path, match: node => editor.api.isBlock(node) }) ?? []
        if (previous && Number(previous.indent) >= item.indent) indentList(editor, { listStyleType: item.listStyleType })
      }
      return true
    },
  },
  render: { belowNodes: ({ element }) => element.listStyleType ? props => <DocumentList {...props} /> : undefined },
}).overrideEditor(countItems)

/** Lists what the editor can show, for one Markdown syntax. */
const pluginsWith = (remarkPlugins: typeof documentRemarkPlugins) => [
  CodeBlockPlugin.withComponent(DocumentCode), CodeLinePlugin,
  ParagraphPlugin.withComponent(DocumentParagraph), IndentPlugin, documentList, LinkPlugin.configure({ options: { isUrl: isAllowedLinkUrl } }).withComponent(DocumentLink),
  H1Plugin.withComponent(DocumentTitle), ...[H2Plugin, H3Plugin, H4Plugin, H5Plugin, H6Plugin].map(plugin => plugin.withComponent(DocumentHeading)), BlockquotePlugin, BoldPlugin, ItalicPlugin, StrikethroughPlugin, CodePlugin.withComponent(DocumentInlineCode),
  createPlatePlugin({ key: "img", node: { isElement: true, isVoid: true, component: DocumentImage } }),
  toPlatePlugin(MarkdownPlugin).configure({ options: { remarkPlugins } }),
  ...documentTablePlugins,
  createPlatePlugin({ key: "copied-text" }).overrideEditor(copyCleanly),
]
const plugins = pluginsWith(documentRemarkPlugins)

/** Gives a test the editor's own list. Its full type names packages that this one does not depend on. */
export const listedPlugins: (remarkPlugins: typeof documentRemarkPlugins) => readonly object[] = pluginsWith

export interface DocumentEditorHandle {
  /** Returns the current document as Markdown. */
  getMarkdown(): string
  /** Loads Markdown as a fresh document and resets its selection and undo history. */
  replaceMarkdown(markdown: string): void
  /** Returns the current selected text, or an empty string for a caret. */
  getSelectedText(): string
  /** Focuses the editor at its current selection. */
  focus(): void
  /** Returns the UTF-8 byte range of the loaded Markdown that wrote the selected text, while the document is unchanged since it loaded. */
  getSelectionSource(): SourceSpan | undefined
  /** Returns the DOM range showing a UTF-8 byte range of the loaded Markdown, while the document is unchanged since it loaded. */
  getSourceDomRange(span: SourceSpan): Range | undefined
}

export interface DocumentEditorProps {
  /** Markdown loaded on mount. Use the handle to apply later external changes. */
  defaultMarkdown?: string
  /** Reports the latest Markdown after a typing pause or when leaving the editor. */
  onMarkdownChange?: (markdown: string) => void
  /** Adds host-owned actions to each table menu, with the table contents as tab-separated text. */
  getTableActions?: (text: string) => readonly DocumentTableAction[]
  /** Optional presentation immediately after the leading Markdown title. It is excluded from Markdown. */
  afterTitle?: React.ReactNode
  /** Lets the application preview a fenced code language while keeping the source in Markdown. */
  renderCodeBlock?: (language: string, source: string) => React.ReactNode
  /** Draws a picture the document names, in place of loading it at once. The Markdown keeps its address. */
  renderImage?: (image: { src: string; alt: string }) => React.ReactNode
  /** Host actions placed at the end of the formatting toolbar. */
  toolbarEnd?: React.ReactNode
  /** Opens a link on click when reading, or on Command- or Control-click when editing, instead of navigating the page. */
  onOpenLink?: (href: string) => void
  /** Who is filling in this document's outline right now, by name. Headings with nothing under them yet are faint, and the first one carries the name. */
  outlineWriter?: string
  readOnly?: boolean
  label?: string
  placeholder?: string
  className?: string
  ref?: React.Ref<DocumentEditorHandle>
}

type DocumentPoint = { path: number[]; offset: number }

export interface DocumentBindingListener {
  pictureLeftOut(): void
  markdownChanged(): void
}

/** A document that is kept somewhere else and shown by this editor. */
export interface DocumentBinding {
  /** The Markdown syntax it is written in. */
  readonly remarkPlugins: typeof documentRemarkPlugins
  /** Reads what is shown until it is opened. */
  read(editor: PlateEditor, markdown: string): PlateEditor["children"]
  /** Follows an editor until the returned function is called. It also takes over undo. */
  open(editor: PlateEditor, listener: DocumentBindingListener): () => void
  /** The latest text, also once it is closed. */
  readonly markdown: string
  /** Tells that the text or the selection changed. */
  changed(): void
  /** Runs just before the text is drawn again. */
  redrawing(): void
  spanOf(start: DocumentPoint, end: DocumentPoint): SourceSpan | undefined
  rangeOf(span: SourceSpan): { anchor: DocumentPoint; focus: DocumentPoint } | undefined
}

/** Says when what it holds is about to be drawn again, while the page still shows the old. */
class BeforeRedraw extends React.Component<{ run?: () => void; children: React.ReactNode }> {
  getSnapshotBeforeUpdate() {
    this.props.run?.()
    return null
  }

  componentDidUpdate() {}

  render() {
    return this.props.children
  }
}

interface DocumentSurfaceProps extends DocumentEditorProps {
  binding?: DocumentBinding
  /** Drawn over the text. */
  overlay?: React.ReactNode
}

/** Edits Markdown with Plate and exposes document content independently of product persistence. */
export function DocumentEditor(props: DocumentEditorProps) {
  return <DocumentSurface {...props} />
}

/** The editing surface that ordinary and live documents share. */
export function DocumentSurface({
  binding, overlay, defaultMarkdown = "", onMarkdownChange, getTableActions, afterTitle, renderCodeBlock, renderImage, toolbarEnd, onOpenLink, outlineWriter, readOnly = false, label = "Document text", placeholder = "Start writing…", className, ref,
}: DocumentSurfaceProps) {
  const [initialMarkdown, setInitialMarkdown] = React.useState(defaultMarkdown)
  const [revision, setRevision] = React.useState(0)
  const editor = usePlateEditor({
    plugins: binding ? pluginsWith(binding.remarkPlugins) : plugins,
    value: editor => {
      const value = binding ? binding.read(editor, initialMarkdown) : deserializeMd(editor, initialMarkdown)
      return value.length ? value : [emptyParagraph()]
    },
  }, [revision])
  const loaded = React.useMemo(() => ({ markdown: initialMarkdown, serialized: binding ? "" : serializeMd(editor) }), [binding, editor, initialMarkdown])
  const sourceMap = React.useRef<{ value: PlateEditor["children"]; map?: SourceMapping }>(undefined)
  const [pasteNotice, setPasteNotice] = React.useState("")
  const leavePictureOut = React.useCallback(() => setPasteNotice("Pictures can't be added here yet."), [])
  const [panel, setPanel] = React.useState<"text" | "table">()
  const [link, setLink] = React.useState<{ url: string; editing: boolean }>()
  const [rows, setRows] = React.useState(3)
  const [columns, setColumns] = React.useState(3)
  const [rowInput, setRowInput] = React.useState("3")
  const [colInput, setColInput] = React.useState("3")
  const [customSize, setCustomSize] = React.useState(false)
  const [toolbarVisible, setToolbarVisible] = React.useState(true)
  const toolbarRef = React.useRef<HTMLDivElement>(null)
  const toolbarTimer = React.useRef<ReturnType<typeof setTimeout>>(undefined)
  const files = React.useRef<HTMLInputElement>(null)
  const urlField = React.useRef<HTMLInputElement>(null)
  const imageReaders = React.useRef(new Set<AbortController>())
  const imageQueue = React.useRef(Promise.resolve())
  const markdownTimer = React.useRef<ReturnType<typeof setTimeout>>(undefined)
  const markdownCallback = React.useRef(onMarkdownChange)
  React.useLayoutEffect(() => { markdownCallback.current = onMarkdownChange }, [onMarkdownChange])
  const flushMarkdown = React.useCallback(() => {
    if (markdownTimer.current === undefined) return
    clearTimeout(markdownTimer.current)
    markdownTimer.current = undefined
    markdownCallback.current?.(binding ? binding.markdown : currentMarkdown(editor, loaded))
  }, [binding, editor, loaded])

  /** Maps the shown text to the loaded Markdown, or answers undefined once the document has changed. */
  function mapping() {
    if (sourceMap.current?.value !== editor.children) {
      const unchanged = serializeMd(editor) === loaded.serialized
      sourceMap.current = { value: editor.children, map: unchanged ? buildMapping(editor, loaded.markdown) : undefined }
    }
    return sourceMap.current.map
  }

  function queueMarkdownChange() {
    clearTimeout(markdownTimer.current)
    markdownTimer.current = setTimeout(flushMarkdown, 250)
  }
  React.useEffect(() => binding?.open(editor, {
    pictureLeftOut: leavePictureOut,
    markdownChanged: () => { if (markdownCallback.current) markdownTimer.current ??= setTimeout(flushMarkdown, 250) },
  }), [binding, editor, flushMarkdown, leavePictureOut])
  const instance = React.useId()
  const shared = !!binding
  const slots = React.useMemo(() => ({ afterTitle, renderCodeBlock, renderImage, shared }), [afterTitle, renderCodeBlock, renderImage, shared])

  React.useImperativeHandle(ref, () => ({
    getMarkdown: () => binding ? binding.markdown : currentMarkdown(editor, loaded),
    replaceMarkdown: markdown => {
      setLink(undefined)
      setPanel(undefined)
      setPasteNotice("")
      clearTimeout(markdownTimer.current)
      markdownTimer.current = undefined
      for (const reader of imageReaders.current) reader.abort()
      setInitialMarkdown(markdown)
      setRevision(current => current + 1)
    },
    getSelectedText: () =>
      editor.selection && !editor.api.isCollapsed()
        ? copiedText(editor.api.string(editor.selection), {
            html: false,
            preserveCodeFlags: codeZeroWidthFlags(editor.api.fragment()),
          })
        : "",
    focus: () => editor.tf.focus(),
    getSelectionSource: () => {
      const selection = editor.selection
      if (binding) {
        const [start, end] = selection && !editor.api.isCollapsed() ? editor.api.edges(selection) : []
        return start && end && binding.spanOf(start, end)
      }
      const map = selection && !editor.api.isCollapsed() ? mapping() : undefined
      if (!selection || !map) return undefined
      const [start, end] = editor.api.edges(selection)
      const from = map.indexOf(start)
      const to = map.indexOf(end)
      return from === undefined || to === undefined ? undefined : shownToSource(loaded.markdown, map.source, map.shownToSource, from, to)
    },
    getSourceDomRange: span => {
      if (binding) {
        const range = binding.rangeOf(span)
        try { return range && editor.api.toDOMRange(range) } catch { return undefined }
      }
      const map = mapping()
      const shown = map && sourceToShown(loaded.markdown, map.source, map.sourceToShown, span)
      const anchor = shown && map.pointAt(shown.start, false)
      const focus = shown && map.pointAt(shown.end, true)
      if (!anchor || !focus) return undefined
      try { return editor.api.toDOMRange({ anchor, focus }) } catch { return undefined }
    },
  }), [binding, editor, loaded])
  React.useEffect(() => () => {
    for (const reader of imageReaders.current) reader.abort()
    flushMarkdown()
  }, [flushMarkdown])
  React.useEffect(() => {
    return () => clearTimeout(toolbarTimer.current)
  }, [])
  React.useEffect(() => {
    if (readOnly) setPanel(undefined)
  }, [readOnly])
  React.useEffect(() => {
    if (!panel || link) return
    const owner = toolbarRef.current?.ownerDocument
    if (!owner) return
    return bindToolbarPanelDismiss(owner, () => toolbarRef.current, () => {
      setPanel(undefined)
      editor.tf.focus()
    }, () => setPanel(undefined))
  }, [editor, link, panel])

  /** Shows the dock and restarts its idle timer. */
  function revealToolbar() {
    setToolbarVisible(true)
    clearTimeout(toolbarTimer.current)
    toolbarTimer.current = setTimeout(() => setToolbarVisible(false), 30_000)
  }

  /** Inserts only valid raster files as blocks outside the text or cell being edited. */
  async function insertImages(input: FileList | File[]) {
    const images = Array.from(input).filter(file => /^image\/(?:png|jpeg|gif|webp|avif|bmp)$/.test(file.type))
    if (!images.length) return
    if (binding) return leavePictureOut()
    const controller = new AbortController()
    imageReaders.current.add(controller)
    const selection = editor.selection
    const after = selection ? selection.focus.path[0] + 1 : editor.children.length
    const next = after < editor.children.length ? editor.api.pathRef([after]) : undefined
    const previous = imageQueue.current
    let complete!: () => void
    imageQueue.current = new Promise<void>(resolve => { complete = resolve })
    try {
      await previous
      if (controller.signal.aborted) return
      const nodes = await Promise.all(images.map(file => new Promise<{ type: string; url: string; caption: { text: string }[]; children: { text: string }[] } | undefined>(resolve => {
        const reader = new FileReader()
        const abort = () => { if (reader.readyState === FileReader.LOADING) reader.abort() }
        controller.signal.addEventListener("abort", abort, { once: true })
        reader.onloadend = () => {
          controller.signal.removeEventListener("abort", abort)
          resolve(typeof reader.result === "string" ? { type: "img", url: reader.result, caption: [{ text: file.name }], children: [{ text: "" }] } : undefined)
        }
        reader.readAsDataURL(file)
      })))
      if (controller.signal.aborted || next && !next.current) return
      const index = next?.current?.[0] ?? editor.children.length
      const loaded = nodes.filter(node => node !== undefined)
      if (!loaded.length) return
      const select = editor.selection === selection && !!editor.api.toDOMNode(editor)?.matches(":focus")
      editor.tf.withNewBatch(() => editor.tf.insertNodes([...loaded, emptyParagraph()], { at: [index], select }))
    } finally {
      imageReaders.current.delete(controller)
      next?.unref()
      complete()
    }
  }

  /** Inserts a headed table at the cursor with the requested dimensions. */
  function insertTable(rowCount: number, colCount: number) {
    if (![rowCount, colCount].every(value => Number.isInteger(value) && value >= 1 && value <= 100)) return
    setPanel(undefined)
    const index = editor.selection ? editor.selection.focus.path[0] + 1 : editor.children.length
    editor.tf.withNewBatch(() => {
      editor.tf.insert.table({ rowCount, colCount, header: true }, { at: [index] })
      if (index === editor.children.length - 1) editor.tf.insertNodes(emptyParagraph(), { at: [index + 1] })
      editor.tf.select(editor.api.start([index]))
    })
    editor.tf.focus()
  }

  /** Returns the link that the selection touches. */
  const chosenLink = (): NodeEntry | undefined => editor.selection ? editor.api.nodes({ at: editor.selection, match: { type: "a" } }).next().value : undefined
  /** Opens the link dialog with the URL of a link intersecting the current selection. */
  function openLink() {
    setPanel(undefined)
    const node = chosenLink()?.[0]
    setLink({ url: node && "url" in node && typeof node.url === "string" ? node.url : "", editing: !!node })
  }
  /** Links what is selected now, since someone else may have moved it while the dialog was open. */
  function saveLink(url: string) {
    const chosen = chosenLink()
    editor.tf.select((chosen && editor.api.range(chosen[1])) ?? editor.selection ?? editor.api.end([]))
    if (!upsertLink(editor, { url })) {
      urlField.current?.setCustomValidity("Enter an http, https, mailto, or tel URL.")
      urlField.current?.reportValidity()
      return
    }
    setLink(undefined)
  }
  /** Removes the link intersecting the current selection while keeping its text. */
  function removeLink() {
    const chosen = chosenLink()
    if (chosen) {
      editor.tf.select(editor.api.range(chosen[1]))
      unwrapLink(editor)
    }
    setLink(undefined)
  }

  /** Formats the current caret or selection without moving focus into the toolbar. */
  function apply(format: () => void) {
    editor.tf.focus()
    format()
    setPanel(undefined)
  }

  return <DocumentSlots.Provider value={slots}><DocumentTableActions.Provider value={getTableActions}><Plate editor={editor} readOnly={readOnly} onChange={binding && (() => binding.changed())} onValueChange={onMarkdownChange && !binding ? queueMarkdownChange : undefined}>
    <section className={cn("nessa-document-editor", className)}
      onClickCapture={event => {
        const href = editorLink(event.target)
        if (!onOpenLink || !href || event.button !== 0 || !readOnly && !event.metaKey && !event.ctrlKey) return
        event.preventDefault()
        event.stopPropagation()
        onOpenLink(href)
      }}
      onAuxClickCapture={event => { if (onOpenLink && editorLink(event.target)) event.preventDefault() }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setPanel(undefined)
          flushMarkdown()
        }
      }}
      onPointerMove={event => {
        if (!readOnly && event.currentTarget.getBoundingClientRect().bottom - event.clientY < 90) revealToolbar()
      }}
      onDropCapture={binding && (event => {
        if (!event.dataTransfer.files.length) return
        event.preventDefault()
        event.stopPropagation()
        if (!readOnly) void insertImages(event.dataTransfer.files)
      })}
      onPasteCapture={event => {
        if (readOnly) return
        setPasteNotice("")
        const { clipboardData } = event
        if (clipboardData.getData("application/x-slate-fragment")) return
        const fragment = spreadsheetFragment(editor, clipboardData)
        if (!fragment) {
          if (!Array.from(clipboardData.files).some(file => /^image\/(?:png|jpeg|gif|webp|avif|bmp)$/.test(file.type))) return
          const contents = document.createElement("template")
          contents.innerHTML = clipboardData.getData("text/html")
          if (contents.content.textContent?.trim()) return
          event.preventDefault()
          event.stopPropagation()
          void insertImages(clipboardData.files)
          return
        }
        event.preventDefault()
        event.stopPropagation()
        if (fragment === "too-large") {
          setPasteNotice(`Paste up to ${MAX_SPREADSHEET_CELLS.toLocaleString()} spreadsheet cells at a time.`)
          return
        }
        if (!editor.selection) editor.tf.select(editor.api.end([]))
        editor.tf.withNewBatch(() => editor.tf.insertFragment(fragment))
      }}>
      <BeforeRedraw run={binding && (() => binding.redrawing())}><DocumentOutline editor={editor} writer={outlineWriter}><PlateContent className="nessa-document-content" aria-label={label} placeholder={placeholder}
        {...binding && readOnly ? { role: "textbox", "aria-readonly": true, "aria-multiline": true } : undefined}
        onFocus={() => { if (!readOnly) revealToolbar() }} /></DocumentOutline></BeforeRedraw>
      {overlay}
      <div role="status" className={pasteNotice ? "mx-auto max-w-fit rounded-md bg-muted px-3 py-2 nessa-text-2" : "sr-only"}>{pasteNotice}</div>
      {!readOnly && <div className="nessa-document-dock">
        <div ref={toolbarRef} className="nessa-document-toolbar" role="group" aria-label="Document formatting"
          data-idle={!toolbarVisible && !panel || undefined}
          onFocus={revealToolbar} onPointerEnter={revealToolbar}
          onMouseDown={event => {
            const target = event.target as HTMLElement
            if (target.closest("button") || (target.closest(".nessa-document-popover") && !target.closest("input"))) event.preventDefault()
          }}
          onKeyDown={event => { if (event.key === "Escape") { setPanel(undefined); editor.tf.focus() } }}>
          <DocumentToolButton wide label="Text style" aria-expanded={panel === "text"} onClick={() => setPanel(panel === "text" ? undefined : "text")}><Type /><ChevronDown className="nessa-document-tool-caret" /></DocumentToolButton>
          <span className="nessa-document-tool-gap" aria-hidden="true" />
          <DocumentToolButton label="Bold" onClick={() => apply(() => editor.tf.toggleMark("bold"))}><Bold /></DocumentToolButton>
          <DocumentToolButton label="Italic" onClick={() => apply(() => editor.tf.toggleMark("italic"))}><Italic /></DocumentToolButton>
          <DocumentToolButton label="Link" onClick={openLink}><Link2 /></DocumentToolButton>
          <span className="nessa-document-tool-gap" aria-hidden="true" />
          <DocumentToolButton label="Bulleted list" onClick={() => apply(() => toggleList(editor, { listStyleType: "disc" }))}><List /></DocumentToolButton>
          <DocumentToolButton label="Checklist" onClick={() => apply(() => toggleList(editor, { listStyleType: "todo" }))}><ListChecks /></DocumentToolButton>
          <DocumentToolButton label="Table" aria-expanded={panel === "table"} onClick={() => setPanel(panel === "table" ? undefined : "table")}><Table2 /></DocumentToolButton>
          {!binding && <DocumentToolButton label="Image" onClick={() => { setPanel(undefined); files.current?.click() }}><ImagePlus /></DocumentToolButton>}
          {toolbarEnd ? <><span className="nessa-document-tool-gap" aria-hidden="true" />{toolbarEnd}</> : null}
          <input hidden ref={files} type="file" multiple accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp"
            onChange={event => { void insertImages(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = "" }} />
          {panel === "text" && <div className="nessa-document-popover" role="group" aria-label="Text formatting">
            {(["p", "h2", "h3", "blockquote"] as const).map((type, index) => <Button key={type} type="button" size="sm" variant="ghost"
              onClick={() => apply(() => applyTextStyle(editor, type))}>
              {["Paragraph", "Heading", "Subheading", "Quote"][index]}
            </Button>)}
            <span className="nessa-document-popover-rule" aria-hidden="true" />
            <Button type="button" size="sm" variant="ghost" onClick={() => apply(() => toggleList(editor, { listStyleType: "decimal" }))}><ListOrdered /> Numbered list</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => apply(() => editor.tf.toggleMark("strikethrough"))}><Strikethrough /> Strikethrough</Button>
          </div>}
          {panel === "table" && <div className="nessa-document-popover" role="group" aria-label="Insert table">
            <Button type="button" variant="ghost" size="sm" onClick={() => {
              if (!customSize) { setRowInput(String(rows)); setColInput(String(columns)) }
              setCustomSize(!customSize)
            }} aria-expanded={customSize}>{rows} × {columns} · Custom size</Button>
            {customSize ? <form className="grid gap-2 p-2" onSubmit={event => { event.preventDefault(); insertTable(Number(rowInput), Number(colInput)) }}>
              <label>Rows <Input type="number" min={1} max={100} value={rowInput} onChange={event => {
                const value = event.target.value
                setRowInput(value)
                const parsed = Number(value)
                if (value !== "" && Number.isInteger(parsed) && parsed >= 1 && parsed <= 100) setRows(parsed)
              }} required /></label>
              <label>Columns <Input type="number" min={1} max={100} value={colInput} onChange={event => {
                const value = event.target.value
                setColInput(value)
                const parsed = Number(value)
                if (value !== "" && Number.isInteger(parsed) && parsed >= 1 && parsed <= 100) setColumns(parsed)
              }} required /></label>
              <Button type="submit" size="sm">Insert table</Button>
            </form> : <div className="nessa-document-table-picker">
              {Array.from({ length: 36 }, (_, index) => {
                const row = Math.floor(index / 6) + 1
                const column = index % 6 + 1
                return <button key={index} type="button" aria-label={`Insert ${row} rows by ${column} columns`}
                  data-selected={row <= rows && column <= columns || undefined}
                  onFocus={() => { setRows(row); setColumns(column); setRowInput(String(row)); setColInput(String(column)) }}
                  onPointerEnter={() => { setRows(row); setColumns(column); setRowInput(String(row)); setColInput(String(column)) }} onClick={() => insertTable(row, column)} />
              })}
            </div>}
          </div>}
        </div>
      </div>}
      {!readOnly && <Dialog title={link?.editing ? "Edit link" : "Insert link"} open={!!link}
        onOpenChange={open => { if (!open) setLink(undefined) }} initialFocus={urlField} onReturnFocus={() => editor.tf.focus()}>
        <form className="grid gap-3" onSubmit={event => {
          event.preventDefault()
          if (!link) return
          const parsed = parseEditableLinkUrl(link.url)
          if (!parsed) {
            urlField.current?.setCustomValidity("Enter an http, https, mailto, or tel URL.")
            urlField.current?.reportValidity()
            return
          }
          saveLink(parsed)
        }}>
          <label htmlFor={instance + "-url"}>URL</label>
          <Input id={instance + "-url"} ref={urlField} type="url" required placeholder="https://example.com"
            value={link?.url ?? ""} onChange={event => {
              event.currentTarget.setCustomValidity("")
              if (link) setLink({ ...link, url: event.target.value })
            }} />
          <div className="flex items-center justify-end gap-2">
            {link?.editing && <Button type="button" variant="ghost" onClick={removeLink}>Remove link</Button>}
            <Button type="submit">{link?.editing ? "Save link" : "Insert link"}</Button>
          </div>
        </form>
      </Dialog>}
    </section>
  </Plate></DocumentTableActions.Provider></DocumentSlots.Provider>
}

export type { DocumentTableAction, SourceSpan }

/** Parses a link URL accepted by the document editor: http, https, mailto, or tel. */
export function parseEditableLinkUrl(raw: string): string | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  try {
    const url = new URL(trimmed)
    if (url.protocol === "http:" || url.protocol === "https:") return url.hostname ? url.href : undefined
    if (url.protocol === "mailto:" || url.protocol === "tel:") return url.pathname.trim() ? url.href : undefined
    return undefined
  } catch {
    return undefined
  }
}

/** Accepts http, https, mailto, tel, and safe relative or fragment URLs for Plate link deserialization. */
export function isAllowedLinkUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return false
  if (parseEditableLinkUrl(trimmed) !== undefined) return true
  return /^(?:\/(?!\/)|\.?\.\/|#)/.test(trimmed)
}

/** Converts selected prose blocks to the target style and strips list attributes from list items. */
export function applyTextStyle(editor: PlateEditor, type: "p" | "h2" | "h3" | "blockquote") {
  const match = { type: ["p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote"] }
  editor.tf.withoutNormalizing(() => {
    editor.tf.unsetNodes(["listStyleType", "indent", "checked", "listStart", "listRestart", "listRestartPolite"], { match })
    editor.tf.setNodes({ type }, { match })
  })
}

/** Binds capture-phase outside-click and Escape dismissal for an open formatting toolbar popover. */
export function bindToolbarPanelDismiss(
  owner: Pick<Document, "addEventListener" | "removeEventListener">,
  toolbar: () => Pick<HTMLElement, "contains"> | null,
  onEscape: () => void,
  onOutside: () => void,
): () => void {
  const onPointerDown = (event: Event) => {
    if (!toolbar()?.contains(event.target as Node)) onOutside()
  }
  const onKeyDown = (event: Event) => {
    const keyEvent = event as KeyboardEvent
    if (keyEvent.key !== "Escape" || keyEvent.isComposing) return
    keyEvent.preventDefault()
    keyEvent.stopPropagation()
    onEscape()
  }
  owner.addEventListener("pointerdown", onPointerDown, true)
  owner.addEventListener("keydown", onKeyDown, true)
  return () => {
    owner.removeEventListener("pointerdown", onPointerDown, true)
    owner.removeEventListener("keydown", onKeyDown, true)
  }
}

/** Returns the loaded Markdown byte for byte while the document still serializes as it did on load. */
function currentMarkdown(editor: PlateEditor, loaded: { markdown: string; serialized: string }) {
  const markdown = serializeMd(editor)
  return markdown === loaded.serialized ? loaded.markdown : markdown
}

/** Pairs every shown character with the Markdown character that wrote it. */
function buildMapping(editor: PlateEditor, markdown: string): SourceMapping {
  const leaves = Array.from(editor.api.nodes({ at: [], match: node => TextApi.isText(node) }),
    ([node, path]) => ({ path, text: TextApi.isText(node) ? node.text : "" }))
  return sourceMapping(leaves, markdownToAstProcessor(editor, markdown) as SourceNode, markdown)
}

/** Returns the href of the document link an event landed on, leaving host content alone. */
function editorLink(target: EventTarget) {
  return target instanceof Element ? target.closest(".nessa-document-content a[data-slate-node=\"element\"][href]")?.getAttribute("href") ?? undefined : undefined
}
