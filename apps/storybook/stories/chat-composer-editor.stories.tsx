import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, userEvent, waitFor, within } from "storybook/test"
import {
  Button,
  ChatComposer,
  ChatComposerAction,
  ChatComposerActions,
  ChatComposerEditor,
  ChatComposerFooter,
  ChatComposerSubmit,
  ChatComposerTrigger,
  fileChip,
  githubChips,
  skillChip,
  SectionedListbox,
  type ChatComposerContent,
  type ChatComposerEditorHandle,
} from "@nessalabs/ui"
import { Plus } from "lucide-react"

import { storyDocumentation } from "./story-documentation"
import {
  filterSlashSections,
  mentionSections,
  renderSlashItem,
  renderTeammate,
  teammateAvatarSrc,
  teammates,
  type Teammate,
} from "./composer-demo-data"

/** Returns the inline chips currently rendered inside the story canvas. */
function chipsIn(canvasElement: HTMLElement): HTMLElement[] {
  return Array.from(
    canvasElement.querySelectorAll<HTMLElement>(
      '[data-slot="chat-composer-chip"]',
    ),
  )
}

/** Returns the open trigger panel for one trigger sequence, if any. */
function panelFor(canvasElement: HTMLElement, trigger: string) {
  return canvasElement.ownerDocument.body.querySelector<HTMLElement>(
    `[data-slot="chat-composer-trigger-panel"][data-trigger="${trigger}"]`,
  )
}

/**
 * Harness for the inline-chip stories: hosts submitted state and the hover
 * card, mirrors editor content for submit enablement, inserts chips from the
 * `/` and `@` trigger menus and from large pastes, and surfaces chip press
 * and hover actions.
 */
