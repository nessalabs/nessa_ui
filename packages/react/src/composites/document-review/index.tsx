"use client"

import * as React from "react"
import { ArrowUp, ArrowUpRight, FileText, MessageCircle, MousePointerSquareDashed, Upload, X } from "lucide-react"
import { Button } from "@/components/button"
import { DocumentEditor, type DocumentEditorHandle, type DocumentEditorProps } from "@/components/document-editor"
import { SplitView, SplitViewPanel, SplitViewSeparator } from "@/components/split-view"
import { SelectionTooltip, SelectionTooltipAction, SelectionTooltipLabel, SelectionTooltipSeparator } from "@/components/selection-tooltip"

export interface DocumentComment {
  id: string
  author: string
  text: string
  quote?: string
  kind?: "table"
  replies?: readonly Pick<DocumentComment, "id" | "author" | "text">[]
}

export interface DocumentReviewProps extends Omit<DocumentEditorProps, "ref"> {
  /** Display title supplied by the host. The first Markdown heading remains editable. */
  title: string
  /** Comments displayed by the review panel, in the order supplied by the host. */
  comments?: readonly DocumentComment[]
  /** Enables posting and passes the draft and selected text to the application. */
  onComment?: (comment: { text: string; quote?: string; kind?: "table"; replyTo?: string; sendToAgent?: boolean }) => void
  /** Enables Share and passes a snapshot to the application for its sharing flow. */
  onShare?: (document: { title: string; markdown: string }) => void
  /** Enables the Ask agent action for selected text and the current Markdown. */
  onAskAgent?: (document: { title: string; markdown: string; selection: string }) => void
  editorRef?: React.RefObject<DocumentEditorHandle | null>
}

