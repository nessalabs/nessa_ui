"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

import { Button } from "../../components/button"
import { ChatTabs, type ChatTabItem } from "../../components/chat-tabs"
import { FileIcon } from "../../components/file-tree/file-icon"
import { FileTree } from "../../components/file-tree/file-tree"
import { formatFileSize } from "../../components/file-preview/file-kind"
import { FilePreview, FilePreviewContent } from "../../components/file-preview/file-preview"
import type { FilePreviewRendererMap, FilePreviewRendererProps } from "../../components/file-preview/file-preview-context"
import { FilePreviewTextLoading } from "../../components/file-preview/file-preview-loading"
import { useFileText } from "../../components/file-preview/use-file-text"
import { ReplyMarkdown, type ReplyMarkdownProps } from "../../components/reply-markdown"
import {
  emptyFileLoads,
  fileSignature,
  requestFileLoad,
  retainFileLoads,
  settleFileLoad,
  type FileLoads,
  type FileSource,
} from "./file-loads"

export interface FileBrowserFile extends FileSource {
  meta?: React.ReactNode
}

export interface FileBrowserFrame {
  tree: React.ReactNode
  tabs: React.ReactNode
  preview: React.ReactNode
}

export interface FileBrowserProps {
  files: readonly FileBrowserFile[]
  total: number
  open: readonly string[]
  active: string | null
  onOpen(id: string): void
  onClose(id: string): void
  onActivate(id: string): void
  load(id: string): Promise<Blob>
  actions?(id: string): React.ReactNode
  /** Extra or replacement preview renderers by file kind, as FilePreview takes them. */
  renderers?: FilePreviewRendererMap
  children?(frame: FileBrowserFrame): React.ReactNode
  label?: string
  className?: string
}

function baseName(path: string) {
  return path.slice(path.lastIndexOf("/") + 1)
}

function treePaths(files: readonly FileBrowserFile[]) {
  const byPath = new Map<string, string>()
  const byId = new Map<string, string>()
  for (const file of files) {
    let path = file.path
    for (let copy = 2; byPath.has(path); copy += 1) {
      const slash = file.path.lastIndexOf("/") + 1
      const dot = file.path.lastIndexOf(".")
      const stemEnd = dot > slash ? dot : file.path.length
      path = `${file.path.slice(0, stemEnd)} (${copy})${file.path.slice(stemEnd)}`
    }
    byPath.set(path, file.id)
    byId.set(file.id, path)
  }
  return { byPath, byId }
}

export interface FileBrowserMarkdownProps extends FilePreviewRendererProps {
  /** Elements the host draws itself, by tag name, as ReplyMarkdown takes them. */
  components?: ReplyMarkdownProps["components"]
}

/** FileBrowser's own Markdown renderer: the file read like a reply. */
function FileBrowserMarkdown({ file, components }: FileBrowserMarkdownProps) {
  const state = useFileText(file)
  if (state.status === "loading") return <FilePreviewTextLoading className="h-40" />
  if (state.status === "error") {
    return <p className="m-0 py-20 text-center nessa-text-3 text-muted-foreground">This file could not be read.</p>
  }
  return (
    <div data-slot="file-browser-markdown" className="max-w-[76ch] px-7 pt-5 pb-10 nessa-text-5 text-foreground">
      <ReplyMarkdown components={components} className="text-[length:inherit] leading-[inherit] tracking-[inherit] [&_li:has(>input,>p>input)]:-ms-[1.2em] [&_li:has(>input,>p>input)]:list-none [&_li>input]:mr-2 [&_li>p>input]:mr-2 [&_li>input]:align-[-1px] [&_li>p>input]:align-[-1px]">
        {state.text}
      </ReplyMarkdown>
    </div>
  )
}

const browserRenderers: FilePreviewRendererMap = { markdown: FileBrowserMarkdown }

function useFileLoads(
  files: readonly FileBrowserFile[],
  open: readonly string[],
  active: string | null,
  load: (id: string) => Promise<Blob>,
) {
  const loadsRef = React.useRef<FileLoads>(emptyFileLoads)
  const loadRef = React.useRef(load)
  loadRef.current = load
  const [, rendered] = React.useReducer((count: number) => count + 1, 0)

  const commit = React.useCallback((next: FileLoads) => {
    if (next === loadsRef.current) return
    loadsRef.current = next
    rendered()
  }, [])

  const start = React.useCallback(
    (source: FileSource, retry: boolean) => {
      const { loads, request } = requestFileLoad(loadsRef.current, source, retry)
      if (request === null) return
      commit(loads)
      loadRef.current(source.id).then(
        (blob) => {
          const file = new File([blob], baseName(source.path), { type: source.mimeType || blob.type })
          commit(settleFileLoad(loadsRef.current, source.id, request, { ok: true, file }))
        },
        (error: unknown) => {
          const message = error instanceof Error ? error.message : String(error)
          commit(settleFileLoad(loadsRef.current, source.id, request, { ok: false, message }))
        },
      )
    },
    [commit],
  )

  const openKey = open.join("\n")
  React.useEffect(() => {
    const kept = new Set(openKey === "" ? [] : openKey.split("\n"))
    if (active !== null) kept.add(active)
    commit(retainFileLoads(loadsRef.current, files.filter((file) => kept.has(file.id))))
  }, [commit, files, openKey, active])

  const activeSource = active === null ? undefined : files.find((file) => file.id === active)
  const activeKey = activeSource ? JSON.stringify([activeSource.id, fileSignature(activeSource)]) : null
  const activeRef = React.useRef(activeSource)
  activeRef.current = activeSource
  React.useEffect(() => {
    if (activeKey !== null && activeRef.current) start(activeRef.current, false)
  }, [activeKey, start])

  return {
    loadOf: (id: string) => loadsRef.current.byId.get(id),
    retry: (source: FileSource) => start(source, true),
  }
}

