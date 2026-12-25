import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { Sparkle } from "lucide-react"
import { Button, DocumentEditor, DocumentToolButton, type DocumentEditorHandle, type SourceSpan } from "@nessalabs/ui"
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
    // The first story here also waits for the editor to load, which takes longest on a busy machine.
    await expect(await canvas.findByRole("table", {}, { timeout: 20000 })).toBeVisible()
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

/** What a live document writes when a mark closes between a colon and a letter. */
const written = "**Note:**&#8203;text\n\nBefore **you go:**&#8203;read\n"

export const CopyingForOtherApps: Story = {
  parameters: storyDocumentation("A live document may write a space without width beside a mark. Copied text does not carry it to other apps, and the Markdown keeps it."),
  render: function CopyingExample() {
    const ref = React.useRef<DocumentEditorHandle>(null)
    const [snapshot, setSnapshot] = React.useState("")
    return <>
      <DocumentEditor ref={ref} defaultMarkdown={written} onMarkdownChange={() => {}} />
      <Button type="button" onClick={() => setSnapshot(ref.current?.getMarkdown() ?? "")}>Read Markdown</Button>
      <output aria-label="Markdown">{snapshot}</output>
    </>
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const editor = await canvas.findByRole("textbox", { name: "Document text" })
    await userEvent.click(editor)
    await userEvent.keyboard("{Control>}a{/Control}")
    await waitFor(() => expect(String(document.getSelection())).toContain("read"))
    const clipboardData = new DataTransfer()
    await React.act(async () => { editor.dispatchEvent(new ClipboardEvent("copy", { clipboardData, bubbles: true, cancelable: true })) })
    await expect(clipboardData.getData("text/plain")).toMatch(/^Note:text\s+Before you go:read\s*$/)
    await expect(clipboardData.getData("text/html")).toContain("read")
    await expect(clipboardData.getData("text/html")).not.toContain("\u200B")
    await userEvent.click(canvas.getByRole("button", { name: "Read Markdown" }))
    await expect(canvas.getByLabelText("Markdown").textContent).toMatch(/^\*\*Note:\*\*(\u200B|&#x200[bB];|&#8203;)text/)
  },
}

const unusual = "Intro 😀 with __bold words__, *soft* text and \\*stars\\* &amp; more,\nwrapped by the agent.\n\n* one\n+ two\n\n```js\nconst value = 1\n```\n"

/** Shows the Markdown the handle reads, the source bytes of the selection, and the text a source range shows. */
function SourceExample({ readOnly }: { readOnly: boolean }) {
  const ref = React.useRef<DocumentEditorHandle>(null)
  const [read, setRead] = React.useState("")
  const [selection, setSelection] = React.useState("")
  const [shown, setShown] = React.useState("")
  const [changed, setChanged] = React.useState("")
  const kept = React.useRef<SourceSpan>(undefined)
  return <>
    <DocumentEditor ref={ref} defaultMarkdown={unusual} readOnly={readOnly} onMarkdownChange={setChanged} />
    <Button type="button" onClick={() => setRead(ref.current?.getMarkdown() ?? "")}>Read Markdown</Button>
    <Button type="button" onMouseDown={event => event.preventDefault()} onClick={() => {
      const span = ref.current?.getSelectionSource()
      if (span) kept.current = span
      setSelection(span ? JSON.stringify(span) : "none")
      setShown(kept.current ? ref.current?.getSourceDomRange(kept.current)?.toString() ?? "none" : "none")
    }}>Read selection</Button>
    <output aria-label="Markdown">{read}</output>
    <output aria-label="Selection source">{selection}</output>
    <output aria-label="Source range text">{shown}</output>
    <output aria-label="Changed Markdown">{changed}</output>
  </>
}

/** Selects the first occurrence of a text inside the editor content, across text nodes. */
async function selectText(content: HTMLElement, text: string) {
  const walker = content.ownerDocument.createTreeWalker(content, NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.parentElement?.closest("[data-slate-string]") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
  })
  const pieces: { node: Node; start: number }[] = []
  let joined = ""
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    pieces.push({ node, start: joined.length })
    joined += node.textContent ?? ""
  }
  const index = joined.indexOf(text)
  if (index < 0) throw new Error(`No text ${text}`)
  const at = (offset: number, end: boolean) => {
    const piece = pieces.filter(piece => end ? piece.start < offset : piece.start <= offset).at(-1)!
    return [piece.node, offset - piece.start] as const
  }
  const range = content.ownerDocument.createRange()
  range.setStart(...at(index, false))
  range.setEnd(...at(index + text.length, true))
  const selection = content.ownerDocument.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  await React.act(async () => { content.ownerDocument.dispatchEvent(new Event("selectionchange")) })
}