function InlineComposerExample() {
  const editorRef = React.useRef<ChatComposerEditorHandle>(null)
  const [content, setContent] = React.useState<ChatComposerContent>({
    text: "",
    parts: [],
  })
  const [submitted, setSubmitted] = React.useState("")
  const [pressedChip, setPressedChip] = React.useState("")
  const [hoverCard, setHoverCard] = React.useState<{
    teammate: Teammate
    left: number
    top: number
  } | null>(null)
  const nextId = React.useRef(0)

  const chipId = () => {
    nextId.current += 1
    return `chip-${nextId.current}`
  }
  const chipCount = content.parts.filter((part) => part.type === "chip").length
  const canSubmit = content.text.trim().length > 0 || chipCount > 0

  return (
    <div
      data-slot="chat-composer-demo-frame"
      className="grid min-w-0 w-[min(60rem,calc(100vw-2rem))] gap-3 rounded-[2rem] bg-background p-2 sm:p-8"
    >
      {submitted ? (
        <p role="status" className="text-sm text-muted-foreground">
          Sent: {submitted}
        </p>
      ) : null}
      {pressedChip ? (
        <p
          data-slot="chip-press-note"
          className="text-sm text-muted-foreground"
        >
          Chip pressed: {pressedChip}
        </p>
      ) : null}
      {hoverCard ? (
        <div
          data-slot="teammate-card"
          // Fixed and non-interactive: the card overlays the page anchored
          // to the chip, so appearing never shifts the composer's layout or
          // steals the hover from the chip underneath it.
          style={{ left: hoverCard.left, top: hoverCard.top - 8 }}
          className="pointer-events-none fixed z-50 flex w-fit -translate-y-full items-center gap-2.5 rounded-xl border border-border bg-popover px-3 py-2 font-sans text-popover-foreground shadow-md"
        >
          <img
            src={teammateAvatarSrc(hoverCard.teammate)}
            alt=""
            aria-hidden="true"
            className="size-8 rounded-full"
          />
          <span className="text-sm">
            <span className="font-medium">{hoverCard.teammate.name}</span>
            <span className="text-muted-foreground">
              {" "}
              {hoverCard.teammate.role}
            </span>
          </span>
        </div>
      ) : null}
      <ChatComposer
        onSubmit={(event) => {
          event.preventDefault()
          const current = editorRef.current?.getContent()
          if (!current || current.text.trim().length === 0) return
          const chips = current.parts.filter(
            (part) => part.type === "chip",
          ).length
          setSubmitted(
            [current.text.trim(), chips > 0 ? `(+${chips} chips)` : ""]
              .filter(Boolean)
              .join(" "),
          )
          editorRef.current?.clear()
        }}
      >
        <ChatComposerEditor
          ref={editorRef}
          placeholder="Message, / for skills, @ to mention"
          onContentChange={setContent}
          onChipPress={(chip) => setPressedChip(chip.label)}
          onChipHoverChange={(chip, element) => {
            const teammate =
              chip?.kind === "mention"
                ? teammates.find((entry) => entry.name === chip.label)
                : undefined
            if (!teammate || !element) {
              setHoverCard(null)
              return
            }
            const rect = element.getBoundingClientRect()
            setHoverCard({ teammate, left: rect.left, top: rect.top })
          }}
          onPasteAttachment={(text) =>
            editorRef.current?.insertChip({
              id: chipId(),
              kind: "pasted-text",
              label: `Pasted text (${text.split("\n").length} lines)`,
              className: "text-primary",
            })
          }
        />
        <ChatComposerTrigger trigger="/" label="Skills and plugins">
          {({ query, clearTrigger }) => (
            <SectionedListbox
              sections={filterSlashSections(query)}
              getItemId={(item) => item.id}
              renderItem={renderSlashItem}
              onValueChange={(_, item) => {
                clearTrigger()
                editorRef.current?.insertChip({
                  id: chipId(),
                  kind: item.kind,
                  label: item.label,
                  icon: item.icon,
                  className: "text-primary",
                })
              }}
              listLabel="Skills and plugins"
              emptyMessage="No matching skills or plugins"
            />
          )}
        </ChatComposerTrigger>
        <ChatComposerTrigger trigger="@" label="Mention a teammate">
          {({ query, clearTrigger }) => (
            <SectionedListbox
              sections={mentionSections(query)}
              getItemId={(teammate) => teammate.id}
              renderItem={renderTeammate}
              onValueChange={(_, teammate) => {
                clearTrigger()
                editorRef.current?.insertChip({
                  id: chipId(),
                  kind: "mention",
                  label: teammate.name,
                  icon: (
                    <img
                      src={teammateAvatarSrc(teammate)}
                      alt=""
                      draggable={false}
                      className="size-full rounded-full"
                    />
                  ),
                  className: "text-primary",
                })
              }}
              listLabel="Teammates"
              emptyMessage="No teammates found"
            />
          )}
        </ChatComposerTrigger>
        <ChatComposerFooter>
          <ChatComposerActions>
            <ChatComposerAction aria-label="Add attachment" title="Add attachment">
              <Plus aria-hidden="true" />
            </ChatComposerAction>
          </ChatComposerActions>
          <ChatComposerActions className="justify-end">
            <ChatComposerSubmit disabled={!canSubmit} />
          </ChatComposerActions>
        </ChatComposerFooter>
      </ChatComposer>
    </div>
  )
}

const meta = {
  title: "Conversation/ChatComposerEditor",
  component: ChatComposerEditor,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A rich chat-composer input where attachments are true inline chips: atomic non-editable pills that flow with the text on its baseline and type metrics, carry kind or custom icons (including images), delete as a whole with Backspace, and surface press and hover actions. Pastes and drops land as plain text; large pastes route to the host as attachments. Composes with ChatComposer and ChatComposerTrigger in place of the plain textarea input.",
      },
    },
  },
} satisfies Meta<typeof ChatComposerEditor>

export default meta
type Story = StoryObj<typeof meta>

