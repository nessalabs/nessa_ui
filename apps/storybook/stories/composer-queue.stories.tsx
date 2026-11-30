import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test"
import {
  ChatComposer,
  ChatComposerAction,
  ChatComposerActions,
  ChatComposerFooter,
  ChatComposerInput,
  ChatComposerSubmit,
  ComposerDeliveryMode,
  ComposerQueue,
  ComposerQueueBadge,
  ComposerQueueItem,
  Sheet,
  SheetAction,
  SheetBody,
  SheetExpand,
  SheetHandle,
  SheetHeader,
  SheetTitle,
  type ComposerDeliveryModeValue,
} from "@nessalabs/ui"
import { Mic, Plus } from "lucide-react"

import { storyDocumentation } from "./story-documentation"
import { waitForSettled } from "./finish-story-transitions"

function QueueExample({ withComposer = false }: { withComposer?: boolean }) {
  const [items, setItems] = React.useState([
    { id: "one", content: "Compare the interaction states against the reference" },
    { id: "two", content: "Then verify the compact layout at a narrow width" },
  ])
  const [mode, setMode] = React.useState<ComposerDeliveryModeValue>("queue")
  const [status, setStatus] = React.useState("Two messages pending")

  return (
    <div className="grid w-[min(60rem,calc(100vw-2rem))] gap-2 rounded-[2rem] bg-background p-8">
      <p className="sr-only" role="status">{status}</p>
      <ComposerQueue
        itemIds={items.map((item) => item.id)}
        onReorder={(nextIds) => {
          const itemsById = new Map(items.map((item) => [item.id, item]))
          setItems(nextIds.flatMap((id) => itemsById.get(id) ?? []))
          setStatus("Pending messages reordered")
        }}
      >
        {items.map((item) => (
          <ComposerQueueItem
            key={item.id}
            id={item.id}
            itemLabel={item.content}
            onSteer={() => setStatus(`Steering: ${item.content}`)}
            onRemove={() => {
              setItems((current) => current.filter((candidate) => candidate.id !== item.id))
              setStatus("Pending message removed")
            }}
            onMore={() => setStatus(`More actions for: ${item.content}`)}
          >
            {item.content}
          </ComposerQueueItem>
        ))}
      </ComposerQueue>
      {withComposer ? (
        <ChatComposer size="compact" onSubmit={(event) => event.preventDefault()}>
          <ChatComposerInput placeholder="Add a follow-up" />
          <ChatComposerFooter>
            <ChatComposerActions>
              <ChatComposerAction aria-label="Add attachment">
                <Plus aria-hidden="true" />
              </ChatComposerAction>
              <ComposerDeliveryMode value={mode} onValueChange={setMode} />
            </ChatComposerActions>
            <ChatComposerActions>
              <ChatComposerAction aria-label="Start voice input">
                <Mic aria-hidden="true" />
              </ChatComposerAction>
              <ChatComposerSubmit />
            </ChatComposerActions>
          </ChatComposerFooter>
        </ChatComposer>
      ) : null}
    </div>
  )
}

/**
 * Keeps the machine's own window events out of a drag.
 *
 * dnd-kit cancels an in-flight drag — keyboard and pointer alike — on a window
 * `resize` or `visibilitychange`, which is the right thing for a real user:
 * the page moved under the drag, so the drag is no longer about what it
 * started on. It is also nothing these stories are about, and nothing they
 * control. A machine running several browser instances at once fires both
 * events on its own schedule, which is how the keyboard reorder came to
 * announce `Cancelled moving pending message` in CI on the touch instance
 * while passing on the pointer instance in the same run.
 *
 * Stopping them at the capture phase, before the sensor's own listener is
 * added, leaves every drag under the test's control. A cancel a story means to
 * make still arrives: Escape reaches the sensor as a key, and a pointer cancel
 * as a pointer event, neither of which is a window interruption.
 */
function ignoreWindowInterruptions() {
  const swallow = (event: Event) => event.stopImmediatePropagation()
  window.addEventListener("resize", swallow, true)
  window.addEventListener("visibilitychange", swallow, true)
  return () => {
    window.removeEventListener("resize", swallow, true)
    window.removeEventListener("visibilitychange", swallow, true)
  }
}

