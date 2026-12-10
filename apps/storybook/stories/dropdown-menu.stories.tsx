import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, userEvent, waitFor, within } from "storybook/test"
import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@nessalabs/ui"
import {
  Archive,
  CircleArrowRight,
  CircleCheck,
  CircleDashed,
  CircleSlash,
  CircleX,
  Contrast,
  Copy,
  PencilLine,
  Share2,
  Trash2,
} from "lucide-react"

import { storyDocumentation } from "./story-documentation"
import { waitForSettled } from "./finish-story-transitions"

const meta = {
  title: "Primitives/DropdownMenu",
  component: DropdownMenu,
  tags: ["autodocs", "test"],
  parameters: {
    docs: {
      description: {
        component:
          "A composable action menu on the popover surface. The trigger projects onto any Nessa button; the content composes groups with labels, plain items, checkbox and radio items with a trailing check, separators, shortcut hints, and nested submenus. The accent wash always means \"this row is under the pointer or keyboard\" — checked state is shown only by the item indicators.",
      },
    },
  },
} satisfies Meta<typeof DropdownMenu>

export default meta
type Story = StoryObj<typeof meta>

function TraceActionsMenu() {
  const [pinned, setPinned] = React.useState(true)
  const [notify, setNotify] = React.useState(false)
  const [visibility, setVisibility] = React.useState("team")
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          Trace actions
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Trace</DropdownMenuLabel>
          <DropdownMenuItem>
            <PencilLine aria-hidden="true" />
            Rename
            <DropdownMenuShortcut>⌘R</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem>
            <Copy aria-hidden="true" />
            Duplicate
            <DropdownMenuShortcut>⌘D</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Preferences</DropdownMenuLabel>
          <DropdownMenuCheckboxItem checked={pinned} onCheckedChange={setPinned}>
            Pinned to sidebar
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem checked={notify} onCheckedChange={setNotify}>
            Notify on completion
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Share2 aria-hidden="true" />
            Share with
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={visibility} onValueChange={setVisibility}>
              <DropdownMenuRadioItem value="private">Only me</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="team">My team</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="org">Whole organization</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem>
          <Archive aria-hidden="true" />
          Archive
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive">
          <Trash2 aria-hidden="true" />
          Delete trace
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export const Composition: Story = {
  parameters: storyDocumentation(
    "The full composition: labeled groups of plain items with shortcut hints, checkbox items, a submenu holding a radio group, separators between sections, and a destructive item. State for the checkbox and radio items lives with the host.",
  ),
  render: () => <TraceActionsMenu />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    const trigger = canvas.getByRole("button", { name: "Trace actions" })

    await userEvent.click(trigger)
    const menu = await body.findByRole("menu")
    await waitForSettled(canvasElement, () =>
      expect(within(menu).getByText("Rename")).toBeVisible(),
    )

    const pinnedItem = within(menu).getByRole("menuitemcheckbox", {
      name: "Pinned to sidebar",
    })
    await expect(pinnedItem).toHaveAttribute("aria-checked", "true")
    await userEvent.click(pinnedItem)
    await waitFor(() =>
      expect(body.queryByRole("menu")).not.toBeInTheDocument(),
    )

    await userEvent.click(trigger)
    await expect(
      await body.findByRole("menuitemcheckbox", { name: "Pinned to sidebar" }),
    ).toHaveAttribute("aria-checked", "false")

    await userEvent.keyboard("{Escape}")
    await waitFor(() =>
      expect(body.queryByRole("menu")).not.toBeInTheDocument(),
    )
    await waitFor(() => expect(trigger).toHaveFocus())
  },
}

export const ReopenWhileClosing: Story = {
  parameters: storyDocumentation(
    "A press on the trigger while the menu is still fading out opens it again: the press is never lost to the closing menu.",
  ),
  render: () => (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          Trace actions
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="data-[state=closed]:animate-nessa-exit"
        style={{ "--nessa-motion-duration-fast": "4s" } as React.CSSProperties}
      >
        <DropdownMenuItem>Rename</DropdownMenuItem>
        <DropdownMenuItem>Archive</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    const trigger = canvas.getByRole("button", { name: "Trace actions" })

    await userEvent.click(trigger)
    await body.findByRole("menu")
    await userEvent.keyboard("{Escape}")
    await expect(trigger).toHaveAttribute("aria-expanded", "false")
    await expect(body.getByRole("menu", { hidden: true })).toHaveAttribute(
      "data-state",
      "closed",
    )
    await userEvent.click(trigger)
    await waitForSettled(canvasElement, () => {
      expect(trigger).toHaveAttribute("aria-expanded", "true")
      expect(body.getByRole("menu")).toHaveAttribute("data-state", "open")
    })

    await userEvent.keyboard("{Escape}")
    await waitForSettled(canvasElement, () =>
      expect(body.queryByRole("menu")).not.toBeInTheDocument(),
    )
    await waitFor(() => expect(trigger).toHaveFocus())

    await userEvent.click(trigger)
    await body.findByRole("menu")
    await userEvent.pointer({ keys: "[MouseRight]", target: trigger })
    await waitForSettled(canvasElement, () =>
      expect(body.queryByRole("menu")).not.toBeInTheDocument(),
    )
  },
}

