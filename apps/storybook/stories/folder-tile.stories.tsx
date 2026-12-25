import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fireEvent, fn, userEvent, waitFor, within } from "storybook/test"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  FolderTile,
} from "@nessalabs/ui"

import { finishStoryMotion } from "./finish-story-transitions"
import { storyDocumentation } from "./story-documentation"

const meta = {
  title: "Primitives/Folder Tile",
  component: FolderTile,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A folder in a grid of things: one button with its name and how many things it holds. `dropTarget` lights it while something held over it would land inside; the host owns the drag. `renaming` swaps the name for a field, and `onRenameEnd` reports the new name once, or `null` when it stays the same.",
      },
    },
  },
  args: { name: "Trips", count: 4 },
  decorators: [
    (Story) => (
      <div className="w-56">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FolderTile>

export default meta
type Story = StoryObj<typeof meta>

const folders = [
  { name: "Trips", count: 4 },
  { name: "School", count: 12 },
  { name: "Empty for now", count: 0 },
  { name: "Receipts and invoices for the whole of last year", count: 1284 },
  { name: "Recipes", count: 7, dropTarget: true },
]

function Grid({ width }: { width: string }) {
  return (
    <div className={`grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2.5 ${width}`}>
      {folders.map((folder) => (
        <FolderTile key={folder.name} {...folder} />
      ))}
    </div>
  )
}

export const Playground: Story = {
  args: { onClick: fn() },
  parameters: storyDocumentation(
    "One folder. The play test opens it by pointer and by keyboard.",
  ),
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole("button", { name: "Trips 4" })
    await userEvent.click(button)
    button.blur()
    await userEvent.tab()
    await expect(button).toHaveFocus()
    await expect(getComputedStyle(button).outlineStyle).toBe("solid")
    await userEvent.keyboard("{Enter}")
    await expect(args.onClick).toHaveBeenCalledTimes(2)
    button.blur()
  },
}

export const EmptyFolder: Story = {
  args: { name: "Empty for now", count: 0 },
  parameters: storyDocumentation("A folder with nothing in it shows no number, rather than a zero."),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[data-slot=folder-tile-count]")).toBeNull()
  },
}

export const LongestText: Story = {
  args: {
    name: "Donaudampfschifffahrtsgesellschaftskapitänsmütze and other very long folder names",
    count: 128400,
  },
  parameters: storyDocumentation(
    "A long name truncates and the count stays whole. The full name is the tile's tooltip.",
  ),
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button")
    await expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth)
    const count = canvasElement.querySelector<HTMLElement>("[data-slot=folder-tile-count]")!
    await expect(count.scrollWidth).toBeLessThanOrEqual(count.clientWidth)
  },
}