/** Composes the document editor with application-owned sharing and review. */
export function DocumentReview({
  title, comments = [], onComment, onShare, onAskAgent, editorRef, className, ...editorProps
}: DocumentReviewProps) {
  const localEditor = React.useRef<DocumentEditorHandle>(null)
  const editor = editorRef ?? localEditor
  const [reviewOpen, setReviewOpen] = React.useState(false)
  const [quote, setQuote] = React.useState("")
  const [tableComment, setTableComment] = React.useState(false)
  const [replyTo, setReplyTo] = React.useState<DocumentComment>()
  const [sendToAgent, setSendToAgent] = React.useState(false)
  const [draft, setDraft] = React.useState("")
  const textarea = React.useRef<HTMLTextAreaElement>(null)
  const surface = React.useRef<HTMLDivElement>(null)
  const [selection, setSelection] = React.useState<{ quote: string; left: number; top: number }>()
  const canComment = !!onComment

  /** Anchors product actions to a text selection within this review's editor. */
  function locateSelection() {
    const root = surface.current
    const current = root?.ownerDocument.getSelection()
    if (!root || !current?.rangeCount || current.isCollapsed || !root.contains(current.anchorNode) ||
        !root.contains(current.focusNode) || root.querySelector("[data-table-selecting]")) {
      setSelection(undefined)
      return
    }
    const quote = current.toString().trim()
    if (!quote) { setSelection(undefined); return }
    const range = current.getRangeAt(0).getBoundingClientRect()
    const area = root.getBoundingClientRect()
    setSelection({ quote, left: Math.min(area.width - 100, Math.max(100, range.left + range.width / 2 - area.left)), top: range.top - area.top })
  }

  React.useEffect(() => {
    if (reviewOpen && canComment) textarea.current?.focus()
  }, [reviewOpen, canComment])

  /** Submits one nonempty draft through the host callback. */
  function sendComment() {
    const text = draft.trim()
    if (!text || !onComment) return
    onComment({ text, ...(quote ? { quote } : {}), ...(tableComment ? { kind: "table" as const } : {}),
      ...(replyTo ? { replyTo: replyTo.id } : {}), ...(sendToAgent ? { sendToAgent: true } : {}) })
    setTableComment(false)
    setReplyTo(undefined)
    setSendToAgent(false)
    setDraft("")
    setQuote("")
  }

  return <div className={"nessa-document-review " + (className ?? "")}>
    <header className="nessa-document-review-header">
      <div className="flex min-w-0 items-center gap-2 font-medium"><FileText size={15} aria-hidden="true" /><span className="truncate">{title}</span></div>
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="icon" aria-label="Comments" title="Comments" aria-expanded={reviewOpen}
          onMouseDown={event => event.preventDefault()}
          onClick={() => { if (!reviewOpen && !draft.trim()) { setQuote(editor.current?.getSelectedText() ?? ""); setTableComment(false); setReplyTo(undefined) }; setReviewOpen(!reviewOpen) }}>
          <MousePointerSquareDashed />
        </Button>
        {onAskAgent && <Button type="button" variant="ghost" size="sm" onMouseDown={event => event.preventDefault()}
          onClick={() => { if (editor.current) onAskAgent({ title, markdown: editor.current.getMarkdown(), selection: editor.current.getSelectedText() }) }}>
          Ask agent
        </Button>}
        {onShare && <Button type="button" variant="ghost" size="icon" aria-label="Share" title="Share" onClick={() => {
          if (editor.current) onShare({ title, markdown: editor.current.getMarkdown() })
        }}><Upload /></Button>}
      </div>
    </header>
    <SplitView className="nessa-document-review-body">
      <SplitViewPanel id="document-editor" minSize="40%">
        <div ref={surface} className="nessa-document-review-page" onScroll={() => setSelection(undefined)} onPointerDown={() => setSelection(undefined)}
          onPointerUp={event => {
            if ((event.target as HTMLElement).closest("[data-slate-editor]")) locateSelection()
          }}
          onKeyUp={event => {
            if (event.key === "Escape") setSelection(undefined)
            else if ((event.target as HTMLElement).closest("[data-slate-editor]")) locateSelection()
          }}>
          <DocumentEditor {...editorProps} ref={editor} getTableActions={onComment ? text => [
            ...(editorProps.getTableActions?.(text) ?? []),
            { label: "Comment on table", onSelect: () => {
              setReplyTo(undefined)
              setQuote(text)
              setTableComment(true)
              if (reviewOpen) textarea.current?.focus()
              else setReviewOpen(true)
            } },
          ] : editorProps.getTableActions} />
          {selection && (onComment || onAskAgent) && <SelectionTooltip
            className="absolute z-10 -translate-x-1/2 -translate-y-full"
            style={{ left: selection.left, top: selection.top - 8 }}
            onPointerDown={event => event.stopPropagation()}>
            {onComment && <SelectionTooltipAction aria-label="Comment on selection" onClick={() => {
              setReplyTo(undefined)
              setQuote(selection.quote)
              setTableComment(false)
              setSelection(undefined)
              if (reviewOpen) textarea.current?.focus()
              else setReviewOpen(true)
            }}><MessageCircle /><SelectionTooltipLabel>Comment</SelectionTooltipLabel></SelectionTooltipAction>}
            {onComment && onAskAgent && <SelectionTooltipSeparator />}
            {onAskAgent && <SelectionTooltipAction aria-label="Ask agent about selection" onClick={() => {
              if (editor.current) onAskAgent({ title, markdown: editor.current.getMarkdown(), selection: selection.quote })
              setSelection(undefined)
            }}><ArrowUpRight /><SelectionTooltipLabel>Ask agent</SelectionTooltipLabel></SelectionTooltipAction>}
          </SelectionTooltip>}
        </div>
      </SplitViewPanel>
      {reviewOpen && <SplitViewSeparator aria-label="Resize comments panel" />}
      {reviewOpen && <SplitViewPanel id="document-comments" minSize="20%" maxSize="55%" defaultSize="30%">
        <aside aria-label="Document comments" className="nessa-document-comments">
          <h2>Comments</h2>
          <div className="nessa-document-comment-history">
            {comments.map(comment => <article key={comment.id} className="nessa-document-comment">
              <CommentAuthor name={comment.author} />
              {comment.quote && <blockquote>{comment.quote}</blockquote>}
              <p>{comment.text}</p>
              {!!comment.replies?.length && <div className="nessa-document-comment-replies">
                {comment.replies.map(reply => <article key={reply.id}>
                  <CommentAuthor name={reply.author} reply />
                  <p>{reply.text}</p>
                </article>)}
              </div>}
              {onComment && <Button type="button" variant="ghost" size="sm" onClick={() => {
                setReplyTo(comment)
                setQuote("")
                setTableComment(false)
                textarea.current?.focus()
              }}>Reply</Button>}
            </article>)}
          </div>
          {onComment && <form className="nessa-document-comment-composer" onSubmit={event => { event.preventDefault(); sendComment() }}>
            {(quote || replyTo) && <div className="nessa-document-comment-context">
              <blockquote>{replyTo ? `Replying to ${replyTo.author}` : quote}</blockquote>
              <Button type="button" variant="ghost" size="icon" aria-label="Clear comment context" onClick={() => {
                setQuote("")
                setReplyTo(undefined)
                setTableComment(false)
                textarea.current?.focus()
              }}><X /></Button>
            </div>}
            <textarea aria-label="Comment" placeholder={replyTo ? "Write a reply…" : "Write a comment…"} ref={textarea} value={draft}
              onChange={event => setDraft(event.target.value)}
              onKeyDown={event => {
                if (event.key !== "Enter" || !event.metaKey || event.nativeEvent.isComposing) return
                event.preventDefault()
                if (!event.repeat) sendComment()
              }} />
            <div className="nessa-document-comment-actions">
              <label><input type="checkbox" role="switch" checked={sendToAgent} onChange={event => setSendToAgent(event.target.checked)} /> Send to agent</label>
              <Button type="submit" size="icon" aria-label="Send comment" disabled={!draft.trim()}><ArrowUp /></Button>
            </div>
          </form>}
        </aside>
      </SplitViewPanel>}
    </SplitView>
  </div>
}


function CommentAuthor({ name, reply }: { name: string; reply?: boolean }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase()
  return <div className="nessa-document-comment-author" data-reply={reply || undefined}>
    <span aria-hidden="true">{initials}</span><strong>{name}</strong>
  </div>
}