export const UnchangedMarkdown: Story = {
  parameters: storyDocumentation("Until the document changes, getMarkdown and onMarkdownChange answer the loaded Markdown byte for byte, so opening and closing a document never rewrites it. An edit that is undone returns to the loaded bytes too."),
  render: () => <SourceExample readOnly={false} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const editor = await canvas.findByRole("textbox", { name: "Document text" })
    const read = canvas.getByRole("button", { name: "Read Markdown" })
    const output = canvas.getByLabelText("Markdown")
    await userEvent.click(read)
    await expect(output.textContent).toBe(unusual)
    await selectText(editor, "bold words")
    await userEvent.click(canvas.getByRole("button", { name: "Read selection" }))
    await expect(canvas.getByLabelText("Source range text").textContent).toBe("bold words")
    editor.focus()
    await selectText(editor, "Intro")
    editor.ownerDocument.getSelection()?.collapseToStart()
    await React.act(async () => { editor.ownerDocument.dispatchEvent(new Event("selectionchange")) })
    await userEvent.keyboard("X")
    await waitFor(() => expect(editor).toHaveTextContent("XIntro"))
    await userEvent.click(read)
    await expect(output.textContent).not.toBe(unusual)
    await selectText(editor, "bold words")
    await userEvent.click(canvas.getByRole("button", { name: "Read selection" }))
    await expect(canvas.getByLabelText("Selection source")).toHaveTextContent("none")
    await expect(canvas.getByLabelText("Source range text")).toHaveTextContent("none")
    await waitFor(() => expect(canvas.getByLabelText("Changed Markdown").textContent).toContain("XIntro"))
    editor.focus()
    await selectText(editor, "XIntro")
    editor.ownerDocument.getSelection()?.collapse(editor.ownerDocument.getSelection()!.anchorNode, 1)
    await React.act(async () => { editor.ownerDocument.dispatchEvent(new Event("selectionchange")) })
    await React.act(async () => { editor.dispatchEvent(new InputEvent("beforeinput", { inputType: "deleteContentBackward", bubbles: true, cancelable: true })) })
    await waitFor(() => expect(editor).not.toHaveTextContent("XIntro"))
    await userEvent.click(read)
    await expect(output.textContent).toBe(unusual)
    await waitFor(() => expect(canvas.getByLabelText("Changed Markdown").textContent).toBe(unusual))
  },
}

export const SelectionSource: Story = {
  parameters: storyDocumentation("getSelectionSource answers the UTF-8 byte range of the loaded Markdown that wrote the selected text, through emphasis, escapes, and character references. getSourceDomRange turns such a range back into a DOM range, for highlighting a stored anchor. Both answer undefined once the document has changed."),
  render: () => <SourceExample readOnly />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByText("bold words")
    const editor = canvasElement.querySelector<HTMLElement>("[data-slate-editor]")!
    const bytes = new TextEncoder().encode(unusual)
    const decoder = new TextDecoder()
    for (const [text, written] of [["bold words", "bold words"], ["with bold words, soft", "with __bold words__, *soft"], ["*stars* & more", "\\*stars\\* &amp; more"], ["more, wrapped", "more,\nwrapped"], ["const value", "const value"]]) {
      await selectText(editor, text)
      await waitFor(async () => {
        await userEvent.click(canvas.getByRole("button", { name: "Read selection" }))
        const span = JSON.parse(canvas.getByLabelText("Selection source").textContent ?? "null")
        await expect(decoder.decode(bytes.slice(span.start, span.end))).toBe(written)
      })
      await expect(canvas.getByLabelText("Source range text").textContent).toBe(text)
    }
  },
}

const REMOTE_IMAGE_PATH = "/nessa-document-request/"