const meta = {
  title: "Conversation/ComposerQueue",
  component: ComposerQueue,
  tags: ["autodocs", "test"],
  args: {
    itemIds: [],
    onReorder: () => undefined,
  },
  beforeEach: () => ignoreWindowInterruptions(),
  parameters: {
    docs: {
      description: {
        component:
          "Pending-message rows for active agent runs, plus a delivery-mode control for choosing whether the next follow-up queues behind the run or steers it immediately. A compact Queued N badge opens a plain sheet of wrapping rows; drag a row onto another to reorder, or promote one to the front. The host owns ordering and delivery semantics.",
      },
    },
  },
} satisfies Meta<typeof ComposerQueue>

export default meta
type Story = StoryObj<typeof meta>

export const PendingMessages: Story = {
  parameters: storyDocumentation(
    "Each row exposes steer, remove, and overflow actions while preserving the queued message as application-owned content.",
  ),
  render: () => <QueueExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const firstHandle = canvas.getByRole("button", {
      name: /reorder compare the interaction states/i,
    })
    firstHandle.focus()
    await userEvent.keyboard("{Enter}")
    await waitFor(() =>
      expect(
        canvasElement.ownerDocument.querySelector('[aria-live="assertive"]'),
      ).toHaveTextContent(
        /pending message compare the interaction states against the reference moved over compare the interaction states against the reference/i,
      ),
    )
    await userEvent.keyboard("{ArrowDown}{Enter}")
    await waitForSettled(canvasElement, () =>
      expect(canvas.getByText("Pending messages reordered")).toBeVisible(),
    )
    await expect(canvas.getAllByRole("listitem")[0]).toHaveTextContent(
      "Then verify the compact layout",
    )
    await userEvent.click(canvas.getAllByRole("button", { name: /^steer /i })[0]!)
    await waitForSettled(canvasElement, () =>
      expect(canvas.getByText(/Steering:/)).toBeVisible(),
    )
    await userEvent.click(
      canvas.getAllByRole("button", { name: /^remove /i })[0]!,
    )
    await expect(canvas.getByText("Pending message removed")).toBeVisible()
  },
}

export const PointerAndTouchSorting: Story = {
  parameters: storyDocumentation(
    "Pointer and touch drags use the same controlled reorder contract as keyboard sorting.",
  ),
  render: () => <QueueExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const dragFirstOverSecond = async (pointerType: "mouse" | "touch") => {
      const handles = canvas.getAllByRole("button", { name: /^reorder /i })
      const firstRect = handles[0]!.getBoundingClientRect()
      const secondRect = handles[1]!.getBoundingClientRect()
      const pointerId = pointerType === "mouse" ? 1 : 2
      fireEvent.pointerDown(handles[0]!, {
        pointerId,
        pointerType,
        isPrimary: true,
        button: 0,
        buttons: 1,
        clientX: firstRect.left + 8,
        clientY: firstRect.top + 8,
      })
      fireEvent.pointerMove(canvasElement.ownerDocument, {
        pointerId,
        pointerType,
        isPrimary: true,
        buttons: 1,
        clientX: secondRect.left + 8,
        clientY: secondRect.top + 8,
      })
      fireEvent.pointerMove(canvasElement.ownerDocument, {
        pointerId,
        pointerType,
        isPrimary: true,
        buttons: 1,
        clientX: secondRect.left + 8,
        clientY: secondRect.bottom - 2,
      })
      fireEvent.pointerUp(canvasElement.ownerDocument, {
        pointerId,
        pointerType,
        isPrimary: true,
        button: 0,
        clientX: secondRect.left + 8,
        clientY: secondRect.bottom - 2,
      })
    }

    await dragFirstOverSecond("mouse")
    await waitFor(() =>
      expect(canvas.getAllByRole("listitem")[0]).toHaveTextContent(
        "Then verify the compact layout",
      ),
    )
    await dragFirstOverSecond("touch")
    await waitFor(() =>
      expect(canvas.getAllByRole("listitem")[0]).toHaveTextContent(
        "Compare the interaction states",
      ),
    )
  },
}

export const IndependentQueueIdentities: Story = {
  parameters: storyDocumentation(
    "Independent queue instances may reuse host-local sortable IDs without emitting duplicate global DOM IDs.",
  ),
  render: () => (
    <div className="grid w-[min(60rem,calc(100vw-2rem))] gap-4 rounded-[2rem] bg-background p-8">
      {(["Primary queue message", "Secondary queue message"] as const).map(
        (label) => (
          <ComposerQueue key={label} itemIds={["one"]} onReorder={() => undefined}>
            <ComposerQueueItem id="one" itemLabel={label}>
              {label}
            </ComposerQueueItem>
          </ComposerQueue>
        ),
      )}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getAllByRole("list", { name: "Pending messages" })).toHaveLength(2)
    await expect(canvas.getAllByRole("listitem")).toHaveLength(2)
    for (const item of canvas.getAllByRole("listitem")) {
      await expect(item).not.toHaveAttribute("id")
    }
  },
}

