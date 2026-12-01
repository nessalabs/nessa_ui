"use client"

import * as React from "react"
import { Pin, Search } from "lucide-react"

import { cn } from "@/lib/utils"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "./context-menu"
import {
  closedRowMenu,
  rowMenuStep,
  type RowMenuEvent,
  type RowMenuState,
} from "./conversation-history-menu"
import { Input } from "./input"
import { RandomAvatar } from "./random-avatar"

export interface ConversationHistoryEntry {
  /** Identifies the conversation across selection. */
  id: string
  /** The conversation title. */
  title: string
  /** The last message, shown muted under the title. */
  preview?: string
  /** Relative time, shown on the trailing edge. */
  updated?: string
  /** Pins the row above unpinned conversations when the host sorts that way. */
  pinned?: boolean
  /**
   * Optional project or path, shown under the preview. Also seeds the row
   * avatar: conversations that share a project share a painting, the way
   * threads with the same contact share a photo. When omitted, the
   * conversation id is the seed so the row still has an identity.
   */
  project?: string
}

/**
 * One action in a row's menu. The menu opens from a right-click, the
 * context-menu key, or Shift+F10; a row never slides and no gesture runs an
 * action.
 */
export interface ConversationHistoryAction {
  /** Reported to `onRowAction`. Unique within one row's actions. */
  id: string
  /** The menu item's words. */
  label: string
  /** A decorative icon drawn before the label. */
  icon?: React.ReactNode
  /** `destructive` draws the item in the destructive token. */
  tone?: "default" | "destructive"
  /**
   * Whether choosing the action first asks again: the item reads
   * `confirmLabel` and the menu stays open, and only a second choice runs
   * it. Closing the menu backs out. Defaults to `true` for destructive
   * actions and `false` otherwise.
   */
  confirm?: boolean
  /** The item's words while it asks again. Defaults to "Confirm <label>". */
  confirmLabel?: string
}

/** Project path when present, otherwise the conversation id. */
/**
 * The seed a row's avatar is painted from: the project when there is one,
 * else the id. Exported so a host that draws the same conversation
 * elsewhere — a card after it is archived — paints the same picture.
 */
function conversationAvatarSeed(
  conversation: Pick<ConversationHistoryEntry, "id" | "project">,
) {
  const project = conversation.project?.trim()
  return project && project.length > 0 ? project : conversation.id
}

export interface ConversationHistoryProps
  extends Omit<React.ComponentProps<"div">, "onSelect"> {
  /** The conversations to list, in the order the host wants them drawn. */
  conversations: readonly ConversationHistoryEntry[]
  /** The selected conversation's id, or `null` when none is selected. */
  value?: string | null
  /** Fires with the selected conversation's id. */
  onValueChange?: (id: string) => void
  /**
   * The search field's value. Omit both `query` and `onQueryChange` to hide
   * the field; the host that owns filtering also owns whether it is shown.
   */
  query?: string
  /** Updates the search field. Required for the field to render. */
  onQueryChange?: (query: string) => void
  /** The search field's placeholder. */
  searchPlaceholder?: string
  /** The accessible name of the list. */
  label?: string
  /** Shown when `conversations` is empty. */
  emptyMessage?: string
  /**
   * The actions in a row's menu, in menu order. Called for every row on
   * every render. Define each action object once (outside render);
   * returning a fresh array of those same objects is fine. A row given no
   * actions has no menu, and right-click there is the browser's own.
   */
  rowActions?: (
    conversation: ConversationHistoryEntry,
  ) => readonly ConversationHistoryAction[]
  /**
   * Fires with the conversation's id and the chosen action's id once it is
   * chosen (and, where asked, confirmed) in the row's menu. The list stores
   * nothing: removing or archiving the conversation is the host's job.
   */
  onRowAction?: (conversationId: string, actionId: string) => void
}

const noActions: readonly ConversationHistoryAction[] = Object.freeze([])

// A prop added here must also be compared in `sameRowProps`.
interface ConversationHistoryRowProps {
  conversation: ConversationHistoryEntry
  selected: boolean
  actions: readonly ConversationHistoryAction[]
  /** Reserve the preview and project lines even when this row has none. */
  reservePreview: boolean
  reserveProject: boolean
  onSelect: (conversationId: string) => void
  onAction: (
    conversationId: string,
    actionId: string,
    hadFocus: boolean,
  ) => void
}

// `outline-none` resets Tailwind's outline style to none, which the width
// utility would otherwise inherit and draw nothing; restore it on focus.
const rowFocusClassName =
  "outline-none focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"