export const Submenu: Story = {
  // Cross-engine: portalled layers, typeahead, and focus return.
  tags: ["cross-engine"],
  parameters: storyDocumentation(
    "The nested submenu path: hovering or activating the sub-trigger opens the sub-content beside the menu, here holding a single-select radio group whose selection is marked by the trailing check only.",
  ),
  render: () => <TraceActionsMenu />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(canvas.getByRole("button", { name: "Trace actions" }))
    const subTrigger = await body.findByRole("menuitem", { name: "Share with" })
    await userEvent.click(subTrigger)
    const teamOption = await body.findByRole("menuitemradio", { name: "My team" })
    await expect(teamOption).toHaveAttribute("aria-checked", "true")
    await userEvent.keyboard("{Escape}")
    await waitFor(() =>
      expect(body.queryByRole("menu")).not.toBeInTheDocument(),
    )
  },
}

const statuses = [
  { value: "backlog", label: "Backlog", icon: CircleDashed },
  { value: "next", label: "Next up", icon: CircleArrowRight },
  { value: "progress", label: "In progress", icon: Contrast },
  { value: "blocked", label: "Blocked", icon: CircleSlash },
  { value: "done", label: "Completed", icon: CircleCheck },
  { value: "cancelled", label: "Cancelled", icon: CircleX },
] as const

function StatusMenu() {
  const [status, setStatus] = React.useState<string>("progress")
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          Status
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">
        <DropdownMenuRadioGroup value={status} onValueChange={setStatus}>
          {statuses.map(({ value, label, icon: Icon }, index) => (
            <DropdownMenuRadioItem key={value} value={value}>
              <Icon aria-hidden="true" />
              {label}
              <DropdownMenuShortcut>{index + 1}</DropdownMenuShortcut>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export const IconsChecksAndShortcuts: Story = {
  parameters: storyDocumentation(
    "Every row in one order: its icon leading, the words, then the check for the chosen option and a muted shortcut at the trailing end. The play test pins that order and the 30px row, and checks the shortcut column lines up whether or not a row is checked.",
  ),
  render: () => <StatusMenu />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(canvas.getByRole("button", { name: "Status" }))
    const chosen = await body.findByRole("menuitemradio", { name: "In progress 3" })
    const other = body.getByRole("menuitemradio", { name: "Blocked 4" })
    await expect(chosen).toHaveAttribute("aria-checked", "true")

    const box = (element: Element) => element.getBoundingClientRect()
    const part = (row: HTMLElement, selector: string) => {
      const found = row.querySelector(selector)
      if (!found) throw new Error(`missing ${selector}`)
      return found
    }
    const icon = part(chosen, "svg")
    const check = part(chosen, '[data-slot="dropdown-menu-item-indicator"] svg')
    const shortcut = part(chosen, '[data-slot="dropdown-menu-shortcut"]')
    await expect(Math.round(box(chosen).height)).toBe(30)
    await expect(box(icon).right).toBeLessThan(box(check).left)
    await expect(box(check).right).toBeLessThan(box(shortcut).left)
    await expect(
      box(part(other, '[data-slot="dropdown-menu-shortcut"]')).right,
    ).toBe(box(shortcut).right)

    await userEvent.click(other)
    await waitFor(() =>
      expect(body.queryByRole("menu")).not.toBeInTheDocument(),
    )
    await userEvent.click(canvas.getByRole("button", { name: "Status" }))
    await expect(
      await body.findByRole("menuitemradio", { name: "Blocked 4" }),
    ).toHaveAttribute("aria-checked", "true")
    await userEvent.keyboard("{Escape}")
    await waitFor(() =>
      expect(body.queryByRole("menu")).not.toBeInTheDocument(),
    )
  },
}
