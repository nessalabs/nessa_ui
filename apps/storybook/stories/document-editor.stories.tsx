import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { Button, DocumentEditor, type DocumentEditorHandle } from "@nessalabs/ui"
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test"
import { storyDocumentation } from "./story-documentation"

import { markdown } from "./document-editor-fixture"

const meta = { title: "Content/DocumentEditor", component: DocumentEditor, tags: ["autodocs", "test"], parameters: { layout: "padded" } } satisfies Meta<typeof DocumentEditor>
export default meta
type Story = StoryObj<typeof meta>

export const Markdown: Story = {
  args: { defaultMarkdown: markdown },
  parameters: storyDocumentation("Use DocumentEditor with Markdown on mount and onMarkdownChange for persistence. Its handle can snapshot or replace Markdown when an external script edits the file. Tables, checklists and links edit in place, and share and comment actions can be composed by the host."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByRole("table")).toBeVisible()
    await expect(canvas.getAllByRole("checkbox")[0]).toBeChecked()
    await expect(canvas.getByRole("link", { name: "launch checklist" })).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Link" }))
    const dialog = within(canvasElement.ownerDocument.body).getByRole("dialog", { name: "Insert link" })
    await expect(within(dialog).getByRole("textbox", { name: "URL" })).toHaveFocus()
    await userEvent.keyboard("{Escape}")
  },
}

/** Demonstrates applying a new Markdown revision to an existing editor. */
function ExternalRevisionExample() {
  const editor = React.useRef<DocumentEditorHandle>(null)
  return <>
    <Button type="button" onClick={() => editor.current?.replaceMarkdown("# External revision\n\nUpdated by a script.")}>Load Markdown revision</Button>
    <DocumentEditor defaultMarkdown={markdown} ref={editor} />
  </>
}

export const ExternalRevision: Story = {
  parameters: storyDocumentation("Call replaceMarkdown when the host accepts an external Markdown revision. It opens the revision with fresh editor history."),
  render: () => <ExternalRevisionExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByRole("heading", { name: "Customer launch brief" })
    await userEvent.click(canvas.getByRole("button", { name: "Load Markdown revision" }))
    await expect(canvas.getByRole("heading", { name: "External revision" })).toBeVisible()
  },
}

export const TableActions: Story = {
  args: { defaultMarkdown: markdown },
  parameters: storyDocumentation("Use the cell context menu for row and column commands. A rectangle spanning multiple rows or columns makes the commands apply to the selected count."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const [cell] = await canvas.findAllByRole("cell")
    await fireEvent.contextMenu(cell, { button: 2, clientX: 160, clientY: 160 })
    await userEvent.click(canvas.getByRole("button", { name: "Insert column right" }))
    await expect(canvas.getAllByRole("columnheader")).toHaveLength(3)
  },
}


export const SpreadsheetPaste: Story = {
  parameters: storyDocumentation("Spreadsheet paste preserves surrounding document text, merged column positions, and multiline cells."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const editor = await canvas.findByRole("textbox", { name: "Document text" })
    await userEvent.click(editor)
    const clipboardData = new DataTransfer()
    clipboardData.setData("text/html",
      "<p>Before table</p><table><tr><th colspan='2'>Group</th><th>Right</th></tr><tr><td>A</td><td><p>B1</p><p>B2</p></td><td>C</td></tr></table><p>After table</p>")
    await React.act(async () => {
      editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }))
    })
    await expect(canvas.getByText("Before table")).toBeVisible()
    await expect(canvas.getByText("After table")).toBeVisible()
    const table = within(canvas.getByRole("table"))
    await expect(table.getAllByRole("columnheader")[2]).toHaveTextContent("Right")
    const multiline = table.getAllByRole("cell")[1]
    await expect(within(multiline).getByText("B1")).toBeVisible()
    await expect(within(multiline).getByText("B2")).toBeVisible()

    const oversized = new DataTransfer()
    oversized.setData("text/plain", Array.from({ length: 101 }, () => Array(100).fill("1").join("\t")).join("\n"))
    await React.act(async () => {
      editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: oversized, bubbles: true, cancelable: true }))
    })
    await expect(canvas.getByText("Paste up to 10,000 spreadsheet cells at a time.")).toBeVisible()
    await expect(canvas.getAllByRole("table")).toHaveLength(1)
  },
}

export const MarkdownUpdates: Story = {
  parameters: storyDocumentation("The Markdown change callback coalesces consecutive edits. The editor handle can read the latest value immediately."),
  render: function MarkdownUpdatesExample() {
    const ref = React.useRef<DocumentEditorHandle>(null)
    const [snapshots, setSnapshots] = React.useState<string[]>([])
    const [snapshot, setSnapshot] = React.useState("")
    return <>
      <DocumentEditor ref={ref} onMarkdownChange={markdown => setSnapshots(current => [...current, markdown])} />
      <Button type="button" onClick={() => setSnapshot(ref.current?.getMarkdown() ?? "")}>Read Markdown</Button>
      <output aria-label="Latest callback">{snapshots.at(-1)}</output>
      <output aria-label="Callback count">{snapshots.length}</output>
      <output aria-label="Immediate read">{snapshot}</output>
    </>
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const editor = await canvas.findByRole("textbox", { name: "Document text" })
    const readMarkdown = canvas.getByRole("button", { name: "Read Markdown" })
    await React.act(async () => {
      for (const [format, edit] of [
        ["text/html", "<p>First edit</p><table><tr><td>Initial cell</td></tr></table>"],
        ["text/plain", "Label\tLatest text"],
      ]) {
        const clipboardData = new DataTransfer()
        clipboardData.setData(format, edit)
        editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }))
        await Promise.resolve()
      }
      // Read before the debounce fires, without moving focus out of the editor.
      readMarkdown.click()
    })
    await expect(editor).toHaveTextContent("First edit")
    await expect(editor).toHaveTextContent("Latest text")
    await expect(canvas.getByLabelText("Immediate read")).toHaveTextContent("First edit")
    await expect(canvas.getByLabelText("Immediate read")).toHaveTextContent("Latest text")
    await waitFor(() => expect(canvas.getByLabelText("Latest callback")).toHaveTextContent("Latest text"))
    await expect(canvas.getByLabelText("Callback count")).toHaveTextContent("1")
  },
}
