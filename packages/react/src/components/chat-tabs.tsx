"use client"

import * as React from "react"
import { ChevronLeft, Plus, X } from "lucide-react"

import { cn } from "@/lib/utils"

const chatTabsFocusClassName =
  "outline-none focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"

export type ChatTabKind = "conversation" | "subagent" | "file" | "history"

export interface ChatTabItem {
  id: string
  title: string
  /**
   * What the tab holds. A chat window's tabs are not all conversations —
   * a subagent's own transcript, an opened document, and the conversation
   * history roster sit in the same strip — and hosts style and test against
   * the exposed `data-kind`. Defaults to `conversation`.
   */
  kind?: ChatTabKind
  /**
   * The tab this one was opened from — the conversation that spawned a
   * subagent, the chat a document was opened out of. It makes the tab its
   * own way back: while it is the active tab, hovering or focusing it swaps
   * its glyph for a back chevron and selecting it again reports the parent's
   * id, so a drilled-into tab needs no separate back control in the view
   * below. The tab says so: its accessible name becomes the back label while
   * the gesture is live, and it exposes `data-goes-back`. A parent that is
   * no longer in `tabs` withdraws the gesture, so hosts that close tabs
   * should re-point the children of a closed tab at its own parent.
   */
  parentId?: string
  /** A leading glyph; the tab owns its size and color. */
  icon?: React.ReactNode
  /** Shows the close control and lets `onClose` remove the tab. */
  closeable?: boolean
  /** Shows the glowing activity dot after the title. */
  loading?: boolean
  /**
   * Shows the attention badge after the title — pending approvals, unread
   * replies. Values above 1 render the number; 1 renders a plain dot.
   */
  badgeCount?: number
}

export interface ChatTabsProps
  extends React.ComponentProps<"div"> {
  tabs: readonly ChatTabItem[]
  /** The selected tab's id. */
  /** The selected tab, or `null` when no tab is selected. */
  value: string | null
  /** Fires with the newly selected tab id. */
  onValueChange: (value: string) => void
  /** Enables each closeable tab's close control. */
  onClose?: (id: string) => void
  /** Renders the trailing new-tab control. */
  onNew?: () => void
  /** The accessible name of the new-tab control. */
  newTabLabel?: string
  /** The accessible name announced for the tab list. */
  label?: string
  /**
   * Names the back gesture in a drilled-into tab's tooltip, given the parent
   * tab's title. Defaults to `Back to <parent title>`.
   */
  backLabel?: (parentTitle: string) => string
  /** Pinned after the new-tab control, outside the scrolling track. */
  trailing?: React.ReactNode
  /**
   * How the strip draws its tabs. `pills` (the default) gives every tab a
   * pill with its glyph and title. `dots` names only the selected tab — its
   * glyph, title, and close sit at the start of the strip — and draws every
   * tab as a page dot after it: the selected one a short bar, a busy one
   * glowing, one that needs the user in the destructive colour. A dot is
   * still the tab: it carries the title as its name and tooltip, takes the
   * same keys, and `wrapTab` wraps it. It fits a narrow window, where
   * pills truncate every title they hold. `plain` draws every tab as its
   * glyph and title on the strip's own ground, the selected one an opaque
   * rounded tab and the rest only a hover wash, each the same width and
   * shrinking together; a tab's close shows while it is selected, hovered
   * or focused. It suits a strip in a window's top row, over header art.
   */
  variant?: "pills" | "dots" | "plain"
  /**
   * With `dots`, how many dots show at once (default 4, at least 3). Past
   * that the dots are a window that slides with the selection, so the dots
   * either side of the selected one are always there to tap. A dot at an
   * edge with more beyond it is drawn smaller, and in the destructive
   * colour when a tab beyond it needs the user. Hidden dots are still
   * tabs, so the arrow keys, Home, and End reach every one.
   */
  visibleDots?: number
  /**
   * Wraps each rendered tab: a pill, or with `dots` a dot. Use it to hang a
   * context menu on a conversation tab without ChatTabs owning the menu;
   * the wrapper must keep the node a single element so `asChild` triggers
   * still receive a ref. With `dots` it also wraps the lead that names the
   * selected tab, so that tab is wrapped twice — once as `"lead"` — and a
   * wrapper that keeps state per tab keeps it per call.
   */
  wrapTab?: (
    tab: ChatTabItem,
    node: React.ReactElement,
    part: "tab" | "lead",
  ) => React.ReactNode
}

