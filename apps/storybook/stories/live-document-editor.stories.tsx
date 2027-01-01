import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { Button, DocumentPeople, LiveDocumentEditor, type DocPerson, type LiveDocumentEditorHandle, type LivePerson, type LiveStatus } from "@nessalabs/ui"
import { MemoryRoom, MemoryWriter } from "@/components/document-editor/live/memory-session"
import { expect, fireEvent, fn, userEvent, waitFor, within } from "storybook/test"
import { storyDocumentation } from "./story-documentation"

const markdown = `# Trip to Lisbon

We land on *Friday* and stay **three nights**. Everyone books their own flight.

- Pack flat shoes
- Book the tram
- [ ] Ask Maya about the boat

> Bring sun cream.

| Day | Plan |
| --- | --- |
| Friday | Dinner by the river |
| Saturday | The castle |

The end.
`

const person = (id: string, name: string, kind: DocPerson["kind"] = "person"): DocPerson => ({ key: `${id}-window`, id, name, kind })
const maya = person("maya", "Maya")
const tom = person("tom", "Tom")
const scout = person("scout", "Scout", "agent")
const ines = person("ines", "Inês Albuquerque de Vasconcelos")

/** Opens a room with the reader in it, and lets a story bring others. */
function useRoom(others: readonly DocPerson[], text = markdown) {
  return React.useState(() => {
    const room = new MemoryRoom(text, run => queueMicrotask(run))
    const session = room.session(person("me", "Me"))
    const writers = others.map(other => new MemoryWriter(room.session(other)))
    return { room, session, writers }
  })[0]
}

type Room = ReturnType<typeof useRoom>
let current: Room & { editor: React.RefObject<LiveDocumentEditorHandle | null> }

/** One window on the document, with everyone else in its header. */
function LiveWindow({ others = [maya, tom, scout], text, width, onStart, writer }: { others?: readonly DocPerson[]; text?: string; width?: number; writer?: string; onStart?: (room: Room) => () => void }) {
  const room = useRoom(others, text)
  const editor = React.useRef<LiveDocumentEditorHandle>(null)
  const [people, setPeople] = React.useState<readonly LivePerson[]>([])
  const [status, setStatus] = React.useState<LiveStatus>()
  React.useEffect(() => {
    current = { ...room, editor }
    return onStart?.(room)
  }, [room, onStart])
  return <div style={{ maxInlineSize: width, marginInline: "auto" }}>
    <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", minBlockSize: 40 }}>
      <output>{status?.ended ?? status?.status}</output>
      <DocumentPeople people={people} onShowPerson={other => editor.current?.showPerson(other)} />
    </header>
    <LiveDocumentEditor session={room.session} markdown={text ?? markdown} outlineWriter={writer} ref={editor} onPeople={setPeople} onStatus={setStatus} label="Trip" />
  </div>
}

const meta = { title: "Content/LiveDocumentEditor", component: LiveDocumentEditor, tags: ["autodocs", "test"], parameters: { layout: "padded" } } satisfies Meta<typeof LiveDocumentEditor>
export default meta
type Story = StoryObj

const caretOf = (canvasElement: HTMLElement, name: string) => canvasElement.querySelector<HTMLElement>(`[data-live-person="${name}"] .nessa-live-caret`)

async function ready(canvasElement: HTMLElement) {
  const canvas = within(canvasElement)
  const text = await canvas.findByRole("textbox", { name: "Trip" })
  await waitFor(() => expect(text).toHaveAttribute("contenteditable", "true"))
  return { canvas, text }
}

/** Waits until every name has shrunk away, so nothing moves after the story. */
const rested = (canvasElement: HTMLElement) => waitFor(() => {
  for (const name of canvasElement.querySelectorAll(".nessa-live-name")) if (getComputedStyle(name).opacity !== "0") throw new Error("a name still shows")
}, { timeout: 5_000 })

/** Puts the caret after some words with a real selection. */
async function caretAfter(text: HTMLElement, words: string) {
  const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const at = walker.currentNode.textContent!.indexOf(words)
    if (at < 0) continue
    text.focus()
    document.getSelection()!.collapse(walker.currentNode, at + words.length)
    document.dispatchEvent(new Event("selectionchange"))
    await new Promise(resolve => setTimeout(resolve, 150))
    return
  }
  throw new Error(`no ${words}`)
}

