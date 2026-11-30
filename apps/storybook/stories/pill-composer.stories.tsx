import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, userEvent, waitFor, within } from "storybook/test"
import {
  Button,
  AgentNotification,
  type AgentNotificationState,
  Card,
  ChatAnnotationBadge,
  ChatAnnotationList,
  ChatAnnotationThread,
  ChatAttachmentStack,
  ChatAttachmentTile,
  ChatAttachmentViewer,
  ChatBubble,
  type ChatComposerContent,
  ChatComposerAction,
  ChatComposerAttachments,
  ChatComposerInput,
  ChatComposerAttachmentIcon,
  Input,
  FilePreviewJson,
  FilePreviewMarkdown,
  SelectionTooltip,
  SelectionTooltipAction,
  SelectionTooltipCompose,
  SelectionTooltipComposeTrigger,
  SelectionTooltipLabel,
  SelectionTooltipSeparator,
  ChatComposerEditor,
  ChatComposerMarkdownEditor,
  ChatComposerTrigger,
  type ChatComposerContentPart,
  type ChatComposerEditorHandle,
  AgentActivity,
  AgentActivityCard,
  AgentActivityContent,
  AgentActivityCue,
  AgentActivityTrigger,
  AgentDetails,
  AgentDetailsAction,
  AgentDetailsActions,
  AgentDetailsField,
  AgentDetailsProject,
  AgentDetailsSection,
  ChatMessage,
  ChatMessageAction,
  ChatMessageActions,
  ChatMessageQuote,
  chatReactionOptions,
  ChatTabs,
  ChatTray,
  ChatTypingIndicator,
  cn,
  ComposerQueue,
  ComposerQueueBadge,
  ComposerQueueItem,
  ConversationHistory,
  type ConversationHistoryEntry,
  formatAgentActivitySummary,
  formatAgentThoughtSummary,
  MessageMarkdown,
  MathBlock,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
  Sheet,
  SheetAction,
  SheetBody,
  SheetClose,
  SheetExpand,
  SheetHandle,
  SheetHeader,
  SheetTitle,
  TaskList,
  TaskListItem,
  type TaskListItemStatus,
  ToolCall,
  ToolCallContent,
  ToolCallTabs,
  ToolCallTrigger,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  PillComposer,
  PillComposerRow,
  type PillComposerExpansionReason,
  SearchableListbox,
  SegmentedControl,
  SegmentedControlOption,
  type PillComposerRimVariant,
  SectionedListbox,
  RandomAvatar,
  type ChatAnnotation,
  type ChatTabItem,
  type ChatTrayItem,
  type ModelPickerGroup,
  type ModelPickerValue,
} from "@nessalabs/ui"
import { Archive, Bell, Braces, Check, ChevronLeft, ChevronRight, Copy, FileSearch, FileText, Folder, GitFork, History, Image as ImageIcon, Info, Paperclip, Pencil, Pin, Plus, RefreshCw, Share, SlidersHorizontal, Sparkles, Puzzle, Square, ThumbsUp, ThumbsDown, X } from "lucide-react"

import { ChatAddIcon } from "./icons/nucleo"
import {
  WidenableFrame,
  announceFontLoaded,
  settleMeasurements,
  silenceResizeObserver,
} from "./size-observer-harness"
import { finishStoryMotion, waitForSettled } from "./finish-story-transitions"
import { storyDocumentation } from "./story-documentation"
import {
  filterSlashSections,
  slashSections,
  matchesQuery,
  renderSlashItem,
  type SlashItem,
} from "./composer-demo-data"
import { KimiModelIcon } from "./icons/model/kimi-model-icon"

function ModelAsset({ name, invert = false }: { name: string; invert?: boolean }) {
  // TODO(SRC-002): move this inversion variant to the provider-scoped theme selector when it lands.
  return (
    <img
      src={`/model-icons/${name}.svg`}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={invert ? "size-4 dark:invert" : "size-4"}
    />
  )
}

const groups: ModelPickerGroup[] = [
  {
    id: "anthropic",
    label: "Anthropic",
    shortLabel: "Claude",
    icon: <ModelAsset name="claude-color" />,
    models: [
      { id: "fable-5", label: "Fable 5", icon: <ModelAsset name="claude-color" /> },
      { id: "sonnet-5", label: "Sonnet 5", icon: <ModelAsset name="claude-color" /> },
    ],
  },
  {
    id: "openai",
    label: "OpenAI",
    shortLabel: "OpenAI",
    icon: <ModelAsset name="openai" invert />,
    models: [
      { id: "sol", label: "GPT-5.6 Sol", icon: <ModelAsset name="openai" invert /> },
    ],
  },
  {
    id: "moonshot",
    label: "Moonshot AI",
    shortLabel: "Kimi",
    icon: <KimiModelIcon />,
    models: [{ id: "kimi-k3", label: "Kimi K3", icon: <KimiModelIcon /> }],
  },
]

const defaultModel: ModelPickerValue = {
  providerId: "anthropic",
  modelId: "fable-5",
}

const modelItems = groups.flatMap((group) =>
  group.models.map((model) => ({ group, model })),
)

type DemoAttachmentKind = "photo" | "file" | "folder" | "skill" | "plugin"

interface DemoAttachment {
  id: number
  kind: DemoAttachmentKind
  label: string
  src?: string
}

/** Builds a small gradient "photo" as a data URI, so the demo needs no assets. */
function demoPhoto(from: string, to: string) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${from}'/><stop offset='1' stop-color='${to}'/></linearGradient></defs><rect width='160' height='160' fill='url(#g)'/><circle cx='118' cy='44' r='18' fill='white' fill-opacity='0.85'/></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

/** Maps a non-photo attachment kind to its tile glyph. */
function AttachmentKindIcon({
  kind,
  className,
}: {
  kind: Exclude<DemoAttachmentKind, "photo">
  className?: string
}) {
  const Icon =
    kind === "file"
      ? Paperclip
      : kind === "folder"
        ? Folder
        : kind === "skill"
          ? Sparkles
          : Puzzle
  return <Icon aria-hidden="true" className={className} />
}

const attachmentSamples: Record<
  DemoAttachmentKind,
  { label: string; src?: string }[]
> = {
  photo: [
    { label: "Sunset", src: demoPhoto("#f59e0b", "#ec4899") },
    { label: "Ocean", src: demoPhoto("#22d3ee", "#0071e3") },
    { label: "Meadow", src: demoPhoto("#4ade80", "#0d9488") },
  ],
  file: [{ label: "release-notes.md" }, { label: "launch-checklist.pdf" }],
  folder: [{ label: "design-assets" }],
  skill: [],
  plugin: [],
}

const modelCommand: SlashItem = {
  id: "command-model",
  kind: "skill",
  label: "/model",
  description: "Choose a model",
  icon: <SlidersHorizontal aria-hidden="true" />,
}

const historyCommand: SlashItem = {
  id: "command-history",
  kind: "skill",
  label: "/history",
  description: "All conversations",
  icon: <History aria-hidden="true" />,
}

/** The mocked file behind a chip: skills carry a SKILL.md, plugins a manifest. */
function chipFileMock(item: SlashItem): {
  name: string
  mimeType: string
  content: string
} {
  const slug = item.label.toLowerCase().replace(/\s+/g, "-")
  if (item.kind === "plugin") {
    return {
      name: "manifest.json",
      mimeType: "application/json",
      content: JSON.stringify(
        {
          name: slug,
          kind: "plugin",
          description: item.description,
          permissions: ["read", "search"],
          entry: "index.ts",
        },
        null,
        2,
      ),
    }
  }
  return {
    name: "SKILL.md",
    mimeType: "text/markdown",
    content: [
      `# ${item.label}`,
      "",
      item.description + ".",
      "",
      "## When to use",
      `Invoke with \`/${slug}\` from any conversation.`,
      "",
      "## Steps",
      "1. Gather the relevant context from the current chat.",
      "2. Apply the checklist this skill carries.",
      "3. Report the result back into the thread.",
    ].join("\n"),
  }
}

/**
 * A previewed file on the chat surface: the bare renderer, plus a selection
 * tooltip — select any passage and add it to the chat to talk to the agent
 * about it.
 */
function DocumentSurface({
  item,
  onAttach,
  onComment,
}: {
  item: SlashItem
  /** Attaches the selection to the pending quotes; the document stays open. */
  onAttach: (text: string) => void
  /** Posts a comment message that carries the selection as its quote. */
  onComment: (text: string, comment: string) => void
}) {
  // Rebuilding the data URI re-encodes the whole document; the file only
  // changes with the item.
  const previewFile = React.useMemo(() => {
    const file = chipFileMock(item)
    return {
      src: `data:${file.mimeType};charset=utf-8,${encodeURIComponent(file.content)}`,
      name: file.name,
      mimeType: file.mimeType,
    }
  }, [item])
  const containerRef = React.useRef<HTMLDivElement>(null)
  const [selection, setSelection] = React.useState<{
    text: string
    left: number
    top: number
  } | null>(null)
  const [composing, setComposing] = React.useState(false)
  /** Saves the tooltip comment and puts the surface back to rest. */
  const commitComment = (comment: string) => {
    if (!selection) return
    onComment(selection.text, comment)
    setComposing(false)
    containerRef.current?.ownerDocument.getSelection()?.removeAllRanges()
    setSelection(null)
  }
  const captureSelection = () => {
    if (composing) return
    const container = containerRef.current
    const live = container?.ownerDocument.getSelection()
    if (!container || !live || live.isCollapsed) {
      setSelection(null)
      return
    }
    const text = live.toString().trim()
    if (!text || !container.contains(live.anchorNode)) {
      setSelection(null)
      return
    }
    const rect = live.getRangeAt(0).getBoundingClientRect()
    const host = container.getBoundingClientRect()
    setSelection({
      text,
      left: rect.left - host.left + rect.width / 2,
      top: rect.top - host.top + container.scrollTop,
    })
  }
  return (
    <div
      ref={containerRef}
      className="relative min-h-0 flex-1 overflow-y-auto text-left [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      onMouseUp={captureSelection}
      onKeyUp={captureSelection}
    >
      {item.kind === "plugin" ? (
        <FilePreviewJson file={previewFile} kind="json" />
      ) : (
        <FilePreviewMarkdown file={previewFile} kind="markdown" />
      )}
      {selection ? (
        <SelectionTooltip
          className={cn(
            "absolute z-10 -translate-x-1/2",
            // Near the top edge the pill flips below the selection —
            // -translate-y-full there would push it out of the scroll
            // container where it clips unclickable.
            selection.top >= 48 && "-translate-y-full",
          )}
          style={{
            // One footprint for both states — the composer takes the pill's
            // own row rather than widening it — so the pill just hugs the
            // selection, clamped so it never clips at the panel's edges.
            left: Math.min(
              Math.max(selection.left, 120),
              (containerRef.current?.clientWidth ?? 480) - 120,
            ),
            top: selection.top >= 48 ? selection.top - 8 : selection.top + 28,
          }}
          composing={composing}
          onComposingChange={setComposing}
        >
          {/* Commenting happens in the pill: the avatar holds its place,
              the actions slide out, and the composer slides into the row
              they vacate. Saving posts the note with the passage attached,
              and the document never leaves the screen. */}
          <SelectionTooltipComposeTrigger aria-label="Comment">
            <RandomAvatar seed="nessa" busy={composing} className="size-5" />
            <SelectionTooltipLabel>Comment</SelectionTooltipLabel>
          </SelectionTooltipComposeTrigger>
          <SelectionTooltipSeparator />
          <SelectionTooltipAction
            aria-label="Add to chat"
            tooltip="Add to chat"
            onClick={() => {
              onAttach(selection.text)
              containerRef.current?.ownerDocument.getSelection()?.removeAllRanges()
              setSelection(null)
            }}
          >
            <ChatAddIcon aria-hidden="true" />
            <SelectionTooltipLabel>Add to chat</SelectionTooltipLabel>
          </SelectionTooltipAction>
          <SelectionTooltipCompose
            aria-label="Comment"
            placeholder="Comment on the selection"
            onSubmit={commitComment}
          />
        </SelectionTooltip>
      ) : null}
    </div>
  )
}

// One flattened catalog, indexed once — the sections are static, and chips
// reference items by label (editor chips) or id (lifted passages).
const slashItems = slashSections.flatMap((section) => section.items)
const slashItemsByLabel = new Map(slashItems.map((item) => [item.label, item]))
const slashItemsById = new Map(slashItems.map((item) => [item.id, item]))

/** Finds the catalog entry behind an inserted chip, for the read view. */
function slashItemForLabel(label: string): SlashItem | undefined {
  return slashItemsByLabel.get(label)
}

/** Finds the catalog entry a lifted passage came from. */
function slashItemForId(id: string): SlashItem | undefined {
  return slashItemsById.get(id)
}

/** The pill's slash sections: a Commands section ahead of the shared skills and plugins. */
function pillSlashSections(query: string) {
  return [
    {
      id: "commands",
      label: "Commands",
      items: [modelCommand, historyCommand].filter((item) =>
        matchesQuery(query, [item.label, item.description]),
      ),
    },
    ...filterSlashSections(query),
  ]
}

/**
 * The iMessage-style voice-input waveform glyph, drawn in currentColor.
 * While `active`, the bars pulse like a live level meter, so a held
 * recording reads as recording without swapping the icon away.
 */
function WaveformIcon({
  className,
  active = false,
}: {
  className?: string
  active?: boolean
}) {
  const ref = React.useRef<SVGSVGElement>(null)
  React.useEffect(() => {
    const node = ref.current
    if (!node || !active) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const bars = Array.from(node.querySelectorAll("rect"))
    const animations = bars.map((bar, index) =>
      bar.animate(
        [
          { transform: "scaleY(0.7)" },
          { transform: "scaleY(1.15)" },
          { transform: "scaleY(0.7)" },
        ],
        {
          duration: 1400,
          delay: index * 150,
          iterations: Infinity,
          easing: "ease-in-out",
        },
      ),
    )
    return () => animations.forEach((animation) => animation.cancel())
  }, [active])
  const bars: [number, number, number, boolean][] = [
    [1.25, 7.5, 3, true],
    [4.25, 3, 12, false],
    [7.25, 5, 8, true],
    [10.25, 2, 14, false],
    [13.25, 5, 8, true],
    [16.25, 7.5, 3, false],
  ]
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 18 18"
      aria-hidden="true"
      className={className}
    >
      {bars.map(([x, y, height, soft]) => (
        <rect
          key={x}
          x={x - 0.75}
          y={y}
          width="1.5"
          height={height}
          rx="0.75"
          fill="currentColor"
          fillOpacity={soft ? 0.4 : 1}
          style={{ transformBox: "fill-box", transformOrigin: "center" }}
        />
      ))}
    </svg>
  )
}

/**
 * The trailing pill action while the agent works: a stop control that pops
 * in with a subtle scale-up so the mic reads as handing over, not vanishing.
 */
function StopAction({
  onStop,
  label = "Stop generating",
}: {
  onStop: () => void
  label?: string
}) {
  const ref = React.useRef<HTMLButtonElement>(null)
  React.useEffect(() => {
    const node = ref.current
    if (!node) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const animation = node.animate(
      [
        { opacity: 0, scale: "0.6" },
        { opacity: 1, scale: "1" },
      ],
      { duration: 180, easing: "cubic-bezier(0.2, 0.9, 0.3, 1.2)" },
    )
    return () => animation.cancel()
  }, [])
  return (
    <ChatComposerAction
      ref={ref}
      aria-label={label}
      title={label}
      onClick={onStop}
      className="bg-destructive/10 text-destructive hover:bg-destructive/15 hover:text-destructive"
    >
      <Square
        aria-hidden="true"
        fill="currentColor"
        style={{ width: "0.75rem", height: "0.75rem" }}
      />
    </ChatComposerAction>
  )
}

interface DemoMessage {
  id: number
  role: "user" | "assistant"
  text: string
  /** The quoted text of the message this one replies to, iMessage-style. */
  replyTo?: string
  /** Passages lifted from previewed documents, quoted above the bubble. */
  quotes?: ChatAnnotation[]
  /** Full text behind each pasted-text chip in this message, by chip id. */
  pasted?: Record<string, string>
  /** The id of the message this one replies to, linking it into a thread. */
  replyToId?: number
  /** Photos, files, and folders sent with the message. */
  attachments?: DemoAttachment[]
  /** The applied tapback reaction emoji. */
  reaction?: string
  /** Optional rating of an assistant response. */
  feedback?: "up" | "down"
  /** True while this assistant reply is still streaming in. */
  streaming?: boolean
  /** Subagent ids this assistant turn spawned, rendered as drill-in chips. */
  spawned?: string[]
  /**
   * The editor's content parts when the message carried inline chips, so the
   * bubble re-renders each chip the way the composer showed it.
   */
  parts?: ChatComposerContentPart[]
  /** A thinking beat shown as a quiet cue above the reply, e.g. "Thought 1s". */
  thought?: string
  /** The thinking text shown in the extra-details sheet for that cue. */
  thoughtDetail?: string
  /**
   * A collapsed run of tool work. The transcript shows the summary; the
   * calls open in the extra-details sheet, not under the cue.
   */
  activity?: {
    summary: string
    status?: "running" | "complete"
    tools?: Array<{
      name: string
      meta?: string
      input?: string
      output?: string
      status?: "running" | "complete"
    }>
  }
  /** A named unit of work, rendered as an AgentActivityCard. */
  card?: {
    title: string
    subtitle: string
    /** RandomAvatar seed; defaults to the conversation agent. */
    seed?: string
    /** Floods the avatar while this named agent is working. */
    busy?: boolean
  }
  /** An in-transcript plan, rendered with TaskList. */
  todos?: Array<{ label: string; status: TaskListItemStatus }>
}

/**
 * Renders editor content parts inside a bubble: chips keep their icon on the
 * text baseline and press open the same read view as in the composer.
 */
function BubbleParts({
  parts,
  onChipPress,
}: {
  parts: ChatComposerContentPart[]
  /** Receives the pressed chip and whether the press asked for a new tab. */
  onChipPress?: (
    chip: { id: string; label: string; kind?: string },
    newTab: boolean,
  ) => void
}) {
  // Parse one Markdown document so formatting can span inline chips.
  const placeholders = React.useMemo(() => {
    const chips = new Map<string, Extract<ChatComposerContentPart, { type: "chip" }>>()
    const nonce = crypto.randomUUID()
    const markdown = parts.map((part, index) => {
      if (part.type === "text") return part.text
      const url = `https://nessa-chip.invalid/${nonce}/${index}`
      chips.set(url, part)
      return `[chip](${url})`
    }).join("")
    return { chips, markdown }
  }, [parts])
  const renderChip = (part: Extract<ChatComposerContentPart, { type: "chip" }>) => (
          <span
            key={part.chip.id}
            data-slot="bubble-chip"
            role={onChipPress ? "button" : undefined}
            tabIndex={onChipPress ? 0 : undefined}
            title={slashItemForLabel(part.chip.label)?.description ?? part.chip.label}
            onClick={
              onChipPress
                ? (event) => {
                    event.stopPropagation()
                    onChipPress(
                      part.chip,
                      event.metaKey || event.ctrlKey,
                    )
                  }
                : undefined
            }
            onKeyDown={
              onChipPress
                ? (event) => {
                    if (event.key !== "Enter" && event.key !== " ") return
                    event.preventDefault()
                    event.stopPropagation()
                    onChipPress(
                      part.chip,
                      event.metaKey || event.ctrlKey,
                    )
                  }
                : undefined
            }
            className={cn(
              "inline-block max-w-full truncate align-bottom font-medium underline-offset-2",
              onChipPress && "cursor-pointer hover:underline",
            )}
          >
            <ChatComposerAttachmentIcon
              kind={part.chip.kind}
              icon={slashItemForLabel(part.chip.label)?.icon}
              className="mr-1 align-[-0.125em]"
            />
            {part.chip.label}
          </span>
      )
  return <MessageMarkdown className="leading-5 text-inherit [&_p]:whitespace-pre-wrap [&_a]:text-inherit [&_th]:text-foreground [&_blockquote]:text-inherit [&_code]:text-foreground" components={{
    a: ({ href, children, node: _node, ...props }) => {
      const part = placeholders.chips.get(href ?? "")
      return part ? renderChip(part) : <a href={href} {...props}>{children}</a>
    },
    code: ({ children, className, node: _node, ...props }) => {
      if (className?.includes("math-inline") && typeof children === "string") return <MathBlock inline tex={children} />
      // Markdown treats link syntax literally in inline code. Restore chip slots
      // here too, using only the nonce-owned placeholders from this message.
      let content: React.ReactNode[] = [children]
      for (const [url, part] of placeholders.chips) {
        const marker = `[chip](${url})`
        content = content.flatMap<React.ReactNode>((child) => typeof child !== "string" ? [child] : child.split(marker).flatMap((text, index) => index === 0 ? [text] : [renderChip(part), text]))
      }
      return <code className={className} {...props}>{content}</code>
    },
  }}>{placeholders.markdown}</MessageMarkdown>
}

interface DemoSubagent {
  id: string
  name: string
  task: string
  status: "running" | "done"
}

/** One "big text stays compact" policy: pastes at or past the chip
 * threshold land as pasted-text chips, and typed messages past the clamp
 * threshold render clamped with the full text behind the list view. */
const PASTE_CHIP_MIN_CHARS = 120
const LONG_MESSAGE_CHARS = 280

/** The tab id a subagent's own conversation lives under. */
const subagentTabId = (id: string) => `sub:${id}`

const demoSubagents: Record<string, DemoSubagent> = {
  explorer: {
    id: "explorer",
    name: "Explorer",
    task: "Map the composer call sites",
    status: "done",
  },
  reviewer: {
    id: "reviewer",
    name: "Reviewer",
    task: "Review the transcript diff",
    status: "running",
  },
}

// The seeded "Repo audit" conversation: an agent turn that split its work
// across two subagents, each with its own transcript under a sub: tab. Ids
// sit far above the live counter so canned replies never collide.
const auditTabId = "audit"
const agentTabId = "agent-message"
const historyTabId = "history"

const agentExplored = formatAgentActivitySummary({ files: 3, searches: 2 })

const demoAgentInfo: Record<
  string,
  {
    title: string
    path: string
    branch: string
    source: string
    runtime: string
    model: string
    created: string
    updated: string
  }