/**
 * The floating chat window's tab strip: pill tabs on a horizontally
 * scrolling tablist, the active tab washed and outlined in the chat
 * ink — or page dots after the selected tab's name (`variant`) — a
 * glowing dot for busy tabs, an attention badge for tabs that
 * need the user, a close control on closeable tabs, and a
 * trailing new-tab button. A history tab holds the conversation roster
 * opened from `/history`. The selected tab is scrolled into the track so a
 * newly opened file, subagent, or history tab is not stranded off-screen
 * — only the overflow track moves, so a docs page or transcript around
 * the strip does not scroll.
 * Arrow keys, Home, and End rove the tablist and
 * Delete closes a closeable tab (the ✕ is a pointer-only affordance, since
 * a tablist may own nothing but tabs); a panel host labels itself with
 * `chat-tab-panel-<id>` to pair with a tab's `aria-controls`. `wrapTab`
 * hangs host chrome — a context menu of agent details — on each pill
 * without the strip owning that menu.
 */
function ChatTabs({
  tabs,
  value,
  onValueChange,
  onClose,
  onNew,
  newTabLabel = "New tab",
  label = "Chat tabs",
  backLabel = (parentTitle: string) => `Back to ${parentTitle}`,
  trailing,
  wrapTab,
  variant = "pills",
  visibleDots = 4,
  className,
  ...props
}: ChatTabsProps) {
  const tabRefs = React.useRef(new Map<string, HTMLButtonElement>())
  // Roving tabindex needs one focusable stop even when `value` matches no
  // tab (the type allows null, and hosts may close the active tab without
  // reselecting) — the first tab takes it as a fallback.
  const hasActiveTab = tabs.some((tab) => tab.id === value)

  React.useEffect(() => {
    if (value == null) return
    const tab = tabRefs.current
      .get(value)
      ?.closest<HTMLElement>("[data-slot=chat-tab]")
    const track = tab?.closest<HTMLElement>("[data-slot=chat-tabs-track]")
    if (!tab || !track) return
    // Scroll only the overflow track. Element.scrollIntoView walks every
    // ancestor and, on a Storybook docs page, pulls the story canvas into
    // the iframe — sending the documentation heading above the viewport.
    const tabRect = tab.getBoundingClientRect()
    const trackRect = track.getBoundingClientRect()
    if (tabRect.left < trackRect.left) {
      track.scrollLeft -= trackRect.left - tabRect.left
    } else if (tabRect.right > trackRect.right) {
      track.scrollLeft += tabRect.right - trackRect.right
    }
  }, [value, tabs])

  const selectRelativeTab = (index: number, key: string) => {
    if (tabs.length === 0) return
    const nextIndex =
      key === "Home"
        ? 0
        : key === "End"
          ? tabs.length - 1
          : (index + (key === "ArrowLeft" ? -1 : 1) + tabs.length) % tabs.length
    const next = tabs[nextIndex]
    if (!next) return
    onValueChange(next.id)
    tabRefs.current.get(next.id)?.focus()
  }

  const dots = variant === "dots"
  const plain = variant === "plain"
  // The window of dots on show: the selected dot sits one in from the
  // start where it can, so a step either way stays inside the window. At
  // least three, so a pointer can always reach a neighbour on each side.
  const shownDots = Math.min(Math.max(3, Math.floor(visibleDots)), tabs.length)
  const selectedIndex = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === value),
  )
  const windowStart = Math.min(
    Math.max(0, selectedIndex - Math.floor((shownDots - 1) / 2)),
    tabs.length - shownDots,
  )
  const windowEnd = windowStart + shownDots
  const needsUser = (tab: ChatTabItem) => (tab.badgeCount ?? 0) > 0
  const current = dots ? tabs.find((tab) => tab.id === value) : undefined
  const currentParent =
    current?.parentId === undefined
      ? undefined
      : tabs.find((candidate) => candidate.id === current.parentId)
  // With dots only the selected tab is named, so its title, glyph, and
  // close lead the strip. The way back lives here too: a dot is too small
  // to swap for a chevron.
  // Keyed by the tab and its title, so a new name is a new box painted
  // whole rather than text rewritten in place, which a compositor that
  // keeps stale tiles can leave showing under it.
  const currentNode = current ? (
    <div
      key={`${current.id}:${current.title}`}
      data-slot="chat-tabs-current"
      data-kind={current.kind ?? "conversation"}
      className="flex min-w-0 flex-1 items-center gap-2 ps-1"
    >
      {currentParent ? (
        <button
          type="button"
          data-slot="chat-tabs-back"
          aria-label={backLabel(currentParent.title)}
          title={backLabel(currentParent.title)}
          onClick={() => {
            onValueChange(currentParent.id)
            // Going back replaces the lead and this button with it, so focus
            // moves to the parent's own tab, where the arrow keys still work.
            setTimeout(() => {
              tabRefs.current.get(currentParent.id)?.focus()
            }, 0)
          }}
          className={cn(
            "inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-foreground transition-colors [transition-duration:var(--nessa-motion-duration-fast)] [transition-timing-function:var(--nessa-motion-easing-standard)] hover:bg-accent motion-reduce:transition-none [&_svg]:size-4",
            chatTabsFocusClassName,
          )}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
      ) : current.icon ? (
        <span
          aria-hidden="true"
          className="flex size-5 shrink-0 items-center justify-center [&_svg]:size-5"
        >
          {current.icon}
        </span>
      ) : null}
      <span className="min-w-0 truncate nessa-text-3 font-semibold text-foreground">
        {current.title}
      </span>
      {current.closeable && onClose ? (
        <button
          type="button"
          data-slot="chat-tab-close"
          aria-hidden="true"
          tabIndex={-1}
          title={`Close ${current.title} (Delete)`}
          onClick={() => onClose(current.id)}
          className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-muted-foreground outline-none transition-colors [transition-duration:var(--nessa-motion-duration-fast)] [transition-timing-function:var(--nessa-motion-easing-standard)] hover:text-foreground motion-reduce:transition-none [&_svg]:size-3"
        >
          <X aria-hidden="true" />
        </button>
      ) : null}
    </div>
  ) : null

  return (
    <div
      data-slot="chat-tabs"
      data-variant={variant}
      className={cn("flex min-w-0 items-center gap-2 font-sans", className)}
      {...props}
    >
      {dots
        ? current && currentNode
          ? wrapTab
            ? wrapTab(current, currentNode, "lead")
            : currentNode
          : <div aria-hidden="true" className="flex-1" />
        : null}
      <div
        data-slot="chat-tabs-track"
        role="tablist"
        aria-label={label}
        className={cn(
          "flex min-w-0 items-center",
          // Dots show a few at a time, so their track never scrolls; it
          // lets the dots' widened targets reach past its edges.
          dots
            ? "shrink-0"
            : cn(
                "flex-1 overflow-x-auto [overscroll-behavior-x:contain] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
                // A plain tab's shadow falls below it; room for it, since a
                // scrolling track clips both ways.
                plain ? "gap-1 py-0.5" : "gap-1.5",
              ),
        )}
      >
        {tabs.map((tab, index) => {
          const active = tab.id === value
          const badgeCount = Math.max(0, tab.badgeCount ?? 0)
          // A tab opened out of another carries its way back. The gesture
          // only exists on the tab the reader is already inside: selecting a
          // tab you are not in has an obvious meaning, and overloading that
          // would take it away. With dots the lead holds the way back, so a
          // dot always selects its own tab.
          const parent =
            tab.parentId === undefined
              ? undefined
              : tabs.find((candidate) => candidate.id === tab.parentId)
          const goesBack = !dots && active && parent !== undefined
          const tabButton = {
            ref: (node: HTMLButtonElement | null) => {
              if (node) tabRefs.current.set(tab.id, node)
              else tabRefs.current.delete(tab.id)
            },
            type: "button" as const,
            role: "tab",
            id: `chat-tab-${tab.id}`,
            "aria-selected": active,
            "aria-busy": tab.loading || undefined,
            "aria-controls": `chat-tab-panel-${tab.id}`,
            tabIndex: active || (!hasActiveTab && index === 0) ? 0 : -1,
            // The badge and the dot show attention by sight alone, so the
            // name says it too.
            "aria-label": goesBack
              ? backLabel(parent.title)
              : badgeCount > 0
                ? `${tab.title}, ${badgeCount} new`
                : tab.title,
            title: goesBack ? backLabel(parent.title) : tab.title,
            "data-goes-back": goesBack || undefined,
            onClick: () => onValueChange(goesBack ? parent.id : tab.id),
            onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
              if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
                event.preventDefault()
                selectRelativeTab(index, event.key)
                return
              }
              // The close affordance is pointer-only (a tablist may own
              // nothing but tabs), so Delete is the accessible close.
              // Focus hands to a successor once the tab is gone, instead
              // of falling to the document body.
              if (
                (event.key === "Delete" || event.key === "Backspace") &&
                tab.closeable &&
                onClose
              ) {
                event.preventDefault()
                const successorId = (tabs[index + 1] ?? tabs[index - 1])?.id
                onClose(tab.id)
                if (successorId !== undefined) {
                  setTimeout(() => {
                    tabRefs.current.get(successorId)?.focus()
                  }, 0)
                }
              }
            },
          }
          if (variant === "dots") {
            const shown = index >= windowStart && index < windowEnd
            // An edge dot with tabs hidden beyond it is drawn smaller, and
            // carries their attention so a hidden tab that needs the user
            // still shows.
            const beyond =
              !shown || active
                ? undefined
                : index === windowStart && windowStart > 0
                  ? tabs.slice(0, windowStart)
                  : index === windowEnd - 1 && windowEnd < tabs.length
                    ? tabs.slice(windowEnd)
                    : undefined
            const attention =
              badgeCount > 0 || (beyond?.some(needsUser) ?? false)
            const dotNode = (
              <span
                role="presentation"
                data-slot="chat-tab"
                data-kind={tab.kind ?? "conversation"}
                data-active={active || undefined}
                data-dot={shown ? (beyond ? "edge" : "shown") : "hidden"}
                className={cn(
                  "inline-flex shrink-0",
                  // A hidden dot stays a focusable tab, collapsed to
                  // nothing, so the arrow keys still reach it.
                  !shown && "w-0 overflow-hidden",
                )}
              >
                {/* Dots sit a dot's width apart, as page dots do. The
                    button reaches past its sides to a target a finger can
                    find, without pushing the dots apart. */}
                <button
                  {...tabButton}
                  className={cn(
                    "group/dot relative inline-flex h-6 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent px-0.75 py-0 before:absolute before:inset-y-0 before:-inset-x-1.5 before:content-['']",
                    chatTabsFocusClassName,
                  )}
                >
                  <span
                    data-slot="chat-tab-dot"
                    data-busy={tab.loading || undefined}
                    data-attention={attention || undefined}
                    aria-hidden="true"
                    className={cn(
                      "block rounded-full transition-[width,height,background-color] [transition-duration:var(--nessa-motion-duration-fast)] [transition-timing-function:var(--nessa-motion-easing-standard)] motion-reduce:transition-none",
                      active ? "h-1.5 w-4.5" : beyond ? "size-1" : "size-1.5",
                      attention
                        ? "bg-destructive"
                        : active
                          ? "bg-foreground"
                          : "bg-muted-foreground group-hover/dot:bg-foreground/80",
                      // Busy is a glow in the ink, not motion: a strip of
                      // dots that pulse would never sit still.
                      tab.loading &&
                        "shadow-[0_0_8px] shadow-(color:--nessa-chat-accent-ink)/70",
                    )}
                  />
                </button>
              </span>
            )
            return (
              <React.Fragment key={tab.id}>
                {wrapTab ? wrapTab(tab, dotNode, "tab") : dotNode}
              </React.Fragment>
            )
          }
          const tabNode = (
            <span
              role="presentation"
              data-slot="chat-tab"
              data-kind={tab.kind ?? "conversation"}
              data-active={active || undefined}
              className={cn(
                plain
                  ? cn(
                      // Every tab one width, at most 196px, shrinking
                      // together as the strip runs out of room; the title
                      // truncates first, and past the glyph and close's own
                      // room (64px) the track scrolls. The selected tab is
                      // opaque, so art behind the strip never shows through
                      // its title.
                      "group/tab relative inline-flex h-7.5 min-w-16 shrink basis-49 items-center rounded-lg transition-[background-color,box-shadow,color] [transition-duration:var(--nessa-motion-duration-fast)] [transition-timing-function:var(--nessa-motion-easing-standard)] motion-reduce:transition-none",
                      active
                        ? "bg-muted text-foreground shadow-xs ring-[0.5px] ring-foreground/10 ring-inset"
                        : badgeCount > 0
                          ? "text-muted-foreground ring-1 ring-destructive/60 ring-inset hover:bg-foreground/5 hover:text-foreground"
                          : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground",
                    )
                  : "relative inline-flex max-w-56 shrink-0 items-center rounded-full border transition-[background-color,border-color] [transition-duration:var(--nessa-motion-duration-fast)] [transition-timing-function:var(--nessa-motion-easing-standard)] motion-reduce:transition-none",
                plain
                  ? undefined
                  : active
                    ? "border-(--nessa-chat-accent-ink)/45 bg-(--nessa-chat-accent-ink)/10"
                    : cn(
                        // The whole pill — title and close together — takes
                        // the hover wash as one control.
                        "hover:bg-accent",
                        badgeCount > 0
                          ? "border-destructive/60"
                          : "border-transparent",
                      ),
              )}
            >
              <button
                {...tabButton}
                className={cn(
                  "select-none",
                  plain
                    ? // One weight for every title, selected or not; the
                      // tab's own colour says which is selected. A busy dot
                      // or badge past the room is clipped, never drawn
                      // over the close.
                      "flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 overflow-hidden rounded-lg border-0 bg-transparent pl-2.5 text-left font-sans nessa-text-2 font-medium whitespace-nowrap text-inherit"
                    : "inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-full border-0 bg-transparent py-1.5 pl-3 font-sans nessa-text-2 transition-colors [transition-duration:var(--nessa-motion-duration-fast)] [transition-timing-function:var(--nessa-motion-easing-standard)] motion-reduce:transition-none",
                  tab.closeable && onClose
                    ? plain && !active
                      ? "pr-2.5 group-hover/tab:pr-1 group-focus-within/tab:pr-1 [@media(hover:none)]:pr-1"
                      : "pr-1"
                    : plain
                      ? "pr-2.5"
                      : "pr-3",
                  plain
                    ? undefined
                    : active
                      ? "font-semibold text-foreground"
                      : "font-medium text-muted-foreground",
                  chatTabsFocusClassName,
                )}
              >
                {tab.icon || goesBack ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "relative flex shrink-0 items-center justify-center",
                      plain ? "size-4 [&_svg]:size-4" : "size-3.5 [&_svg]:size-3.5",
                    )}
                  >
                    {tab.icon ? (
                      <span
                        className={cn(
                          "flex items-center justify-center",
                          // The glyph steps aside for the back chevron
                          // while the pointer is on the tab it belongs to.
                          goesBack &&
                            "[[data-slot=chat-tab]:hover_&]:opacity-0 [[data-slot=chat-tab]:has(:focus-visible)_&]:opacity-0",
                        )}
                      >
                        {tab.icon}
                      </span>
                    ) : null}
                    {goesBack ? (
                      <ChevronLeft
                        aria-hidden="true"
                        className={cn(
                          "absolute inset-0 m-auto text-foreground",
                          tab.icon
                            ? "hidden [[data-slot=chat-tab]:hover_&]:block [[data-slot=chat-tab]:has(:focus-visible)_&]:block"
                            : undefined,
                        )}
                      />
                    ) : null}
                  </span>
                ) : null}
                <span
                  className={cn(
                    "min-w-0",
                    // A plain title fades out before the close; a pill's
                    // ends in an ellipsis.
                    plain
                      ? "flex-1 overflow-hidden [mask-image:linear-gradient(90deg,#000_calc(100%_-_14px),transparent)] rtl:[mask-image:linear-gradient(-90deg,#000_calc(100%_-_14px),transparent)]"
                      : "truncate",
                  )}
                >
                  {tab.title}
                </span>
                {tab.loading ? (
                  <span
                    data-slot="chat-tab-loading"
                    aria-hidden="true"
                    className="size-[7px] shrink-0 rounded-full bg-(--nessa-chat-accent-ink) shadow-[0_0_8px] shadow-(color:--nessa-chat-accent-ink)/50"
                  />
                ) : null}
                {badgeCount > 0 ? (
                  <span
                    data-slot="chat-tab-badge"
                    aria-hidden="true"
                    className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-destructive px-1 nessa-text-1 font-bold leading-none text-white"
                  >
                    {badgeCount > 1 ? badgeCount : ""}
                  </span>
                ) : null}
              </button>
              {tab.closeable && onClose ? (
                <button
                  type="button"
                  data-slot="chat-tab-close"
                  aria-hidden="true"
                  tabIndex={-1}
                  title={`Close ${tab.title} (Delete)`}
                  onClick={() => onClose(tab.id)}
                  className={cn(
                    "inline-flex shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-muted-foreground outline-none transition-[color,background-color,opacity] [transition-duration:var(--nessa-motion-duration-fast)] [transition-timing-function:var(--nessa-motion-easing-standard)] hover:text-foreground motion-reduce:transition-none",
                    plain
                      ? cn(
                          // 22px in the 30px tab: 4px from its top, bottom
                          // and end, its corner concentric with the tab's.
                          "mx-1 size-5.5 rounded-[max(0px,calc(var(--radius-lg)-var(--spacing)))] hover:bg-foreground/8 [&_svg]:size-3 [&_svg]:stroke-[2.25]",
                          // A plain tab's close waits for the tab to be
                          // selected, hovered or focused, and leaves its
                          // room to the title until then; touch shows it.
                          active
                            ? undefined
                            : "hidden group-hover/tab:inline-flex group-focus-within/tab:inline-flex [@media(hover:none)]:inline-flex",
                        )
                      : "mr-1.5 size-5 rounded-full [&_svg]:size-3",
                  )}
                >
                  <X aria-hidden="true" />
                </button>
              ) : null}
            </span>
          )
          return (
            <React.Fragment key={tab.id}>
              {wrapTab ? wrapTab(tab, tabNode, "tab") : tabNode}
            </React.Fragment>
          )
        })}
      </div>
      {onNew ? (
        <button
          type="button"
          data-slot="chat-tabs-new"
          aria-label={newTabLabel}
          title={newTabLabel}
          onClick={onNew}
          className={cn(
            "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-muted-foreground transition-colors [transition-duration:var(--nessa-motion-duration-fast)] [transition-timing-function:var(--nessa-motion-easing-standard)] hover:bg-accent hover:text-accent-foreground motion-reduce:transition-none [&_svg]:size-4",
            chatTabsFocusClassName,
          )}
        >
          <Plus aria-hidden="true" />
        </button>
      ) : null}
      {trailing ? (
        <div data-slot="chat-tabs-trailing" className="flex shrink-0 items-center">
          {trailing}
        </div>
      ) : null}
    </div>
  )
}

export { ChatTabs }