export const Together: Story = {
  render: () => <LiveWindow />,
  parameters: storyDocumentation("Use LiveDocumentEditor when several people and agents write one document. The host passes a DocSession that carries the bytes, and shows who is here with DocumentPeople."),
  play: async ({ canvasElement }) => {
    const { text } = await ready(canvasElement)
    await caretAfter(text, "Pack flat shoes")
    await userEvent.keyboard(" and a hat")
    current.writers[0].type("Everyone books their own flight", " and hotel")
    current.writers[1].type("Dinner by the river", ", late")
    await waitFor(() => expect(text).toHaveTextContent("and hotel"))
    await userEvent.keyboard("!")
    await waitFor(() => expect(current.room.markdown).toBe(markdown
      .replace("flat shoes", "flat shoes and a hat!").replace("own flight", "own flight and hotel").replace("by the river", "by the river, late")))
    await expect(document.getSelection()!.anchorNode!.textContent).toBe("Pack flat shoes and a hat!")
    await waitFor(() => expect(caretOf(canvasElement, "Maya")).not.toBeNull())
    await expect(caretOf(canvasElement, "Maya")).toHaveAttribute("data-talking")
    await waitFor(() => expect(caretOf(canvasElement, "Maya")).not.toHaveAttribute("data-talking"), { timeout: 4_000 })
    await expect(caretOf(canvasElement, "Me")).toBeNull()
    await rested(canvasElement)
  },
}

export const Linking: Story = {
  render: () => <LiveWindow others={[maya]} />,
  parameters: storyDocumentation("The link dialog links the words that were selected, also when someone writes before them while it is open."),
  play: async ({ canvasElement }) => {
    const { text } = await ready(canvasElement)
    await caretAfter(text, "Pack flat shoes")
    const selection = document.getSelection()!
    selection.extend(selection.anchorNode!, selection.anchorOffset - "shoes".length)
    await waitFor(() => expect(String(selection)).toBe("shoes"))
    await new Promise(resolve => setTimeout(resolve, 200))
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Link" }))
    const dialog = within(within(document.body).getByRole("dialog", { name: "Insert link" }))
    current.writers[0].type("Pack", " two pairs of")
    await waitFor(() => expect(text).toHaveTextContent("two pairs of"))
    await userEvent.type(dialog.getByRole("textbox", { name: "URL" }), "https://a.b/")
    await userEvent.click(dialog.getByRole("button", { name: "Insert link" }))
    await waitFor(() => expect(current.room.markdown).toBe(markdown.replace("Pack flat shoes", "Pack two pairs of flat [shoes](https://a.b/)")))
    await rested(canvasElement)
  },
}

export const Undo: Story = {
  render: () => <LiveWindow others={[maya]} />,
  parameters: storyDocumentation("Undo takes back only what the person here wrote."),
  play: async ({ canvasElement }) => {
    const { text } = await ready(canvasElement)
    await caretAfter(text, "The end")
    await userEvent.keyboard(" is near")
    await waitFor(() => expect(current.room.markdown).toContain("The end is near."))
    current.writers[0].type("Trip to Lisbon", " in May")
    await waitFor(() => expect(text).toHaveTextContent("in May"))
    fireEvent.keyDown(text, { key: "z", code: "KeyZ", keyCode: 90, ctrlKey: true })
    await waitFor(() => expect(current.room.markdown).toBe(markdown.replace("to Lisbon", "to Lisbon in May")))
    fireEvent.keyDown(text, { key: "z", code: "KeyZ", keyCode: 90, ctrlKey: true, shiftKey: true })
    await waitFor(() => expect(current.room.markdown).toContain("The end is near."))
    await rested(canvasElement)
  },
}

export const MovingAndTyping: Story = {
  render: () => <LiveWindow others={[maya]} />,
  parameters: storyDocumentation("A caret the person just moved stays where they put it, whatever others write at that moment."),
  play: async ({ canvasElement }) => {
    const { text } = await ready(canvasElement)
    await caretAfter(text, "The end")
    const pause = (time: number) => new Promise(resolve => setTimeout(resolve, time))
    const letters = "abcdefghijklmnop"
    for (const [round, letter] of [...letters].entries()) {
      document.getSelection()!.modify("move", "backward", "lineboundary")
      await pause(110)
      fireEvent.keyDown(text, { key: "End" })
      document.getSelection()!.modify("move", "forward", "lineboundary")
      for (let turn = 0; turn <= round % 4; turn++) {
        current.writers[0].type("The end", "!")
        await pause(round * 7 % 23)
      }
      await userEvent.keyboard(letter)
    }
    await waitFor(() => expect(current.room.markdown).toMatch(new RegExp(`The end!{40}\\.${letters}\n$`)))
    await rested(canvasElement)
  },
}