> = {
  "chat-1": {
    title: "Release notes",
    path: "nessalabs/nessa_ui",
    branch: "main",
    source: "Playground",
    runtime: "Storybook",
    model: "Fable 5",
    created: "12m",
    updated: "1m",
  },
  [agentTabId]: {
    title: "Agent message package implementation",
    path: "nessalabs/nessa_ui",
    branch: "main",
    source: "Mobile",
    runtime: "Cursor Cloud",
    model: "Fable 5",
    created: "1m",
    updated: "1m",
  },
  [auditTabId]: {
    title: "Repo audit",
    path: "nessalabs/nessa_ui",
    branch: "main",
    source: "Playground",
    runtime: "Storybook",
    model: "Fable 5",
    created: "40m",
    updated: "12m",
  },
}
const seededMessagesByTab: Record<string, DemoMessage[]> = {
  [agentTabId]: [
    {
      id: 801,
      role: "user",
      text: "Show exploring cues for tool work instead of dumping every call into the transcript, and let a tab's details name the project, model, and env.",
    },
    {
      id: 802,
      role: "assistant",
      text: "I'll start by reading the repo workflow and mapping the existing chat surface so the cues sit on top of ToolCall rather than replacing it.",
      thought: formatAgentThoughtSummary(1),
      thoughtDetail:
        "The playground already has ToolCall rows. Collapse them behind a cue so the transcript stays a conversation — the extra-details sheet is where the calls live.",
      activity: {
        summary: agentExplored,
        tools: [
          {
            name: "Read",
            meta: "CONTRIBUTING.md",
            input: `{ "path": "CONTRIBUTING.md" }`,
            output: "Protected main, pnpm workspaces, Storybook workshop.",
          },
          {
            name: "Search",
            meta: "pill-composer playground",
            input: `{ "pattern": "PlaygroundExample" }`,
            output: "The iMessage chat surface lives in the pill composer playground.",
          },
        ],
      },
    },
    {
      id: 803,
      role: "assistant",
      text: "Next I'll map the existing chat surface — tabs already exist, tool calls already exist — and add the missing cues, details sheet, history roster, and queue pill.",
      activity: {
        summary: formatAgentActivitySummary({ files: 3, searches: 3 }),
        tools: [
          {
            name: "Read",
            meta: "chat-tabs.tsx",
            input: `{ "path": "packages/react/src/components/chat-tabs.tsx" }`,
            output: "Pill tabs with wrapTab for host chrome.",
          },
          {
            name: "Read",
            meta: "tool-call.tsx",
            input: `{ "path": "packages/react/src/components/tool-call.tsx" }`,
            output: "Disclosure rows for a single invocation.",
          },
        ],
      },
      card: {
        title: "Explore chat UI components",
        subtitle: "Working · Explorer",
        seed: "explorer",
        busy: true,
      },
      todos: [
        { label: "Add exploring cues over ToolCall", status: "active" },
        { label: "Sheet + agent details from the tab menu", status: "todo" },
        { label: "All conversations via /history", status: "todo" },
        { label: "Queued follow-ups above the pill", status: "todo" },
      ],
    },
  ],
  [auditTabId]: [
    {
      id: 901,
      role: "user",
      text: "Where do we compose the chat composer today, and is the transcript diff safe to land?",
    },
    {
      id: 902,
      role: "assistant",
      text: "I'll split that: one agent maps the composer call sites while another reviews the diff.",
      spawned: ["explorer", "reviewer"],
    },
    {
      id: 903,
      role: "assistant",
      text: "Explorer is back — nine call sites, one of them re-implements the footer. Reviewer has two findings so far and is still going.",
    },
    {
      id: 904,
      role: "user",
      text: "Show me the reviewer's findings as they land.",
    },
  ],
  [subagentTabId("explorer")]: [
    {
      id: 911,
      role: "user",
      text: "Find every place the ChatComposer primitives are composed into a full surface, and note which slots each one uses.",
    },
    {
      id: 912,
      role: "assistant",
      text: "Nine call sites. The app shell panes and the message edit-in-place both use the compact size; only the catalog stories use attachment rows. Full table in the report.",
    },
    {
      id: 913,
      role: "assistant",
      text: "One surprise: composer-queue re-implements the footer row instead of using ChatComposerFooter — worth folding back.",
    },
  ],
  [subagentTabId("reviewer")]: [
    {
      id: 921,
      role: "user",
      text: "Review the transcript virtualization diff for correctness and accessibility regressions.",
    },
    {
      id: 922,
      role: "assistant",
      text: "Two findings so far: the log role moved off the scrolling element, and the pinned-state check reads layout in a loop. Still reading the resize path…",
    },
  ],
}

/**
 * A drill-in chip for a subagent an assistant turn spawned: watercolor
 * avatar, name, status line, and a chevron; clicking opens that subagent's
 * own conversation as a tab.
 */
function SubagentChip({
  sub,
  onOpen,
}: {
  sub: DemoSubagent
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-2 rounded-xl border border-border bg-card px-2.5 py-2 text-start font-sans shadow-xs outline-none transition-colors hover:bg-accent focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <RandomAvatar
        seed={sub.id}
        busy={sub.status === "running"}
        className="size-7"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate nessa-text-2 font-medium">
          {sub.name}
        </span>
        <span className="block truncate nessa-text-1 text-muted-foreground">
          {sub.status === "running" ? "Running · " : "Done · "}
          {sub.task}
        </span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="size-3.5 shrink-0 text-muted-foreground"
      />
    </button>
  )
}

/**
 * The collapsed tool work, named-task card, and plan that ride an
 * assistant turn — kept out of the bubble so the transcript stays a
 * conversation.
 */
type DemoActivitySheet = {
  title: string
  thought?: { summary: string; detail?: string }
  tools?: NonNullable<DemoMessage["activity"]>["tools"]
}

function ActivityToolRows({
  tools,
}: {
  tools: NonNullable<DemoActivitySheet["tools"]>
}) {
  return (
    <AgentActivityContent>
      {tools.map((tool) => (
        <ToolCall
          key={`${tool.name}-${tool.meta ?? ""}`}
          status={tool.status}
        >
          <ToolCallTrigger
            icon={<FileSearch aria-hidden="true" />}
            meta={tool.meta}
          >
            {tool.name}
          </ToolCallTrigger>
          {tool.input || tool.output ? (
            <ToolCallContent>
              <ToolCallTabs input={tool.input} output={tool.output} />
            </ToolCallContent>
          ) : null}
        </ToolCall>
      ))}
    </AgentActivityContent>
  )
}

function DemoActivity({
  message,
  agentSeed,
  onOpenCard,
  onOpenActivity,
  activityOpen,
  activitySheetId,
  detailsOpen,
  detailsSheetId,
}: {
  message: DemoMessage
  /** Conversation identity; still while tools are done, busy while running. */
  agentSeed: string
  onOpenCard?: () => void
  onOpenActivity?: (sheet: DemoActivitySheet) => void
  activityOpen?: boolean
  activitySheetId?: string
  detailsOpen?: boolean
  detailsSheetId?: string
}) {
  if (!message.activity && !message.card && !message.todos) {
    return null
  }
  return (
    <div className="me-8 flex max-w-[92%] flex-col items-start gap-2 self-start">
      {message.activity ? (
        <AgentActivity status={message.activity.status}>
          <AgentActivityTrigger
            icon={
              <RandomAvatar
                seed={agentSeed}
                busy={message.activity.status === "running"}
                className="size-4"
              />
            }
            aria-expanded={activityOpen}
            aria-controls={activityOpen ? activitySheetId : undefined}
            onClick={() =>
              onOpenActivity?.({
                title: message.activity!.summary,
                thought: message.thought
                  ? {
                      summary: message.thought,
                      detail: message.thoughtDetail,
                    }
                  : undefined,
                tools: message.activity!.tools,
              })
            }
          >
            {message.activity.summary}
          </AgentActivityTrigger>
        </AgentActivity>
      ) : null}
      {message.card ? (
        <AgentActivityCard
          icon={
            <RandomAvatar
              seed={message.card.seed ?? agentSeed}
              busy={message.card.busy}
              className="size-7"
            />
          }
          title={message.card.title}
          meta={message.card.subtitle}
          aria-haspopup="dialog"
          aria-expanded={detailsOpen}
          aria-controls={detailsOpen ? detailsSheetId : undefined}
          onClick={onOpenCard}
        />
      ) : null}
      {message.todos ? (
        <div className="w-full rounded-xl border border-border bg-card px-3 py-2.5">
          <p className="m-0 mb-2 flex items-center justify-between font-sans nessa-text-2 font-medium text-muted-foreground">
            <span>To-dos</span>
            <span>
              {message.todos.filter((item) => item.status === "done").length}/
              {message.todos.length}
            </span>
          </p>
          <TaskList aria-label="To-dos">
            {message.todos.map((item) => (
              <TaskListItem key={item.label} status={item.status}>
                {item.label}
              </TaskListItem>
            ))}
          </TaskList>
        </div>
      ) : null}
    </div>
  )
}

/**
 * Editing happens inside the bubble itself: the bubble keeps its shape and
 * tone, its text becomes an editable field, and small save and cancel
 * controls sit beside it. Enter saves, Escape cancels.
 */
/** Edits a sent draft with the same Markdown and chip contract as the composer. */
function DemoMessageEditor({ message, onSave, onCancel }: {
  message: DemoMessage
  onSave: (content: ChatComposerContent) => void
  onCancel: () => void
}) {
  const editorRef = React.useRef<ChatComposerEditorHandle | null>(null)
  const restore = React.useCallback((editor: ChatComposerEditorHandle | null) => {
    editorRef.current = editor
    editor?.focus()
  }, [])
  const container = React.useRef<HTMLDivElement>(null)
  const belongsToEditor = React.useCallback((target: EventTarget | null) => {
    const root = container.current
    if (!root || !(target instanceof globalThis.Node)) return false
    if (root.contains(target)) return true
    // Language pickers render in a portal but remain part of this edit.
    return [...root.querySelectorAll("[aria-controls]")].some((trigger) => {
      const popup = root.ownerDocument.getElementById(trigger.getAttribute("aria-controls") ?? "")
      return popup?.contains(target)
    })
  }, [])
  React.useEffect(() => {
    const doc = container.current?.ownerDocument
    const outside = (event: PointerEvent) => { if (!belongsToEditor(event.target)) onCancel() }
    doc?.addEventListener("pointerdown", outside, true)
    return () => doc?.removeEventListener("pointerdown", outside, true)
  }, [belongsToEditor, onCancel])
  return <ChatBubble className="max-w-full">
    <div ref={container} onBlur={(event) => {
      if (event.relatedTarget && !belongsToEditor(event.relatedTarget)) onCancel()
    }}>
      <ChatComposerMarkdownEditor ref={restore} defaultContent={{ text: message.text, parts: message.parts ?? [] }}
        aria-label="Edit message"
        className="[&_[data-slot=chat-composer-chip]]:text-inherit! [&_[role=textbox]]:min-h-0 [&_[role=textbox]]:p-0 [&_[role=textbox]]:text-inherit [&_[role=textbox]]:caret-current [&_[role=textbox]]:leading-5"
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || !(event.target as HTMLElement).isContentEditable) return
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault()
            event.stopPropagation()
            const content = editorRef.current?.getContent()
            if (content && (content.text.trim() || content.parts.some((part) => part.type === "chip"))) onSave({ ...content, text: content.text.trim() })
            else onCancel()
          } else if (event.key === "Escape") {
            event.preventDefault(); event.stopPropagation(); onCancel()
          }
        }} />
    </div>
  </ChatBubble>
}

/** Gives pointer hover or keyboard focus sole ownership of message controls. */
function DemoMessageActionScope({ className, onPointerMoveCapture, onPointerDownCapture, onFocusCapture, onKeyDownCapture, ...props }: React.ComponentProps<"div">) {
  const [keyboard, setKeyboard] = React.useState(false)
  return <div {...props} className={cn(className, keyboard
    ? "[@media(hover:hover)_and_(pointer:fine)]:[&_[data-slot=chat-message-actions]:not(:focus-within)]:opacity-0! [@media(hover:hover)_and_(pointer:fine)]:[&_[data-slot=chat-message-actions]:not(:focus-within)]:pointer-events-none!"
    : "[@media(hover:hover)_and_(pointer:fine)]:[&_[data-slot=chat-message]:not(:hover)_[data-slot=chat-message-actions]]:opacity-0! [@media(hover:hover)_and_(pointer:fine)]:[&_[data-slot=chat-message]:not(:hover)_[data-slot=chat-message-actions]]:pointer-events-none!"
  )} onPointerMoveCapture={(event) => { onPointerMoveCapture?.(event) }}
    onPointerDownCapture={(event) => { setKeyboard(false); onPointerDownCapture?.(event) }}
    onFocusCapture={(event) => { if (event.target.matches(":focus-visible")) setKeyboard(true); onFocusCapture?.(event) }}
    onKeyDownCapture={(event) => { setKeyboard(true); onKeyDownCapture?.(event) }} />
}

/**
 * Maps one demo message onto the ChatBubbles kit: attachments (single tile
 * or fanned stack), reply quote, the bubble itself as the reply control,
 * and the delivery receipt.
 */
function DemoBubble({
  message,
  onOpenAttachments,
  dimmed = false,
  threadFocused = false,
  onReact,
  onFeedback,
  onFork,
  onReplyCommit,
  onMenuOpenChange,
  onChipOpen,
  onPastedOpen,
  onLongOpen,
  onQuotePress,
  onQuoteSourceOpen,
  onQuotesOpen,
  editing = false,
  onEditStart,
  onEditSave,
  onEditCancel,
  menuBoundary,
}: {
  message: DemoMessage
  /** Opens the full-surface attachment viewer for this message's items. */
  onOpenAttachments: (attachments: DemoAttachment[]) => void
  /** Recedes the bubble: frost during reply, "soft" while a tapback menu is open. */
  dimmed?: boolean | "soft"
  /** Marks the message as part of the focused thread (its quote hides). */
  threadFocused?: boolean
  /** Applies or toggles a tapback reaction on this message. */
  onReact?: (emoji: string) => void
  /** Toggles the host-owned rating, independently of emoji reactions. */
  onFeedback?: (rating: "up" | "down") => void
  /** Starts a new conversation through this message. */
  onFork?: () => void
  /** Enters reply mode for this message and focuses the composer. */
  onReplyCommit?: () => void
  /** Reports the tapback menu opening and closing. */
  onMenuOpenChange?: (open: boolean) => void
  /** Opens a chip's file from a chip inside this bubble; true asks for a new tab. */
  onChipOpen?: (label: string, newTab: boolean) => void
  /** Opens a pasted-text chip's full content in the list view. */
  onPastedOpen?: (chipId: string) => void
  /** Opens a long message's full text in the list view. */
  onLongOpen?: (text: string) => void
  /** Focuses the thread this message replies into (its quote chip's tap). */
  onQuotePress?: () => void
  /** Opens the document a lifted passage came from. */
  onQuoteSourceOpen?: (sourceId: string) => void
  /** Opens the read-only list of this message's annotations. */
  onQuotesOpen?: (quotes: ChatAnnotation[]) => void
  /** True while this user message's bubble is swapped for the editor. */
  editing?: boolean
  /** Enters edit mode for this user message (context-menu Edit). */
  onEditStart?: () => void
  /** Commits the edited text. */
  onEditSave?: (content: ChatComposerContent) => void
  /** Leaves edit mode without changes. */
  onEditCancel?: () => void
  /** Flips the tapback menu above the press point at this element's edges. */
  menuBoundary?: Element | null
}) {
  const longMessage =
    message.role === "user" &&
    message.text.length > LONG_MESSAGE_CHARS &&
    onLongOpen !== undefined
  // Reply commits after the menu closes: Radix's close-autofocus would
  // otherwise return focus to the bubble and undo the composer focus.
  const forkChosenRef = React.useRef(false)
  const replyChosenRef = React.useRef(false)
  const editChosenRef = React.useRef(false)
  const attachments = message.attachments ?? []
  // Tiles inside the stack must be non-interactive: the stack's own button
  // is the control, and a button cannot nest buttons.
  const tile = (
    attachment: DemoAttachment,
    className: string,
    interactive = true,
  ) => (
    <ChatAttachmentTile
      key={attachment.id}
      label={attachment.label}
      imageSrc={attachment.src}
      icon={
        attachment.kind === "photo" ? undefined : (
          <AttachmentKindIcon kind={attachment.kind} />
        )
      }
      className={className}
      onOpen={interactive ? () => onOpenAttachments(attachments) : undefined}
    />
  )
  return (
    <ChatMessage
      tone={message.role === "user" ? "sent" : "received"}
      dimmed={dimmed}
      threadFocused={threadFocused}
      className="group/message relative"
    >
      {attachments.length === 1
        ? tile(attachments[0]!, "mb-1 size-28")
        : attachments.length > 1 ? (
            <ChatAttachmentStack
              count={attachments.length}
              onOpen={() => onOpenAttachments(attachments)}
            >
              {attachments.map((attachment) => tile(attachment, "size-28", false))}
            </ChatAttachmentStack>
          ) : null}
      {message.replyTo ? (
        <ChatMessageQuote
          role={onQuotePress ? "button" : undefined}
          tabIndex={onQuotePress ? 0 : undefined}
          title={onQuotePress ? "Show this thread" : undefined}
          onClick={onQuotePress}
          onKeyDown={
            onQuotePress
              ? (event) => {
                  if (event.key !== "Enter" && event.key !== " ") return
                  event.preventDefault()
                  onQuotePress()
                }
              : undefined
          }
          className={onQuotePress ? "cursor-pointer hover:bg-accent" : undefined}
        >
          {message.replyTo}
        </ChatMessageQuote>
      ) : null}
      {message.quotes && message.quotes.length > 0 ? (
        // The annotations travel as one compact pill — the chat stays
        // clean, and tapping it opens the same list view they were
        // reviewed in before sending.
        <ChatAnnotationBadge
          title="Show the annotations"
          count={message.quotes.length}
          onOpen={() => onQuotesOpen?.(message.quotes!)}
        />
      ) : null}
      {editing ? (
        <DemoMessageEditor
          message={message}
          onSave={(content) => onEditSave?.(content)}
          onCancel={() => onEditCancel?.()}
        />
      ) : message.text || (message.parts && message.parts.length > 0) ? (
        /* Right-click / long-press raises the ContextMenu with the tapback
           row and a Reply action. Opening it never frosts the transcript —
           the frosted thread view belongs to reply mode, entered via Reply. */
        <>
        <span className="relative flex min-w-0 max-w-full items-center gap-2">
        <ChatMessageActions className={cn("static! shrink-0 self-center! pt-0", message.role === "assistant" && "order-last")}>
          {message.role === "user" ? (
            <>
              <ChatMessageAction aria-label="Copy" title="Copy" onClick={() => { void navigator.clipboard.writeText(message.text) }}>
                <Copy aria-hidden="true" />
              </ChatMessageAction>
              {onEditStart ? (
                <ChatMessageAction
                  aria-label="Edit message"
                  title="Edit message"
                  onClick={onEditStart}
                >
                  <Pencil aria-hidden="true" />
                </ChatMessageAction>
              ) : null}
            </>
          ) : (
            <>
              <ChatMessageAction aria-label="Copy" title="Copy" onClick={() => { void navigator.clipboard.writeText(message.text) }}>
                <Copy aria-hidden="true" />
              </ChatMessageAction>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <ChatMessageAction
                    aria-label={message.feedback === "up" ? "Feedback: Good response" : message.feedback === "down" ? "Feedback: Bad response" : "Give feedback"}
                    title="Give feedback"
                    className={message.feedback ? "text-foreground bg-accent" : undefined}
                  >
                    {message.feedback === "down" ? <ThumbsDown aria-hidden="true" /> : message.feedback === "up" ? <ThumbsUp aria-hidden="true" /> : (
                      <span className="relative size-5" aria-hidden="true">
                        <ThumbsUp className="absolute left-0 top-0 size-2.5!" />
                        <ThumbsDown className="absolute bottom-0 right-0 size-2.5!" />
                      </span>
                    )}
                  </ChatMessageAction>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="end">
                  <DropdownMenuCheckboxItem className="pl-2 pr-8 [&>span]:left-auto [&>span]:right-2" checked={message.feedback === "up"} onSelect={() => onFeedback?.("up")}>
                    <ThumbsUp aria-hidden="true" /> Good response
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem className="pl-2 pr-8 [&>span]:left-auto [&>span]:right-2" checked={message.feedback === "down"} onSelect={() => onFeedback?.("down")}>
                    <ThumbsDown aria-hidden="true" /> Bad response
                  </DropdownMenuCheckboxItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </ChatMessageActions>
        <ContextMenu onOpenChange={onMenuOpenChange}>
          <ContextMenuTrigger asChild>
            <ChatBubble
              aria-label={`Reply to: ${message.text || "attachment message"}`}
              title="Right-click to reply or react"
              tabIndex={0}
              reaction={message.reaction}
              // A huge typed message stays compact in the transcript: the
              // bubble clamps itself and the chevron opens the full text in
              // the reading view, the way a pasted-text chip does.
              clampLines={longMessage ? 4 : undefined}
              onExpand={
                longMessage ? () => onLongOpen?.(message.text) : undefined
              }
              className={
                message.role === "assistant" ? "min-w-0 px-4 py-2.5" : "min-w-0"
              }
            >
              {message.role === "assistant" ? (
                <MessageMarkdown
                  streaming={message.streaming}
                  className="leading-5"
                >
                  {message.text}
                </MessageMarkdown>
              ) : message.parts ? (
                <BubbleParts
                  parts={message.parts}
                  onChipPress={(chip, newTab) => {
                    if (chip.kind === "pasted-text") {
                      onPastedOpen?.(chip.id)
                      return
                    }
                    onChipOpen?.(chip.label, newTab)
                  }}
                />
              ) : (
                <MessageMarkdown className="leading-5 text-inherit [&_p]:whitespace-pre-wrap [&_a]:text-inherit [&_th]:text-foreground [&_blockquote]:text-inherit">
                  {message.text}
                </MessageMarkdown>
              )}
            </ChatBubble>
          </ContextMenuTrigger>
          <ContextMenuContent
            aria-label="Message actions"
            className="min-w-0 w-fit"
            collisionBoundary={menuBoundary ?? undefined}
            collisionPadding={8}
            onCloseAutoFocus={(event) => {
              if (forkChosenRef.current) {
                forkChosenRef.current = false
                event.preventDefault()
                onFork?.()
                return
              }
              if (editChosenRef.current) {
                editChosenRef.current = false
                event.preventDefault()
                onEditStart?.()
                return
              }
              if (!replyChosenRef.current) return
              replyChosenRef.current = false
              event.preventDefault()
              onReplyCommit?.()
            }}
          >
            {/* Each tapback is its own menu item, so arrow keys reach every
                emoji and Enter applies it — a single wrapped picker would be
                mouse-only inside a Radix menu. */}
            <div className="flex max-w-60 items-center gap-1 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {chatReactionOptions.map((option) => (
                <ContextMenuItem
                  key={option.emoji}
                  asChild
                  onSelect={() => onReact?.(option.emoji)}
                >
                  <button
                    type="button"
                    aria-label={`React with ${option.label}`}
                    className={cn(
                      "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 font-sans nessa-text-6 data-[highlighted]:bg-accent",
                      message.reaction === option.emoji &&
                        "bg-(--nessa-chat-accent) shadow-(--nessa-chat-accent-rim)",
                    )}
                  >
                    {option.emoji}
                  </button>
                </ContextMenuItem>
              ))}
            </div>
            <ContextMenuSeparator />
            <ContextMenuItem
              onSelect={() => {
                replyChosenRef.current = true
              }}
            >
              Reply
            </ContextMenuItem>
            {message.role === "assistant" ? (
              <ContextMenuItem onSelect={() => { forkChosenRef.current = true }}>
                <GitFork aria-hidden="true" />
                Fork the conversation from here
              </ContextMenuItem>
            ) : null}
            {message.role === "user" && onEditStart ? (
              <ContextMenuItem
                onSelect={() => {
                  editChosenRef.current = true
                }}
              >
                Edit
              </ContextMenuItem>
            ) : null}
          </ContextMenuContent>
        </ContextMenu>
        </span>

        </>
      ) : null}
    </ChatMessage>
  )
}