export const InlineAttachments: Story = {
  parameters: storyDocumentation(
    "Attachments render as atomic inline pills — an icon plus colored text on the same baseline and type metrics as the message, drawn within one line — so \"talk to [Mira Chen] and then [Sasha Ortiz]\" keeps its meaning. Tokens carry custom icons (here avatar images) and custom classes, delete as a whole with Backspace, report presses through onChipPress, and report hover through onChipHoverChange — here a contact card. Chip press and hover are pointer affordances (the declared inline-text exception): the caret can never land inside a chip, and Backspace remains the keyboard path.",
  ),
  render: () => <InlineComposerExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const rootStyle = getComputedStyle(
      canvasElement.ownerDocument.documentElement,
    )
    const chips = () => chipsIn(canvasElement)
    const editor = canvas.getByRole("textbox", { name: "Message" })

    await userEvent.type(editor, "talk to @mi")
    await waitFor(async () => expect(panelFor(canvasElement, "@")).not.toBeNull())
    await userEvent.keyboard("{Enter}")
    await waitFor(async () => expect(panelFor(canvasElement, "@")).toBeNull())
    await waitFor(async () => expect(chips()).toHaveLength(1))
    await expect(chips()[0]).toHaveTextContent(/Mira Chen$/)

    await userEvent.type(editor, "and then @sa")
    await waitFor(async () => expect(panelFor(canvasElement, "@")).not.toBeNull())
    await userEvent.keyboard("{Enter}")
    await waitFor(async () => expect(panelFor(canvasElement, "@")).toBeNull())
    await waitFor(async () => expect(chips()).toHaveLength(2))
    await expect(chips()[1]).toHaveTextContent(/Sasha Ortiz$/)

    const editorStyle = getComputedStyle(editor)
    for (const chip of chips()) {
      const chipStyle = getComputedStyle(chip)
      // A pill keeps the message's type size and never sets the height of its line.
      await expect(chipStyle.fontSize).toBe(editorStyle.fontSize)
      await expect(chip.getBoundingClientRect().height).toBeLessThanOrEqual(parseFloat(editorStyle.lineHeight))
      // The chips demonstrate custom chip classes via a token text color.
      await expect(chipStyle.color).toBe(
        rootStyle.getPropertyValue("--primary").trim(),
      )
    }
    // Mention chips demonstrate custom icons: an avatar image.
    await expect(chips()[0]!.querySelector("img")).not.toBeNull()
    // The chip renders inside a non-editable host outside the tab order —
    // the declared pointer-affordance exception; Backspace deletion is the
    // keyboard path.
    const host = chips()[0]!.closest<HTMLElement>(
      '[data-slot="chat-composer-chip-host"]',
    )!
    await expect(host.isContentEditable).toBe(false)
    await expect(host.hasAttribute("tabindex")).toBe(false)

    // Hovering a person chip surfaces the host's contact card.
    const card = () =>
      canvasElement.querySelector('[data-slot="teammate-card"]')
    await expect(card()).toBeNull()
    await userEvent.hover(chips()[0]!)
    await waitFor(async () => expect(card()).not.toBeNull())
    await expect(card()).toHaveTextContent("Mira Chen")
    await userEvent.unhover(chips()[0]!)
    await waitFor(async () => expect(card()).toBeNull())

    // Pressing a chip hands it to the host for actions.
    await userEvent.click(chips()[0]!)
    await expect(
      canvasElement.querySelector('[data-slot="chip-press-note"]'),
    ).toHaveTextContent("Chip pressed: Mira Chen")

    // Backspace directly after a chip removes the whole chip at once.
    await userEvent.click(editor)
    await userEvent.keyboard("{End}{Backspace}")
    await expect(chips()).toHaveLength(2)
    await userEvent.keyboard("{Backspace}")
    await waitFor(async () => expect(chips()).toHaveLength(1))
    await expect(chips()[0]).toHaveTextContent(/Mira Chen$/)
  },
}

export const PastedTextCapture: Story = {
  parameters: storyDocumentation(
    "onPasteAttachment captures pastes at or above pasteAttachmentMinLength instead of flooding the input — here the host inserts a pasted-text chip at the caret — while short pastes keep flowing in as plain text. All pastes land as plain text.",
  ),
  render: () => <InlineComposerExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const editor = canvas.getByRole("textbox", { name: "Message" })
    const chips = () => chipsIn(canvasElement)
    const longText = Array.from(
      { length: 40 },
      (_, index) => `const value${index} = compute(${index})`,
    ).join("\n")

    await userEvent.click(editor)
    await userEvent.paste(longText)
    await waitFor(async () => expect(chips()).toHaveLength(1))
    await expect(chips()[0]).toHaveAttribute("data-kind", "pasted-text")
    await expect(chips()[0]).toHaveTextContent("Pasted text (40 lines)")
    await expect((editor.textContent ?? "").length).toBeLessThan(80)

    await userEvent.paste("short snippet")
    await expect(editor).toHaveTextContent("short snippet")
    await expect(chips()).toHaveLength(1)
  },
}