export const Nesting: Story = {
  render: () => <LiveWindow others={[maya]} />,
  parameters: storyDocumentation("A new item can be hung under the one above it before it holds a word, while someone else writes in the same list."),
  play: async ({ canvasElement }) => {
    const { text } = await ready(canvasElement)
    await caretAfter(text, "Book the tram")
    await userEvent.keyboard("{Enter}")
    await waitFor(() => expect(current.room.markdown).toContain("- Book the tram\n-\n"))
    await userEvent.keyboard("{Tab}")
    await waitFor(() => expect(current.room.markdown).toContain("- Book the tram\n  - &#8203;\n"))
    current.writers[0].type("Pack flat shoes", "!")
    await waitFor(() => expect(text).toHaveTextContent("flat shoes!"))
    await userEvent.keyboard("Line 28")
    await waitFor(() => expect(current.room.markdown).toBe(markdown.replace("flat shoes", "flat shoes!").replace("Book the tram", "Book the tram\n  - Line 28")))
    await rested(canvasElement)
  },
}

const outline = "# Trip to Lisbon\n\n## Where we stay\n\n## Getting around\n\n### By tram\n\n## What it costs\n"
const waits = (text: HTMLElement) => [...text.querySelectorAll<HTMLElement>("[data-unwritten]")].map(heading => [heading.textContent, heading.dataset.unwritten, heading.dataset.writer])

function FillingIn() {
  const [working, setWorking] = React.useState(true)
  return <>
    <LiveWindow others={[scout]} text={outline} writer={working ? "Scout" : undefined} />
    <Button type="button" onClick={() => setWorking(false)}>Scout is done</Button>
  </>
}

export const Outline: Story = {
  render: () => <FillingIn />,
  parameters: storyDocumentation("An agent writes the headings first and then fills in each section. Name it with outlineWriter while it works: sections that are still empty are faint, and the first of them carries its name."),
  play: async ({ canvasElement }) => {
    const { canvas, text } = await ready(canvasElement)
    await waitFor(() => expect(waits(text)).toEqual([["Where we stay", "next", "Scout"], ["Getting around", "later", undefined], ["By tram", "later", undefined], ["What it costs", "later", undefined]]))
    current.writers[0].type("Where we stay", "\n\nA flat in Alfama.")
    await waitFor(() => expect(waits(text)).toEqual([["Getting around", "next", "Scout"], ["By tram", "later", undefined], ["What it costs", "later", undefined]]))
    current.writers[0].type("By tram", "\n\nLine 28.")
    await waitFor(() => expect(waits(text)).toEqual([["What it costs", "next", "Scout"]]))
    await userEvent.click(canvas.getByRole("button", { name: "Scout is done" }))
    await waitFor(() => expect(waits(text)).toEqual([]))
    await rested(canvasElement)
  },
}

const wide = `| ${Array.from({ length: 12 }, (_, index) => `Column number ${index}`).join(" | ")} |\n|${" - |".repeat(12)}\n| ${Array.from({ length: 12 }, (_, index) => `cell ${index}`).join(" | ")} |\n`

export const WideTable: Story = {
  render: () => <LiveWindow others={[maya]} text={wide} width={500} />,
  parameters: {
    ...storyDocumentation("A caret in a table that scrolls stays with its words."),
    // axe sees no keyboard access here: moving the text caret is what scrolls the table.
    a11y: { config: { rules: [{ id: "scrollable-region-focusable", enabled: false }] } },
  },
  play: async ({ canvasElement }) => {
    const { text } = await ready(canvasElement)
    current.writers[0].type("cell 1", "")
    await waitFor(() => expect(caretOf(canvasElement, "Maya")).not.toBeNull())
    const cell = [...text.querySelectorAll("td")][1]
    const between = () => caretOf(canvasElement, "Maya")!.getBoundingClientRect().left - cell.getBoundingClientRect().left
    await waitFor(() => expect(between()).toBeGreaterThan(0))
    const before = between()
    let scroller: HTMLElement = cell
    while (scroller.scrollWidth <= scroller.clientWidth || getComputedStyle(scroller).overflowX === "visible") scroller = scroller.parentElement!
    await expect(text.contains(scroller)).toBe(true)
    scroller.scrollLeft = 60
    await waitFor(() => expect(Math.abs(between() - before)).toBeLessThan(1))
    await expect(scroller.scrollLeft).toBe(60)
    await rested(canvasElement)
  },
}

export const Composing: Story = {
  render: () => <LiveWindow others={[maya]} />,
  parameters: storyDocumentation("Changes from others wait while an input method composes a word."),
  play: async ({ canvasElement }) => {
    const { text } = await ready(canvasElement)
    await caretAfter(text, "The end")
    text.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }))
    current.writers[0].type("Trip to Lisbon", " in May")
    await new Promise(resolve => setTimeout(resolve, 200))
    await expect(text).not.toHaveTextContent("in May")
    text.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "" }))
    await waitFor(() => expect(text).toHaveTextContent("in May"))
    await rested(canvasElement)
  },
}

