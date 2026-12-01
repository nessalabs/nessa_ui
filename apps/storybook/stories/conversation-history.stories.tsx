import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { Archive, Trash2 } from "lucide-react"
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test"
import {
  ConversationHistory,
  type ConversationHistoryAction,
  type ConversationHistoryEntry,
} from "@nessalabs/ui"

import { storyDocumentation } from "./story-documentation"
import { waitForSettled } from "./finish-story-transitions"

const catalog: ConversationHistoryEntry[] = [
  {
    id: "agent-message",
    title: "Agent message package implementation",
    preview: "I'll start by reading the repo workflow…",
    updated: "1m",
    pinned: true,
    project: "nessalabs/nessa_ui",
  },
  {
    id: "audit",
    title: "Repo audit",
    preview: "I'll split that: one agent maps the composer call sites.",
    updated: "12m",
    project: "nessalabs/nessa_ui",
  },
  {
    id: "chat-1",
    title: "Release notes",
    preview: "New conversation",
    updated: "Just now",
  },
]

function HistoryExample() {
  const [query, setQuery] = React.useState("")
  const [value, setValue] = React.useState<string | null>("agent-message")
  const conversations = catalog.filter((entry) => {
    const haystack = `${entry.title} ${entry.preview ?? ""} ${entry.project ?? ""}`
    return haystack.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  })
  return (
    <div className="h-96 w-[min(24rem,calc(100vw-2rem))] rounded-[2rem] bg-background p-4">
      <ConversationHistory
        conversations={conversations}
        value={value}
        onValueChange={setValue}
        query={query}
        onQueryChange={setQuery}
      />
    </div>
  )
}

const meta = {
  title: "Conversation/ConversationHistory",
  component: ConversationHistory,
  tags: ["autodocs", "test"],
  args: {
    conversations: catalog,
  },
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A searchable roster of conversations: host-owned rows with a project-seeded RandomAvatar (same project, same painting), title, preview, project, pin, and relative time. Selecting a row reports its id. Optional row actions open in a menu from a right-click, the context-menu key, or Shift+F10; rows never swipe.",
      },
    },
  },
} satisfies Meta<typeof ConversationHistory>

export default meta
type Story = StoryObj<typeof meta>

export const Playground: Story = {
  parameters: storyDocumentation(
    "Search narrows the roster. Selecting a row marks it aria-current. Conversations that share a project share a RandomAvatar painting; a row with no project falls back to its id. An empty query shows every conversation the host passed.",
  ),
  render: () => <HistoryExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const list = canvas.getByRole("list", { name: "Conversations" })
    await expect(within(list).getAllByRole("button")).toHaveLength(3)
    const selected = canvas.getByRole("button", {
      name: /agent message package implementation/i,
    })
    await expect(selected).toHaveAccessibleName(/pinned/i)
    await expect(selected).toHaveAttribute("aria-current", "true")
    // Current conversation metadata must not leave a second row looking hovered.
    await expect(getComputedStyle(selected).backgroundColor).toBe("rgba(0, 0, 0, 0)")
    const agentAvatar = selected.querySelector("[data-slot=random-avatar]")
    const auditAvatar = canvas
      .getByRole("button", { name: /repo audit/i })
      .querySelector("[data-slot=random-avatar]")
    const releaseAvatar = canvas
      .getByRole("button", { name: /release notes/i })
      .querySelector("[data-slot=random-avatar]")
    await expect(agentAvatar).toBeTruthy()
    await expect(auditAvatar).toBeTruthy()
    await expect(releaseAvatar).toBeTruthy()
    await expect(agentAvatar).toHaveAttribute(
      "data-figure",
      auditAvatar!.getAttribute("data-figure"),
    )
    await expect(releaseAvatar).not.toHaveAttribute(
      "data-figure",
      agentAvatar!.getAttribute("data-figure"),
    )
    const search = canvas.getByRole("searchbox", {
      name: "Search conversations",
    })
    await userEvent.type(search, "audit")
    await expect(within(list).getAllByRole("button")).toHaveLength(1)
    await waitForSettled(canvasElement, () =>
      expect(canvas.getByRole("button", { name: /repo audit/i })).toBeVisible(),
    )
    await userEvent.clear(search)
    await userEvent.click(canvas.getByRole("button", { name: /release notes/i }))
    await expect(
      canvas.getByRole("button", { name: /release notes/i }),
    ).toHaveAttribute("aria-current", "true")
  },
}

const actionCatalog: ConversationHistoryEntry[] = [
  ...catalog,
  {
    id: "tokens",
    title: "Motion token audit",
    preview: "Every settle now reads the duration token.",
    updated: "2h",
    project: "nessalabs/nessa_ui",
  },
]

// Delete is destructive, so it asks again in the menu before it runs.
const rowActionList: readonly ConversationHistoryAction[] = [
  { id: "archive", label: "Archive", icon: <Archive /> },
  { id: "delete", label: "Delete", icon: <Trash2 />, tone: "destructive" },
]