export const SlashSkillMenu: Story = {
  parameters: storyDocumentation(
    "Typing the / trigger opens host-supplied menu content anchored above the composer — here a SectionedListbox of skills and plugins. Typing filters via the trigger query, Enter attaches the primary match as a chip and clears the token, and Escape dismisses the menu until the token changes. With no selectable option, Enter submits as usual.",
  ),
  render: () => <InlineComposerExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const rootStyle = getComputedStyle(
      canvasElement.ownerDocument.documentElement,
    )
    const panel = () => panelFor(canvasElement, "/")
    const chips = () => chipsIn(canvasElement)
    const editor = canvas.getByRole("textbox", { name: "Message" })

    await userEvent.type(editor, "/")
    await waitFor(async () => expect(panel()).not.toBeNull())
    await expect(getComputedStyle(panel()!).backgroundColor).toBe(
      rootStyle.getPropertyValue("--popover").trim(),
    )
    const composer = canvasElement.querySelector<HTMLElement>(
      '[data-slot="chat-composer"]',
    )!
    const composerRect = composer.getBoundingClientRect()
    const panelRect = panel()!.getBoundingClientRect()
    await expect(panelRect.width).toBeCloseTo(composerRect.width, 0)
    await expect(
      within(panel()!).getAllByRole("option").length,
    ).toBeGreaterThan(3)

    await userEvent.type(editor, "lin")
    await waitFor(async () =>
      expect(within(panel()!).getAllByRole("option")).toHaveLength(1),
    )
    await userEvent.keyboard("{Enter}")
    await waitFor(async () => expect(panel()).toBeNull())
    await waitFor(async () => expect(chips()).toHaveLength(1))
    await expect(chips()[0]).toHaveAttribute("data-kind", "plugin")
    await expect(chips()[0]).toHaveTextContent(/^Linear$/)
    await expect(canvas.queryByRole("status")).not.toBeInTheDocument()

    await userEvent.type(editor, "/")
    await waitFor(async () => expect(panel()).not.toBeNull())
    await userEvent.keyboard("{Escape}")
    await waitFor(async () => expect(panel()).toBeNull())

    // The dismissal holds while the token is unchanged, and Enter submits
    // straight through it.
    await userEvent.type(editor, "zzz")
    await expect(panel()).toBeNull()
    await userEvent.keyboard("{Enter}")
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Sent: Linear /zzz (+1 chips)",
    )
    await waitFor(async () => expect(chips()).toHaveLength(0))

    // With the menu open but nothing selectable, Enter keeps submitting.
    await userEvent.type(editor, "/qqq")
    await waitFor(async () => expect(panel()).not.toBeNull())
    await expect(within(panel()!).queryAllByRole("option")).toHaveLength(0)
    await userEvent.keyboard("{Enter}")
    await waitFor(async () => expect(panel()).toBeNull())
    await expect(canvas.getByRole("status")).toHaveTextContent("Sent: /qqq")
  },
}