export const HostDrawnImages: Story = {
  parameters: storyDocumentation("Give renderImage to draw a document's pictures in the host's own way, such as asking before one loads from another site. The Markdown keeps the picture's address whatever the host draws."),
  beforeEach: () => { performance.clearResourceTimings() },
  render: function HostDrawnImagesExample() {
    const editor = React.useRef<DocumentEditorHandle>(null)
    const [saved, setSaved] = React.useState("")
    const [asked, setAsked] = React.useState("")
    return <>
      <DocumentEditor ref={editor} defaultMarkdown={`Before\n\n![Plan](${window.location.origin}${REMOTE_IMAGE_PATH}plan.png)\n\nAfter\n`}
        renderImage={({ src, alt }) => <Button type="button" onClick={() => setAsked(src)}>{`Load ${alt}`}</Button>} />
      <Button type="button" onClick={() => setSaved(editor.current?.getMarkdown() ?? "")}>Read Markdown</Button>
      <output aria-label="Markdown">{saved}</output>
      <output aria-label="Asked for">{asked}</output>
    </>
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const address = `${window.location.origin}${REMOTE_IMAGE_PATH}plan.png`
    const load = await canvas.findByRole("button", { name: "Load Plan" })
    await userEvent.unhover(load)
    await expect(getComputedStyle(load).opacity).toBe("1")
    await expect(getComputedStyle(load).position).not.toBe("absolute")
    await expect(canvasElement.querySelectorAll("img")).toHaveLength(0)
    await expect(performance.getEntriesByType("resource").filter(entry => entry.name.includes(REMOTE_IMAGE_PATH))).toEqual([])
    await userEvent.click(load)
    await expect(canvas.getByLabelText("Asked for")).toHaveTextContent(address)
    const editor = canvasElement.querySelector<HTMLElement>("[data-slate-editor]")!
    editor.focus()
    await selectText(editor, "Before")
    editor.ownerDocument.getSelection()?.collapseToStart()
    await React.act(async () => { editor.ownerDocument.dispatchEvent(new Event("selectionchange")) })
    await userEvent.keyboard("X")
    await waitFor(() => expect(editor).toHaveTextContent("XBefore"))
    await userEvent.click(canvas.getByRole("button", { name: "Read Markdown" }))
    await expect(canvas.getByLabelText("Markdown").textContent).toContain(`![Plan](${address})`)
    await expect(canvas.getByLabelText("Markdown").textContent).toContain("XBefore")
    await expect(canvas.getByRole("button", { name: "Remove image" })).toBeInTheDocument()
  },
}

export const OpenLinks: Story = {
  args: { defaultMarkdown: "# Links\n\nRead the [launch checklist](https://example.com/launch) and the [capacity planner](https://example.com/capacity).\n" },
  parameters: storyDocumentation("Give onOpenLink to open links through the host. A reader opens a link with a click; while editing, a click places the caret and Command- or Control-click opens the link."),
  render: function OpenLinksExample(args) {
    const [opened, setOpened] = React.useState<string[]>([])
    const [readOnly, setReadOnly] = React.useState(true)
    return <>
      <Button type="button" onClick={() => setReadOnly(!readOnly)}>{readOnly ? "Edit" : "Done"}</Button>
      <DocumentEditor {...args} readOnly={readOnly} onOpenLink={href => setOpened(current => [...current, href])}
        afterTitle={<a href="#host" onClick={event => { event.preventDefault(); setOpened(current => [...current, "host"]) }}>Host link</a>} />
      <output aria-label="Opened links">{opened.join(" ")}</output>
    </>
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const opened = canvas.getByLabelText("Opened links")
    await userEvent.click(await canvas.findByRole("link", { name: "capacity planner" }))
    await expect(opened).toHaveTextContent("https://example.com/capacity")
    await userEvent.click(canvas.getByRole("link", { name: "Host link" }))
    await expect(opened).toHaveTextContent(/^https:\/\/example.com\/capacity host$/)
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }))
    await userEvent.click(canvas.getByRole("link", { name: "launch checklist" }))
    await expect(opened).not.toHaveTextContent("https://example.com/launch")
    await fireEvent.click(canvas.getByRole("link", { name: "launch checklist" }), { button: 0, ctrlKey: true })
    await expect(opened).toHaveTextContent("https://example.com/launch")
  },
}