/** Every field of an entry; the type check fails if one is left out. */
const entryFields = [
  "id",
  "title",
  "preview",
  "updated",
  "pinned",
  "project",
] as const satisfies readonly (keyof ConversationHistoryEntry)[]
type MissingEntryField = Exclude<
  keyof ConversationHistoryEntry,
  (typeof entryFields)[number]
>
const everyEntryFieldCompared: [MissingEntryField] extends [never] ? true : never = true
void everyEntryFieldCompared

/**
 * Whether a row can skip re-rendering. Hosts commonly rebuild their entries
 * and action arrays every render, so both are compared by content — an
 * entry by its fields, actions by the action objects they hold — rather
 * than by identity, which would re-render every row whenever the list did.
 */
function sameRowProps(
  previous: ConversationHistoryRowProps,
  next: ConversationHistoryRowProps,
) {
  const a = previous.conversation
  const b = next.conversation
  const sameConversation =
    a === b || entryFields.every((field) => a[field] === b[field])
  const sameActions =
    previous.actions === next.actions ||
    (previous.actions.length === next.actions.length &&
      previous.actions.every((action, index) => action === next.actions[index]))
  return (
    sameConversation &&
    sameActions &&
    previous.selected === next.selected &&
    previous.reservePreview === next.reservePreview &&
    previous.reserveProject === next.reserveProject &&
    previous.onSelect === next.onSelect &&
    previous.onAction === next.onAction
  )
}

/** Shift+F10 or the context-menu key: the keyboard's right-click. */
function asksForMenu(event: React.KeyboardEvent) {
  return event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")
}

/**
 * One conversation row: the selectable button, and the menu of the host's
 * actions for it when it has any. Private to ConversationHistory.
 */
const ConversationHistoryRow = React.memo(function ConversationHistoryRow({
  conversation,
  selected,
  actions,
  reservePreview,
  reserveProject,
  onSelect,
  onAction,
}: ConversationHistoryRowProps) {
  const id = conversation.id
  // The menu machine (conversation-history-menu.ts). Radix owns whether the
  // menu is shown; this owns what a choice in it does. The ref is the
  // authority, read synchronously by a choice; the state redraws the items.
  const menuRef = React.useRef<RowMenuState>(closedRowMenu)
  const [menu, setMenu] = React.useState<RowMenuState>(closedRowMenu)
  const send = React.useCallback((event: RowMenuEvent) => {
    const step = rowMenuStep(menuRef.current, event)
    menuRef.current = step.state
    setMenu(step.state)
    return step.run
  }, [])
  const itemRef = React.useRef<HTMLButtonElement>(null)
  // Whether the row had focus when its menu opened, so a host that removes
  // it can be followed by focus moving to the row in its place.
  const hadFocus = React.useRef(false)
  const hasActions = actions.length > 0
  const item = (
      <button
        ref={itemRef}
        type="button"
        aria-current={selected ? "true" : undefined}
        data-slot="conversation-history-item"
        data-pinned={conversation.pinned || undefined}
        onClick={() => onSelect(id)}
        onKeyDown={(event) => {
          if (!hasActions || !asksForMenu(event)) return
          // The menu opens on `contextmenu`; not every webview sends one
          // for these keys, so the row sends it, at its leading edge.
          event.preventDefault()
          const box = event.currentTarget.getBoundingClientRect()
          event.currentTarget.dispatchEvent(
            new MouseEvent("contextmenu", {
              bubbles: true,
              cancelable: true,
              clientX: box.left + 16,
              clientY: box.top + box.height / 2,
            }),
          )
        }}
        className={cn(
          "flex w-full min-w-0 items-start gap-3 rounded-xl border-0 bg-transparent px-2.5 py-2.5 text-start hover:bg-accent data-[state=open]:bg-accent transition-colors",
          rowFocusClassName,
        )}
      >
        <RandomAvatar
          seed={conversationAvatarSeed(conversation)}
          className="mt-0.5 size-10"
        />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            {conversation.pinned ? (
              <>
                <Pin
                  aria-hidden="true"
                  className="size-3 shrink-0 text-muted-foreground"
                />
                <span className="sr-only">Pinned </span>
              </>
            ) : null}
            <span className="min-w-0 truncate font-sans nessa-text-4 font-semibold text-foreground">
              {conversation.title}
            </span>
          </span>
          {conversation.preview || reservePreview ? (
            <span
              aria-hidden={conversation.preview ? undefined : "true"}
              className="mt-0.5 block min-w-0 truncate font-sans nessa-text-2 text-muted-foreground"
            >
              {/* An empty line still holds its height, so every row in a
                  list is the same height whatever it has to say. */}
              {conversation.preview || "\u00a0"}
            </span>
          ) : null}
          {conversation.project || reserveProject ? (
            <span
              aria-hidden={conversation.project ? undefined : "true"}
              className="mt-0.5 block min-w-0 truncate font-sans nessa-text-1 text-muted-foreground"
            >
              {conversation.project || "\u00a0"}
            </span>
          ) : null}
        </span>
        {conversation.updated ? (
          <span className="shrink-0 pt-0.5 font-sans nessa-text-1 text-muted-foreground">
            {conversation.updated}
          </span>
        ) : null}
      </button>
  )
  return (
    <li
      data-slot="conversation-history-row"
      data-conversation-id={id}
      className="min-w-0"
    >
      {hasActions ? (
        <ContextMenu
          onOpenChange={(open) => {
            if (open)
              hadFocus.current =
                itemRef.current !== null &&
                itemRef.current === itemRef.current.ownerDocument.activeElement
            send({ type: open ? "open" : "close" })
          }}
        >
          <ContextMenuTrigger asChild>{item}</ContextMenuTrigger>
          <ContextMenuContent
            data-slot="conversation-history-menu"
            aria-label={`Actions for ${conversation.title}`}
          >
            {actions.map((action) => {
              const confirming =
                menu.kind === "open" && menu.confirming === action.id
              return (
                <ContextMenuItem
                  key={action.id}
                  data-slot="conversation-history-row-action"
                  data-action-id={action.id}
                  data-confirming={confirming || undefined}
                  variant={action.tone === "destructive" ? "destructive" : "default"}
                  onSelect={(event) => {
                    const run = send({ type: "choose", action })
                    if (run === null) {
                      // Asking again: the menu stays open on this item.
                      event.preventDefault()
                      return
                    }
                    onAction(id, run, hadFocus.current)
                  }}
                >
                  {action.icon}
                  {confirming
                    ? (action.confirmLabel ?? `Confirm ${action.label.toLocaleLowerCase()}`)
                    : action.label}
                </ContextMenuItem>
              )
            })}
          </ContextMenuContent>
        </ContextMenu>
      ) : (
        item
      )}
    </li>
  )
}, sameRowProps)

