"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { X } from "lucide-react"

import { useComposedRefs } from "@/lib/compose"
import { useOpenerFocusReturn } from "@/lib/overlay-panel"
import {
  PortalContainerProvider,
  useNessaLayerScope,
  usePortalContainer,
  usePortalContainerHost,
} from "@/lib/portal-container"
import { observeSize } from "@/lib/size-observer"
import { cn, hasContent } from "@/lib/utils"

import { Button } from "../button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "../dropdown-menu"
import { Tooltip } from "../tooltip"
import { focusViewCommand, focusViewShortcuts } from "./focus-view-keys"

export interface FocusViewSidebar {
  content: React.ReactNode
  label: string
  width?: string
  available: boolean
  hidden: boolean
  onHiddenChange(hidden: boolean): void
}

export interface FocusViewSideChat {
  content: React.ReactNode
  shown: boolean
  onShownChange(shown: boolean): void
  label: string
}

export interface FocusViewProps
  extends Omit<
    React.ComponentProps<typeof DialogPrimitive.Content>,
    "title" | "children" | "forceMount" | "asChild"
  > {
  open: boolean
  onOpenChange(open: boolean): void
  title: React.ReactNode
  description?: React.ReactNode
  sidebar?: FocusViewSidebar
  menu?: React.ReactNode
  sideChat?: FocusViewSideChat
  toolbar?: React.ReactNode
  children: React.ReactNode
  container?: HTMLElement | null
  menuLabel?: string
  closeLabel?: string
}

type SidebarState = "shown" | "hidden" | "none"

const motionClassName =
  "duration-[260ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"

const actionsPaddingClassName = ["pe-3", "pe-14", "pe-[5.75rem]", "pe-32"] as const

function useOverflows(node: HTMLElement | null) {
  const [overflows, setOverflows] = React.useState(false)
  React.useLayoutEffect(() => {
    if (!node) return
    const measure = () => setOverflows(node.scrollHeight - node.clientHeight > 1)
    measure()
    return observeSize(node, measure)
  }, [node])
  return overflows
}

function SidebarGlyph() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="size-[1.125rem]">
      <rect x="3" y="4" width="14" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 4.5v11" stroke="currentColor" strokeWidth="1.4" />
      <rect
        data-slot="focus-view-sidebar-glyph-fill"
        x="3.7"
        y="4.7"
        width="4.3"
        height="10.6"
        rx="1.8"
        fill="currentColor"
        className="origin-[4px_10px] opacity-[0.22] transition-[opacity,scale] duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)] group-aria-[expanded=false]/sidebar-toggle:scale-x-[0.3] group-aria-[expanded=false]/sidebar-toggle:opacity-0 motion-reduce:transition-none"
      />
    </svg>
  )
}

function SideChatGlyph() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="size-[1.125rem]">
      <rect x="3" y="4" width="14" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M12 4.5v11" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  )
}

function MoreGlyph() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="size-[1.125rem]">
      <circle cx="5" cy="10" r="1.3" fill="currentColor" />
      <circle cx="10" cy="10" r="1.3" fill="currentColor" />
      <circle cx="15" cy="10" r="1.3" fill="currentColor" />
    </svg>
  )
}

const actionClassName =
  "size-8 text-muted-foreground hover:text-foreground aria-pressed:bg-foreground/8 aria-pressed:text-foreground data-[state=open]:bg-foreground/8 data-[state=open]:text-foreground"

