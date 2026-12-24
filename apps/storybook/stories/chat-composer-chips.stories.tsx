import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { Ticket } from "lucide-react"
import { expect, userEvent, waitFor, within } from "storybook/test"
import { ChatComposer, ChatComposerMarkdownEditor, fileChip, githubChips, skillChip, type ChipRule } from "@nessalabs/ui"
import { storyDocumentation } from "./story-documentation"

const meta = {
  title: "Conversation/ChatComposerChips",
  component: ChatComposerMarkdownEditor,
  tags: ["autodocs", "test"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof ChatComposerMarkdownEditor>
export default meta
type Story = StoryObj<typeof meta>

/** A new kind of pill is one rule: the words it is for, an icon, and what to show. */
const ticketChip: ChipRule = {
  pattern: /https:\/\/tickets\.example\/(\w+-\d+)/,
  icon: <Ticket />,
  label: ([, id]) => id,
}

const chips = [...githubChips, skillChip, fileChip, ticketChip]

function ChipsExample({ initial }: { initial: string }) {
  const [text, setText] = React.useState(initial)
  return <div className="mx-auto w-full max-w-xl space-y-4">
    <ChatComposer>
      <ChatComposerMarkdownEditor chips={chips} defaultContent={{ text: initial, parts: [] }} onContentChange={(content) => setText(content.text)} />
    </ChatComposer>
    <pre data-testid="chips-draft" className="whitespace-pre-wrap">{text}</pre>
  </div>
}

export const ReadyMade: Story = {
  parameters: storyDocumentation("githubChips, skillChip and fileChip draw pull requests, issues, commits, files, repositories, skills and paths. The draft below keeps the words themselves."),
  render: () => <ChipsExample initial="/code-review https://github.com/nessalabs/nessa_ui/pull/21 fixes https://github.com/nessalabs/nessa_ui/issues/7 in @src/composer.tsx" />,
  play: async ({ canvasElement }) => {
    const editor = within(canvasElement).getByRole("textbox", { name: "Message" })
    await waitFor(() => expect([...editor.querySelectorAll("[data-chip-id]")].map((pill) => pill.textContent)).toEqual(["code-review", "nessa_ui #21", "nessa_ui #7", "composer.tsx"]))
  },
}

export const YourOwn: Story = {
  parameters: storyDocumentation("A host adds a pill with one rule in the chips list: a pattern, an icon, and a function from the match to the label. Typing, pasting, copying and undo then work for it as for the ready-made ones."),
  render: () => <ChipsExample initial="" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const editor = canvas.getByRole("textbox", { name: "Message" })
    const pills = () => editor.querySelectorAll("[data-chip-id]")
    const paste = (text: string) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData("text/plain", text)
      editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }))
    }
    await userEvent.click(editor)
    await userEvent.keyboard("Close https://tickets.example/NES-12 and ")
    await waitFor(() => expect(pills()).toHaveLength(1))
    paste("https://tickets.example/NES-13.")
    await waitFor(() => expect(pills()).toHaveLength(2))
    await expect(pills()[1]!).toHaveTextContent("NES-13")
    await expect(pills()[1]!.querySelector("svg")).not.toBeNull()
    await expect(canvas.getByTestId("chips-draft").textContent).toBe("Close https://tickets.example/NES-12 and https://tickets.example/NES-13.")

    // The icon comes back with the pill when it is copied.
    const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control"
    await userEvent.keyboard(`{${modifier}>}a{/${modifier}}`)
    const clipboardData = new DataTransfer()
    editor.dispatchEvent(new ClipboardEvent("cut", { clipboardData, bubbles: true, cancelable: true }))
    paste(clipboardData.getData("text/plain"))
    await waitFor(() => expect(pills()).toHaveLength(2))
    await expect(pills()[0]!.querySelector("svg")).not.toBeNull()
  },
}