export const CodeSpelling: Story = {
  args: { defaultMarkdown: "Run `pnpm valdate` first.\n\n```sh\npnpm instal --frozn-lockfile\n```\n" },
  parameters: storyDocumentation("Code is never checked for spelling: inline code and code blocks turn spellcheck off while prose keeps it."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const inline = await canvas.findByText("pnpm valdate")
    await expect(inline.closest("[spellcheck=false]")).not.toBeNull()
    await expect(canvasElement.querySelector("pre")).toHaveAttribute("spellcheck", "false")
    await expect(canvas.getByText("first.", { exact: false }).closest("[spellcheck=false]")).toBeNull()
  },
}

/** Dispatches one pointer event at a client point. */
function point(target: Element, type: string, x: number, y: number) {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, buttons: type === "pointerup" ? 0 : 1, clientX: x, clientY: y, pointerId: 1 }))
}

/** Returns the client center of an element. */
function center(element: Element) {
  const rect = element.getBoundingClientRect()
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

export const TableRowDrag: Story = {
  args: { defaultMarkdown: markdown },
  parameters: storyDocumentation("Dragging a row handle lifts the row, shows its first cell beside the pointer, and draws the drop line on the side of the row under the pointer; releasing puts the row where that line was."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const table = await canvas.findByRole("table")
    const rows = () => Array.from(table.querySelectorAll("tbody tr"), row => row.querySelector("td")?.textContent?.replaceAll("﻿", "").trim())
    await expect(rows()).toEqual(["Confirm pilot teams", "Prepare onboarding", "Run the kickoff", "Review pilot feedback"])
    const source = within(table).getByText("Confirm pilot teams")
    await fireEvent.pointerMove(source, { clientX: center(source).x, clientY: center(source).y })
    const handle = await canvas.findByRole("button", { name: "Row actions" })
    const start = center(handle)
    const target = center(within(table).getByText("Run the kickoff"))
    point(handle, "pointerdown", start.x, start.y)
    point(handle, "pointermove", start.x, target.y)
    point(handle, "pointermove", start.x, target.y)
    await waitFor(() => expect(canvasElement.querySelector(".nessa-document-table-line")).not.toBeNull())
    await expect(canvasElement.querySelector(".nessa-document-table-label")).toHaveTextContent("Confirm pilot teams")
    const line = canvasElement.querySelector(".nessa-document-table-line")!.getBoundingClientRect()
    const under = within(table).getByText("Run the kickoff").closest("tr")!.getBoundingClientRect()
    await expect(Math.abs(line.top + line.height / 2 - under.bottom)).toBeLessThan(2)
    point(handle, "pointerup", start.x, target.y)
    await waitFor(() => expect(rows()).toEqual(["Prepare onboarding", "Run the kickoff", "Confirm pilot teams", "Review pilot feedback"]))
    await expect(table.querySelector("[data-document-dragging]")).toBeNull()
  },
}

/** A document page the story can widen, as a host's page width setting does. */
function WideningPageExample() {
  const [width, setWidth] = React.useState(640)
  return <>
    <Button type="button" onClick={() => setWidth(1100)}>Widen page</Button>
    <Button type="button" onClick={() => setWidth(520)}>Narrow page</Button>
    {/* The host owns the page's width, as the chat artifact view's Wide setting does. */}
    <style>{".widening-page .nessa-document-content { max-inline-size: none; }"}</style>
    <div className="widening-page" style={{ inlineSize: width }}>
      <DocumentEditor defaultMarkdown={markdown} />
    </div>
  </>
}

export const SoftLineBreaks: Story = {
  args: { defaultMarkdown: "A sentence the agent wrapped\nat the edge of its window.\n\nA hard break  \nstays.\n\n```\ncode keeps\nits lines\n```\n", readOnly: true },
  parameters: storyDocumentation("A single line break inside a paragraph is a soft break and reads as a space, so text the agent wrapped flows to the page width. Hard breaks (two trailing spaces or a backslash) and code keep their lines."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByText("stays.")
    const editor = canvasElement.querySelector<HTMLElement>("[data-slate-editor]")!
    const paragraphs = Array.from(editor.querySelectorAll<HTMLElement>("p[data-slate-node=element]"))
    const soft = paragraphs.find(node => node.textContent?.startsWith("A sentence"))!
    const hard = paragraphs.find(node => node.textContent?.startsWith("A hard"))!
    await expect(soft.textContent).toBe("A sentence the agent wrapped at the edge of its window.")
    const line = Number.parseFloat(getComputedStyle(soft).lineHeight)
    await expect(soft.getBoundingClientRect().height).toBeLessThan(line * 1.5)
    await expect(hard.getBoundingClientRect().height).toBeGreaterThan(line * 1.5)
    const code = editor.querySelector<HTMLElement>("pre.nessa-document-code")!
    await expect(Array.from(code.querySelectorAll("[data-slate-node=element]"), node => node.textContent)).toEqual(["code keeps", "its lines"])
  },
}

export const TableColumnsFollowPageWidth: Story = {
  parameters: storyDocumentation("A resized column keeps its share of the table, not its pixels: the table fills the page, so a wider or narrower page resizes every column. Moving an inner border trades width with the column beside it; the last border moving in trades with the column to its left."),
  render: () => <WideningPageExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const table = await canvas.findByRole("table")
    const scroller = table.parentElement!
    const share = () => {
      const [first, second] = Array.from(table.querySelectorAll("tr")[0].cells, cell => cell.getBoundingClientRect().width)
      return first / (first + second)
    }
    const cell = within(table).getByText("Confirm pilot teams")
    await fireEvent.pointerMove(cell, { clientX: center(cell).x, clientY: center(cell).y })
    const handle = await canvas.findByRole("button", { name: "Resize column" })
    const start = center(handle)
    const before = share()
    point(handle, "pointerdown", start.x, start.y)
    point(handle, "pointermove", start.x + 60, start.y)
    point(handle, "pointerup", start.x + 60, start.y)
    await waitFor(() => expect(share()).toBeGreaterThan(before + 0.05))
    const resizedShare = share()
    await expect(Math.abs(table.getBoundingClientRect().width - scroller.clientWidth)).toBeLessThan(2)
    await userEvent.click(canvas.getByRole("button", { name: "Widen page" }))
    await waitFor(() => expect(scroller.clientWidth).toBeGreaterThan(800))
    await expect(Math.abs(table.getBoundingClientRect().width - scroller.clientWidth)).toBeLessThan(2)
    await expect(Math.abs(share() - resizedShare)).toBeLessThan(0.01)
    await userEvent.click(canvas.getByRole("button", { name: "Narrow page" }))
    await waitFor(() => expect(scroller.clientWidth).toBeLessThan(560))
    await expect(Math.abs(table.getBoundingClientRect().width - scroller.clientWidth)).toBeLessThan(2)
    await expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth + 1)
    await expect(Math.abs(share() - resizedShare)).toBeLessThan(0.01)
    // On the narrower page an inner border still moves the way it is dragged.
    await fireEvent.pointerMove(cell, { clientX: center(cell).x, clientY: center(cell).y })
    const inner = await canvas.findByRole("button", { name: "Resize column" })
    const at = center(inner)
    const narrowShare = share()
    point(inner, "pointerdown", at.x, at.y)
    point(inner, "pointermove", at.x - 20, at.y)
    point(inner, "pointerup", at.x - 20, at.y)
    await waitFor(() => expect(share()).toBeLessThan(narrowShare - 0.02))
    // The last border moved in follows the pointer: the column to its left takes the width.
    const lastCell = within(table).getByText("Each workspace has a named owner and a first workflow to try.")
    await fireEvent.pointerMove(lastCell, { clientX: center(lastCell).x, clientY: center(lastCell).y })
    const lastHandle = await canvas.findByRole("button", { name: "Resize column" })
    const from = center(lastHandle)
    const lastWidth = () => table.querySelectorAll("tr")[0].cells[1].getBoundingClientRect().width
    const before2 = lastWidth()
    point(lastHandle, "pointerdown", from.x, from.y)
    point(lastHandle, "pointermove", from.x - 50, from.y)
    await waitFor(() => expect(Math.abs(before2 - lastWidth() - 50)).toBeLessThan(2))
    point(lastHandle, "pointerup", from.x - 50, from.y)
    await expect(Math.abs(table.getBoundingClientRect().width - scroller.clientWidth)).toBeLessThan(2)
  },
}