function FileBrowser({
  files,
  total,
  open,
  active,
  onOpen,
  onClose,
  onActivate,
  load,
  actions,
  renderers,
  children,
  label = "Files",
  className,
}: FileBrowserProps) {
  const previewRenderers = React.useMemo(() => ({ ...browserRenderers, ...renderers }), [renderers])
  const paths = React.useMemo(() => treePaths(files), [files])
  const filesById = React.useMemo(() => new Map(files.map((file) => [file.id, file])), [files])
  const { loadOf, retry } = useFileLoads(files, open, active, load)

  const activeFile = active === null ? undefined : filesById.get(active)
  const tabs: ChatTabItem[] = open.flatMap((id) => {
    const file = filesById.get(id)
    if (!file) return []
    return [{ id, title: baseName(file.path), kind: "file" as const, closeable: true, icon: <FileIcon path={file.path} /> }]
  })

  const tree = (
    <div data-slot="file-browser-tree" className="flex min-h-0 flex-1 flex-col">
      <FileTree
        paths={[...paths.byPath.keys()]}
        label={label}
        selected={active === null ? null : (paths.byId.get(active) ?? null)}
        onSelect={(path) => {
          const id = paths.byPath.get(path)
          if (id !== undefined) onOpen(id)
        }}
      />
      {total > files.length ? (
        <p data-slot="file-browser-total" className="m-0 shrink-0 px-2 pt-2 nessa-text-2 text-muted-foreground">
          {`Showing ${files.length} of ${total} files`}
        </p>
      ) : null}
    </div>
  )

  const tabStrip =
    tabs.length > 0 ? (
      <ChatTabs
        variant="plain"
        label="Open files"
        tabs={tabs}
        value={active}
        onValueChange={onActivate}
        onClose={onClose}
        className="min-w-0 flex-1 [&_[data-slot=chat-tab]]:max-w-49 [&_[data-slot=chat-tab]_[role=tab]>span[aria-hidden=true]]:size-3 [&_[data-slot=chat-tab]_[role=tab]>span[aria-hidden=true]_svg]:size-3"
      />
    ) : null

  const state = activeFile ? loadOf(activeFile.id) : undefined
  const inTabs = activeFile !== undefined && tabs.some((tab) => tab.id === activeFile.id)
  const preview = activeFile ? (
    <div
      data-slot="file-browser-file"
      className="flex min-h-0 flex-col"
      {...(inTabs
        ? { role: "tabpanel", id: `chat-tab-panel-${activeFile.id}`, "aria-labelledby": `chat-tab-${activeFile.id}` }
        : null)}
    >
      <div data-slot="file-browser-file-head" className="mt-1.5 mb-2.5 flex min-h-8 items-center justify-between gap-3">
        <p className="m-0 min-w-0 nessa-text-2 text-muted-foreground">
          {[activeFile.path, formatFileSize(activeFile.size)].join(" · ")}
          {activeFile.meta ? <> · {activeFile.meta}</> : null}
        </p>
        {actions ? <div className="flex shrink-0 items-center gap-1">{actions(activeFile.id)}</div> : null}
      </div>
      <div data-slot="file-browser-viewer" className="max-w-[47.5rem]">
        {state?.state === "ready" ? (
          <FilePreview
            key={state.request}
            blob={state.file}
            renderers={previewRenderers}
            className="h-auto overflow-visible rounded-none border-0 bg-transparent"
          >
            <FilePreviewContent className="overflow-visible" />
          </FilePreview>
        ) : state?.state === "error" ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-20 nessa-text-3 text-muted-foreground">
            <span>{`${baseName(activeFile.path)} could not be loaded.`}</span>
            <Button variant="outline" size="sm" onClick={() => retry(activeFile)}>
              Try again
            </Button>
          </div>
        ) : (
          <FilePreviewTextLoading className="h-40 px-0" />
        )}
      </div>
    </div>
  ) : (
    <p data-slot="file-browser-empty" className="m-0 py-20 text-center nessa-text-3 text-muted-foreground">
      {files.length === 0 ? "No files yet." : "Pick a file on the left."}
    </p>
  )

  if (children) return <>{children({ tree, tabs: tabStrip, preview })}</>

  return (
    <div
      data-slot="file-browser"
      className={cn("grid min-h-0 grid-cols-[minmax(0,17.5rem)_minmax(0,1fr)] font-sans", className)}
    >
      <div className="flex min-h-0 flex-col border-e border-hairline bg-sidebar p-3">{tree}</div>
      <div className="flex min-h-0 min-w-0 flex-col pt-2.5">
        {tabStrip ? <div className="flex shrink-0 px-3 pb-2">{tabStrip}</div> : null}
        <div className="min-h-0 flex-1 overflow-y-auto px-8 py-2">{preview}</div>
      </div>
    </div>
  )
}

export { FileBrowser, FileBrowserMarkdown }