/**
 * The in-chat model card raised by the /model command: a closable panel of
 * models that pops in like a bubble, so the pill spends no standing space
 * on a model control.
 */
function ModelCard({
  value,
  onSelect,
  onClose,
}: {
  value: ModelPickerValue
  onSelect: (value: ModelPickerValue) => void
  onClose: () => void
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    const node = ref.current
    if (!node) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const animation = node.animate(
      [
        { opacity: 0, translate: "0 10px", scale: "0.95" },
        { opacity: 1, translate: "0 0", scale: "1" },
      ],
      { duration: 200, easing: "cubic-bezier(0.2, 0.9, 0.3, 1.1)" },
    )
    return () => animation.cancel()
  }, [])
  return (
    <Card
      ref={ref}
      data-slot="pill-composer-demo-model-card"
      className="relative origin-bottom gap-0 rounded-3xl py-1.5 shadow-none"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Close model card"
        title="Close"
        onClick={onClose}
        className="absolute right-2.5 top-2.5 z-10 size-7 rounded-full text-muted-foreground"
      >
        <X aria-hidden="true" />
      </Button>
      <SearchableListbox
        items={modelItems}
        getItemId={(item) => `${item.group.id}:${item.model.id}`}
        getItemKeywords={(item) => [
          item.model.label,
          item.group.label,
          item.group.shortLabel,
        ]}
        value={`${value.providerId}:${value.modelId}`}
        onValueChange={(_, item) =>
          onSelect({ providerId: item.group.id, modelId: item.model.id })
        }
        searchPlaceholder="Search models"
        listLabel="Models"
        searchClassName="border-b-0 pr-12"
        listClassName="max-h-64 px-1.5 pb-1.5 pt-0"
        optionClassName="aria-selected:bg-accent aria-selected:font-medium"
        renderItem={(item) => (
          <span className="flex w-full items-center gap-2.5 font-sans nessa-text-4">
            <span
              aria-hidden="true"
              className="flex size-4 shrink-0 items-center justify-center [&_svg]:size-4"
            >
              {item.model.icon}
            </span>
            <span className="min-w-0 flex-1 truncate">{item.model.label}</span>
            <span className="shrink-0 font-normal nessa-text-2 text-muted-foreground">
              {item.group.label}
            </span>
          </span>
        )}
      />
    </Card>
  )
}

/** Pluralized per-kind summary for the attachment viewer's footer, e.g. "1 Photo, 2 Files". */
function attachmentSummary(attachments: DemoAttachment[]) {
  const nouns: Record<DemoAttachmentKind, string> = {
    photo: "Photo",
    file: "File",
    folder: "Folder",
    skill: "Skill",
    plugin: "Plugin",
  }
  const counts = new Map<DemoAttachmentKind, number>()
  for (const attachment of attachments) {
    counts.set(attachment.kind, (counts.get(attachment.kind) ?? 0) + 1)
  }
  return [...counts]
    .map(([kind, count]) => `${count} ${nouns[kind]}${count > 1 ? "s" : ""}`)
    .join(", ")
}

// A pile of pending annotations in every shape — one-liners, paragraphs,
// commented and bare — for exercising the pending row and the list view.
const seededAnnotations: ChatAnnotation[] = [
  {
    id: "seed-1",
    text: "Gather the relevant context from the current chat.",
    comments: ["This should spell out how much history counts as relevant."],
    sourceLabel: "SKILL.md",
    sourceId: "skill-creator",
  },
  {
    id: "seed-2",
    text: "Apply the checklist this skill carries.",
    sourceLabel: "SKILL.md",
    sourceId: "skill-creator",
  },
  {
    id: "seed-3",
    text: "Report the result back into the thread. The report should stay short enough to read in the transcript, with the full detail behind a link, so the conversation keeps moving while the evidence stays reachable for whoever wants to dig in later.",
    comments: [
      "Way too long for one step — split the summary rule and the linking rule into separate steps, and give each a concrete length budget so agents stop guessing.",
      "Also decide who owns the link target.",
    ],
    sourceLabel: "SKILL.md",
    sourceId: "skill-creator",
  },
  {
    id: "seed-4",
    text: "Invoke with /skill-creator from any conversation.",
    comments: ["Mention the trigger menu too."],
    sourceLabel: "SKILL.md",
    sourceId: "skill-creator",
  },
  {
    id: "seed-5",
    text: "Draft a reusable skill from this conversation.",
    sourceLabel: "SKILL.md",
    sourceId: "skill-creator",
  },
  {
    id: "seed-6",
    text: "The checklist this skill carries should include accessibility, performance, and error handling, each with at least one concrete check the reviewer can run without leaving the editor.",
    comments: ["a11y first."],
    sourceLabel: "SKILL.md",
    sourceId: "code-review",
  },
  { id: "seed-7", text: "When to use", sourceId: "skill-creator" },
  {
    id: "seed-8",
    text: "Steps",
    comments: [
      "The whole Steps section reads as written for humans; add a machine-readable variant so the runner can verify each step actually happened.",
    ],
    sourceLabel: "SKILL.md",
    sourceId: "skill-creator",
  },
]


/**
 * A small-surface host: an iMessage-style transcript over the pill
 * composer. Enter is the only send affordance; tapping a bubble starts a
 * reply, quoted through the composer's attachment primitives; and typing
 * /model raises the closable in-chat model card instead of spending pill
 * space on a standing picker. The rim lights while the "agent" works and a
 * canned reply lands.
 */
const EMPTY_MESSAGES: DemoMessage[] = []

