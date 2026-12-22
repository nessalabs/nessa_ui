import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, userEvent, waitFor, within } from "storybook/test"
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
    button.focus()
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

function Renamable({ onName }: { onName?: (name: string | null) => void }) {
  const [name, setName] = React.useState("Trips")
  const [renaming, setRenaming] = React.useState(false)
  const asked = React.useRef(false)
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <FolderTile
          name={name}
          count={4}
          renaming={renaming}
          onRenameEnd={(next) => {
            onName?.(next)
            if (next !== null) setName(next)
            setRenaming(false)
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

export const Renaming: Story = {
  tags: ["cross-engine"],
  render: () => <Renamable onName={onName} />,
  parameters: storyDocumentation(
    "Rename from the folder's right-click menu. The play test renames with Enter, gives up with Escape, clears the name, and leaves the field by clicking away. Each rename ends once, an empty or unchanged name keeps the old one, and focus returns to the folder when a key ended the rename.",
  ),
  play: async ({ canvasElement }) => {
    onName.mockClear()
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const startRename = async () => {
      await userEvent.pointer({ keys: "[MouseRight]", target: canvas.getByRole("button") })
      await userEvent.click(await page.findByRole("menuitem", { name: "Rename" }))
      return waitFor(() => {
        finishStoryMotion(canvasElement)
        const field = canvas.getByRole<HTMLInputElement>("textbox", { name: "Folder name" })
        expect(field).toHaveFocus()
        return field
      })
    }

    const field = await startRename()
    await expect(field.selectionEnd! - field.selectionStart!).toBe("Trips".length)
    await userEvent.keyboard("Lisbon{Enter}")
    await expect(canvas.getByRole("button", { name: "Lisbon 4" })).toHaveFocus()
    await expect(onName.mock.calls).toEqual([["Lisbon"]])

    await startRename()
    await userEvent.keyboard("Porto{Escape}")
    await expect(canvas.getByRole("button", { name: "Lisbon 4" })).toHaveFocus()

    await userEvent.clear(await startRename())
    await userEvent.keyboard("   {Enter}")
    await expect(canvas.getByRole("button", { name: "Lisbon 4" })).toHaveFocus()

    const away = await startRename()
    await userEvent.keyboard("Faro")
    away.blur()
    const renamed = await canvas.findByRole("button", { name: "Faro 4" })
    await expect(renamed).not.toHaveFocus()
    await expect(onName.mock.calls).toEqual([["Lisbon"], [null], [null], ["Faro"]])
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