export const MentionTrigger: Story = {
  parameters: storyDocumentation(
    "A second trigger on @ presents its own panel content mid-message — here a People listbox. ArrowDown moves focus into the options, Enter or Tab attaches the mention as a chip without the trigger text, and Backspace deletes the whole chip at once.",
  ),
  render: () => <InlineComposerExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const panel = () => panelFor(canvasElement, "@")
    const chips = () => chipsIn(canvasElement)
    const editor = canvas.getByRole("textbox", { name: "Message" })

    await userEvent.type(editor, "Ping @mi")
    await waitFor(async () => expect(panel()).not.toBeNull())
    await waitFor(async () =>
      expect(within(panel()!).getAllByRole("option")).toHaveLength(1),
    )

    await userEvent.keyboard("{ArrowDown}")
    const option = within(panel()!).getByRole("option", { name: /Mira Chen/ })
    await expect(option).toHaveFocus()

    // Typing while an option holds focus redirects into the query and must
    // not dismiss the menu (the refocus is not an outside interaction).
    await userEvent.keyboard("r")
    await waitFor(async () => expect(editor).toHaveFocus())
    await expect(panel()).not.toBeNull()
    await waitFor(async () =>
      expect(within(panel()!).getAllByRole("option")).toHaveLength(1),
    )

    await userEvent.keyboard("{Enter}")

    await waitFor(async () => expect(panel()).toBeNull())
    await waitFor(async () => expect(chips()).toHaveLength(1))
    await expect(chips()[0]).toHaveAttribute("data-kind", "mention")
    await expect(chips()[0]).toHaveTextContent(/Mira Chen$/)
    await expect(editor).toHaveTextContent(/^Ping/)

    // Backspace deletes the trailing space, then the whole chip at once.
    await userEvent.keyboard("{Backspace}{Backspace}")
    await waitFor(async () => expect(chips()).toHaveLength(0))

    // Tab selects the highlighted option just like Enter.
    await userEvent.type(editor, "@no")
    await waitFor(async () => expect(panel()).not.toBeNull())
    await userEvent.keyboard("{Tab}")
    await waitFor(async () => expect(panel()).toBeNull())
    await waitFor(async () => expect(chips()).toHaveLength(1))
    await expect(chips()[0]).toHaveTextContent(/Noah Patel$/)
  },
}

/** Puts words into the middle of its draft and the caret after them, in one commit, as dictation does. */
function PlacedCaretExample() {
  const [draft, setDraft] = React.useState({ text: "one @src/a.ts three", caret: 4 })
  const [asked, setAsked] = React.useState("")
  const editor = React.useRef<ChatComposerEditorHandle>(null)
  React.useLayoutEffect(() => {
    editor.current?.select(draft.caret)
    setAsked(`${editor.current?.caret()}: ${editor.current?.getContent().text}`)
  }, [draft.caret])
  return <div className="mx-auto w-full max-w-xl space-y-4">
    <ChatComposer>
      <ChatComposerEditor ref={editor} value={draft.text} chips={[fileChip]} placeholder="Message" onContentChange={(content) => setDraft((now) => ({ ...now, text: content.text }))} />
    </ChatComposer>
    <Button onClick={() => setDraft({ text: "one two and @src/a.ts three", caret: 8 })}>Say two and</Button>
    <pre data-testid="held-text" className="whitespace-pre-wrap">{draft.text}</pre>
    <pre data-testid="asked" className="whitespace-pre-wrap">{asked}</pre>
  </div>
}

export const PlacedCaret: Story = {
  parameters: storyDocumentation(
    "A host may give new text and place the caret in it in one commit. The editor holds the new text by the time it is asked for anything, so the caret stays where the host put it.",
  ),
  render: () => <PlacedCaretExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const text = (id: string) => canvas.getByTestId(id).textContent
    await waitFor(() => expect(text("asked")).toBe("4: one @src/a.ts three"))
    await userEvent.keyboard("x")
    await waitFor(() => expect(text("held-text")).toBe("one x@src/a.ts three"))
    await userEvent.click(canvas.getByRole("button", { name: "Say two and" }))
    await waitFor(() => expect(text("asked")).toBe("8: one two and @src/a.ts three"))
    await userEvent.keyboard("y")
    await waitFor(() => expect(text("held-text")).toBe("one two yand @src/a.ts three"))
  },
}

/** Holds the draft's text itself, the way a host with its own store does. */
function HeldTextExample() {
  const [text, setText] = React.useState("**not bold** @src/my_file.ts")
  const [sent, setSent] = React.useState<string[]>([])
  const editor = React.useRef<ChatComposerEditorHandle>(null)
  return <div className="mx-auto w-full max-w-xl space-y-4">
    <ChatComposer submitOnEnter onSubmit={(event) => { event.preventDefault(); setSent((all) => [...all, text]); setText("") }}>
      <ChatComposerEditor ref={editor} value={text} chips={[...githubChips, skillChip, fileChip]} placeholder="Message" onContentChange={(content) => setText(content.text.slice(0, 60))} />
    </ChatComposer>
    <Button onClick={() => setText((now) => `${now} dictated`)}>Dictate</Button>
    <Button onClick={() => setText("/code-")}>Half a word</Button>
    <Button onClick={() => editor.current?.select(text.indexOf("|"), text.indexOf("|") + 1)}>Find the bar</Button>
    <Button onClick={() => { const at = editor.current?.caret() ?? 0; setText((now) => `${now.slice(0, at)}^${now.slice(at)}`) }}>Mark the caret</Button>
    <pre data-testid="held-text" className="whitespace-pre-wrap">{text}</pre>
    <pre data-testid="sent-text" className="whitespace-pre-wrap">{sent.join("|")}</pre>
  </div>
}