export const LookOnly: Story = {
  render: () => <LiveWindow others={[maya]} onStart={React.useCallback((room: Room) => { room.session.allow(false); return () => {} }, [])} />,
  parameters: storyDocumentation("Someone who may only look sees the others write, and has no formatting tools."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const text = await canvas.findByLabelText("Trip")
    await waitFor(() => expect(text).toHaveAttribute("contenteditable", "false"))
    current.writers[0].type("The end", " of day one")
    await waitFor(() => expect(text).toHaveTextContent("The end of day one."))
    await expect(canvas.queryByRole("group", { name: "Document formatting" })).toBeNull()
    current.session.allow(true)
    await waitFor(() => expect(text).toHaveAttribute("contenteditable", "true"))
    await rested(canvasElement)
  },
}

export const AccessTakenAway: Story = {
  render: () => <LiveWindow others={[maya]} />,
  parameters: storyDocumentation("The text leaves the screen at once when the person may no longer see it. The host says why."),
  play: async ({ canvasElement }) => {
    await ready(canvasElement)
    current.session.end("no_access")
    await waitFor(() => expect(canvasElement).not.toHaveTextContent("Lisbon"))
    await expect(canvasElement).toHaveTextContent("no_access")
  },
}

const reported = fn()

function TwoDocuments() {
  const trip = useRoom([maya])
  const menu = useRoom([], "# Dinner\n\nFish and rice.\n")
  const [which, setWhich] = React.useState<"trip" | "menu">("trip")
  const { session, room } = which === "trip" ? trip : menu
  return <>
    <button type="button" onClick={() => setWhich("menu")}>Open the menu</button>
    <LiveDocumentEditor session={session} markdown={room.markdown} onMarkdownChange={text => reported(which, text)} label="Trip" />
  </>
}

export const AnotherDocument: Story = {
  render: () => <TwoDocuments />,
  parameters: storyDocumentation("A new session opens another document. What was typed last is reported for the one that is left."),
  play: async ({ canvasElement }) => {
    reported.mockClear()
    const { canvas, text } = await ready(canvasElement)
    await new Promise(resolve => setTimeout(resolve, 400))
    await expect(reported).not.toHaveBeenCalled()
    await caretAfter(text, "The end")
    await userEvent.keyboard(" is near")
    canvas.getByRole("button", { name: "Open the menu" }).click()
    await waitFor(() => expect(canvas.getByRole("textbox", { name: "Trip" })).toHaveTextContent("Fish and rice."))
    await expect(reported.mock.lastCall).toEqual(["trip", markdown.replace("The end", "The end is near")])
    const reports = reported.mock.calls.length
    await new Promise(resolve => setTimeout(resolve, 400))
    await expect(reported).toHaveBeenCalledTimes(reports)
  },
}

export const Everyone: Story = {
  render: () => <LiveWindow others={[maya, tom, scout, ines, person("reader", "Ada")]} />,
  parameters: storyDocumentation("Up to three faces show, then a count. The list names everyone, and choosing someone goes to their caret."),
  play: async ({ canvasElement }) => {
    const { canvas } = await ready(canvasElement)
    current.writers[3].type("The end", "")
    current.writers[2].type("Pack flat shoes", "")
    await userEvent.click(await canvas.findByRole("button", { name: "5 others are here" }))
    const list = within(await within(canvasElement.ownerDocument.body).findByRole("menu"))
    await expect(list.getAllByRole("menuitem")).toHaveLength(5)
    await waitFor(() => expect(list.getByRole("menuitem", { name: /Ada/ })).toHaveTextContent("Reading"))
    await waitFor(() => expect(list.getByRole("menuitem", { name: /Scout/ })).toHaveTextContent("Agent"))
    await userEvent.click(list.getByRole("menuitem", { name: /Inês/ }))
    await waitFor(() => expect(caretOf(canvasElement, ines.name)).toHaveAttribute("data-talking"))
    await waitFor(() => expect(within(canvasElement.ownerDocument.body).queryByRole("menu")).toBeNull())
    await rested(canvasElement)
  },
}

export const Phone: Story = {
  render: () => <LiveWindow width={375} others={[maya, ines]} />,
  parameters: storyDocumentation("The editor works at phone width. A name near the edge opens towards the text."),
  play: async ({ canvasElement }) => {
    const { text } = await ready(canvasElement)
    current.writers[1].type("Everyone books their", "")
    await waitFor(() => expect(caretOf(canvasElement, ines.name)).not.toBeNull())
    const page = text.closest(".nessa-document-editor")!
    await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth)
    const name = caretOf(canvasElement, ines.name)!.firstElementChild!
    await waitFor(() => expect(name.getBoundingClientRect().right).toBeLessThanOrEqual(page.getBoundingClientRect().right + 24))
    await rested(canvasElement)
  },
}