interface ConversationHistoryBodyProps {
  conversations: readonly ConversationHistoryEntry[]
  value: string | null
  label: string
  emptyMessage: string
  rowActions: ConversationHistoryProps["rowActions"]
  onRowAction: ConversationHistoryProps["onRowAction"]
  onValueChange: ConversationHistoryProps["onValueChange"]
  /** The search field, which takes focus when the last row goes. */
  searchRef: React.RefObject<HTMLInputElement | null>
}

/**
 * The list of rows, or the empty state when there are none. Private to
 * ConversationHistory.
 */
function ConversationHistoryBody({
  conversations,
  value,
  label,
  emptyMessage,
  rowActions,
  onRowAction,
  onValueChange,
  searchRef,
}: ConversationHistoryBodyProps) {
  const listRef = React.useRef<HTMLUListElement>(null)
  const emptyRef = React.useRef<HTMLParagraphElement>(null)
  // Where focus was when a chosen action may remove its own row.
  const focusRescueRef = React.useRef<number | null>(null)

  // Rows share one height: a line any row uses is held by every row.
  const reservePreview = conversations.some((conversation) => Boolean(conversation.preview))
  const reserveProject = conversations.some((conversation) => Boolean(conversation.project))

  // Rows are memoized, so everything handed to them keeps its identity
  // across renders and reads the host's newest props through a ref. Opening
  // one row's menu then re-renders that row, not the list.
  const hostRef = React.useRef({ conversations, onRowAction, onValueChange })
  React.useLayoutEffect(() => {
    hostRef.current = { conversations, onRowAction, onValueChange }
  })

  const selectRow = React.useCallback((conversationId: string) => {
    hostRef.current.onValueChange?.(conversationId)
  }, [])

  /**
   * Reports an action to the host. When focus was in the acting row, it
   * remembers where, so focus can move to the row that takes its place if
   * the host removes it.
   */
  const runRowAction = React.useCallback(
    (conversationId: string, actionId: string, hadFocus: boolean) => {
      const host = hostRef.current
      if (hadFocus) {
        focusRescueRef.current = host.conversations.findIndex(
          (conversation) => conversation.id === conversationId,
        )
      }
      host.onRowAction?.(conversationId, actionId)
    },
    [],
  )

  // A pressed action that removed its row took focus with it; hand focus to
  // the row now in its place so the keyboard stays in the list.
  React.useLayoutEffect(() => {
    const index = focusRescueRef.current
    if (index === null) return
    focusRescueRef.current = null
    if (index < 0) return
    // Focus still somewhere real means the host put it there, or the row
    // was not removed; only focus that fell out of the page is rescued.
    const ownerDocument = (listRef.current ?? emptyRef.current ?? searchRef.current)
      ?.ownerDocument
    const active = ownerDocument?.activeElement
    if (!ownerDocument || (active && active !== ownerDocument.body)) return
    const list = listRef.current
    if (!list) {
      // The last row went; the search field, or else the empty state, keeps
      // focus inside the component.
      ;(searchRef.current ?? emptyRef.current)?.focus()
      return
    }
    const items = list.querySelectorAll<HTMLElement>(
      "[data-slot=conversation-history-item]",
    )
    items[Math.min(index, items.length - 1)]?.focus()
  })

  if (conversations.length === 0) {
    return (
      <p
        ref={emptyRef}
        tabIndex={-1}
        className={cn(
          "m-0 rounded-xl px-1 py-6 text-center font-sans nessa-text-3 text-muted-foreground",
          // It takes focus only when the last row goes, so the keyboard
          // has somewhere visible to land.
          rowFocusClassName,
        )}
      >
        {emptyMessage}
      </p>
    )
  }
  return (
    <ul
      ref={listRef}
      data-slot="conversation-history-list"
      role="list"
      aria-label={label}
      className={cn(
        "m-0 flex min-h-0 flex-1 list-none flex-col overflow-y-auto p-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
      )}
    >
      {conversations.map((conversation) => (
        <ConversationHistoryRow
          key={conversation.id}
          conversation={conversation}
          selected={conversation.id === value}
          actions={rowActions?.(conversation) ?? noActions}
          reservePreview={reservePreview}
          reserveProject={reserveProject}
          onSelect={selectRow}
          onAction={runRowAction}
        />
      ))}
    </ul>
  )
}