export const HeldText: Story = {
  parameters: storyDocumentation(
    "The host holds the draft through value: it gives back what onContentChange reported, and any other text, such as a dictated word or an emptied draft, replaces what is there. Nothing typed is formatted, and words the chips rules answer for are pills.",
  ),
  render: () => <HeldTextExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const editor = canvas.getByRole("textbox", { name: "Message" })
    const held = () => canvas.getByTestId("held-text").textContent
    const pills = () => [...editor.querySelectorAll("[data-chip-id]")].map((pill) => pill.textContent)
    await waitFor(() => expect(pills()).toEqual(["my_file.ts"]))
    await userEvent.click(editor)
    await userEvent.keyboard("{End} # one{Shift>}{Enter}{/Shift}- two *x*")
    await waitFor(() => expect(held()).toBe("**not bold** @src/my_file.ts # one\n- two *x*"))
    await expect(editor.querySelector("strong, h1, li, em")).toBeNull()
    await userEvent.click(canvas.getByRole("button", { name: "Dictate" }))
    await waitFor(() => expect(editor.textContent).toContain("two *x* dictated"))
    await expect(pills()).toEqual(["my_file.ts"])
    editor.focus()
    await userEvent.keyboard("{Enter}")
    await waitFor(() => expect(canvas.getByTestId("sent-text").textContent).toBe("**not bold** @src/my_file.ts # one\n- two *x* dictated"))
    await waitFor(() => expect(editor).toHaveAttribute("data-empty", "true"))
    await userEvent.keyboard("again")
    await waitFor(() => expect(held()).toBe("again"))

    // Characters are counted as a text box counts them, whatever is drawn as a pill.
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}@src/a.ts now{Shift>}{Enter}{Enter}{/Shift}b|c")
    await userEvent.click(canvas.getByRole("button", { name: "Find the bar" }))
    await userEvent.keyboard("-")
    await waitFor(() => expect(held()).toBe("again\n@src/a.ts now\n\nb-c"))
    await expect(editor).toHaveFocus()
    await userEvent.click(canvas.getByRole("button", { name: "Mark the caret" }))
    await waitFor(() => expect(held()).toBe("again\n@src/a.ts now\n\nb-^c"))
    editor.focus()

    // Another draft starts over: undo cannot bring the one before it into this one.
    const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control"
    await userEvent.keyboard(`{${modifier}>}a{/${modifier}}{Backspace}`)
    await userEvent.click(canvas.getByRole("button", { name: "Dictate" }))
    await waitFor(() => expect(editor.textContent).toContain("dictated"))
    editor.focus()
    await userEvent.keyboard(`{${modifier}>}z{/${modifier}}`)
    await expect(held()).toBe(" dictated")

    // A draft can come back in the middle of a word: it goes on as that word, and is a pill once it is whole.
    await userEvent.keyboard(`{${modifier}>}a{/${modifier}}{Backspace}`)
    await userEvent.click(canvas.getByRole("button", { name: "Half a word" }))
    await waitFor(() => expect(pills()).toEqual(["code-"]))
    editor.focus()
    await userEvent.keyboard("review")
    await expect(pills()).toEqual([])
    await userEvent.keyboard(" it")
    await expect(pills()).toEqual(["code-review"])
    await expect(held()).toBe("/code-review it")
    await userEvent.keyboard(`{${modifier}>}a{/${modifier}}{Backspace}`)

    // The host may refuse an edit: what it holds is what is shown.
    await userEvent.keyboard("x".repeat(80))
    await expect(held()).toHaveLength(60)
    await expect(editor.textContent).toHaveLength(60)
    await userEvent.keyboard("{Alt>}{Enter}{/Alt}")
    await waitFor(() => expect(held()).toBe(""))
  },
}