export const ActiveRunComposition: Story = {
  parameters: storyDocumentation(
    "Compose the queue above a compact ChatComposer during an active run; switching delivery mode changes host intent without disabling text entry.",
  ),
  render: () => <QueueExample withComposer />,
}

function QueuedSheetExample() {
  const [open, setOpen] = React.useState(false)
  const [items, setItems] = React.useState([
    {
      id: "one",
      content:
        "We also need this all conversations view for that which will be triggered with / history",
    },
    {
      id: "two",
      content:
        "So add components for that and then show in demo video of what you built for each",
    },
  ])
  return (
    <div className="relative h-[28rem] w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-[2rem] bg-background p-4">
      <ComposerQueueBadge
        count={items.length}
        onClick={() => setOpen(true)}
        aria-label={`Queued ${items.length}`}
      />
      {open ? (
        <Sheet label="Queued" onClose={() => setOpen(false)}>
          <SheetHandle />
          <SheetHeader>
            <SheetExpand />
            <SheetTitle>Queued</SheetTitle>
            <SheetAction>Done</SheetAction>
          </SheetHeader>
          <SheetBody className="px-0">
            <ComposerQueue
              appearance="plain"
              itemIds={items.map((item) => item.id)}
              onReorder={(nextIds) => {
                const itemsById = new Map(items.map((item) => [item.id, item]))
                setItems(nextIds.flatMap((id) => itemsById.get(id) ?? []))
              }}
            >
              {items.map((item) => (
                <ComposerQueueItem
                  key={item.id}
                  id={item.id}
                  itemLabel={item.content}
                  onPromote={() =>
                    setItems((current) => {
                      const next = current.filter(
                        (candidate) => candidate.id !== item.id,
                      )
                      const moved = current.find(
                        (candidate) => candidate.id === item.id,
                      )
                      return moved ? [moved, ...next] : next
                    })
                  }
                  onRemove={() =>
                    setItems((current) =>
                      current.filter((candidate) => candidate.id !== item.id),
                    )
                  }
                >
                  {item.content}
                </ComposerQueueItem>
              ))}
            </ComposerQueue>
          </SheetBody>
        </Sheet>
      ) : null}
    </div>
  )
}

export const QueuedSheet: Story = {
  parameters: storyDocumentation(
    "The compact Queued N pill opens a sheet of wrapping follow-ups. Drag one row onto another to reorder; each row can also promote to the front or be removed. Expand fills the ancestor and Minimize restores the drawer.",
  ),
  render: () => <QueuedSheetExample />,
  play: async ({ canvasElement }) => {
    if (!canvasElement.ownerDocument.defaultView?.navigator.webdriver) return
    const canvas = within(canvasElement)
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
      canvas.getByRole("list", { name: "Pending messages" }),
    ).toHaveAttribute("data-appearance", "plain")
    const queue = canvas.getByRole("list", { name: "Pending messages" })
    const firstHandle = canvas.getByRole("button", {
      name: /reorder we also need this all conversations/i,
    })
    firstHandle.focus()
    await userEvent.keyboard("{Enter}{ArrowDown}{Enter}")
    await expect(within(queue).getAllByRole("listitem")[0]).toHaveTextContent(
      "So add components for that",
    )
    const dialog = canvas.getByRole("dialog", { name: "Queued" })
    await userEvent.click(canvas.getByRole("button", { name: "Expand" }))
    await expect(dialog).toHaveAttribute("data-expanded", "true")
    await userEvent.click(canvas.getByRole("button", { name: "Minimize" }))
    await expect(dialog).toHaveAttribute("data-expanded", "false")
    await userEvent.click(
      canvas.getAllByRole("button", { name: /^promote /i })[1]!,
    )
    await expect(within(queue).getAllByRole("listitem")[0]).toHaveTextContent(
      "We also need this all conversations",
    )
    await userEvent.click(canvas.getAllByRole("button", { name: /^remove /i })[0]!)
    await userEvent.click(canvas.getByRole("button", { name: "Done" }))
    await waitForSettled(canvasElement, () =>
      expect(canvas.getByRole("button", { name: "Queued 1" })).toBeVisible(),
    )
  },
}