export const TableReorderBothWays: Story = {
  args: { defaultMarkdown: markdown },
  parameters: storyDocumentation("A row dragged upward lands above the row under the pointer, and a column dragged across lands where the column under the pointer was."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const table = await canvas.findByRole("table")
    const rows = () => Array.from(table.querySelectorAll("tbody tr"), row => row.querySelector("td")?.textContent?.replaceAll("\uFEFF", "").trim())
    const headers = () => Array.from(table.querySelectorAll("th"), cell => cell.textContent?.replaceAll("\uFEFF", "").trim())
    const drag = async (from: HTMLElement, name: string, to: HTMLElement, axis: "row" | "column") => {
      await fireEvent.pointerMove(from, { clientX: center(from).x, clientY: center(from).y })
      const handle = await canvas.findByRole("button", { name })
      const start = center(handle)
      const end = axis === "row" ? { x: start.x, y: center(to).y } : { x: center(to).x, y: start.y }
      point(handle, "pointerdown", start.x, start.y)
      point(handle, "pointermove", end.x, end.y)
      point(handle, "pointermove", end.x, end.y)
      await waitFor(() => expect(canvasElement.querySelector(".nessa-document-table-line")).not.toBeNull())
      point(handle, "pointerup", end.x, end.y)
    }
    await drag(within(table).getByText("Review pilot feedback"), "Row actions", within(table).getByText("Prepare onboarding"), "row")
    await waitFor(() => expect(rows()).toEqual(["Confirm pilot teams", "Review pilot feedback", "Prepare onboarding", "Run the kickoff"]))
    await drag(within(table).getByText("Milestone"), "Column actions", within(table).getByText("Ready when"), "column")
    await waitFor(() => expect(headers()).toEqual(["Ready when", "Milestone"]))
  },
}