function PlaygroundExample({
  replyDelay = 900,
  initialTabId = "chat-1",
  initialQuotes = [],
  notification,
  initialMessages,
  frameClassName,
}: {
  replyDelay?: number
  initialTabId?: string
  initialQuotes?: ChatAnnotation[]
  notification?: React.ReactNode
  initialMessages?: DemoMessage[]
  frameClassName?: string
}) {
  // The kit's own tab shape: kind says what a tab holds and parentId gives a
  // drilled-into tab its way back.
  const [tabs, setTabs] = React.useState<ChatTabItem[]>([
    { id: "chat-1", title: "Release notes" },
    { id: agentTabId, title: "Agent message" },
    { id: auditTabId, title: "Repo audit" },
  ])
  const [activeTabId, setActiveTabId] = React.useState(initialTabId)
  const [messagesByTab, setMessagesByTab] = React.useState<
    Record<string, DemoMessage[]>
  >(() => initialMessages ? { ...seededMessagesByTab, [initialTabId]: initialMessages } : seededMessagesByTab)
  const messages = messagesByTab[activeTabId] ?? EMPTY_MESSAGES
  const updateMessages = React.useCallback(
    (tabId: string, updater: (current: DemoMessage[]) => DemoMessage[]) =>
      setMessagesByTab((current) => ({
        ...current,
        [tabId]: updater(current[tabId] ?? []),
      })),
    [],
  )
  const [generatingTabId, setGeneratingTabId] = React.useState<string | null>(
    null,
  )
  const generating = generatingTabId !== null && generatingTabId === activeTabId
  const [model, setModel] = React.useState<ModelPickerValue>(defaultModel)
  const [modelCardOpen, setModelCardOpen] = React.useState(false)
  const [historyQuery, setHistoryQuery] = React.useState("")
  const [detailsTabId, setDetailsTabId] = React.useState<string | null>(null)
  const [queueOpen, setQueueOpen] = React.useState(false)
  const [activitySheet, setActivitySheet] =
    React.useState<DemoActivitySheet | null>(null)
  const extraSheetId = React.useId()
  const queueSheetId = React.useId()
  const detailsSheetId = React.useId()
  const [queuedByTab, setQueuedByTab] = React.useState<
    Record<string, { id: string; text: string }[]>
  >({
    [agentTabId]: [
      {
        id: "q1",
        text: "We also need this all conversations view for that which will be triggered with / history",
      },
      {
        id: "q2",
        text: "So add components for that and then show in demo video of what you built for each",
      },
    ],
  })
  const queued = queuedByTab[activeTabId] ?? []
  const queuedRef = React.useRef(queuedByTab)
  queuedRef.current = queuedByTab
  // Passages lifted out of previewed documents — with any comments made on
  // them — attached to the next send.
  const [quotes, setQuotes] = React.useState<ChatAnnotation[]>(initialQuotes)
  // The full-list view of pending quotes, rendered live so removals and
  // expands reflect immediately.
  const [quotesOpen, setQuotesOpen] = React.useState(false)
  // A sent message's annotations opened read-only from its pill.
  const [viewedQuotes, setViewedQuotes] = React.useState<
    ChatAnnotation[] | null
  >(null)
  // The pending annotation the composer replies to while the list is open.
  const [selectedQuote, setSelectedQuote] = React.useState<number | null>(null)
  const closeExtraDetails = () => {
    setActivitySheet(null)
    setQueueOpen(false)
    setDetailsTabId(null)
    setQuotesOpen(false)
    setViewedQuotes(null)
  }
  // The user message whose bubble is currently swapped for the editor.
  const [editingMessageId, setEditingMessageId] = React.useState<number | null>(
    null,
  )
  // Full text behind each pasted-text chip, keyed by chip id.
  const pastedTexts = React.useRef<Record<string, string>>({})
  /** Shows a full text in the list view — the transcript stays compact. */
  const [viewedTitle, setViewedTitle] = React.useState("Annotations")
  const openFullText = (text: string, title = "Pasted text") => {
    setViewedTitle(title)
    setActivitySheet(null)
    setQueueOpen(false)
    setDetailsTabId(null)
    setViewedQuotes([{ id: `full-${nextId.current++}`, text }])
  }
  // Chips open their file directly: plain press previews in the current
  // tab, a modified press (Cmd/Ctrl) parks the file as its own tab.
  const openChipFromLabel = (label: string, newTab: boolean) => {
    const item = slashItemForLabel(label)
    if (!item) return
    setModelCardOpen(false)
    openChipPreview(item, newTab)
  }
  const [replyTarget, setReplyTarget] = React.useState<DemoMessage | null>(null)
  const [attachments, setAttachments] = React.useState<DemoAttachment[]>([])
  const [listening, setListening] = React.useState(false)
  const [microphone, setMicrophone] = React.useState("default")
  const [holdToRecord, setHoldToRecord] = React.useState(true)
  const [micMenuOpen, setMicMenuOpen] = React.useState(false)
  const holdingToRecord = React.useRef(false)
  // One overlay surface over the chat for anything full-screen — the
  // attachment grid, a file preview, whatever comes next. Whoever opens it
  // supplies the summary line and the content.
  const [overlay, setOverlay] = React.useState<{
    summary: string
    body: React.ReactNode
  } | null>(null)
  const openAttachmentsOverlay = (attachments: DemoAttachment[]) =>
    setOverlay({
      summary: attachmentSummary(attachments),
      body: attachments.map((attachment) => (
        <ChatAttachmentTile
          key={attachment.id}
          label={attachment.label}
          imageSrc={attachment.src}
          icon={
            attachment.kind === "photo" ? undefined : (
              <AttachmentKindIcon kind={attachment.kind} />
            )
          }
          className="size-28"
        />
      )),
    })
  // Files previewed from chips live in the tab strip like subagents do:
  // one tab per file, the file-type glyph as the icon, closeable.
  const [fileTabs, setFileTabs] = React.useState<Record<string, SlashItem>>({})
  // A plain click previews in the current tab, replacing the transcript;
  // Cmd/Ctrl-click parks the file as its own tab instead.
  const [inlinePreview, setInlinePreview] = React.useState<SlashItem | null>(
    null,
  )
  const openChipPreview = (item: SlashItem, newTab: boolean) => {
    if (!newTab) {
      setInlinePreview(item)
      return
    }
    const tabId = `file:${item.id}`
    setFileTabs((current) => ({ ...current, [tabId]: item }))
    setTabs((current) =>
      current.some((tab) => tab.id === tabId)
        ? current
        : [
            ...current,
            {
              id: tabId,
              kind: "file" as const,
              parentId: activeTabId,
              title: chipFileMock(item).name,
              closeable: true,
            },
          ],
    )
    setActiveTabId(tabId)
    closeExtraDetails()
  }
  const openHistoryTab = () => {
    const parentId = activeTabId === historyTabId ? undefined : activeTabId
    setTabs((current) => {
      if (current.some((tab) => tab.id === historyTabId)) {
        return current.map((tab) =>
          tab.id === historyTabId && parentId
            ? { ...tab, parentId }
            : tab,
        )
      }
      return [
        ...current,
        {
          id: historyTabId,
          kind: "history" as const,
          title: "History",
          closeable: true,
          parentId,
        },
      ]
    })
    setActiveTabId(historyTabId)
    setHistoryQuery("")
    closeExtraDetails()
    setModelCardOpen(false)
    setOverlay(null)
  }
  const activeFileItem = fileTabs[activeTabId] ?? inlinePreview ?? undefined
  const isHistoryTab = activeTabId === historyTabId
  const [menuTargetId, setMenuTargetId] = React.useState<number | null>(null)
  const attachmentCounters = React.useRef<Record<DemoAttachmentKind, number>>({ photo: 0, file: 0, folder: 0, skill: 0, plugin: 0 })
  const inputRef = React.useRef<ChatComposerEditorHandle>(null)
  const logRef = React.useRef<HTMLDivElement>(null)
  const [frameElement, setFrameElement] = React.useState<HTMLDivElement | null>(
    null,
  )
  const nextId = React.useRef(1)
  const replyTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const streamCleanup = React.useRef<(() => void) | null>(null)
  React.useEffect(
    () => () => {
      if (replyTimer.current) clearTimeout(replyTimer.current)
      streamCleanup.current?.()
    },
    [],
  )

  /**
   * After a short "thinking" beat (typing dots), the reply streams in word
   * by word through MessageMarkdown's streaming mode; the rim stays lit
   * until the stream completes.
   */
  const startReply = (tabId: string, thinkDelay: number) => {
    replyTimer.current = setTimeout(() => {
      const id = nextId.current++
      const words = "On it — I'll take a look and report back.".split(" ")
      updateMessages(tabId, (current) => [
        ...current,
        { id, role: "assistant", text: words[0]!, streaming: true },
      ])
      let revealed = 1
      const interval = setInterval(() => {
        revealed += 1
        const done = revealed >= words.length
        updateMessages(tabId, (current) =>
          current.map((message) =>
            message.id === id
              ? {
                  ...message,
                  text: words.slice(0, revealed).join(" "),
                  streaming: !done,
                }
              : message,
          ),
        )
        if (done) {
          clearInterval(interval)
          streamCleanup.current = null
          setGeneratingTabId(null)
          const nextQueued = queuedRef.current[tabId] ?? []
          const next = nextQueued[0]
          if (next) {
            setQueuedByTab((current) => ({
              ...current,
              [tabId]: (current[tabId] ?? []).slice(1),
            }))
            updateMessages(tabId, (current) => [
              ...current,
              { id: nextId.current++, role: "user", text: next.text },
            ])
            setGeneratingTabId(tabId)
            startReply(tabId, thinkDelay)
          }
        }
      }, 70)
      streamCleanup.current = () => {
        clearInterval(interval)
        streamCleanup.current = null
        updateMessages(tabId, (current) =>
          current.map((message) =>
            message.id === id ? { ...message, streaming: false } : message,
          ),
        )
      }
    }, thinkDelay)
  }

  // An overflowing transcript keeps its newest message in view: switching
  // tabs jumps to the end, and appended or streaming messages follow —
  // reacting to or editing an older message must not yank the scroll.
  const lastMessage = messages[messages.length - 1]
  React.useEffect(() => {
    const log = logRef.current
    if (log) log.scrollTop = log.scrollHeight
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTabId, messages.length, lastMessage?.text])

  // The subagent whose conversation is on screen, when a sub: tab is active.
  const activeSubagent = activeTabId.startsWith("sub:")
    ? demoSubagents[activeTabId.slice("sub:".length)]
    : undefined

  /** Opens (or re-fronts) a subagent's conversation as its own tab. */
  const openSubagent = (id: string) => {
    const tabId = subagentTabId(id)
    // The tab remembers where it was opened from, which is all ChatTabs
    // needs to offer the way back.
    const parentId =
      activeTabId.startsWith("sub:") || fileTabs[activeTabId]
        ? auditTabId
        : activeTabId
    setTabs((current) =>
      current.some((tab) => tab.id === tabId)
        ? current
        : [
            ...current,
            {
              id: tabId,
              kind: "subagent" as const,
              parentId,
              title: demoSubagents[id]!.name,
              closeable: true,
            },
          ],
    )
    setActiveTabId(tabId)
    setReplyTarget(null)
    setMenuTargetId(null)
    setOverlay(null)
    setModelCardOpen(false)
    setInlinePreview(null)
    // Pending annotations survive navigation — only the views close.
    closeExtraDetails()
    setSelectedQuote(null)
  }

  const addAttachment = (kind: DemoAttachmentKind) => {
    const samples = attachmentSamples[kind]
    const sample =
      samples[attachmentCounters.current[kind]++ % samples.length]!
    setAttachments((current) => [
      ...current,
      { id: nextId.current++, kind, ...sample },
    ])
    inputRef.current?.focus()
  }
  const removeAttachment = (id: number) =>
    setAttachments((current) => current.filter((entry) => entry.id !== id))

  // Pressing voice swaps the waveform for a stop control and streams a
  // canned transcription into the input word by word. The words land in the
  // real input value — ghost-styled while listening, ordinary editable text
  // the moment it stops.
  React.useEffect(() => {
    if (!listening) return
    const words =
      "Draft a quick summary of the launch and send it to the team".split(" ")
    let index = 0
    const interval = setInterval(() => {
      const word = words[index]
      index += 1
      if (word === undefined) {
        clearInterval(interval)
        setListening(false)
        inputRef.current?.focus()
        return
      }
      // The transcription streams into the real editor at the caret, each
      // word separated the way the spoken stream would be typed.
      inputRef.current?.insertText(index === 1 ? word : ` ${word}`)
    }, 280)
    return () => clearInterval(interval)
  }, [listening])

  // While replying, the target's whole thread stays in focus — the message
  // itself, everything it transitively replies to, and every reply chained
  // onto it — and the rest of the transcript recedes, matching iMessage's
  // "just this thread" view.
  // Tapping a reply's quote chip focuses that thread without composing.
  const [focusedThreadId, setFocusedThreadId] = React.useState<number | null>(
    null,
  )
  const threadIds = React.useMemo(() => {
    const focusTarget =
      replyTarget ??
      (focusedThreadId !== null
        ? messages.find((entry) => entry.id === focusedThreadId)
        : undefined)
    if (!focusTarget) return null
    const ids = new Set<number>()
    let ancestor: DemoMessage | undefined = focusTarget
    while (ancestor && !ids.has(ancestor.id)) {
      ids.add(ancestor.id)
      const parentId: number | undefined = ancestor.replyToId
      ancestor = messages.find((entry) => entry.id === parentId)
    }
    let grew = true
    while (grew) {
      grew = false
      for (const entry of messages) {
        if (
          entry.replyToId !== undefined &&
          ids.has(entry.replyToId) &&
          !ids.has(entry.id)
        ) {
          ids.add(entry.id)
          grew = true
        }
      }
    }
    return ids
  }, [messages, replyTarget, focusedThreadId])

  // Escape leaves the reply view — or a focused thread — from anywhere.
  React.useEffect(() => {
    if (!replyTarget && focusedThreadId === null) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      setReplyTarget(null)
      setFocusedThreadId(null)
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [replyTarget, focusedThreadId])

  return (
    <div
      ref={setFrameElement}
      data-slot="pill-composer-demo-frame"
      // A fixed frame height pins the composer's bottom edge: a growing
      // input or attachment row eats the transcript's space upward instead
      // of pushing the pill down. The moving transcript must also be excluded
      // from outer-page scroll anchoring when this frame appears in docs.
      className={cn("relative flex h-[min(38rem,calc(100vh-4rem))] [overflow-anchor:none] min-w-0 w-[min(28rem,calc(100vw-2rem))] flex-col justify-end gap-3 rounded-[2rem] bg-background p-4", frameClassName)}
    >
      {/* The floating window's tab strip: each tab is its own conversation;
          the busy dot follows wherever a reply streams. */}
      <ChatTabs
        className="px-1"
        tabs={tabs.map((tab) => {
          // A subagent tab carries its watercolor avatar as the glyph; a
          // running subagent's avatar animates (busy), which already says
          // "working" — so the tab's own busy dot stays off for them.
          const sub = tab.id.startsWith("sub:")
            ? demoSubagents[tab.id.slice("sub:".length)]
            : undefined
          const fileItem = fileTabs[tab.id]
          return {
            ...tab,
            icon: fileItem ? (
              // The file-type glyph names the tab's content at a glance.
              fileItem.kind === "plugin" ? (
                <Braces aria-hidden="true" />
              ) : (
                <FileText aria-hidden="true" />
              )
            ) : tab.kind === "history" ? (
              <History aria-hidden="true" className="size-4" />
            ) : sub ? (
              // The tab's own parentId gives it the back gesture: ChatTabs
              // swaps this avatar for a back chevron while the pointer is on
              // the tab the reader is already inside.
              <RandomAvatar
                seed={sub.id}
                busy={sub.status === "running"}
                className="size-4"
              />
            ) : (
              // Every conversation is an agent: each chat tab carries its
              // own watercolor avatar, seeded by the conversation id.
              <RandomAvatar seed={tab.id} className="size-4" />
            ),
            loading: sub ? false : generatingTabId === tab.id,
          }
        })}
        value={activeTabId}
        onValueChange={(id) => {
          // Any tab click leaves an in-place file preview first.
          if (inlinePreview) {
            setInlinePreview(null)
            if (id === activeTabId) return
          }
          // ChatTabs resolves the back gesture itself: re-selecting a tab
          // with a parent reports the parent's id, not its own.
          setActiveTabId(id)
          setReplyTarget(null)
          setMenuTargetId(null)
          setOverlay(null)
          setModelCardOpen(false)
          setQuotesOpen(false)
          setViewedQuotes(null)
          setFocusedThreadId(null)
          setEditingMessageId(null)
          closeExtraDetails()
        }}
        onClose={(id) => {
          if (id === generatingTabId) {
            if (replyTimer.current) clearTimeout(replyTimer.current)
            streamCleanup.current?.()
            setGeneratingTabId(null)
          }
          setTabs((current) => {
            const closed = current.find((tab) => tab.id === id)
            const next = current
              .filter((tab) => tab.id !== id)
              // Anything opened out of the closed tab would lose its back
              // gesture, so it inherits that tab's own parent.
              .map((tab) =>
                tab.parentId === id
                  ? { ...tab, parentId: closed?.parentId ?? auditTabId }
                  : tab,
              )
            if (id === activeTabId && next.length > 0) {
              // History, file, and subagent tabs point at the conversation
              // they were opened from; closing one should land there, not
              // always on the first pill in the strip.
              const parentId = closed?.parentId
              setActiveTabId(
                parentId && next.some((tab) => tab.id === parentId)
                  ? parentId
                  : next[0]!.id,
              )
            }
            return next
          })
          setMessagesByTab((current) => {
            const { [id]: _closed, ...rest } = current
            return rest
          })
          setFileTabs((current) => {
            const { [id]: _closed, ...rest } = current
            return rest
          })
          closeExtraDetails()
        }}
        onNew={() => {
          // nextId starts at 1, and "chat-1" already exists — offset new
          // tab ids so the first + click can never mint a duplicate key.
          const id = `chat-${1 + nextId.current++}`
          setTabs((current) => [
            ...current,
            { id, title: "New chat", closeable: true },
          ])
          setActiveTabId(id)
          setReplyTarget(null)
          setMenuTargetId(null)
          setOverlay(null)
          setModelCardOpen(false)
          closeExtraDetails()
          inputRef.current?.focus()
        }}
        wrapTab={(tab, node) => {
          if ((tab.kind ?? "conversation") !== "conversation") return node
          return (
            <ContextMenu>
              <ContextMenuTrigger asChild>{node}</ContextMenuTrigger>
              <ContextMenuContent
                aria-label={`${tab.title} actions`}
                collisionBoundary={frameElement ?? undefined}
                collisionPadding={8}
              >
                <ContextMenuItem
                  onSelect={() => {
                    setQueueOpen(false)
                    setActivitySheet(null)
                    setQuotesOpen(false)
                    setViewedQuotes(null)
                    setDetailsTabId(tab.id)
                  }}
                >
                  <Info aria-hidden="true" />
                  View Details
                </ContextMenuItem>
                <ContextMenuItem>
                  <Pencil aria-hidden="true" />
                  Rename
                </ContextMenuItem>
                <ContextMenuItem>
                  <Pin aria-hidden="true" />
                  Pin
                </ContextMenuItem>
                <ContextMenuItem>
                  <GitFork aria-hidden="true" />
                  Fork Chat
                </ContextMenuItem>
                <ContextMenuItem>
                  <Bell aria-hidden="true" />
                  Mark Unread
                </ContextMenuItem>
                <ContextMenuItem>
                  <Copy aria-hidden="true" />
                  Copy
                </ContextMenuItem>
                <ContextMenuItem>
                  <Share aria-hidden="true" />
                  Share
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem>
                  <Archive aria-hidden="true" />
                  Archive
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          )
        }}
      />
      {/* The tabpanel wrapper honors ChatTabs' aria-controls contract; the
          log region lives inside it. */}
      <div
        id={`chat-tab-panel-${activeTabId}`}
        aria-labelledby={`chat-tab-${activeTabId}`}
        role="tabpanel"
        // Positioned, so an extra-details sheet fills only the transcript —
        // the tab strip and the pill stay visible and usable around it.
        className="relative flex min-h-0 flex-1 flex-col"
      >
      {activeFileItem ? (
        // A file replaces the transcript only — the tab strip stays, and in
        // the current tab the composer stays too, so a selected passage can
        // be added to the chat and discussed in place.
        <DocumentSurface
          item={activeFileItem}
          // Both actions leave the document open for further selections;
          // Comment additionally hands focus to the composer (jumping back
          // to the conversation from a file tab, which has no composer).
          onAttach={(text) =>
            setQuotes((current) => [
              ...current,
              {
                id: `quote-${nextId.current++}`,
                text,
                sourceLabel: chipFileMock(activeFileItem).name,
                sourceId: activeFileItem.id,
              },
            ])
          }
          // A comment attaches too — nothing sends until the user sends.
          onComment={(text, comment) =>
            setQuotes((current) => [
              ...current,
              {
                id: `quote-${nextId.current++}`,
                text,
                comments: [comment],
                sourceLabel: chipFileMock(activeFileItem).name,
                sourceId: activeFileItem.id,
              },
            ])
          }
        />
      ) : isHistoryTab ? (
        <ConversationHistory
          className="min-h-0 flex-1 px-1"
          conversations={tabs
            .filter((tab) => (tab.kind ?? "conversation") === "conversation")
            .map((tab): ConversationHistoryEntry => {
              const info = demoAgentInfo[tab.id]
              const last = (messagesByTab[tab.id] ?? []).at(-1)
              return {
                id: tab.id,
                title: info?.title ?? tab.title,
                preview: last?.text ?? "New conversation",
                updated: info?.updated ?? "Just now",
                project: info?.path,
                pinned: tab.id === agentTabId,
              }
            })
            .filter((entry) => {
              const haystack =
                `${entry.title} ${entry.preview ?? ""} ${entry.project ?? ""}`
              return haystack
                .toLocaleLowerCase()
                .includes(historyQuery.trim().toLocaleLowerCase())
            })}
          value={
            tabs.find((tab) => tab.id === historyTabId)?.parentId ?? null
          }
          onValueChange={(id) => {
            setActiveTabId(id)
            setHistoryQuery("")
            setInlinePreview(null)
            closeExtraDetails()
          }}
          query={historyQuery}
          onQueryChange={setHistoryQuery}
        />
      ) : (
      <DemoMessageActionScope
        ref={logRef}
        aria-label="Conversation"
        role="log"
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* Bottom-anchors a short transcript without justify-end, which
            would trap overflowing messages above an unscrollable top. */}
        <div aria-hidden="true" className="mt-auto shrink-0" />
        {activeSubagent ? (
          // A plain provenance caption — the way back lives on the tab:
          // hovering the active subagent tab reveals the back glyph.
          <p className="m-0 self-center px-2.5 py-1 text-center font-sans nessa-text-1 text-muted-foreground">
            Subagent · {activeSubagent.task}
          </p>
        ) : null}
        {messages.map((entry) => (
          <React.Fragment key={entry.id}>
          {entry.thought ? (
            entry.thoughtDetail ? (
              <AgentActivityCue
                className="self-start"
                discloses
                aria-expanded={activitySheet?.title === entry.thought}
                aria-controls={
                  activitySheet?.title === entry.thought
                    ? extraSheetId
                    : undefined
                }
                onClick={() => {
                  setQuotesOpen(false)
                  setViewedQuotes(null)
                  setQueueOpen(false)
                  setDetailsTabId(null)
                  setActivitySheet({
                    title: entry.thought!,
                    thought: {
                      summary: entry.thought!,
                      detail: entry.thoughtDetail,
                    },
                  })
                }}
              >
                {entry.thought}
              </AgentActivityCue>
            ) : (
              <AgentActivityCue className="self-start">
                {entry.thought}
              </AgentActivityCue>
            )
          ) : null}
          <DemoBubble
            message={entry}
            onOpenAttachments={openAttachmentsOverlay}
            dimmed={
              threadIds !== null
                ? !threadIds.has(entry.id)
                : menuTargetId !== null && menuTargetId !== entry.id
                  ? "soft"
                  : false
            }
            threadFocused={threadIds !== null && threadIds.has(entry.id)}
            onReplyCommit={() => {
              setReplyTarget(entry)
              inputRef.current?.focus()
            }}
            onMenuOpenChange={(open) =>
              setMenuTargetId(open ? entry.id : null)
            }
            menuBoundary={frameElement}
            onChipOpen={openChipFromLabel}
            onQuotePress={
              entry.replyToId !== undefined
                ? () =>
                    setFocusedThreadId((current) =>
                      current === entry.replyToId ? null : entry.replyToId!,
                    )
                : undefined
            }
            onQuoteSourceOpen={(sourceId) => {
              const item = slashItemForId(sourceId)
              if (item) openChipPreview(item, false)
            }}
            onQuotesOpen={(next) => {
              setActivitySheet(null)
              setQueueOpen(false)
              setDetailsTabId(null)
              setViewedTitle("Annotations")
              setViewedQuotes(next)
            }}
            onPastedOpen={(chipId) => {
              const full =
                entry.pasted?.[chipId] ?? pastedTexts.current[chipId]
              if (full) openFullText(full)
            }}
            onLongOpen={(text) => openFullText(text, "Message")}
            editing={editingMessageId === entry.id}
            onEditStart={
              entry.role === "user"
                ? () => setEditingMessageId(entry.id)
                : undefined
            }
            onEditSave={(content) => {
              updateMessages(activeTabId, (current) =>
                current.map((message) =>
                  message.id === entry.id
                    ? { ...message, text: content.text, parts: content.parts }
                    : message,
                ),
              )
              setEditingMessageId(null)
            }}
            onEditCancel={() => setEditingMessageId(null)}
            onFork={() => {
              const id = `fork-${nextId.current++}`
              const title = `${tabs.find((tab) => tab.id === activeTabId)?.title ?? "Chat"} fork`
              const history = messages.slice(0, messages.findIndex((message) => message.id === entry.id) + 1)
              setMessagesByTab((current) => ({ ...current, [id]: history.map((message) => ({ ...message, streaming: false })) }))
              setTabs((current) => [...current, { id, title, closeable: true }])
              setActiveTabId(id)
              setReplyTarget(null)
              setEditingMessageId(null)
              closeExtraDetails()
              inputRef.current?.focus()
            }}
            onFeedback={(rating) => {
              updateMessages(activeTabId, (current) => current.map((message) => message.id === entry.id
                ? { ...message, feedback: message.feedback === rating ? undefined : rating }
                : message))
            }}
            onReact={(emoji) => {
              updateMessages(activeTabId, (current) =>
                current.map((message) =>
                  message.id === entry.id
                    ? {
                        ...message,
                        reaction: message.reaction === emoji ? undefined : emoji,
                      }
                    : message,
                ),
              )
              setReplyTarget(null)
            }}

          />
          <DemoActivity
            message={entry}
            agentSeed={activeTabId}
            activityOpen={
              activitySheet?.title === entry.activity?.summary
            }
            activitySheetId={
              activitySheet?.title === entry.activity?.summary
                ? extraSheetId
                : undefined
            }
            detailsOpen={detailsTabId === activeTabId}
            detailsSheetId={
              detailsTabId === activeTabId ? detailsSheetId : undefined
            }
            onOpenCard={() => {
              setQueueOpen(false)
              setActivitySheet(null)
              setDetailsTabId(activeTabId)
            }}
            onOpenActivity={(sheet) => {
              setQuotesOpen(false)
              setViewedQuotes(null)
              setQueueOpen(false)
              setDetailsTabId(null)
              setActivitySheet(sheet)
            }}
          />
          {entry.spawned ? (
            <div className="me-8 mt-1.5 flex max-w-[85%] flex-col gap-1.5 self-start">
              {entry.spawned.map((id) => (
                <SubagentChip
                  key={id}
                  sub={demoSubagents[id]!}
                  onOpen={() => openSubagent(id)}
                />
              ))}
            </div>
          ) : null}
          </React.Fragment>
        ))}
        {generating && !messages.some((message) => message.streaming) ? (
          activeTabId === agentTabId ? (
            <AgentActivity status="running" className="me-8 self-start">
              <AgentActivityTrigger
                icon={<RandomAvatar seed={activeTabId} busy className="size-4" />}
                aria-expanded={activitySheet?.title === "Exploring…"}
                aria-controls={
                  activitySheet?.title === "Exploring…"
                    ? extraSheetId
                    : undefined
                }
                onClick={() => {
                  setQuotesOpen(false)
                  setViewedQuotes(null)
                  setQueueOpen(false)
                  setDetailsTabId(null)
                  setActivitySheet({
                    title: "Exploring…",
                    tools: [
                      {
                        name: "Searching the playground surface",
                        status: "running",
                      },
                    ],
                  })
                }}
              >
                Exploring…
              </AgentActivityTrigger>
            </AgentActivity>
          ) : (
            <ChatTypingIndicator label="Assistant is typing" />
          )
        ) : null}
      </DemoMessageActionScope>
      )}
      {overlay ? (
        <ChatAttachmentViewer
          summary={overlay.summary}
          onClose={() => setOverlay(null)}
        >
          {overlay.body}
        </ChatAttachmentViewer>
      ) : null}
      {quotesOpen || viewedQuotes ? (
        // Annotations use the expandable sheet as the extra-details
        // surface: it fills this tabpanel (tabs and composer stay) and
        // Minimize restores a drawer over the transcript. Not modal, so
        // Tab can still reach the strip and the pill.
        <Sheet
          id={extraSheetId}
          label={viewedQuotes ? viewedTitle : "Annotations"}
          modal={false}
          defaultExpanded
          onReturnFocus={() => inputRef.current?.focus()}
          onClose={() => {
            setQuotesOpen(false)
            setViewedQuotes(null)
            setSelectedQuote(null)
          }}
        >
          <SheetHandle />
          <SheetHeader>
            <SheetExpand />
            <SheetTitle>{viewedQuotes ? viewedTitle : "Annotations"}</SheetTitle>
            <SheetAction>Done</SheetAction>
          </SheetHeader>
          <SheetBody>
            <ChatAnnotationList>
              {(viewedQuotes ?? quotes).map((entry, at) => (
                <ChatAnnotationThread
                  key={entry.id}
                  annotation={entry}
                  selected={!viewedQuotes && selectedQuote === at}
                  onSelect={
                    viewedQuotes
                      ? undefined
                      : () =>
                          setSelectedQuote((current) =>
                            current === at ? null : at,
                          )
                  }
                  onRemove={
                    viewedQuotes
                      ? undefined
                      : () => {
                          const next = quotes.filter(
                            (_, index2) => index2 !== at,
                          )
                          setQuotes(next)
                          setSelectedQuote(null)
                          if (next.length === 0) setQuotesOpen(false)
                        }
                  }
                  onOpenSource={
                    entry.sourceId && slashItemForId(entry.sourceId)
                      ? () => {
                          setQuotesOpen(false)
                          setViewedQuotes(null)
                          setSelectedQuote(null)
                          openChipPreview(
                            slashItemForId(entry.sourceId!)!,
                            false,
                          )
                        }
                      : undefined
                  }
                  onEditComment={
                    viewedQuotes
                      ? undefined
                      : (index: number, text: string) =>
                          setQuotes((current) =>
                            current.map((quote, index2) =>
                              index2 === at
                                ? {
                                    ...quote,
                                    comments: quote.comments?.map(
                                      (comment, index3) =>
                                        index3 === index ? text : comment,
                                    ),
                                  }
                                : quote,
                            ),
                          )
                  }
                >
                  <MessageMarkdown className="leading-5">
                    {entry.text}
                  </MessageMarkdown>
                </ChatAnnotationThread>
              ))}
            </ChatAnnotationList>
          </SheetBody>
        </Sheet>
      ) : null}
      </div>
      {modelCardOpen ? (
        <ModelCard
          value={model}
          onSelect={(next) => {
            setModel(next)
            setModelCardOpen(false)
            inputRef.current?.focus()
          }}
          onClose={() => setModelCardOpen(false)}
        />
      ) : null}
      {quotesOpen || viewedQuotes || overlay || isHistoryTab || activitySheet
        ? null
        : (
        // Everything waiting to travel with the next message rides one row:
        // one chip stands for the set and the rest collapse into a count
        // that opens the full list over the transcript.
        <ChatTray
          className="self-start"
          label="Attached to this message"
          items={quotes.map((quote) => ({
            id: quote.id,
            kind: "quote" as const,
            label: quote.comments?.[0] ?? quote.text,
            detail: quote.comments?.length
              ? `${quote.comments[0]} — “${quote.text}”`
              : quote.text,
          }))}
          onOpenItem={() => {
            setActivitySheet(null)
            setQueueOpen(false)
            setDetailsTabId(null)
            setQuotesOpen(true)
          }}
          onOpenAll={() => {
            setActivitySheet(null)
            setQueueOpen(false)
            setDetailsTabId(null)
            setQuotesOpen(true)
          }}
          onClear={() => setQuotes([])}
        />
      )}
      {queued.length > 0 && !fileTabs[activeTabId] && !isHistoryTab ? (
        <ComposerQueueBadge
          className="self-start"
          count={queued.length}
          aria-label={`Queued ${queued.length}`}
          aria-haspopup="dialog"
          aria-expanded={queueOpen}
          aria-controls={queueOpen ? queueSheetId : undefined}
          onClick={() => {
            setActivitySheet(null)
            setDetailsTabId(null)
            setQuotesOpen(false)
            setViewedQuotes(null)
            setQueueOpen(true)
          }}
        />
      ) : null}
      {!fileTabs[activeTabId] && !isHistoryTab ? notification : null}
      {fileTabs[activeTabId] || isHistoryTab ? null : (
      <PillComposer
        expandable
        generating={generating}
        onSubmit={(event) => {
          event.preventDefault()
          const content = inputRef.current?.getContent()
          const text = (content?.text ?? "").trim()
          // Chips travel with the message: the bubble re-renders them with
          // their icons instead of flattening to plain text — and a chip
          // alone is a sendable message.
          const hasChips = Boolean(
            content?.parts.some((part) => part.type === "chip"),
          )
          // Pasted-text payloads ride the message itself, so the chips keep
          // working even if the composer-side store resets.
          const pastedForMessage = Object.fromEntries(
            (content?.parts ?? [])
              .filter(
                (part): part is Extract<ChatComposerContentPart, { type: "chip" }> =>
                  part.type === "chip" && part.chip.kind === "pasted-text",
              )
              .map((part) => [part.chip.id, pastedTexts.current[part.chip.id]])
              .filter(([, full]) => full !== undefined),
          ) as Record<string, string>
          // With the annotation list open and one selected, the send is a
          // follow-up comment attaching to that annotation, not a message.
          if (quotesOpen && selectedQuote !== null) {
            if (!text) return
            setQuotes((current) =>
              current.map((quote, index) =>
                index === selectedQuote
                  ? { ...quote, comments: [...(quote.comments ?? []), text] }
                  : quote,
              ),
            )
            inputRef.current?.clear()
            return
          }
          if (
            (!text && attachments.length === 0 && quotes.length === 0 && !hasChips) ||
            // A dedicated file tab has no conversation to send into.
            fileTabs[activeTabId] !== undefined
          )
            return
          if (generatingTabId !== null) {
            // The agent is still working: park the follow-up instead of
            // dropping it. The queued pill is the way back to the list.
            setQueuedByTab((current) => ({
              ...current,
              [activeTabId]: [
                ...(current[activeTabId] ?? []),
                { id: `q-${nextId.current++}`, text: text || "Attachment" },
              ],
            }))
            inputRef.current?.clear()
            setAttachments([])
            setReplyTarget(null)
            setQuotes([])
            setQuotesOpen(false)
            return
          }
          updateMessages(activeTabId, (current) => [
            ...current,
            {
              id: nextId.current++,
              role: "user",
              text,
              parts: hasChips ? content?.parts : undefined,
              pasted:
                Object.keys(pastedForMessage).length > 0
                  ? pastedForMessage
                  : undefined,
              quotes: quotes.length > 0 ? quotes : undefined,
              replyTo: replyTarget
                ? replyTarget.text || "Attachment"
                : undefined,
              replyToId: replyTarget?.id,
              attachments: attachments.length > 0 ? attachments : undefined,
            },
          ])
          inputRef.current?.clear()
          setAttachments([])
          setReplyTarget(null)
          setQuotes([])
          setQuotesOpen(false)
          setGeneratingTabId(activeTabId)
          startReply(activeTabId, replyDelay)
        }}
      >
        <ChatComposerAttachments>
          {attachments.map((attachment) => (
            <span
              key={attachment.id}
              data-slot="pill-composer-demo-attachment"
              className="relative m-1 inline-flex"
            >
              <ChatAttachmentTile
                label={attachment.label}
                imageSrc={attachment.src}
                icon={
                  attachment.kind === "photo" ? undefined : (
                    <AttachmentKindIcon kind={attachment.kind} />
                  )
                }
                onOpen={() => openAttachmentsOverlay([attachment])}
              />
              <button
                type="button"
                data-slot="chat-composer-attachment-remove"
                aria-label={`Remove ${attachment.label}`}
                title={`Remove ${attachment.label}`}
                onClick={() => removeAttachment(attachment.id)}
                className="absolute -right-1.5 -top-1.5 inline-flex size-5 items-center justify-center rounded-full bg-background text-foreground shadow-sm outline-none focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:size-3"
              >
                <X aria-hidden="true" />
              </button>
            </span>
          ))}
        </ChatComposerAttachments>
        <PillComposerRow>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <ChatComposerAction aria-label="Add attachment" title="Add attachment">
                <Plus aria-hidden="true" />
              </ChatComposerAction>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start">
              <DropdownMenuItem onSelect={() => addAttachment("photo")}>
                <ImageIcon aria-hidden="true" />
                Photo
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => addAttachment("file")}>
                <Paperclip aria-hidden="true" />
                File
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => addAttachment("folder")}>
                <Folder aria-hidden="true" />
                Folder
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {/* The rich editor in place of the plain textarea: skills and
              plugins land as inline chips on the text baseline, exactly as
              in the ChatComposerEditor catalog story; only files, photos,
              and folders use the tile row above. */}
          <ChatComposerMarkdownEditor
            ref={inputRef}
            onChipPress={(chip) => {
              if (chip.kind === "pasted-text") {
                const full = pastedTexts.current[chip.id]
                if (full) openFullText(full)
                return
              }
              openChipFromLabel(chip.label, false)
            }}
            pasteAttachmentMinLength={PASTE_CHIP_MIN_CHARS}
            onPasteAttachment={(pasted) => {
              const id = `pasted-${nextId.current++}`
              pastedTexts.current[id] = pasted
              inputRef.current?.insertChip({
                id,
                kind: "pasted-text",
                label: `Pasted text (${pasted.length} chars)`,
                textValue: "",
                className: "font-medium text-(--nessa-chat-accent-ink)",
              })
            }}
            placeholder={
              quotesOpen && selectedQuote !== null
                ? "Reply to the annotation…"
                : replyTarget
                  ? "Reply"
                  : activeSubagent
                    ? `Message ${activeSubagent.name}…`
                    : "Ask me anything"
            }
            className={cn("self-center", listening && "text-muted-foreground")}
          />
          {generating ? (
            <StopAction
              onStop={() => {
                if (replyTimer.current) clearTimeout(replyTimer.current)
                streamCleanup.current?.()
                setGeneratingTabId(null)
              }}
            />
          ) : listening && !holdToRecord ? (
            <StopAction label="Stop listening" onStop={() => setListening(false)} />
          ) : (
            <DropdownMenu
              open={micMenuOpen}
              onOpenChange={(open) => {
                // Plain clicks must start listening, not open the menu, so
                // radix's open requests are ignored; only the right-click
                // handler opens it.
                if (!open) setMicMenuOpen(false)
              }}
            >
              <DropdownMenuTrigger asChild>
                <ChatComposerAction
                  aria-label="Start voice input"
                  title={
                    holdToRecord
                      ? "Hold to record (right-click for options)"
                      : "Start voice input (right-click for options)"
                  }
                  aria-pressed={holdToRecord ? listening : undefined}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    setMicMenuOpen(true)
                  }}
                  onPointerDown={() => {
                    if (!holdToRecord || listening) return
                    holdingToRecord.current = true
                    setListening(true)
                    // The pill reflows as words stream in, so the release can
                    // land anywhere — listen on the window, not the button.
                    const stop = () => {
                      window.removeEventListener("pointerup", stop)
                      window.removeEventListener("pointercancel", stop)
                      if (!holdingToRecord.current) return
                      holdingToRecord.current = false
                      setListening(false)
                    }
                    window.addEventListener("pointerup", stop)
                    window.addEventListener("pointercancel", stop)
                  }}
                  onClick={() => {
                    if (holdToRecord) return
                    setListening(true)
                  }}
                  className={cn(
                    holdToRecord &&
                      listening &&
                      "bg-destructive/10 text-destructive hover:bg-destructive/10 hover:text-destructive",
                  )}
                >
                  <WaveformIcon active={holdToRecord && listening} />
                </ChatComposerAction>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="top"
                align="end"
                aria-label="Voice input options"
                onCloseAutoFocus={(event) => event.preventDefault()}
              >
                <DropdownMenuLabel>Microphone</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={microphone}
                  onValueChange={setMicrophone}
                >
                  <DropdownMenuRadioItem value="default">
                    Default — MacBook Pro Microphone
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="shadow">
                    Shadow Microphone
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="built-in">
                    MacBook Pro Microphone (Built-in)
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem
                  checked={holdToRecord}
                  onCheckedChange={setHoldToRecord}
                >
                  Hold to record
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </PillComposerRow>
        <ChatComposerTrigger trigger="/" label="Commands, skills, and plugins">
          {({ query, clearTrigger }) => (
            <SectionedListbox
              sections={pillSlashSections(query)}
              getItemId={(item) => item.id}
              renderItem={renderSlashItem}
              onValueChange={(_, item) => {
                clearTrigger()
                if (item.id === modelCommand.id) {
                  setModelCardOpen(true)
                  return
                }
                if (item.id === historyCommand.id) {
                  openHistoryTab()
                  return
                }
                // Skills and plugins are inline chips on the text baseline,
                // like the main composer; only files, photos, and folders
                // use the tile row above the input.
                inputRef.current?.insertChip({
                  id: `chip-${nextId.current++}`,
                  kind: item.kind,
                  label: item.label,
                  icon: item.icon,
                  className: "font-medium text-(--nessa-chat-accent-ink)",
                })
              }}
              listLabel="Commands, skills, and plugins"
              emptyMessage="No matching commands"
            />
          )}
        </ChatComposerTrigger>
      </PillComposer>
      )}
      {activitySheet ? (
        // Thinking and tool calls for one cue open as a frame-level sheet
        // so Expand and a drag-up on the grab bar fill the chat window,
        // the same extra-details surface as the queue.
        <Sheet
          id={extraSheetId}
          label={activitySheet.title}
          onReturnFocus={() => inputRef.current?.focus()}
          onClose={() => setActivitySheet(null)}
        >
          <SheetHandle />
          <SheetHeader>
            <SheetExpand />
            <SheetTitle>{activitySheet.title}</SheetTitle>
            <SheetAction>Done</SheetAction>
          </SheetHeader>
          <SheetBody>
            {activitySheet.thought ? (
              <>
                {activitySheet.thought.summary !== activitySheet.title ? (
                  <AgentActivityCue>
                    {activitySheet.thought.summary}
                  </AgentActivityCue>
                ) : null}
                {activitySheet.thought.detail ? (
                  <p className="m-0 font-sans nessa-text-4 text-foreground">
                    {activitySheet.thought.detail}
                  </p>
                ) : null}
              </>
            ) : null}
            {activitySheet.tools && activitySheet.tools.length > 0 ? (
              <ActivityToolRows tools={activitySheet.tools} />
            ) : null}
          </SheetBody>
        </Sheet>
      ) : null}
      {detailsTabId ? (
        <Sheet
          id={detailsSheetId}
          label="Agent details"
          onClose={() => setDetailsTabId(null)}
          onReturnFocus={() => inputRef.current?.focus()}
        >
          <SheetHandle />
          <SheetHeader>
            <SheetExpand />
            <SheetClose className="col-start-3 justify-self-end" />
          </SheetHeader>
          <SheetBody>
            <AgentDetails
              title={
                demoAgentInfo[detailsTabId]?.title ??
                tabs.find((tab) => tab.id === detailsTabId)?.title ??
                "Conversation"
              }
            >
              <AgentDetailsActions>
                <AgentDetailsAction label="Edit">
                  <Pencil aria-hidden="true" />
                </AgentDetailsAction>
                <AgentDetailsAction label="Pin">
                  <Pin aria-hidden="true" />
                </AgentDetailsAction>
                <AgentDetailsAction label="Share">
                  <Share aria-hidden="true" />
                </AgentDetailsAction>
              </AgentDetailsActions>
              <AgentDetailsSection title="Info">
                <AgentDetailsProject
                  path={demoAgentInfo[detailsTabId]?.path ?? "nessalabs/nessa_ui"}
                  branch={demoAgentInfo[detailsTabId]?.branch ?? "main"}
                />
                <AgentDetailsField
                  label="Source"
                  value={demoAgentInfo[detailsTabId]?.source ?? "Playground"}
                />
                <AgentDetailsField
                  label="Runtime"
                  value={demoAgentInfo[detailsTabId]?.runtime ?? "Storybook"}
                />
                <AgentDetailsField
                  label="Model"
                  value={
                    groups
                      .find((group) => group.id === model.providerId)
                      ?.models.find((entry) => entry.id === model.modelId)
                      ?.label ?? demoAgentInfo[detailsTabId]?.model ?? "Fable 5"
                  }
                />
                <AgentDetailsField
                  label="Created"
                  value={demoAgentInfo[detailsTabId]?.created ?? "1m"}
                />
                <AgentDetailsField
                  label="Last Updated"
                  value={demoAgentInfo[detailsTabId]?.updated ?? "1m"}
                />
              </AgentDetailsSection>
            </AgentDetails>
          </SheetBody>
        </Sheet>
      ) : null}
      {queueOpen ? (
        <Sheet
          id={queueSheetId}
          label="Queued"
          onClose={() => setQueueOpen(false)}
          onReturnFocus={() => inputRef.current?.focus()}
        >
          <SheetHandle />
          <SheetHeader>
            <SheetExpand />
            <SheetTitle>Queued</SheetTitle>
            <SheetAction>Done</SheetAction>
          </SheetHeader>
          <SheetBody className="px-0">
            <ComposerQueue
              appearance="plain"
              itemIds={queued.map((item) => item.id)}
              onReorder={(nextIds) => {
                const itemsById = new Map(queued.map((item) => [item.id, item]))
                setQueuedByTab((current) => ({
                  ...current,
                  [activeTabId]: nextIds.flatMap((id) => itemsById.get(id) ?? []),
                }))
              }}
            >
              {queued.map((item) => (
                <ComposerQueueItem
                  key={item.id}
                  id={item.id}
                  itemLabel={item.text}
                  onPromote={() =>
                    setQueuedByTab((current) => {
                      const list = current[activeTabId] ?? []
                      const next = list.filter((candidate) => candidate.id !== item.id)
                      const moved = list.find((candidate) => candidate.id === item.id)
                      return {
                        ...current,
                        [activeTabId]: moved ? [moved, ...next] : next,
                      }
                    })
                  }
                  onRemove={() =>
                    setQueuedByTab((current) => ({
                      ...current,
                      [activeTabId]: (current[activeTabId] ?? []).filter(
                        (candidate) => candidate.id !== item.id,
                      ),
                    }))
                  }
                >
                  {item.text}
                </ComposerQueueItem>
              ))}
            </ComposerQueue>
          </SheetBody>
        </Sheet>
      ) : null}
    </div>
  )
}