function RowActionsExample() {
  const [conversations, setConversations] = React.useState(actionCatalog)
  const [value, setValue] = React.useState<string | null>("agent-message")
  const [log, setLog] = React.useState<readonly string[]>([])
  return (
    <div className="flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3">
      <div className="h-96 rounded-[2rem] bg-background p-4">
        <ConversationHistory
          conversations={conversations}
          value={value}
          onValueChange={setValue}
          rowActions={() => rowActionList}
          onRowAction={(conversationId, actionId) => {
            setLog((entries) => [...entries, `${actionId}:${conversationId}`])
            setConversations((current) =>
              current.filter((conversation) => conversation.id !== conversationId),
            )
          }}
        />
      </div>
      <output
        aria-label="Row actions fired"
        className="min-h-5 px-4 font-sans nessa-text-1 text-muted-foreground"
      >
        {log.join(", ")}
      </output>
    </div>
  )
}

function rowOf(item: HTMLElement) {
  return item.closest<HTMLElement>("[data-slot=conversation-history-row]")!
}

/** Where each row and its button sit, to show nothing slid. */
function places(list: HTMLElement) {
  return [...list.querySelectorAll<HTMLElement>("[data-slot=conversation-history-item]")]
    .map((item) => {
      const box = item.getBoundingClientRect()
      return `${Math.round(box.left)},${Math.round(box.width)}`
    })
    .join(" ")
}

export const RowActions: Story = {
  parameters: storyDocumentation(
    "Rows given `rowActions` have a menu of them: right-click a row, or press the context-menu key or Shift+F10 on a focused one. Rows never swipe: a sideways trackpad swipe, a mouse drag, or a touch drag moves no row and uncovers nothing. Delete is destructive, so choosing it once turns the item into Confirm delete and keeps the menu open; a second choice deletes, and closing the menu backs out. When an action removes the focused row, focus moves to the row in its place.",
  ),
  render: () => <RowActionsExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const log = canvas.getByRole("status", { name: "Row actions fired" })
    const list = canvas.getByRole("list", { name: "Conversations" })
    const audit = canvas.getByRole("button", { name: /^repo audit/i })

    // A sideways trackpad swipe and a sideways drag move no row, uncover
    // nothing, and run nothing.
    const before = places(list)
    for (const deltaX of [4, 12, 30, 40, 30, 12, 4, -40, -30])
      audit.dispatchEvent(
        new WheelEvent("wheel", { deltaX, bubbles: true, cancelable: true }),
      )
    const box = audit.getBoundingClientRect()
    const pointer = { pointerId: 7, pointerType: "touch", isPrimary: true }
    const y = box.top + box.height / 2
    fireEvent.pointerDown(audit, { ...pointer, button: 0, buttons: 1, clientX: box.right - 20, clientY: y })
    fireEvent.pointerMove(audit, { ...pointer, buttons: 1, clientX: box.left + 20, clientY: y })
    fireEvent.pointerUp(audit, { ...pointer, button: 0, clientX: box.left + 20, clientY: y })
    await expect(places(list)).toBe(before)
    await expect(page.queryByRole("menu")).toBeNull()
    await expect(canvasElement.querySelector("[data-slot*=swipe]")).toBeNull()
    await expect(log).toHaveTextContent("")

    // Shift+F10 on a focused row opens its menu; Archive runs at once and
    // focus moves to the row that took its place.
    audit.focus()
    await userEvent.keyboard("{Shift>}{F10}{/Shift}")
    const auditMenu = await page.findByRole("menu", { name: "Actions for Repo audit" })
    await userEvent.click(within(auditMenu).getByRole("menuitem", { name: "Archive" }))
    await waitFor(() => expect(log).toHaveTextContent("archive:audit"))
    await waitFor(() => expect(page.queryByRole("menu")).toBeNull())
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: /^release notes/i })).toHaveFocus(),
    )

    // Right-click: Delete asks again and keeps the menu open; closing the
    // menu backs out, so reopening shows Delete again.
    const notes = canvas.getByRole("button", { name: /^release notes/i })
    fireEvent.contextMenu(notes, { clientX: 40, clientY: notes.getBoundingClientRect().top + 8 })
    let menu = await page.findByRole("menu", { name: "Actions for Release notes" })
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Delete" }))
    await expect(within(menu).getByRole("menuitem", { name: "Confirm delete" })).toBeVisible()
    await expect(log).toHaveTextContent(/^archive:audit$/)
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(page.queryByRole("menu")).toBeNull())
    fireEvent.contextMenu(notes, { clientX: 40, clientY: notes.getBoundingClientRect().top + 8 })
    menu = await page.findByRole("menu", { name: "Actions for Release notes" })
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Delete" }))
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Confirm delete" }))
    await waitFor(() => expect(log).toHaveTextContent("archive:audit, delete:chat-1"))
    await waitFor(() => expect(page.queryByRole("menu")).toBeNull())
    await expect(rowOf(canvas.getByRole("button", { name: /^motion token audit/i }))).toBeVisible()
  },
}