function FocusView({
  open,
  onOpenChange,
  title,
  description,
  sidebar,
  menu,
  sideChat,
  toolbar,
  children,
  container: containerProp,
  menuLabel = "More",
  closeLabel = "Close",
  className,
  onKeyDown,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ref,
  ...props
}: FocusViewProps) {
  const container = usePortalContainer(containerProp)
  const layerScope = useNessaLayerScope()
  const layers = usePortalContainerHost()
  const panelRef = React.useRef<HTMLDivElement | null>(null)
  const composedRef = useComposedRefs(panelRef, ref)
  const focusReturn = useOpenerFocusReturn()
  const [bodyNode, setBodyNode] = React.useState<HTMLDivElement | null>(null)
  const bodyScrolls = useOverflows(bodyNode)
  const sidebarId = React.useId()

  const sidebarState: SidebarState = !sidebar || !sidebar.available ? "none" : sidebar.hidden ? "hidden" : "shown"
  const hasToggle = sidebar !== undefined && sidebar.available
  const hasDescription = hasContent(description)
  const hasMenu = hasContent(menu)
  const hasToolbar = hasContent(toolbar)
  const actionCount = 1 + (sideChat ? 1 : 0) + (hasMenu ? 1 : 0)
  const sideChatShown = sideChat?.shown ?? false

  const sidebarToggleRef = React.useRef<HTMLButtonElement | null>(null)
  const sideChatToggleRef = React.useRef<HTMLButtonElement | null>(null)
  const sidebarRef = React.useRef<HTMLDivElement | null>(null)
  const sideChatRef = React.useRef<HTMLElement | null>(null)

  const keepFocusOut = (region: HTMLElement | null, fallback: HTMLElement | null) => {
    const active = region?.ownerDocument.activeElement
    if (region && active && region.contains(active)) fallback?.focus()
  }
  const toggleSidebar = () => {
    if (!sidebar) return
    if (!sidebar.hidden) keepFocusOut(sidebarRef.current, sidebarToggleRef.current)
    sidebar.onHiddenChange(!sidebar.hidden)
  }
  const setSideChatShown = (shown: boolean) => {
    if (!sideChat) return
    if (!shown) keepFocusOut(sideChatRef.current, sideChatToggleRef.current)
    sideChat.onShownChange(shown)
  }
  const toggleSideChat = () => setSideChatShown(!sideChatShown)

  const header = (
    <div
      data-slot="focus-view-header"
      className={cn(
        "flex shrink-0 flex-col gap-1 px-4 pt-[0.9375rem] pb-3",
        !sidebar && cn("px-5 pt-5", actionsPaddingClassName[actionCount]),
      )}
    >
      <DialogPrimitive.Title
        data-slot="focus-view-title"
        className={cn("m-0 truncate nessa-text-5 font-semibold text-foreground", sidebar && "ms-[2.125rem]")}
      >
        {title}
      </DialogPrimitive.Title>
      {hasDescription ? (
        <DialogPrimitive.Description
          data-slot="focus-view-description"
          className="m-0 nessa-text-4 text-muted-foreground"
        >
          {description}
        </DialogPrimitive.Description>
      ) : null}
    </div>
  )

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal container={container}>
        <DialogPrimitive.Overlay
          {...layerScope}
          data-slot="focus-view-overlay"
          className="fixed inset-0 z-50 flex bg-background/80 p-4 backdrop-blur-xs sm:p-8"
        >
          <DialogPrimitive.Content
            ref={composedRef}
            data-slot="focus-view"
            data-side-chat={sideChat ? (sideChatShown ? "shown" : "hidden") : undefined}
            aria-modal="true"
            {...(hasDescription ? null : { "aria-describedby": undefined })}
            onOpenAutoFocus={(event) => {
              const panel = panelRef.current
              focusReturn.capture(panel)
              onOpenAutoFocus?.(event)
              if (event.defaultPrevented) return
              event.preventDefault()
              panel?.focus()
            }}
            onCloseAutoFocus={(event) => {
              onCloseAutoFocus?.(event)
              focusReturn.release(event)
            }}
            onKeyDown={(event) => {
              onKeyDown?.(event)
              const command = focusViewCommand(event, { sidebar: hasToggle, sideChat: sideChat !== undefined })
              if (!command) return
              event.preventDefault()
              if (command === "toggleSidebar") toggleSidebar()
              else toggleSideChat()
            }}
            className={cn(
              "relative flex min-h-0 min-w-0 flex-1 gap-3 font-sans outline-none",
              focusReturn.keyboardOpened &&
                "focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              className,
            )}
            {...props}
          >
            <PortalContainerProvider container={layers.container}>
              <div
                data-slot="focus-view-surface"
                data-sidebar={sidebarState}
                className={cn(
                  "group/focus-view relative grid min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl border border-hairline bg-card text-card-foreground shadow-xl animate-nessa-enter",
                  "[--focus-view-sidebar-width:17.5rem] transition-[grid-template-columns]",
                  motionClassName,
                  sidebar
                    ? sidebarState === "shown"
                      ? "grid-cols-[minmax(0,var(--focus-view-sidebar-width))_minmax(0,1fr)]"
                      : "grid-cols-[minmax(0,0px)_minmax(0,1fr)]"
                    : "grid-cols-[minmax(0,1fr)]",
                )}
                style={sidebar?.width ? ({ "--focus-view-sidebar-width": sidebar.width } as React.CSSProperties) : undefined}
              >
                {sidebar ? (
                  <div
                    data-slot="focus-view-sidebar"
                    className={cn(
                      "flex min-h-0 min-w-0 flex-col overflow-hidden border-e border-hairline bg-sidebar transition-[border-color]",
                      motionClassName,
                      sidebarState !== "shown" && "border-e-transparent",
                    )}
                  >
                    <div
                      className={cn(
                        "flex min-h-0 w-[var(--focus-view-sidebar-width)] flex-1 flex-col transition-[opacity,translate]",
                        sidebarState === "shown"
                          ? "translate-x-0 opacity-100 [transition-duration:160ms,260ms] [transition-timing-function:ease-out,cubic-bezier(0.32,0.72,0,1)]"
                          : "-translate-x-4 opacity-0 [transition-duration:110ms,220ms] [transition-timing-function:ease-in,cubic-bezier(0.32,0.72,0,1)]",
                        "motion-reduce:translate-x-0 motion-reduce:transition-[opacity] motion-reduce:duration-[120ms]",
                      )}
                    >
                      {header}
                      <div
                        ref={sidebarRef}
                        id={sidebarId}
                        role="region"
                        aria-label={sidebar.label}
                        data-slot="focus-view-sidebar-content"
                        inert={sidebarState !== "shown"}
                        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pt-1 pb-3"
                      >
                        {sidebar.content}
                      </div>
                    </div>
                  </div>
                ) : null}
                <div
                  data-slot="focus-view-main"
                  className={cn(
                    "relative flex min-h-0 min-w-0 flex-col",
                    hasToolbar ? "pt-2.5" : sidebar ? "pt-3" : "",
                    !hasToolbar && hasToggle && sidebarState === "hidden" && "pt-11",
                  )}
                >
                  {sidebar ? null : header}
                  {hasToolbar ? (
                    <div
                      data-slot="focus-view-toolbar"
                      className={cn(
                        "flex min-w-0 shrink-0 items-center gap-2 ps-3 pb-2 transition-[margin-inline-start] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                        actionsPaddingClassName[actionCount],
                        hasToggle && sidebarState === "hidden" && "ms-9",
                      )}
                    >
                      {toolbar}
                    </div>
                  ) : null}
                  <div
                    ref={setBodyNode}
                    data-slot="focus-view-body"
                    data-scrolls={bodyScrolls || undefined}
                    tabIndex={bodyScrolls ? 0 : undefined}
                    className="min-h-0 flex-1 overflow-y-auto px-5 py-2 pb-5 outline-none focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-8"
                  >
                    {children}
                  </div>
                </div>
                {hasToggle ? (
                  <Tooltip side="bottom" align="start">
                    <Button
                      ref={sidebarToggleRef}
                      variant="ghost"
                      size="icon"
                      data-slot="focus-view-sidebar-toggle"
                      label={sidebar.hidden ? "Show sidebar" : "Hide sidebar"}
                      shortcut={focusViewShortcuts.toggleSidebar}
                      aria-expanded={!sidebar.hidden}
                      aria-controls={sidebarId}
                      onClick={toggleSidebar}
                      className={cn("group/sidebar-toggle absolute top-3 left-3 z-10", actionClassName)}
                    >
                      <SidebarGlyph />
                    </Button>
                  </Tooltip>
                ) : null}
                <div data-slot="focus-view-actions" className="absolute top-3 right-3 z-10 flex items-center gap-1">
                  {hasMenu ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Tooltip side="bottom">
                          <Button
                            variant="ghost"
                            size="icon"
                            data-slot="focus-view-menu-trigger"
                            label={menuLabel}
                            className={actionClassName}
                          >
                            <MoreGlyph />
                          </Button>
                        </Tooltip>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" sideOffset={6} className="min-w-55">
                        {menu}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                  {sideChat ? (
                    <Tooltip side="bottom">
                      <Button
                        ref={sideChatToggleRef}
                        variant="ghost"
                        size="icon"
                        data-slot="focus-view-side-chat-toggle"
                        label={sideChat.shown ? "Hide chat" : "Show chat"}
                        shortcut={focusViewShortcuts.toggleSideChat}
                        aria-pressed={sideChat.shown}
                        onClick={toggleSideChat}
                        className={actionClassName}
                      >
                        <SideChatGlyph />
                      </Button>
                    </Tooltip>
                  ) : null}
                  <DialogPrimitive.Close asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={closeLabel}
                      data-slot="focus-view-close"
                      className={actionClassName}
                    >
                      <X />
                    </Button>
                  </DialogPrimitive.Close>
                </div>
              </div>
              {sideChat ? (
                <section
                  ref={sideChatRef}
                  data-slot="focus-view-side-chat"
                  aria-label={sideChat.label}
                  inert={!sideChat.shown}
                  className={cn(
                    "flex w-[min(27.5rem,36vw)] shrink-0 flex-col overflow-hidden rounded-xl bg-background text-foreground shadow-xl ring-1 ring-hairline transition-[opacity,translate,visibility] duration-[180ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:translate-x-0",
                    sideChat.shown
                      ? "visible translate-x-0 opacity-100"
                      : "pointer-events-none invisible absolute inset-y-0 end-0 translate-x-3 opacity-0",
                  )}
                >
                  <div
                    data-slot="focus-view-side-chat-header"
                    className="flex min-w-0 shrink-0 items-center gap-2 ps-[1.125rem] pe-2.5 pt-3.5 pb-2.5 nessa-text-3"
                  >
                    <span className="text-muted-foreground">From</span>
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">{sideChat.label}</span>
                    <Tooltip side="bottom" align="end">
                      <Button
                        variant="ghost"
                        size="icon"
                        data-slot="focus-view-side-chat-hide"
                        label="Hide chat"
                        shortcut={focusViewShortcuts.toggleSideChat}
                        onClick={() => setSideChatShown(false)}
                        className="size-7 text-muted-foreground hover:text-foreground"
                      >
                        <X />
                      </Button>
                    </Tooltip>
                  </div>
                  <div data-slot="focus-view-side-chat-content" className="flex min-h-0 flex-1 flex-col">
                    {sideChat.content}
                  </div>
                </section>
              ) : null}
            </PortalContainerProvider>
            <div ref={layers.setContainer} data-slot="focus-view-layers" className="absolute" />
          </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

export { FocusView }