/** A minimal pill with scaffolding controls for exercising the rim by hand. */
function GeneratingExample() {
  const [generating, setGenerating] = React.useState(false)
  const [variant, setVariant] = React.useState<PillComposerRimVariant>("orbit")
  const [message, setMessage] = React.useState("")
  return (
    <div className="flex min-w-0 w-[min(28rem,calc(100vw-2rem))] flex-col gap-4 rounded-[2rem] bg-background p-4">
      <PillComposer
        generating={generating}
        rimVariant={variant}
        onSubmit={(event) => event.preventDefault()}
      >
        <PillComposerRow>
          <ChatComposerAction aria-label="Add attachment" title="Add attachment">
            <Plus aria-hidden="true" />
          </ChatComposerAction>
          <ChatComposerInput
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Ask me anything"
            className="self-center"
          />
          <ChatComposerAction aria-label="Start voice input" title="Start voice input">
            <WaveformIcon />
          </ChatComposerAction>
        </PillComposerRow>
      </PillComposer>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setGenerating((current) => !current)}
          className="rounded-full border border-border bg-card px-3 py-1.5 font-sans nessa-text-4 text-card-foreground outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {generating ? "Stop generating" : "Start generating"}
        </button>
        <SegmentedControl
          aria-label="Rim animation"
          value={variant}
          onValueChange={(next) => setVariant(next as PillComposerRimVariant)}
        >
          <SegmentedControlOption value="orbit">Orbit</SegmentedControlOption>
          <SegmentedControlOption value="comet">Comet</SegmentedControlOption>
          <SegmentedControlOption value="pulse">Pulse</SegmentedControlOption>
          <SegmentedControlOption value="aurora">Aurora</SegmentedControlOption>
        </SegmentedControl>
      </div>
    </div>
  )
}

/**
 * The voice control in isolation: hold-to-record streams a transcription
 * only while held (pulsing waveform, red tint), right-click opens the
 * microphone options above the pill, and unchecking Hold to record
 * restores the click-to-toggle flow with the red stop.
 */
function VoiceExample() {
  const [message, setMessage] = React.useState("")
  const [listening, setListening] = React.useState(false)
  const [microphone, setMicrophone] = React.useState("default")
  const [holdToRecord, setHoldToRecord] = React.useState(true)
  const [micMenuOpen, setMicMenuOpen] = React.useState(false)
  const holdingToRecord = React.useRef(false)
  React.useEffect(() => {
    if (!listening) return
    const words =
      "Draft a quick summary of the launch and send it to the team".split(" ")
    let index = 0
    const interval = setInterval(() => {
      const word = words[index]
      index += 1
      if (word === undefined) {
        clearInterval(interval)
        setListening(false)
        return
      }
      setMessage((current) => (current ? `${current} ${word}` : word))
    }, 280)
    return () => clearInterval(interval)
  }, [listening])
  return (
    <div className="flex min-w-0 w-[min(28rem,calc(100vw-2rem))] flex-col gap-3 rounded-[2rem] bg-background p-4">
      <PillComposer onSubmit={(event) => event.preventDefault()}>
        <PillComposerRow>
          <ChatComposerAction aria-label="Add attachment" title="Add attachment">
            <Plus aria-hidden="true" />
          </ChatComposerAction>
          <ChatComposerInput
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Ask me anything"
            className={cn("self-center", listening && "text-muted-foreground")}
          />
          {listening && !holdToRecord ? (
            <StopAction label="Stop listening" onStop={() => setListening(false)} />
          ) : (
            <DropdownMenu
              open={micMenuOpen}
              onOpenChange={(open) => {
                if (!open) setMicMenuOpen(false)
              }}
            >
              <DropdownMenuTrigger asChild>
                <ChatComposerAction
                  aria-label="Start voice input"
                  title={
                    holdToRecord
                      ? "Hold to record (right-click for options)"
                      : "Start voice input (right-click for options)"
                  }
                  aria-pressed={holdToRecord ? listening : undefined}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    setMicMenuOpen(true)
                  }}
                  onPointerDown={() => {
                    if (!holdToRecord || listening) return
                    holdingToRecord.current = true
                    setListening(true)
                    const stop = () => {
                      window.removeEventListener("pointerup", stop)
                      window.removeEventListener("pointercancel", stop)
                      if (!holdingToRecord.current) return
                      holdingToRecord.current = false
                      setListening(false)
                    }
                    window.addEventListener("pointerup", stop)
                    window.addEventListener("pointercancel", stop)
                  }}
                  onClick={() => {
                    if (holdToRecord) return
                    setListening(true)
                  }}
                  className={cn(
                    holdToRecord &&
                      listening &&
                      "bg-destructive/10 text-destructive hover:bg-destructive/10 hover:text-destructive",
                  )}
                >
                  <WaveformIcon active={holdToRecord && listening} />
                </ChatComposerAction>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="top"
                align="end"
                aria-label="Voice input options"
                onCloseAutoFocus={(event) => event.preventDefault()}
              >
                <DropdownMenuLabel>Microphone</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={microphone}
                  onValueChange={setMicrophone}
                >
                  <DropdownMenuRadioItem value="default">
                    Default — MacBook Pro Microphone
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="shadow">
                    Shadow Microphone
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="built-in">
                    MacBook Pro Microphone (Built-in)
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem
                  checked={holdToRecord}
                  onCheckedChange={setHoldToRecord}
                >
                  Hold to record
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </PillComposerRow>
      </PillComposer>
    </div>
  )
}

/**
 * The /model command in isolation: typing / raises the shared slash menu,
 * choosing /model opens the searchable in-chat model card, and picking a
 * model closes it.
 */
function ModelCommandExample() {
  const [message, setMessage] = React.useState("")
  const [model, setModel] = React.useState<ModelPickerValue>(defaultModel)
  const [modelCardOpen, setModelCardOpen] = React.useState(false)
  const inputRef = React.useRef<HTMLTextAreaElement>(null)
  return (
    <div className="relative flex h-[24rem] min-w-0 w-[min(28rem,calc(100vw-2rem))] flex-col justify-end gap-3 rounded-[2rem] bg-background p-4">
      {modelCardOpen ? (
        <ModelCard
          value={model}
          onSelect={(next) => {
            setModel(next)
            setModelCardOpen(false)
            inputRef.current?.focus()
          }}
          onClose={() => setModelCardOpen(false)}
        />
      ) : null}
      <PillComposer onSubmit={(event) => event.preventDefault()}>
        <PillComposerRow>
          <ChatComposerAction aria-label="Add attachment" title="Add attachment">
            <Plus aria-hidden="true" />
          </ChatComposerAction>
          <ChatComposerInput
            ref={inputRef}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Type /model"
            className="self-center"
          />
          <ChatComposerAction aria-label="Start voice input" title="Start voice input">
            <WaveformIcon />
          </ChatComposerAction>
        </PillComposerRow>
        <ChatComposerTrigger trigger="/" label="Commands, skills, and plugins">
          {({ query, clearTrigger }) => (
            <SectionedListbox
              sections={pillSlashSections(query)}
              getItemId={(item) => item.id}
              renderItem={renderSlashItem}
              onValueChange={(_, item) => {
                clearTrigger()
                if (item.id === modelCommand.id) setModelCardOpen(true)
                if (item.id === historyCommand.id) return
              }}
              listLabel="Commands, skills, and plugins"
              emptyMessage="No matching commands"
            />
          )}
        </ChatComposerTrigger>
      </PillComposer>
    </div>
  )
}

/**
 * Preloads one of each attachment kind as the uniform square tiles the
 * Playground uses: a photo thumbnail plus icon tiles for the file, folder,
 * and skill, each with a corner delete and an Open action.
 */
function AttachmentsExample() {
  const [attachments, setAttachments] = React.useState<DemoAttachment[]>([
    { id: 1, kind: "photo", label: "Sunset", src: attachmentSamples.photo[0]!.src },
    { id: 2, kind: "file", label: "release-notes.md" },
    { id: 3, kind: "folder", label: "design-assets" },
    { id: 4, kind: "skill", label: "deploy" },
  ])
  const [message, setMessage] = React.useState("")
  const removeAttachment = (id: number) =>
    setAttachments((current) => current.filter((entry) => entry.id !== id))
  return (
    <div className="flex min-w-0 w-[min(28rem,calc(100vw-2rem))] flex-col gap-3 rounded-[2rem] bg-background p-4">
      <PillComposer onSubmit={(event) => event.preventDefault()}>
        <ChatComposerAttachments>
          {attachments.map((attachment) => (
            <span
              key={attachment.id}
              data-slot="pill-composer-demo-attachment"
              className="relative m-1 inline-flex"
            >
              <ChatAttachmentTile
                label={attachment.label}
                imageSrc={attachment.src}
                icon={
                  attachment.kind === "photo" ? undefined : (
                    <AttachmentKindIcon kind={attachment.kind} />
                  )
                }
                onOpen={() => undefined}
              />
              <button
                type="button"
                data-slot="chat-composer-attachment-remove"
                aria-label={`Remove ${attachment.label}`}
                title={`Remove ${attachment.label}`}
                onClick={() => removeAttachment(attachment.id)}
                className="absolute -right-1.5 -top-1.5 inline-flex size-5 items-center justify-center rounded-full bg-background text-foreground shadow-sm outline-none focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:size-3"
              >
                <X aria-hidden="true" />
              </button>
            </span>
          ))}
        </ChatComposerAttachments>
        <PillComposerRow>
          <ChatComposerAction aria-label="Add attachment" title="Add attachment">
            <Plus aria-hidden="true" />
          </ChatComposerAction>
          <ChatComposerInput
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Ask me anything"
            className="self-center"
          />
          <ChatComposerAction aria-label="Start voice input" title="Start voice input">
            <WaveformIcon />
          </ChatComposerAction>
        </PillComposerRow>
      </PillComposer>
    </div>
  )
}

/** Reads the rim overlay element for play assertions. */
function rimElement(canvasElement: HTMLElement) {
  return canvasElement.querySelector<HTMLElement>(
    '[data-slot="pill-composer-rim"]',
  )!
}

function prefersReducedMotion(canvasElement: HTMLElement) {
  return Boolean(
    canvasElement.ownerDocument.defaultView?.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches,
  )
}

/** Waits for every entrance/rim animation under the frame to finish. */
async function waitForSettledAnimations(
  canvasElement: HTMLElement,
  { finiteOnly = false }: { finiteOnly?: boolean } = {},
) {
  await waitFor(() => {
    finishStoryMotion(canvasElement)
    const running = canvasElement
      .getAnimations({ subtree: true })
      .filter(
        (animation) =>
          animation.playState === "running" &&
          // Surfaces with perpetually busy avatars can never fully settle;
          // finiteOnly waits out only the transitions the a11y color pass
          // would otherwise sample mid-flight.
          (!finiteOnly ||
            animation.effect?.getTiming().iterations !== Infinity),
      )
    expect(running).toHaveLength(0)
  })
}

const meta = {
  title: "Conversation/PillComposer",
  component: PillComposer,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A compact, iMessage-style pill composer for small chat surfaces. It provides the ChatComposer slot context, so ChatComposerInput, ChatComposerAttachments, ChatComposerAction, and ChatComposerTrigger compose inside it unchanged, and it adds a working state: an iridescent light traveling the pill's rim at constant speed, led by a crisp head with a soft glow bleeding inward behind it. Toggling `generating` fades the light in and out so the composer reads as lighting up rather than switching. Multiline content keeps rounded rectangular corners and scrolls at the input height cap. Enable `expandable` inside a positioned chat pane to show a top-right expand control at three lines; it fills that pane until Minimize or Escape, preserving the editor and draft. The Playground enables this behavior.",
      },
    },
  },
} satisfies Meta<typeof PillComposer>

export default meta
type Story = StoryObj<typeof meta>