function Renamable({
  onName,
  onOpen,
  startName = "Trips",
  settle = (next, finish) => finish(next),
}: {
  onName?: (name: string | null) => void
  onOpen?: () => void
  startName?: string
  /** How the host ends a rename; by default at once. */
  settle?: (next: string | null, finish: (name: string | null) => void) => void
}) {
  const [name, setName] = React.useState(startName)
  const [renaming, setRenaming] = React.useState(false)
  const asked = React.useRef(false)
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <FolderTile
          name={name}
          count={4}
          renaming={renaming}
          onClick={onOpen}
          onRenameEnd={(next) => {
            onName?.(next)
            settle(next, (saved) => {
              if (saved !== null) setName(saved)
              setRenaming(false)
            })
          }}
        />
      </ContextMenuTrigger>
      <ContextMenuContent
        onCloseAutoFocus={(event) => {
          if (!asked.current) return
          asked.current = false
          event.preventDefault()
          setRenaming(true)
        }}
      >
        <ContextMenuItem
          onSelect={() => {
            asked.current = true
          }}
        >
          Rename
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

const onName = fn()
const onElsewhere = fn()

async function startRename(canvasElement: HTMLElement) {
  const canvas = within(canvasElement)
  const page = within(canvasElement.ownerDocument.body)
  await userEvent.pointer({
    keys: "[MouseRight]",
    target: canvasElement.querySelector("[data-slot=folder-tile-name]")!,
  })
  await userEvent.click(await page.findByRole("menuitem", { name: "Rename" }))
  return waitFor(() => {
    finishStoryMotion(canvasElement)
    const field = canvas.getByRole<HTMLInputElement>("textbox", { name: "Folder name" })
    expect(field).toHaveFocus()
    return field
  })
}

const Elsewhere = () => (
  <button type="button" className="mt-4 nessa-text-3" onClick={onElsewhere}>
    Elsewhere
  </button>
)

export const Renaming: Story = {
  tags: ["cross-engine"],
  render: () => (
    <>
      <Renamable onName={onName} />
      <Elsewhere />
    </>
  ),
  parameters: storyDocumentation(
    "Rename from the folder's right-click menu. The play test renames with Enter, gives up with Escape, clears the name, and leaves the field by clicking another control. Each rename is reported once, an empty or unchanged name keeps the old one, and focus returns to the folder unless it has gone elsewhere.",
  ),
  play: async ({ canvasElement }) => {
    onName.mockClear()
    const canvas = within(canvasElement)
    const field = await startRename(canvasElement)
    await expect(field.selectionEnd! - field.selectionStart!).toBe("Trips".length)
    await userEvent.keyboard("Lisbon{Enter}")
    await expect(canvas.getByRole("button", { name: "Lisbon 4" })).toHaveFocus()
    await expect(onName.mock.calls).toEqual([["Lisbon"]])

    await startRename(canvasElement)
    await userEvent.keyboard("Porto{Escape}")
    await expect(canvas.getByRole("button", { name: "Lisbon 4" })).toHaveFocus()

    await userEvent.clear(await startRename(canvasElement))
    await userEvent.keyboard("   {Enter}")
    await expect(canvas.getByRole("button", { name: "Lisbon 4" })).toHaveFocus()

    await startRename(canvasElement)
    await userEvent.keyboard("Faro")
    const elsewhere = canvas.getByRole("button", { name: "Elsewhere" })
    await userEvent.click(elsewhere)
    await canvas.findByRole("button", { name: "Faro 4" })
    await expect(elsewhere).toHaveFocus()
    await expect(onName.mock.calls).toEqual([["Lisbon"], [null], [null], ["Faro"]])
  },
}

let save: () => void = () => {}

export const RenameRefusedOrSlow: Story = {
  render: () => (
    <>
      <Renamable
        onName={onName}
        settle={(next, finish) => {
          if (next === "Taken") return
          if (next === "Slow") save = () => finish(next)
          else finish(next)
        }}
      />
      <Elsewhere />
    </>
  ),
  parameters: storyDocumentation(
    "The host ends a rename, not the field. The play test has the host refuse a name, after which Enter asks again and Escape still gives up; then a save that takes a while, during which the person moves on and keeps their focus when it lands.",
  ),
  play: async ({ canvasElement }) => {
    onName.mockClear()
    const canvas = within(canvasElement)
    await startRename(canvasElement)
    await userEvent.keyboard("Taken{Enter}{Enter}{Escape}")
    await expect(onName.mock.calls).toEqual([["Taken"], ["Taken"], [null]])
    await expect(canvas.getByRole("button", { name: "Trips 4" })).toHaveFocus()

    onName.mockClear()
    await startRename(canvasElement)
    await userEvent.keyboard("Slow{Enter}")
    const elsewhere = canvas.getByRole("button", { name: "Elsewhere" })
    await userEvent.click(elsewhere)
    await expect(onName.mock.calls).toEqual([["Slow"]])
    save()
    await canvas.findByRole("button", { name: "Slow 4" })
    await expect(elsewhere).toHaveFocus()
  },
}

const onOpen = fn()

export const HeldEnterAndSpaces: Story = {
  render: () => <Renamable onName={onName} onOpen={onOpen} startName="Trips " />,
  parameters: storyDocumentation(
    "A stored name can end in a space, and Enter can be held. The play test ends an untouched rename, which keeps the name as it was, then holds Enter in the field and on the folder: neither asks again nor opens the folder.",
  ),
  play: async ({ canvasElement }) => {
    onName.mockClear()
    onOpen.mockClear()
    const canvas = within(canvasElement)
    await startRename(canvasElement)
    await userEvent.keyboard("{Enter}")
    await expect(onName.mock.calls).toEqual([[null]])

    const field = await startRename(canvasElement)
    await expect(fireEvent.keyDown(field, { key: "Enter", repeat: true })).toBe(false)
    await expect(onName.mock.calls).toEqual([[null]])
    await userEvent.keyboard("Lisbon{Enter}")
    const tile = canvas.getByRole("button", { name: "Lisbon 4" })
    await expect(tile).toHaveFocus()
    await expect(fireEvent.keyDown(tile, { key: "Enter", repeat: true })).toBe(false)
    await expect(onOpen).not.toHaveBeenCalled()
    await userEvent.keyboard("{Enter}")
    await expect(onOpen).toHaveBeenCalledTimes(1)
  },
}

export const Narrow: Story = {
  parameters: storyDocumentation("The grid at 220px, one folder to a row."),
  render: () => <Grid width="w-55" />,
}

export const Light: Story = {
  globals: { theme: "light" },
  parameters: storyDocumentation(
    "Folders in a grid, with one lit as the place a held item would land.",
  ),
  render: () => <Grid width="-mx-54 w-164" />,
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll("[data-drop-target]")).toHaveLength(1)
  },
}

export const Dark: Story = {
  ...Light,
  globals: { theme: "dark" },
  parameters: storyDocumentation("The same grid in Dark."),
}