export const TableMenuPlacement: Story = {
  args: { defaultMarkdown: markdown },
  parameters: storyDocumentation("The table menu opens beside the pointer, above it when the window has no room below, and closes when the page scrolls."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const [cell] = await canvas.findAllByRole("cell")
    const view = canvasElement.ownerDocument.defaultView!
    const y = view.innerHeight - 12
    await fireEvent.contextMenu(cell, { button: 2, clientX: 120, clientY: y })
    const menu = await canvas.findByRole("group", { name: "Table actions" })
    await waitFor(() => expect(menu).toBeVisible())
    await waitFor(() => expect(within(menu).getAllByRole("button")[0]).toHaveFocus())
    const box = menu.getBoundingClientRect()
    await expect(box.bottom).toBeLessThanOrEqual(y)
    await expect(box.top).toBeGreaterThanOrEqual(8)
    const beside = canvasElement.ownerDocument.createElement("div")
    canvasElement.append(beside)
    await React.act(async () => { beside.dispatchEvent(new Event("scroll")) })
    await expect(canvas.getByRole("group", { name: "Table actions" })).toBeVisible()
    beside.remove()
    await React.act(async () => { cell.closest(".nessa-document-table")!.querySelector(".overflow-x-auto")!.dispatchEvent(new Event("scroll")) })
    await waitFor(() => expect(canvas.queryByRole("group", { name: "Table actions" })).toBeNull())
  },
}

export const HostToolbarActions: Story = {
  args: { defaultMarkdown: markdown },
  parameters: storyDocumentation("toolbarEnd places host actions after the formatting tools, separated by space rather than a line. Build them with DocumentToolButton so they match the tools."),
  render: args => <DocumentEditor {...args} toolbarEnd={<DocumentToolButton wide label="Ask agent"><Sparkle />Ask agent</DocumentToolButton>} />,
  play: async ({ canvasElement }) => {
    const toolbar = await within(canvasElement).findByRole("group", { name: "Document formatting" })
    await expect(within(toolbar).getByRole("button", { name: "Ask agent" })).toBeVisible()
    await expect(toolbar.lastElementChild?.previousElementSibling).toHaveTextContent("Ask agent")
  },
}

export const NarrowToolbar: Story = {
  args: { defaultMarkdown: "# Narrow\n\nA document in a narrow pane.\n" },
  parameters: storyDocumentation("In a narrow pane the toolbar wraps its tools onto a second row instead of running past the pane."),
  render: args => <div style={{ inlineSize: 240 }} data-testid="pane"><DocumentEditor {...args} toolbarEnd={<DocumentToolButton wide label="Ask agent"><Sparkle />Ask agent</DocumentToolButton>} /></div>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const toolbar = await canvas.findByRole("group", { name: "Document formatting" })
    const pane = canvas.getByTestId("pane").getBoundingClientRect()
    const box = toolbar.getBoundingClientRect()
    await expect(box.left).toBeGreaterThanOrEqual(pane.left - 1)
    await expect(box.right).toBeLessThanOrEqual(pane.right + 1)
  },
}