/** Exercises host-owned connection state in the existing agent window. */
function NotificationsExample() {
  const exampleRef = React.useRef<HTMLDivElement>(null)
  const [state, setState] = React.useState<AgentNotificationState>("disconnected")
  const [shimmer, setShimmer] = React.useState(true)
  const [visible, setVisible] = React.useState(true)
  const [attempt, setAttempt] = React.useState(0)
  const [retrying, setRetrying] = React.useState(false)

  React.useEffect(() => {
    if (!retrying) return
    const timer = window.setTimeout(() => {
      setState("connected")
      setRetrying(false)
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [retrying])

  return (
    <div ref={exampleRef} className="flex max-w-full flex-col items-center gap-4">
      <div className="flex max-w-full flex-wrap justify-center gap-2" role="group" aria-label="Simulate connection">
        {(["disconnected", "connecting", "reconnecting", "connected"] as const).map((value) => (
          <Button key={value} variant={state === value ? "secondary" : "ghost"} size="sm" aria-pressed={state === value} onClick={() => {
            setRetrying(false)
            setState(value)
            setVisible(true)
          }}>{value === "disconnected" ? "Not connected" : value === "connecting" ? "Connecting" : value === "reconnecting" ? "Reconnecting" : "Connected"}</Button>
        ))}
        <Button variant="outline" size="sm" aria-pressed={shimmer} onClick={() => setShimmer((value) => !value)}>Subtle shimmer</Button>
      </div>
      <PlaygroundExample
        frameClassName="border border-border bg-muted/60 bg-linear-to-br from-foreground/5 to-transparent shadow-xl backdrop-blur-xl"
        initialMessages={[{ id: 90001, role: "user", text: "hey buddy" }, { id: 90002, role: "user", text: "thanks" }]}
        notification={visible ? (
        <AgentNotification
          debug
          state={state}
          shimmer={shimmer}
          description={state === "disconnected" ? "The agent is offline. Try connecting again." : state === "reconnecting" ? (attempt ? `Retry attempt ${attempt} · Restoring your connection.` : "Restoring your connection.") : state === "connecting" ? "Establishing a connection to your agent." : "You're ready to continue."}
          onRetry={() => {
            setAttempt((value) => value + 1)
            setState("reconnecting")
            setRetrying(true)
          }}
          onDismiss={() => {
            setVisible(false)
            exampleRef.current?.querySelector<HTMLElement>('[role="textbox"]')?.focus({ preventScroll: true })
          }}
        />
      ) : null} />
      <p className="max-w-sm text-center nessa-text-2 text-muted-foreground">Connection preview · Retry simulates a successful connection. Chat replies remain demo data.</p>
    </div>
  )
}

export const Notifications: Story = {
  tags: ["reduced-motion"],
  parameters: storyDocumentation("Glass notifications inside the agent window, directly above the pill composer. Toggle a subtle shader-like mesh shimmer, preview all four connection states, dismiss the surface, or retry. Shimmer is off by default in the component; this example enables it for comparison. It uses a faint red wash when disconnected, green when connected, and blue while connecting or reconnecting, and becomes static under reduced motion. The demo completes a retry after 1.2 seconds; real connection lifecycle and delivery belong to the host app."),
  render: () => <NotificationsExample />,
  play: async ({ canvasElement }) => {
    if (!canvasElement.ownerDocument.defaultView?.navigator.webdriver) return
    const canvas = within(canvasElement)
    const notice = () => canvasElement.querySelector<HTMLElement>('[data-slot="agent-notification"]')!
    const shimmerLayer = () => canvasElement.querySelector<HTMLElement>('[data-slot="agent-notification-shimmer"]')
    await expect(shimmerLayer()).toBeInTheDocument()
    const reducedMotion = canvasElement.ownerDocument.defaultView!.matchMedia("(prefers-reduced-motion: reduce)").matches
    await waitFor(() => expect(shimmerLayer()!.querySelector('[data-slot="morphing-mesh-gradient"]')).toHaveAttribute("data-animated", String(!reducedMotion)))
    const shimmerAnimations = shimmerLayer()!.getAnimations({ subtree: true })
    if (reducedMotion) await expect(shimmerAnimations).toHaveLength(0)
    else await expect(shimmerAnimations.length).toBeGreaterThan(0)
    await userEvent.click(canvas.getByRole("button", { name: "Subtle shimmer" }))
    await expect(shimmerLayer()).toBeNull()
    await expect(shimmerAnimations.every((animation) => animation.playState === "idle")).toBe(true)
    await userEvent.click(canvas.getByRole("button", { name: "Subtle shimmer" }))
    await expect(shimmerLayer()).toBeInTheDocument()
    await expect(within(notice()).getByRole("status")).toHaveTextContent("Not connected")
    canvas.getByRole("button", { name: "Retry" }).focus()
    await userEvent.keyboard("{Enter}")
    await expect(within(notice()).getByRole("status")).toHaveTextContent("Reconnecting…")
    // Mid-reconnect the action is disabled in place rather than removed, so the
    // key that started the retry does not also throw the caret out of the row.
    const retry = canvas.getByRole("button", { name: "Retry" })
    await expect(retry).toHaveAttribute("aria-disabled", "true")
    await expect(retry).toHaveFocus()
    await userEvent.keyboard("{Enter}")
    await expect(within(notice()).getByRole("status")).toHaveTextContent("Reconnecting…")
    await waitFor(() => expect(within(notice()).getByRole("status")).toHaveTextContent("Connected"))
    const exitingNotice = notice()
    const view = canvasElement.ownerDocument.defaultView!
    const frames: { opacity: number; height: number }[] = []
    let frame = 0
    const sample = () => {
      if (!exitingNotice.isConnected) return
      frames.push({ opacity: Number(view.getComputedStyle(exitingNotice).opacity), height: exitingNotice.getBoundingClientRect().height })
      frame = view.requestAnimationFrame(sample)
    }
    sample()
    try {
      canvas.getByRole("button", { name: "Dismiss notification" }).focus()
      await userEvent.keyboard("{Enter}")
      await waitFor(() => expect(canvasElement.querySelector('[data-slot="agent-notification"]')).toBeNull())
      if (!reducedMotion) {
        await expect(frames.every(({ opacity }, index) => index === 0 || opacity <= frames[index - 1].opacity + 0.001)).toBe(true)
      }
    } finally {
      view.cancelAnimationFrame(frame)
    }
    await expect(shimmerLayer()).toBeNull()
    await expect(canvas.getByRole("textbox", { name: "Message" })).toBeVisible()
    await expect(canvas.getByRole("textbox", { name: "Message" })).toHaveFocus()
  },
}

export const Playground: Story = {
  tags: ["reduced-motion"],
  parameters: storyDocumentation(
    "The intended small-surface composition — the floating chat window: pill tabs across the top (each tab an independent conversation, with the busy dot on whichever tab is streaming), + and voice actions inside the pill, Enter as the only send affordance, and no standing model control — typing /model raises a closable model card in the chat, typing /history opens a History tab of the all-conversations roster, and right-clicking a conversation tab offers View Details (project, model, runtime) plus pin, share, and archive. Tool work stays behind exploring cues — “Thought 1s”, “Explored 3 files, 2 searches” — that open the extra-details sheet with that beat’s thinking and tool calls instead of expanding in the transcript; a Queued N pill above the composer opens a sheet of pending follow-ups. The voice action streams a ghost transcription into the editable input — with Hold to record on (the default) it records only while held, the waveform bars pulsing as a live meter, and with it off a click toggles listening with a red stop control; right-click it for a microphone options menu above the pill. Agent replies think first (typing dots), then stream in word by word through MessageMarkdown's streaming mode — rich markdown renders as it arrives and the rim stays lit until the stream completes, and + opens a menu that attaches photos, files, and folders as uniform square tiles — thumbnail previews for photos, icon tiles for the rest — each with a corner delete button and an Open action the host wires to its full view. Bubbles are iMessage-style with tails; right-clicking (or long-pressing) one shows the tapback reaction row and a Reply action — reacting never frosts the transcript; choosing Reply enters the frosted thread view — the rest of the transcript recedes behind a blur while the composer switches to Reply, iMessage-style (Escape from anywhere, or tapping the bubble again, leaves the reply view; a threaded message keeps its whole thread in focus), and while the agent works the rim lights and the mic hands over to a stop control.",
  ),
  render: () => <PlaygroundExample />,
  play: async ({ canvasElement }) => {
    // The dev canvas re-runs plays on every load and its un-awaited act
    // scope swallows manual input mid-run; keep plays to the automated
    // runner (vitest drives a webdriver browser) so the canvas stays live.
    if (!canvasElement.ownerDocument.defaultView?.navigator.webdriver) return
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    const input = canvas.getByRole("textbox", { name: "Message" })
    const rim = rimElement(canvasElement)
    // The rim fades on a token-duration transition, so its resting opacity
    // is only exact once the surface has come to rest — reading it on the
    // frame the story mounts catches the fade mid-flight.
    await waitForSettledAnimations(canvasElement)
    await expect(getComputedStyle(rim).opacity).toBe("0")
    await userEvent.type(input, "Ship the release notes{enter}")
    await expect(
      canvas.getByText("Ship the release notes"),
    ).toBeInTheDocument()
    await waitFor(() => expect(input.textContent ?? "").toBe(""))
    const composer = canvasElement.querySelector<HTMLElement>(
      '[data-slot="pill-composer"]',
    )!
    await expect(composer).toHaveAttribute("data-generating", "true")
    await expect(rim).toHaveAttribute("data-active", "true")
    await expect(
      canvas.getByRole("button", { name: "Stop generating" }),
    ).toBeInTheDocument()
    await expect(
      canvas.queryByRole("button", { name: "Start voice input" }),
    ).not.toBeInTheDocument()
    await waitFor(() => {
      expect(getComputedStyle(rim).opacity).toBe("1")
    })
    if (!prefersReducedMotion(canvasElement)) {
      await waitFor(() => {
        expect(
          rim.getAnimations({ subtree: true }).length,
        ).toBeGreaterThanOrEqual(2)
      })
    }
    await waitFor(
      () => {
        expect(
          canvas.getByText("On it — I'll take a look and report back."),
        ).toBeInTheDocument()
      },
    )
    await expect(composer).not.toHaveAttribute("data-generating")
    await expect(
      canvas.getByRole("button", { name: "Start voice input" }),
    ).toBeInTheDocument()
    // Settle before asserting the end state: the rim's fade is a Web
    // Animation, and polling its computed opacity inside `waitFor`'s default
    // one-second window samples a frame still converging on a loaded runner.
    await waitForSettledAnimations(canvasElement)
    await waitFor(() => {
      expect(getComputedStyle(rim).opacity).toBe("0")
    })
    await expect(
      canvas.queryByText("Delivered"),
    ).not.toBeInTheDocument()
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: canvas.getByLabelText(
        "Reply to: On it — I'll take a look and report back.",
      ),
    })
    // Opening the tapback menu alone must not frost the transcript.
    await expect(input).toHaveAttribute("data-placeholder", "Ask me anything")
    await userEvent.click(await body.findByRole("menuitem", { name: "Reply" }))
    await expect(input).toHaveAttribute("data-placeholder", "Reply")
    const firstMessage = canvasElement.querySelector<HTMLElement>(
      '[data-slot="chat-message"]',
    )!
    await waitFor(() => {
      expect(getComputedStyle(firstMessage).filter).toContain("blur")
    })
    await userEvent.keyboard("{Escape}")
    await expect(input).toHaveAttribute("data-placeholder", "Ask me anything")
    await waitFor(() => {
      expect(getComputedStyle(firstMessage).filter).toBe("none")
    })
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: canvas.getByLabelText(
        "Reply to: On it — I'll take a look and report back.",
      ),
    })
    await userEvent.click(await body.findByRole("menuitem", { name: "Reply" }))
    await expect(input).toHaveAttribute("data-placeholder", "Reply")
    await waitFor(() => {
      expect(input).toHaveFocus()
    })
    await userEvent.type(input, "thanks{enter}")
    await expect(
      canvas.getByLabelText("Reply to: thanks"),
    ).toBeInTheDocument()
    await expect(input).toHaveAttribute("data-placeholder", "Ask me anything")
    await waitFor(() => {
      expect(getComputedStyle(firstMessage).filter).toBe("none")
    })
    const quote = canvasElement.querySelector<HTMLElement>(
      '[data-slot="chat-message-quote"]',
    )!
    await expect(quote).toHaveTextContent(
      "On it — I'll take a look and report back.",
    )
    await waitFor(
      () => {
        expect(
          canvasElement.querySelectorAll('[data-slot="chat-message"][data-tone="received"]'),
        ).toHaveLength(2)
      },
    )
    // The second reply is in the transcript as soon as its first word
    // streams; the rim stays lit until generating ends. Wait for that
    // end state — under reduced motion waitForSettledAnimations is a
    // no-op and must not stand in for it.
    await waitFor(
      () => {
        expect(composer).not.toHaveAttribute("data-generating")
      },
    )
    await waitForSettledAnimations(canvasElement)
    await waitFor(() => {
      expect(getComputedStyle(rim).opacity).toBe("0")
    })
    await userEvent.type(input, "/mod")
    await userEvent.click(await body.findByRole("option", { name: /model/ }))
    await waitFor(() => expect(input.textContent ?? "").toBe(""))
    const modelList = canvas.getByRole("listbox", { name: "Models" })
    await userEvent.click(
      within(modelList).getByRole("option", { name: /Sonnet 5/ }),
    )
    await expect(
      canvas.queryByRole("listbox", { name: "Models" }),
    ).not.toBeInTheDocument()
    await userEvent.click(
      canvas.getByRole("button", { name: "Add attachment" }),
    )
    await userEvent.click(body.getByRole("menuitem", { name: "Photo" }))
    await userEvent.click(
      canvas.getByRole("button", { name: "Add attachment" }),
    )
    await userEvent.click(body.getByRole("menuitem", { name: "File" }))
    await expect(
      canvas.getByRole("button", { name: "Open Sunset" }),
    ).toBeInTheDocument()
    await expect(canvas.getByText("release-notes.md")).toBeInTheDocument()
    await userEvent.click(canvas.getByRole("button", { name: "Remove Sunset" }))
    await expect(
      canvas.queryByRole("button", { name: "Open Sunset" }),
    ).not.toBeInTheDocument()
    await userEvent.click(input)
    await userEvent.keyboard("{Backspace}")
    await expect(
      canvas.queryByText("release-notes.md"),
    ).not.toBeInTheDocument()
    const voice = canvas.getByRole("button", { name: "Start voice input" })
    // Hold-to-record (the default): transcription streams only while the
    // pointer is held down, and the waveform button itself stays put.
    voice.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 1 }),
    )
    await waitFor(() => {
      expect(voice).toHaveAttribute("aria-pressed", "true")
    })
    await expect(
      canvas.queryByRole("button", { name: "Stop listening" }),
    ).not.toBeInTheDocument()
    await waitFor(() => {
      expect(input.textContent ?? "").toContain("Draft")
    })
    canvasElement.ownerDocument.defaultView!.dispatchEvent(
      new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 1 }),
    )
    await waitFor(() => {
      expect(voice).toHaveAttribute("aria-pressed", "false")
    })
    // Turning Hold to record off restores the click-to-toggle flow with the
    // red stop control.
    await userEvent.pointer({ keys: "[MouseRight]", target: voice })
    await userEvent.click(
      await body.findByRole("menuitemcheckbox", { name: "Hold to record" }),
    )
    await userEvent.click(
      canvas.getByRole("button", { name: "Start voice input" }),
    )
    await userEvent.click(
      canvas.getByRole("button", { name: "Stop listening" }),
    )
    await expect(
      canvas.getByRole("button", { name: "Start voice input" }),
    ).toBeInTheDocument()
    // Tapback: right-click a bubble, react, and the badge lands on it while
    // the reply focus clears.
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: canvas.getByLabelText("Reply to: thanks"),
    })
    await userEvent.click(
      await body.findByRole("menuitem", { name: "React with love" }),
    )
    const reactionBadge = canvasElement.querySelector<HTMLElement>(
      '[data-slot="chat-reaction"]',
    )!
    await expect(reactionBadge).toHaveTextContent("❤️")
    await expect(input).toHaveAttribute("data-placeholder", "Ask me anything")
    await userEvent.type(input, " tomorrow")
    await expect(input.textContent ?? "").toMatch(/ tomorrow$/)
    await waitForSettledAnimations(canvasElement)
  },
}

export const AgentSurfaces: Story = {
  tags: ["reduced-motion"],
  parameters: storyDocumentation(
    "The playground opened on the Agent message tab: exploring cues collapse tool work and carry the conversation agent’s RandomAvatar (still when the run is done; busy while Exploring…), clicking a cue opens that beat’s thinking and tool calls in a frame-level extra-details sheet (Expand and drag-up fill the chat window), a named-task card uses the explorer’s busy avatar, Queued 2 opens the follow-up sheet where rows drag to reorder, right-clicking the tab offers View Details (project, model, runtime), and /history opens a History tab whose roster leads with project-seeded avatars so conversations in the same project share a painting.",
  ),
  render: () => <PlaygroundExample initialTabId={agentTabId} />,
  play: async ({ canvasElement }) => {
    if (!canvasElement.ownerDocument.defaultView?.navigator.webdriver) return
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    await expect(canvas.getByText("Thought 1s")).toBeVisible()
    await expect(canvas.queryByRole("button", { name: /read/i })).toBeNull()
    const exploredCue = canvas.getByRole("button", { name: agentExplored })
    await expect(
      exploredCue.querySelector("[data-slot=random-avatar]"),
    ).not.toHaveAttribute("aria-busy")
    const explorerCard = canvas.getByRole("button", {
      name: /explore chat ui components/i,
    })
    await expect(
      explorerCard.querySelector("[data-slot=random-avatar]"),
    ).toHaveAttribute("aria-busy", "true")
    await userEvent.click(canvas.getByRole("button", { name: "Thought 1s" }))
    const thoughtDialog = canvas.getByRole("dialog", { name: "Thought 1s" })
    await waitFor(() => expect(thoughtDialog).toBeVisible())
    await waitFor(() =>
      expect(
        canvas.getByText(/the playground already has toolcall rows/i),
      ).toBeVisible(),
    )
    await expect(thoughtDialog).toHaveAttribute("aria-modal", "true")
    await userEvent.click(canvas.getByRole("button", { name: "Expand" }))
    await expect(thoughtDialog).toHaveAttribute("data-expanded", "true")
    await userEvent.click(canvas.getByRole("button", { name: "Minimize" }))
    await expect(thoughtDialog).toHaveAttribute("data-expanded", "false")
    await expect(canvas.queryByRole("button", { name: /read/i })).toBeNull()
    await userEvent.click(canvas.getByRole("button", { name: "Done" }))
    await waitFor(() =>
      expect(
        canvas.queryByRole("dialog", { name: "Thought 1s" }),
      ).not.toBeInTheDocument(),
    )
    const cue = canvas.getByRole("button", { name: agentExplored })
    await expect(cue).toHaveAttribute("aria-haspopup", "dialog")
    await expect(cue).toHaveAttribute("aria-expanded", "false")
    await userEvent.click(cue)
    const activityDialog = canvas.getByRole("dialog", { name: agentExplored })
    await waitFor(() => expect(activityDialog).toBeVisible())
    await expect(activityDialog).toHaveAttribute("aria-modal", "true")
    await expect(cue).toHaveAttribute("aria-expanded", "true")
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: /read/i })).toBeVisible(),
    )
    await userEvent.click(canvas.getByRole("button", { name: "Expand" }))
    await expect(activityDialog).toHaveAttribute("data-expanded", "true")
    await userEvent.click(canvas.getByRole("button", { name: "Minimize" }))
    await expect(activityDialog).toHaveAttribute("data-expanded", "false")
    await userEvent.click(canvas.getByRole("button", { name: "Done" }))
    await waitFor(() =>
      expect(
        canvas.queryByRole("dialog", { name: agentExplored }),
      ).not.toBeInTheDocument(),
    )
    await expect(canvas.queryByRole("button", { name: /read/i })).toBeNull()
    await userEvent.click(canvas.getByRole("button", { name: "Queued 2" }))
    await waitForSettled(canvasElement, () =>
      expect(canvas.getByRole("dialog", { name: "Queued" })).toBeVisible(),
    )
    await waitFor(() =>
      expect(
        canvas.getByText(
          "We also need this all conversations view for that which will be triggered with / history",
        ),
      ).toBeVisible(),
    )
    await expect(
      canvas.getByText(
        "So add components for that and then show in demo video of what you built for each",
      ),
    ).toBeVisible()
    const queueList = canvas.getByRole("list", { name: "Pending messages" })
    const firstHandle = canvas.getByRole("button", {
      name: /reorder we also need this all conversations/i,
    })
    firstHandle.focus()
    await userEvent.keyboard("{Enter}{ArrowDown}{Enter}")
    await expect(within(queueList).getAllByRole("listitem")[0]).toHaveTextContent(
      "So add components for that",
    )
    const queued = canvas.getByRole("dialog", { name: "Queued" })
    await expect(queued).toHaveAttribute("aria-modal", "true")
    await userEvent.click(canvas.getByRole("button", { name: "Expand" }))
    await expect(queued).toHaveAttribute("data-expanded", "true")
    await userEvent.click(canvas.getByRole("button", { name: "Minimize" }))
    await expect(queued).toHaveAttribute("data-expanded", "false")
    await userEvent.click(canvas.getByRole("button", { name: "Done" }))
    const agentTab = canvas.getByRole("tab", { name: "Agent message" })
    await userEvent.pointer({ keys: "[MouseRight]", target: agentTab })
    await userEvent.click(
      await body.findByRole("menuitem", { name: "View Details" }),
    )
    await expect(
      canvas.getByRole("dialog", { name: "Agent details" }),
    ).toBeVisible()
    await waitFor(() =>
      expect(
        canvas.getByRole("heading", {
          name: /agent message package implementation/i,
        }),
      ).toBeVisible(),
    )
    const project = canvas.getByText("nessalabs/nessa_ui")
    project.scrollIntoView()
    await expect(project).toBeVisible()
    await expect(canvas.getByText("Cursor Cloud")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Close" }))
    // The sheet slides out before it unmounts, and the composer under it is
    // inert until it has gone — a click and a keystroke aimed at it in the
    // meantime land nowhere.
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-slot=sheet]")).toBeNull(),
    )
    const input = canvas.getByRole("textbox", { name: "Message" })
    await userEvent.click(input)
    await userEvent.type(input, "/hist")
    await userEvent.click(await body.findByRole("option", { name: /history/ }))
    await waitFor(() =>
      expect(
        canvas.getByRole("tab", { name: "Back to Agent message" }),
      ).toHaveAttribute("aria-selected", "true"),
    )
    const historyTab = canvas.getByRole("tab", { name: "Back to Agent message" })
    await expect(historyTab.closest("[data-slot='chat-tab']")).toHaveAttribute(
      "data-kind",
      "history",
    )
    await expect(
      canvas.getByRole("button", { name: /repo audit/i }),
    ).toBeVisible()
    await expect(
      canvas.getByRole("button", { name: /agent message package implementation/i }),
    ).toBeVisible()
    await expect(
      canvas.getByRole("list", { name: "Conversations" }),
    ).toBeVisible()
    const historyList = canvas.getByRole("list", { name: "Conversations" })
    const historyAvatars = [
      ...historyList.querySelectorAll("[data-slot=random-avatar]"),
    ]
    await expect(historyAvatars).toHaveLength(3)
    const figures = historyAvatars.map((avatar) =>
      avatar.getAttribute("data-figure"),
    )
    await expect(new Set(figures).size).toBe(1)
    await expect(
      canvas.queryByRole("textbox", { name: "Message" }),
    ).not.toBeInTheDocument()
    await waitForSettledAnimations(canvasElement)
  },
}