/**
 * A roster of conversations: an optional search field and a list of rows
 * the host already knows about. Each row leads with a RandomAvatar seeded
 * by project (or id when there is no project) so the roster reads like a
 * conversation list. The list stores nothing and sorts nothing — pass the
 * rows in the order they should appear, and apply the query before they
 * arrive. Each row is a button; the selected one is `aria-current`.
 * Opening a conversation is the host's job. Every row in a list is the same
 * height: a preview or project line any row uses is held by every row.
 *
 * **Row actions.** Give `rowActions` and each row has a menu of them:
 * right-click a row, or press the context-menu key or Shift+F10 on a
 * focused one. A row never slides sideways and no swipe, drag, or
 * long-press runs or reveals an action, so a sideways trackpad gesture
 * over the list does nothing to its rows. A destructive action, or any
 * action with `confirm`, asks again in the menu (`confirmLabel`) and runs
 * on the second choice; closing the menu backs out. When an action removes
 * its row and focus was in that row, focus moves to the row that took its
 * place, or to the search field or empty state when none did, provided the
 * host removes it synchronously. A host that removes a row should say so
 * in a live region it keeps mounted.
 */
function ConversationHistory({
  conversations,
  value = null,
  onValueChange,
  query,
  onQueryChange,
  searchPlaceholder = "Search conversations",
  label = "Conversations",
  emptyMessage = "No conversations",
  rowActions,
  onRowAction,
  className,
  ...props
}: ConversationHistoryProps) {
  const searchId = React.useId()
  const searchRef = React.useRef<HTMLInputElement>(null)

  return (
    <div
      data-slot="conversation-history"
      className={cn(
        "flex min-h-0 w-full min-w-0 flex-1 flex-col gap-3 font-sans",
        className,
      )}
      {...props}
    >
      {onQueryChange !== undefined ? (
        <div className="relative shrink-0">
          <label htmlFor={searchId} className="sr-only">
            {searchPlaceholder}
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={searchRef}
            id={searchId}
            type="search"
            value={query ?? ""}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={searchPlaceholder}
            className="h-9 rounded-full border-border bg-muted/50 pl-9"
          />
        </div>
      ) : null}
      <ConversationHistoryBody
        conversations={conversations}
        value={value}
        label={label}
        emptyMessage={emptyMessage}
        rowActions={rowActions}
        onRowAction={onRowAction}
        onValueChange={onValueChange}
        searchRef={searchRef}
      />
    </div>
  )
}

export { ConversationHistory, conversationAvatarSeed }