export const Subagents: Story = {
  tags: ["reduced-motion"],
  parameters: storyDocumentation(
    "The playground opened on the seeded Repo audit tab, where an agent turn split its work across two subagents. Each subagent renders as a drill-in chip under the spawning bubble — watercolor avatar, name, and status, the avatar animating while it runs — and clicking one opens that subagent's own conversation as a closeable tab whose glyph is the same animating avatar, so no busy dot is needed. Inside, hovering or focusing the active subagent tab swaps its avatar for a back glyph and its name becomes the back label, and selecting it returns to the parent conversation; the caption above the transcript names the subagent's task, the composer retargets to the subagent, and every chat capability — tapbacks, replies, dictation — works unchanged.",
  ),
  render: () => <PlaygroundExample initialTabId={auditTabId} />,
  play: async ({ canvasElement }) => {
    if (!canvasElement.ownerDocument.defaultView?.navigator.webdriver) return
    const canvas = within(canvasElement)
    // The seeded audit conversation surfaces both subagent chips.
    const reviewerChip = await canvas.findByRole("button", {
      name: /Reviewer.*Running/,
    })
    await expect(
      canvas.getByRole("button", { name: /Explorer.*Done/ }),
    ).toBeInTheDocument()
    // Drilling in opens the subagent as a closeable tab and swaps the
    // transcript to its conversation; a running subagent's tab shows no
    // busy dot — its animating avatar already carries that meaning.
    await userEvent.click(reviewerChip)
    // The tab you are inside announces what selecting it now does, rather
    // than leaving the back gesture to the hover chevron alone.
    const reviewerTab = await canvas.findByRole("tab", {
      name: "Back to Repo audit",
    })
    await expect(reviewerTab).toHaveAttribute("aria-selected", "true")
    await expect(reviewerTab).toHaveAttribute("data-goes-back", "true")
    await expect(
      reviewerTab.querySelector('[data-slot="chat-tab-loading"]'),
    ).toBeNull()
    await expect(
      canvas.getByText(/Two findings so far/),
    ).toBeInTheDocument()
    await expect(
      canvas.getByRole("textbox", { name: "Message" }),
    ).toHaveAttribute("data-placeholder", "Message Reviewer…")
    // The provenance caption names the task; the way back is the tab
    // itself — re-selecting the subagent tab you are inside (the back
    // glyph's action) returns to the spawning conversation.
    await expect(
      canvas.getByText(/Subagent · Review the transcript diff/),
    ).toBeInTheDocument()
    await userEvent.click(reviewerTab)
    await expect(
      canvas.getByText(/Explorer is back — nine call sites/),
    ).toBeInTheDocument()
    // Parked in the strip, it is a plain tab again: no back gesture, and
    // its own name back.
    const parkedTab = canvas.getByRole("tab", { name: "Reviewer" })
    await expect(parkedTab).toHaveAttribute("aria-selected", "false")
    await expect(parkedTab).not.toHaveAttribute("data-goes-back")
    // The messages pop in on a transition; the a11y pass that follows the
    // play reads computed colors, so the finite animations must settle
    // first. The busy subagent avatars animate forever by design, so only
    // finite animations count here.
    await waitForSettledAnimations(canvasElement, { finiteOnly: true })
  },
}

export const Annotations: Story = {
  tags: ["reduced-motion"],
  parameters: storyDocumentation(
    "The pending-annotation surfaces under load: the playground opens on the Repo audit conversation with eight selections already lifted from documents — one-liners, full paragraphs, comments of very different lengths, some bare. The row above the pill stays one truncated pill plus '+ 7 others'; opening it shows each annotation as a tiny thread in an expandable sheet — the passage as the document's message with its source file linked beneath, the user's comments as their replies. Tapping a passage selects it and the pill composer replies to it, attaching follow-up comments; hovering a comment reveals its edit control and the comment edits in place. Sending delivers the whole set as one compact 'N annotations' pill on the message, and user messages in the transcript edit in place too, from the context menu's Edit. Big text stays compact everywhere: a paste over 120 characters lands as a Pasted text chip in the composer and travels as the same chip on the sent bubble, and a long typed message clamps to four lines with a chevron — either opens its full text in the list view over the transcript.",
  ),
  render: () => (
    <PlaygroundExample
      initialTabId={auditTabId}
      initialQuotes={seededAnnotations}
    />
  ),
  play: async ({ canvasElement }) => {
    if (!canvasElement.ownerDocument.defaultView?.navigator.webdriver) return
    const canvas = within(canvasElement)
    // The row compresses the whole set into one pill plus a count.
    const more = await canvas.findByRole("button", { name: "+ 7 others" })
    await userEvent.click(more)
    // Every annotation reads as a bubble; comments sit beneath their quotes.
    await expect(
      canvas.getByText(/Way too long for one step/),
    ).toBeInTheDocument()
    await expect(
      canvas.getByText(/machine-readable variant/),
    ).toBeInTheDocument()
    await expect(
      canvas.getAllByRole("button", { name: "Discard annotation" }),
    ).toHaveLength(8)
    // Removing one keeps the list live.
    await userEvent.click(
      canvas.getAllByRole("button", { name: "Discard annotation" })[1]!,
    )
    await expect(
      canvas.getAllByRole("button", { name: "Discard annotation" }),
    ).toHaveLength(7)
    const annotations = canvas.getByRole("dialog", { name: "Annotations" })
    await expect(annotations).toHaveAttribute("data-expanded", "true")
    await expect(annotations).not.toHaveAttribute("aria-modal")
    await userEvent.click(canvas.getByRole("button", { name: "Minimize" }))
    await expect(annotations).toHaveAttribute("data-expanded", "false")
    await userEvent.click(canvas.getByRole("button", { name: "Expand" }))
    await expect(annotations).toHaveAttribute("data-expanded", "true")
    await userEvent.click(canvas.getByRole("button", { name: "Done" }))
    // The sheet slides out before it unmounts, and the composer behind it
    // stays inert until it has gone.
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "+ 6 others" })).toBeInTheDocument(),
    )
    // The a11y pass that follows reads computed colors, so the finite
    // animations must settle first; the busy subagent avatars animate
    // forever by design, so only finite animations count here.
    await waitForSettledAnimations(canvasElement, { finiteOnly: true })
  },
}

export const Generating: Story = {
  tags: ["reduced-motion"],
  parameters: storyDocumentation(
    "The rim in isolation with scaffolding controls. The crisp band hugs the rim while a blurred copy bleeds inward; toggling fades the whole treatment over the normal motion duration, and the motion only stops once the fade-out completes. The switcher walks the built-in rimVariant presets: Orbit revolves the trail at constant speed, Comet laps faster with an eased surge, Pulse holds still and breathes, and Aurora revolves while the spectrum cycles hue.",
  ),
  render: () => <GeneratingExample />,
  play: async ({ canvasElement }) => {
    // The dev canvas re-runs plays on every load and its un-awaited act
    // scope swallows manual input mid-run; keep plays to the automated
    // runner (vitest drives a webdriver browser) so the canvas stays live.
    if (!canvasElement.ownerDocument.defaultView?.navigator.webdriver) return
    const canvas = within(canvasElement)
    const rim = rimElement(canvasElement)
    await waitForSettledAnimations(canvasElement)
    await expect(getComputedStyle(rim).opacity).toBe("0")
    await expect(rim.getAnimations({ subtree: true })).toHaveLength(0)
    await userEvent.click(
      canvas.getByRole("button", { name: "Start generating" }),
    )
    await expect(rim).toHaveAttribute("data-active", "true")
    await waitFor(() => {
      expect(getComputedStyle(rim).opacity).toBe("1")
    })
    if (!prefersReducedMotion(canvasElement)) {
      await waitFor(() => {
        expect(
          rim.getAnimations({ subtree: true }).length,
        ).toBeGreaterThanOrEqual(2)
      })
    } else {
      await expect(rim.getAnimations({ subtree: true })).toHaveLength(0)
    }
    // Every preset keeps the rim animating (reduced motion keeps it still).
    for (const preset of ["Comet", "Pulse", "Aurora"]) {
      await userEvent.click(canvas.getByRole("button", { name: preset }))
      await expect(rim).toHaveAttribute(
        "data-variant",
        preset.toLowerCase(),
      )
      if (!prefersReducedMotion(canvasElement)) {
        await waitFor(() => {
          expect(
            rim.getAnimations({ subtree: true }).length,
          ).toBeGreaterThanOrEqual(2)
        })
      } else {
        await expect(rim.getAnimations({ subtree: true })).toHaveLength(0)
      }
    }
    await userEvent.click(canvas.getByRole("button", { name: "Orbit" }))
    await userEvent.click(
      canvas.getByRole("button", { name: "Stop generating" }),
    )
    // The rim's own animations have to drain before its resting opacity is
    // meaningful; asserting first samples the fade mid-flight.
    await waitFor(
      () => {
        expect(rim.getAnimations({ subtree: true })).toHaveLength(0)
      },
    )
    await expect(getComputedStyle(rim).opacity).toBe("0")
  },
}

export const Voice: Story = {
  tags: ["reduced-motion"],
  parameters: storyDocumentation(
    "The voice control by itself. With Hold to record on (the default), transcription streams as ghost text only while the button is held — the waveform bars pulse as a live meter and the button tints red. Right-click the button for the microphone options menu above the pill; unchecking Hold to record switches to click-to-toggle with the red stop control.",
  ),
  render: () => <VoiceExample />,
  play: async ({ canvasElement }) => {
    // The dev canvas re-runs plays on every load and its un-awaited act
    // scope swallows manual input mid-run; keep plays to the automated
    // runner (vitest drives a webdriver browser) so the canvas stays live.
    if (!canvasElement.ownerDocument.defaultView?.navigator.webdriver) return
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    const input = canvas.getByRole("textbox", { name: "Message" })
    const voice = canvas.getByRole("button", { name: "Start voice input" })
    voice.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 1 }),
    )
    await waitFor(() => {
      expect(voice).toHaveAttribute("aria-pressed", "true")
    })
    await waitFor(() => {
      expect(input.textContent ?? "").toContain("Draft")
    })
    canvasElement.ownerDocument.defaultView!.dispatchEvent(
      new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 1 }),
    )
    await waitFor(() => {
      expect(voice).toHaveAttribute("aria-pressed", "false")
    })
    await userEvent.pointer({ keys: "[MouseRight]", target: voice })
    await userEvent.click(
      await body.findByRole("menuitemradio", { name: "Shadow Microphone" }),
    )
    await userEvent.pointer({ keys: "[MouseRight]", target: voice })
    await expect(
      await body.findByRole("menuitemradio", { name: "Shadow Microphone" }),
    ).toHaveAttribute("aria-checked", "true")
    await userEvent.click(
      body.getByRole("menuitemcheckbox", { name: "Hold to record" }),
    )
    await userEvent.click(
      canvas.getByRole("button", { name: "Start voice input" }),
    )
    await userEvent.click(
      canvas.getByRole("button", { name: "Stop listening" }),
    )
    await expect(
      canvas.getByRole("button", { name: "Start voice input" }),
    ).toBeInTheDocument()
  },
}

export const ModelCommand: Story = {
  tags: ["reduced-motion"],
  parameters: storyDocumentation(
    "The /model command by itself: typing / raises the shared slash menu (Commands ahead of Skills and Plugins), choosing /model opens the searchable in-chat model card, search narrows the catalog, and picking a model applies the selection wash and closes the card.",
  ),
  render: () => <ModelCommandExample />,
  play: async ({ canvasElement }) => {
    // The dev canvas re-runs plays on every load and its un-awaited act
    // scope swallows manual input mid-run; keep plays to the automated
    // runner (vitest drives a webdriver browser) so the canvas stays live.
    if (!canvasElement.ownerDocument.defaultView?.navigator.webdriver) return
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    const input = canvas.getByRole("textbox", { name: "Message" })
    await userEvent.type(input, "/mod")
    await userEvent.click(await body.findByRole("option", { name: /model/ }))
    await waitFor(() => expect(input.textContent ?? "").toBe(""))
    const search = canvas.getByRole("textbox", { name: "Search models" })
    await userEvent.type(search, "kimi")
    await userEvent.click(canvas.getByRole("option", { name: /Kimi K3/ }))
    await expect(
      canvas.queryByRole("listbox", { name: "Models" }),
    ).not.toBeInTheDocument()
  },
}

export const Attachments: Story = {
  tags: ["reduced-motion"],
  parameters: storyDocumentation(
    "Every attachment kind shares the same square tile above the control row — a thumbnail for photos, icon tiles for files, folders, and skills. Each tile is an Open action for the host's full view, the corner delete removes it, and Backspace at the start of an empty input removes the trailing one.",
  ),
  render: () => <AttachmentsExample />,
  play: async ({ canvasElement }) => {
    // The dev canvas re-runs plays on every load and its un-awaited act
    // scope swallows manual input mid-run; keep plays to the automated
    // runner (vitest drives a webdriver browser) so the canvas stays live.
    if (!canvasElement.ownerDocument.defaultView?.navigator.webdriver) return
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole("button", { name: "Open Sunset" }),
    ).toBeInTheDocument()
    await userEvent.click(
      canvas.getByRole("button", { name: "Remove release-notes.md" }),
    )
    await expect(
      canvas.queryByText("release-notes.md"),
    ).not.toBeInTheDocument()
    const input = canvas.getByRole("textbox", { name: "Message" })
    await userEvent.click(input)
    await userEvent.keyboard("{Backspace}")
    await expect(canvas.queryByText("deploy")).not.toBeInTheDocument()
    await expect(canvas.getByText("design-assets")).toBeInTheDocument()
  },
}

/** Shows all input implementations expanding within a host-owned chat pane. */
function ExpansionExample() {
  const editor = React.useRef<ChatComposerEditorHandle>(null)
  const markdownEditor = React.useRef<ChatComposerEditorHandle>(null)
  return (
    <div className="flex h-[28rem] flex-wrap gap-4 overflow-y-auto" data-testid="composer-scroll-host">
      {(["plain", "rich", "markdown"] as const).map((kind) => (
        <div key={kind} data-testid={`${kind}-pane`} className="relative flex h-[32rem] w-[22rem] max-w-full flex-col justify-end rounded-2xl bg-muted p-3">
          <PillComposer expandable submitOnEnter={false} aria-label={`${kind} composer`} onSubmit={(event) => event.preventDefault()}>
            <PillComposerRow>
              <ChatComposerAction aria-label="Add attachment"><Plus aria-hidden="true" /></ChatComposerAction>
              {kind === "plain" ? <ChatComposerInput aria-label="Plain draft" /> : kind === "markdown" ? (
                <ChatComposerMarkdownEditor ref={markdownEditor} aria-label="Markdown draft" pasteAttachmentMinLength={120} onPasteAttachment={(text) => markdownEditor.current?.insertChip({ id: "paste", kind: "pasted-text", label: `Pasted text (${text.length} chars)`, textValue: text })} />
              ) : (
                <ChatComposerEditor ref={editor} aria-label="Rich draft" pasteAttachmentMinLength={120} onPasteAttachment={(text) => editor.current?.insertChip({ id: "paste", kind: "pasted-text", label: `Pasted text (${text.length} chars)`, textValue: text })} />
              )}
              <ChatComposerAction aria-label="Voice input"><Plus aria-hidden="true" /></ChatComposerAction>
            </PillComposerRow>
          </PillComposer>
        </div>
      ))}
      <div data-testid="chat-growth-pane" className="shrink-0">
        <PlaygroundExample initialMessages={[
          { id: 91001, role: "user", text: "A message above the composer" },
          { id: 91002, role: "assistant", text: "A reply in the resizing transcript" },
        ]} />
      </div>
    </div>
  )
}

export const ExpansionWithdrawn: Story = {
  parameters: storyDocumentation(
    "Expansion is the host's to withdraw. When `expandable` goes false while the composer is expanded — a responsive breakpoint dropping the affordance, say — the full-pane layout comes down with the control that exits it. Left alone, the pane would keep its absolute layout while the only minimize button disappeared, stranding the person inside an overlay whose sole exit is Escape. The request is dropped too, so re-enabling the prop does not reopen the pane without anyone asking. The play test expands, withdraws the prop, and checks the composer is back to its compact size with no control left behind.",
  ),
  render: () => {
    const WithdrawableExpansion = () => {
      const [expandable, setExpandable] = React.useState(true)
      return (
        <div className="flex flex-col gap-3">
          <button
            type="button"
            data-testid="toggle-expandable"
            onClick={() => setExpandable((value) => !value)}
            className="w-fit rounded-md border border-border px-3 py-1 nessa-text-2"
          >
            {expandable ? "Withdraw expandable" : "Restore expandable"}
          </button>
          {/* The composer's offset parent is the pane itself: expansion is
              `absolute inset-0`, so an intervening positioned wrapper would
              collapse it to that wrapper's own height. */}
          <div
            data-testid="withdraw-pane"
            className="relative flex h-64 w-full max-w-md flex-col justify-end rounded-2xl bg-muted p-3"
          >
            <PillComposer
              expandable={expandable}
              submitOnEnter={false}
              aria-label="Withdrawable composer"
              onSubmit={(event) => event.preventDefault()}
            >
              <ChatComposerInput aria-label="Withdrawable draft" />
            </PillComposer>
          </div>
        </div>
      )
    }
    return <WithdrawableExpansion />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const pane = canvas.getByTestId("withdraw-pane")
    const controls = within(pane)
    const input = controls.getByRole("textbox")
    const form = controls.getByRole("form")

    await userEvent.click(input)
    await userEvent.type(input, "one{Enter}two{Enter}three")
    await userEvent.click(
      await controls.findByRole("button", { name: "Expand composer" }),
    )
    await waitFor(() =>
      expect(form.getBoundingClientRect().height).toBeCloseTo(
        pane.clientHeight,
        0,
      ),
    )

    await userEvent.click(canvas.getByTestId("toggle-expandable"))
    // The end state, not a proxy for it: the pane is compact again and the
    // control that was the only way out is gone rather than merely hidden.
    await waitFor(() => expect(form).not.toHaveAttribute("data-expanded"))
    await waitFor(() =>
      expect(form.getBoundingClientRect().height).toBeLessThan(
        pane.clientHeight,
      ),
    )
    await expect(
      controls.queryByRole("button", { name: "Minimize composer" }),
    ).toBeNull()

    // Restoring the prop offers expansion again without reopening it.
    await userEvent.click(canvas.getByTestId("toggle-expandable"))
    await waitFor(() =>
      expect(
        controls.getByRole("button", { name: "Expand composer" }),
      ).toBeVisible(),
    )
    await expect(form).not.toHaveAttribute("data-expanded")
    await userEvent.clear(input)
  },
}

export const ExpansionWithdrawnControlled: Story = {
  parameters: storyDocumentation(
    "A withdrawal is asked for once, however the host answers it. The composer tells a controlled host that `expandable` has gone false and the pane should come down; a host that declines and records the request rerenders with a fresh `onExpandedChange`, and asking again on that identity alone would feed its own recording back into the next round without either expansion flag moving. The play test refuses every request and records each one in state — the shape that loops — then checks exactly one arrived, that unrelated rerenders add none, and that re-enabling and withdrawing again is asked for in its own right.",
  ),
  render: () => {
    const RefusedWithdrawal = () => {
      const [expandable, setExpandable] = React.useState(true)
      const [nudges, setNudges] = React.useState(0)
      // Refused and recorded: the state update is what hands back a new
      // callback identity on the next render.
      const [requests, setRequests] = React.useState<PillComposerExpansionReason[]>(
        [],
      )
      return (
        <div className="flex flex-col gap-3">
          <button
            type="button"
            data-testid="toggle-controlled-expandable"
            onClick={() => setExpandable((value) => !value)}
            className="w-fit rounded-md border border-border px-3 py-1 nessa-text-2"
          >
            {expandable ? "Withdraw expandable" : "Restore expandable"}
          </button>
          {/* An unrelated parent render, which must not be read as a request. */}
          <button
            type="button"
            data-testid="nudge"
            onClick={() => setNudges((value) => value + 1)}
            className="w-fit rounded-md border border-border px-3 py-1 nessa-text-2"
          >
            Rerender {nudges}
          </button>
          <p data-testid="collapse-requests">{requests.length}</p>
          <p data-testid="collapse-reasons">{requests.join(" ")}</p>
          <div
            data-testid="controlled-withdraw-pane"
            className="relative flex h-64 w-full max-w-md flex-col justify-end rounded-2xl bg-muted p-3"
          >
            <PillComposer
              expandable={expandable}
              submitOnEnter={false}
              aria-label="Controlled withdrawal composer"
              // Held open on purpose: the host refuses every collapse, so the
              // request cannot be silenced by the state going away.
              expanded
              onExpandedChange={(_next, reason) =>
                setRequests((seen) => [...seen, reason])
              }
              onSubmit={(event) => event.preventDefault()}
            >
              <ChatComposerInput aria-label="Controlled withdrawal draft" />
            </PillComposer>
          </div>
        </div>
      )
    }
    return <RefusedWithdrawal />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const pane = canvas.getByTestId("controlled-withdraw-pane")
    const form = within(pane).getByRole("form")
    const requests = canvas.getByTestId("collapse-requests")

    await expect(requests).toHaveTextContent("0")
    await expect(form).toHaveAttribute("data-expanded")

    await userEvent.click(canvas.getByTestId("toggle-controlled-expandable"))
    // One request, and the pane is down on the derived value even though the
    // host never agreed to it.
    await waitFor(() => expect(requests).toHaveTextContent("1"))
    await expect(canvas.getByTestId("collapse-reasons")).toHaveTextContent(
      "withdrawal",
    )
    await expect(form).not.toHaveAttribute("data-expanded")

    // The loop, if there were one, is driven by callback identity: rerender the
    // parent a few times and the count must not move.
    for (let index = 0; index < 3; index += 1) {
      await userEvent.click(canvas.getByTestId("nudge"))
    }
    await expect(canvas.getByTestId("nudge")).toHaveTextContent("Rerender 3")
    await expect(requests).toHaveTextContent("1")

    // A later withdrawal is its own episode and is asked for again.
    await userEvent.click(canvas.getByTestId("toggle-controlled-expandable"))
    await waitFor(() => expect(form).toHaveAttribute("data-expanded"))
    await expect(requests).toHaveTextContent("1")
    await userEvent.click(canvas.getByTestId("toggle-controlled-expandable"))
    await waitFor(() => expect(requests).toHaveTextContent("2"))
  },
}

export const ExpansionOnSend: Story = {
  parameters: storyDocumentation(
    "Sending closes the full-pane editor. The pane exists to draft a long message, so once that message is gone there is nothing left in it to draft — what stays behind is an empty sheet covering the transcript, hiding the very reply it was opened to write to. A host that needs the pane to survive its own submit, because it turned the send away, controls `expanded` and declines the change whose reason is `\"submit\"`. The play test expands and sends in both composers: the uncontrolled one comes down, and the controlled one that refuses its own submit stays up with the draft intact.",
  ),
  render: () => {
    const SendCollapses = () => {
      // The controlled host refuses every submit, standing in for one that
      // cannot send yet — an attachment still reading, say — and so keeps the
      // pane and the draft that is still in it.
      const [expanded, setExpanded] = React.useState(false)
      return (
        <div className="flex flex-wrap gap-4">
          <div
            data-testid="send-pane"
            className="relative flex h-64 w-full max-w-sm flex-col justify-end rounded-2xl bg-muted p-3"
          >
            <PillComposer
              expandable
              submitOnEnter={false}
              aria-label="Sending composer"
              onSubmit={(event) => event.preventDefault()}
            >
              <ChatComposerInput aria-label="Sending draft" />
            </PillComposer>
          </div>
          <div
            data-testid="refused-pane"
            className="relative flex h-64 w-full max-w-sm flex-col justify-end rounded-2xl bg-muted p-3"
          >
            <PillComposer
              expandable
              submitOnEnter={false}
              aria-label="Refusing composer"
              expanded={expanded}
              onExpandedChange={(next, reason) => {
                // Everything but the collapse this submit asked for.
                if (next || reason !== "submit") setExpanded(next)
              }}
              onSubmit={(event) => event.preventDefault()}
            >
              <ChatComposerInput aria-label="Refusing draft" />
            </PillComposer>
          </div>
        </div>
      )
    }
    return <SendCollapses />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    const pane = canvas.getByTestId("send-pane")
    const controls = within(pane)
    const input = controls.getByRole("textbox")
    const form = controls.getByRole("form") as HTMLFormElement
    await userEvent.click(input)
    await userEvent.type(input, "one{Enter}two{Enter}three")
    await userEvent.click(
      await controls.findByRole("button", { name: "Expand composer" }),
    )
    await waitFor(() =>
      expect(form.getBoundingClientRect().height).toBeCloseTo(pane.clientHeight, 0),
    )
    form.requestSubmit()
    // The end state, not a proxy: the pane is compact again and the way out of
    // it is gone, because there is no longer a pane to leave.
    await waitFor(() => expect(form).not.toHaveAttribute("data-expanded"))
    await waitFor(() =>
      expect(form.getBoundingClientRect().height).toBeLessThan(pane.clientHeight),
    )
    await expect(
      controls.queryByRole("button", { name: "Minimize composer" }),
    ).toBeNull()
    await userEvent.clear(input)

    const refusedPane = canvas.getByTestId("refused-pane")
    const refused = within(refusedPane)
    const refusedInput = refused.getByRole("textbox")
    const refusedForm = refused.getByRole("form") as HTMLFormElement
    await userEvent.click(refusedInput)
    await userEvent.type(refusedInput, "one{Enter}two{Enter}three")
    await userEvent.click(
      await refused.findByRole("button", { name: "Expand composer" }),
    )
    await waitFor(() =>
      expect(refusedForm.getBoundingClientRect().height).toBeCloseTo(
        refusedPane.clientHeight,
        0,
      ),
    )
    refusedForm.requestSubmit()
    // A controlled host that says no keeps the pane, and the draft it refused
    // to send is still in it.
    await waitFor(() => expect(refusedForm).toHaveAttribute("data-expanded"))
    await expect(refusedInput).toHaveValue("one\ntwo\nthree")
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(refusedForm).not.toHaveAttribute("data-expanded"))
    await userEvent.clear(refusedInput)
  },
}

export const Expansion: Story = {
  parameters: storyDocumentation("Plain and rich inputs retain rounded corners as they grow, scroll at their height cap, and reveal Expand at three lines. Expansion fills the positioned chat pane without replacing the input; Minimize or Escape restores its compact size and preserves the draft. Large rich-editor pastes become inline text chips."),
  render: () => <ExpansionExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    for (const kind of ["plain", "rich", "markdown"] as const) {
      const pane = canvas.getByTestId(`${kind}-pane`)
      const controls = within(pane)
      const input = controls.getByRole("textbox")
      const form = controls.getByRole("form")
      const read = () => input instanceof HTMLTextAreaElement ? input.value : input.textContent
      await userEvent.click(input)
      await userEvent.type(input, "one")
      const beforeGrowth = form.getBoundingClientRect()
      const scrollHost = canvas.getByTestId("composer-scroll-host")
      const beforeScroll = scrollHost.scrollTop
      await userEvent.type(input, "{Enter}two{Enter}three")
      await waitFor(() => expect(form.getBoundingClientRect().height).toBeGreaterThan(beforeGrowth.height))
      expect(form.getBoundingClientRect().bottom).toBeCloseTo(beforeGrowth.bottom, 0)
      expect(scrollHost.scrollTop).toBeCloseTo(beforeScroll, 0)
      await waitFor(() => expect(controls.getByRole("button", { name: "Expand composer" })).toBeVisible())
      expect(input.getBoundingClientRect().top - form.getBoundingClientRect().top).toBeLessThan(20)
      expect(parseFloat(getComputedStyle(form).borderTopLeftRadius)).toBeGreaterThan(0)
      await userEvent.click(controls.getByRole("button", { name: "Expand composer" }))
      await waitFor(() => expect(form.getBoundingClientRect().height).toBeCloseTo(pane.clientHeight, 0))
      expect(form.getBoundingClientRect().width).toBeCloseTo(pane.clientWidth, 0)
      expect(read()).toContain("three")
      await userEvent.keyboard("{Escape}")
      await waitFor(() => expect(form).not.toHaveAttribute("data-expanded"))
      await userEvent.clear(input)
      await waitFor(() => expect(controls.queryByRole("button", { name: "Expand composer" })).toBeNull())
      if (kind !== "plain") {
        await userEvent.click(input)
        await userEvent.paste("a long pasted paragraph ".repeat(20))
        expect(input.querySelector('[data-kind="pasted-text"]')).not.toBeNull()
        expect(input.clientHeight).toBeLessThan(80)
        await userEvent.clear(input)
      }
      await userEvent.type(input, Array.from({ length: 30 }, (_, i) => `line ${i}`).join("{Enter}"))
      expect(input.clientHeight).toBeLessThanOrEqual(240)
      expect(input.scrollHeight).toBeGreaterThan(input.clientHeight)
      await userEvent.clear(input)
    }
    const chat = canvas.getByTestId("chat-growth-pane")
    const input = within(chat).getByRole("textbox", { name: "Message" })
    const form = chat.querySelector<HTMLFormElement>('[data-slot="pill-composer"]')!
    await userEvent.click(input)
    await userEvent.type(input, "first")
    const beforeGrowth = form.getBoundingClientRect()
    const scrollHost = canvas.getByTestId("composer-scroll-host")
    const beforeScroll = scrollHost.scrollTop
    await userEvent.type(input, "{Shift>}{Enter}{/Shift}second{Shift>}{Enter}{/Shift}third")
    await waitFor(() => expect(form.getBoundingClientRect().height).toBeGreaterThan(beforeGrowth.height))
    expect(form.getBoundingClientRect().bottom).toBeCloseTo(beforeGrowth.bottom, 0)
    expect(scrollHost.scrollTop).toBeCloseTo(beforeScroll, 0)
    expect(form.getBoundingClientRect().top).toBeLessThan(beforeGrowth.top)
    const expand = form.querySelector<HTMLElement>('[data-slot="pill-composer-expand-control"]')!
    expect(expand.getBoundingClientRect().top - form.getBoundingClientRect().top).toBeLessThan(10)
    await userEvent.clear(input)
  },
}

export const SentMarkdown: Story = {
  parameters: storyDocumentation("Sent Markdown retains line breaks, lists, and fenced code, including text beside inline attachment chips."),
  render: () => {
    const text = "First line\nSecond line\n\n&nbsp;\n\n```text\nexample code\n```\n\n- first item\n- second item"
    return <div className="flex max-w-xl flex-col gap-4">
      <DemoBubble message={{ id: 1, role: "user", text }} onOpenAttachments={() => {}} />
      <DemoBubble message={{ id: 2, role: "user", text, parts: [{ type: "chip", chip: { id: "skill", label: "Skill Creator", textValue: "Skill Creator" } }, { type: "text", text }] }} onOpenAttachments={() => {}} />
      <BubbleParts parts={[{ type: "text", text: "**Hello " }, { type: "chip", chip: { id: "inline", label: "Inline chip", textValue: "Inline chip" } }, { type: "text", text: " world**" }]} />
      <div data-testid="inline-code-chip"><BubbleParts parts={[{ type: "text", text: "`Hello " }, { type: "chip", chip: { id: "code-chip", label: "Code chip", textValue: "Payload" } }, { type: "text", text: " world`" }]} /></div>
    </div>
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    expect(canvas.getByTestId("inline-code-chip").querySelector("code [data-slot=bubble-chip]")).toHaveTextContent("Code chip")
    expect(canvas.getByTestId("inline-code-chip")).not.toHaveTextContent("nessa-chip.invalid")
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-slot="code-block"]').length).toBe(2))
    expect(canvasElement.querySelectorAll("li").length).toBe(4)
    expect(canvasElement.textContent).not.toContain("&nbsp;")
    expect(canvasElement.querySelector('[data-slot="bubble-chip"]')).toHaveTextContent("Skill Creator")
    expect(canvasElement.querySelector("strong [data-slot=bubble-chip]")).toHaveTextContent("Inline chip")
    await waitFor(() => {
      for (const row of canvasElement.querySelectorAll('[data-slot="chat-message"]')) expect(getComputedStyle(row).opacity).toBe("1")
    })
    for (const paragraph of [...canvasElement.querySelectorAll("p")].filter((node) => node.textContent?.includes("First line"))) {
      expect(paragraph.textContent).toContain("First line\nSecond line")
      expect(getComputedStyle(paragraph).whiteSpace).toBe("pre-wrap")
    }
  },
}

export const EditMarkdown: Story = {
  parameters: storyDocumentation("Edit a sent message with live Markdown, code highlighting, and retained chips. Editing stays inside the message bubble. Enter commits, Shift+Enter adds a line, and Escape or clicking away discards changes."),
  render: () => <EditableMarkdownExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole("button", { name: "Edit draft" }))
    const editor = await canvas.findByRole("textbox", { name: "Edit message" })
    await waitFor(() => expect(editor.querySelector("h2")).toHaveTextContent("Heading"))
    expect(canvas.queryByRole("button", { name: "Save" })).toBeNull()
    expect(canvas.queryByRole("button", { name: "Cancel" })).toBeNull()
    expect(editor.closest('[data-slot="chat-bubble"]')).not.toBeNull()
    expect(getComputedStyle(editor).fontSize).toBe(getComputedStyle(editor.closest('[data-slot="chat-bubble"]')!).fontSize)
    expect(editor.querySelector("li")).toHaveTextContent("First")
    expect(editor.querySelector("pre code")).toHaveTextContent("const value = 1")
    expect(editor.querySelector("strong [data-chip-id=edit-skill]")).toHaveTextContent("Skill")
    editor.dispatchEvent(new KeyboardEvent("keydown", { key: "z", metaKey: true, bubbles: true, cancelable: true }))
    expect(editor.querySelector("h2")).toHaveTextContent("Heading")
    await userEvent.keyboard("{Enter}")
    expect(canvas.getByTestId("saved-edit")).toHaveTextContent("## Heading")
    expect(canvas.getByTestId("saved-edit")).toHaveTextContent("```js")
    expect(canvas.getByTestId("saved-edit").textContent).toContain("**Hello Skill world**")
    await userEvent.click(canvas.getByRole("button", { name: "Edit draft" }))
    await userEvent.keyboard("{Escape}")
    expect(canvas.queryByRole("textbox", { name: "Edit message" })).toBeNull()
    await userEvent.click(canvas.getByRole("button", { name: "Edit draft" }))
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}discard me")
    expect(canvas.getByRole("textbox", { name: "Edit message" })).toHaveTextContent("discard me")
    await userEvent.click(canvas.getByTestId("saved-edit"))
    expect(canvas.queryByRole("textbox", { name: "Edit message" })).toBeNull()
    expect(canvas.getByTestId("saved-edit")).not.toHaveTextContent("discard me")
  },
}

/** Keeps saving and discarding visible for the message-editing example. */
function EditableMarkdownExample({ pasted = false }: { pasted?: boolean }) {
  const text = "## Heading\n\n- First\n\n```js\nconst value = 1\n```\n\n**Hello "
  const [message, setMessage] = React.useState<DemoMessage>(pasted ? { id: 1, role: "user", text: "", pasted: { "edit-paste": "Original pasted payload" }, parts: [{ type: "chip", chip: { ...{ className: "font-medium text-(--nessa-chat-accent-ink)" }, id: "edit-paste", kind: "pasted-text", label: "Pasted text (23 chars)", textValue: "" } }] } : { id: 1, role: "user", text: `${text}Skill world**`, parts: [{ type: "text", text }, { type: "chip", chip: { id: "edit-skill", label: "Skill", textValue: "Skill" } }, { type: "text", text: " world**" }] })
  const [editing, setEditing] = React.useState(false)
  const [saveCount, setSaveCount] = React.useState(0)
  return <div className="w-full max-w-xl">
    {editing ? <DemoMessageEditor message={message} onSave={(content) => { setSaveCount((count) => count + 1); setMessage({ ...message, text: content.text, parts: content.parts }); setEditing(false) }} onCancel={() => setEditing(false)} /> : <Button onClick={() => setEditing(true)}>Edit draft</Button>}
    <pre data-testid="saved-edit" className="whitespace-pre-wrap">{message.text}</pre>
    {pasted && <pre data-testid="saved-pasted">{JSON.stringify({ parts: message.parts, pasted: message.pasted, saveCount })}</pre>}
  </div>
}


export const EditPastedText: Story = {
  parameters: storyDocumentation("Pasted-text chips remain visible inside the message bubble during editing and retain their original payload when saved."),
  render: () => <EditableMarkdownExample pasted />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole("button", { name: "Edit draft" }))
    const editor = await canvas.findByRole("textbox", { name: "Edit message" })
    const chip = editor.querySelector<HTMLElement>('[data-slot="chat-composer-chip"]')!
    expect(chip).toHaveTextContent("Pasted text (23 chars)")
    expect(getComputedStyle(chip).color).toBe(getComputedStyle(editor).color)
    await waitFor(() => expect(editor).toHaveFocus())
    await userEvent.keyboard("{Enter}")
    expect(canvas.queryByRole("textbox", { name: "Edit message" })).toBeNull()
    const saved = JSON.parse(canvas.getByTestId("saved-pasted").textContent!)
    expect(saved.saveCount).toBe(1)
    expect(saved.parts).toHaveLength(1)
    expect(saved.parts[0].chip.id).toBe("edit-paste")
    expect(saved.pasted["edit-paste"]).toBe("Original pasted payload")
    await userEvent.click(canvas.getByRole("button", { name: "Edit draft" }))
    expect(canvas.getByRole("textbox", { name: "Edit message" })).toHaveTextContent("Pasted text (23 chars)")
    await userEvent.keyboard("{Escape}")
  },
}

export const PastedTextViewer: Story = {
  parameters: storyDocumentation("Open a pasted-text chip to read its original content in a sheet titled Pasted text."),
  render: () => <PlaygroundExample />,
  play: async ({ canvasElement }) => {
    if (!canvasElement.ownerDocument.defaultView?.navigator.webdriver) return
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(canvas.getByRole("textbox", { name: "Message" }))
    const pasted = "Original pasted text. ".repeat(20)
    await userEvent.paste(pasted)
    const chip = await canvas.findByText(`Pasted text (${pasted.length} chars)`)
    await userEvent.click(chip)
    const sheet = await body.findByRole("dialog", { name: "Pasted text" })
    expect(within(sheet).getByText(pasted.trim())).toBeInTheDocument()
    expect(within(sheet).queryByText("Annotations")).toBeNull()
    await userEvent.click(within(sheet).getByRole("button", { name: "Done" }))
    await waitFor(() => expect(body.queryByRole("dialog", { name: "Pasted text" })).toBeNull())
  },
}


export const SideActions: Story = {
  parameters: storyDocumentation("User controls sit left of the bubble; AI controls sit right. Long chip labels stay contained in narrow panes."),
  render: () => <DemoMessageActionScope className="flex w-60 max-w-full flex-col gap-2">
    <DemoBubble onEditStart={() => {}} onOpenAttachments={() => {}} message={{ id: 1, role: "user", text: "", parts: [{ type: "chip", chip: { id: "narrow-paste", label: "Pasted text (3398 chars)", kind: "pasted-text", textValue: "" } }] }} />
    <DemoBubble onOpenAttachments={() => {}} message={{ id: 2, role: "assistant", text: "Here is the reply." }} />
  </DemoMessageActionScope>,
  play: async ({ canvasElement }) => {
    const rows = [...canvasElement.querySelectorAll<HTMLElement>('[data-slot="chat-message"]')]
    await waitFor(() => { for (const row of rows) expect(getComputedStyle(row).opacity).toBe("1") })
    for (const row of rows) {
      const actions = row.querySelector<HTMLElement>('[data-slot="chat-message-actions"]')!
      const bubble = row.querySelector<HTMLElement>('[aria-label^="Reply to:"]')!
      const a = actions.getBoundingClientRect(), b = bubble.getBoundingClientRect()
      if (row.dataset.tone === "sent") expect(a.right).toBeLessThanOrEqual(b.left)
      else expect(a.left).toBeGreaterThanOrEqual(b.right)
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1)
    }
    const chip = canvasElement.querySelector<HTMLElement>('[data-slot="bubble-chip"]')!
    expect(chip.getBoundingClientRect().right).toBeLessThanOrEqual(rows[0].getBoundingClientRect().right)
    if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
      const actions = rows.map((row) => row.querySelector<HTMLElement>('[data-slot="chat-message-actions"]')!)
      const copy = within(actions[0]).getByRole("button", { name: "Copy" })
      // Pointer movement must not hide keyboard focus; activation hands off ownership.
      copy.focus()
      await userEvent.keyboard("{Escape}")
      await waitFor(() => expect(getComputedStyle(actions[0]).opacity).toBe("1"))
      await userEvent.hover(rows[1])
      await waitFor(() => {
        expect(getComputedStyle(actions[0]).opacity).toBe("1")
        expect(getComputedStyle(actions[1]).opacity).toBe("0")
      })
      expect(copy).toHaveFocus()
      // Keyboard input takes ownership again without blurring the control.
      await userEvent.keyboard("{Escape}")
      await waitFor(() => {
        expect(getComputedStyle(actions[0]).opacity).toBe("1")
        expect(getComputedStyle(actions[1]).opacity).toBe("0")
      })
      await userEvent.pointer({ target: rows[1], keys: "[MouseLeft]" })
      await waitFor(() => expect(getComputedStyle(actions[0]).opacity).toBe("0"))
      await userEvent.unhover(rows[1])
    }
  },
}


export const ResponseActions: Story = {
  parameters: storyDocumentation("AI responses show Copy and one feedback button on hover. Its menu offers Good response and Bad response; ratings toggle exclusively; Fork in the context menu opens a conversation through that response."),
  render: () => <PlaygroundExample initialMessages={[{ id: 801, role: "user", text: "First question", parts: [{ type: "text", text: "First question " }, { type: "chip", chip: { ...{ icon: <Sparkles /> }, id: "fork-skill", label: "Fork skill", kind: "skill", textValue: "Fork skill" } }] }, { id: 802, role: "assistant", text: "First answer" }, { id: 803, role: "user", text: "Later question" }]} />,
  play: async ({ canvasElement }) => {
    if (!canvasElement.ownerDocument.defaultView?.navigator.webdriver) return
    const canvas = within(canvasElement), body = within(canvasElement.ownerDocument.body)
    const feedback = canvas.getByRole("button", { name: "Give feedback" })
    const [upIcon, downIcon] = Array.from(feedback.querySelectorAll("svg"), (icon) => icon.getBoundingClientRect())
    expect(upIcon.right).toBeLessThanOrEqual(downIcon.left)
    expect(upIcon.bottom).toBeLessThanOrEqual(downIcon.top)
    feedback.focus()
    await userEvent.keyboard("{Enter}")
    await userEvent.click(await body.findByRole("menuitemcheckbox", { name: "Good response" }))
    await waitFor(() => expect(feedback).toHaveAccessibleName("Feedback: Good response"))
    feedback.focus()
    await userEvent.keyboard("{Enter}")
    expect(await body.findByRole("menuitemcheckbox", { name: "Good response" })).toHaveAttribute("aria-checked", "true")
    await userEvent.click(body.getByRole("menuitemcheckbox", { name: "Bad response" }))
    await waitFor(() => expect(feedback).toHaveAccessibleName("Feedback: Bad response"))
    feedback.focus()
    await userEvent.keyboard("{Enter}")
    expect(await body.findByRole("menuitemcheckbox", { name: "Good response" })).toHaveAttribute("aria-checked", "false")
    expect(body.getByRole("menuitemcheckbox", { name: "Bad response" })).toHaveAttribute("aria-checked", "true")
    await userEvent.click(body.getByRole("menuitemcheckbox", { name: "Bad response" }))
    await waitFor(() => expect(feedback).toHaveAccessibleName("Give feedback"))
    feedback.focus()
    await userEvent.keyboard("{Enter}")
    await body.findByRole("menu")
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(feedback).toHaveFocus())
    expect(canvas.queryByRole("button", { name: "Retry this reply" })).toBeNull()
    expect(canvas.queryByRole("button", { name: "Fork the conversation from here" })).toBeNull()
    await userEvent.pointer({ keys: "[MouseRight]", target: canvas.getByLabelText("Reply to: First answer") })
    await userEvent.click(await body.findByRole("menuitem", { name: "Fork the conversation from here" }))
    await waitFor(() => expect(canvas.getByRole("tab", { name: "Release notes fork" })).toHaveAttribute("aria-selected", "true"))
    expect(canvas.getByLabelText("Reply to: First answer")).toBeInTheDocument()
    expect(canvas.getByRole("button", { name: "Fork skill" })).toBeInTheDocument()
    expect(canvas.queryByLabelText("Reply to: Later question")).toBeNull()
    await userEvent.click(canvas.getByRole("tab", { name: "Release notes" }))
    expect(canvas.getByLabelText("Reply to: Later question")).toBeInTheDocument()
    await waitFor(() => { for (const row of canvasElement.querySelectorAll('[data-slot="chat-message"]')) expect(getComputedStyle(row).opacity).toBe("1") })
  },
}

export const WithoutResizeReports: Story = {
  tags: ["cross-engine"],
  parameters: storyDocumentation(
    "The pill measured with a `ResizeObserver` that never reports, as WebKit sometimes does. When its frame narrows the draft wraps onto a second line, and once a web font lands the pill still takes its multi-line shape, because it counts the input's lines through the shared size observer.",
  ),
  beforeEach: silenceResizeObserver,
  render: () => (
    <WidenableFrame startWide wideClassName="w-[40rem]" narrowClassName="w-48">
      <PillComposer onSubmit={(event) => event.preventDefault()}>
        <PillComposerRow>
          <ChatComposerInput
            defaultValue="Summarise the release notes for the composer"
            className="self-center"
          />
        </PillComposerRow>
      </PillComposer>
    </WidenableFrame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const pill = canvasElement.querySelector<HTMLElement>(
      '[data-slot="pill-composer"]',
    )!
    await settleMeasurements(canvasElement)
    await expect(pill).not.toHaveAttribute("data-multiline")
    await userEvent.click(canvas.getByRole("button", { name: "Narrow the frame" }))
    announceFontLoaded(canvasElement)
    await waitFor(() => expect(pill).toHaveAttribute("data-multiline", "true"))
  },
}
