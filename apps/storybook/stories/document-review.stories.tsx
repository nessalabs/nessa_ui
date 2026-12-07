import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { DocumentReview, type DocumentComment } from "@nessalabs/ui"
import { expect, userEvent, waitFor, within } from "storybook/test"
import { storyDocumentation } from "./story-documentation"
import { markdown } from "./document-editor-fixture"

const meta = { title: "Content/DocumentReview", component: DocumentReview, args: { title: "Customer launch brief" }, tags: ["autodocs", "test"], parameters: { layout: "padded" } } satisfies Meta<typeof DocumentReview>
export default meta
type Story = StoryObj<typeof meta>

/** Renders the mock's capacity planner as an application-owned code preview. */
function PilotCapacity() {
  const [teams, setTeams] = React.useState(4)
  return <div className="grid grid-cols-2 items-center gap-12 py-1 pb-3">
    <label className="grid gap-1">Pilot teams · {teams}
      <input type="range" min={1} max={12} value={teams} onChange={event => setTeams(Number(event.target.value))}
        className="w-full accent-muted-foreground" />
    </label>
    <div><strong className="text-xl">{teams * 3} h</strong><p className="nessa-text-2 text-muted-foreground">Support time</p></div>
  </div>
}

/** Demonstrates app-owned comments and sharing around the same editor. */
function ReviewExample() {
  const [comments, setComments] = React.useState<DocumentComment[]>([{
    id: "kickoff", author: "Samira Chen", quote: "Run the kickoff",
    text: "Can we include the support contact in the kickoff note?",
    replies: [{ id: "support", author: "Jordan Lee", text: "I’ll add it to the setup guide." }],
  }])
  const [shared, setShared] = React.useState("")
  const reviewMarkdown = markdown.replace("[Pilot capacity planner](./pilot-capacity.html)",
    ["\`\`\`pilot-capacity", "initialTeams: 4", "\`\`\`"].join("\n"))
  return <>
    <DocumentReview title="Customer launch brief" defaultMarkdown={reviewMarkdown} comments={comments}
      afterTitle="Drafted by Launch Agent"
      renderCodeBlock={language => language === "pilot-capacity" ? <PilotCapacity /> : undefined}
      onComment={({ replyTo, ...comment }) => setComments(current => {
        const entry = { ...comment, id: crypto.randomUUID(), author: "Pilot owner" }
        return replyTo ? current.map(thread => thread.id === replyTo
          ? { ...thread, replies: [...(thread.replies ?? []), entry] }
          : thread) : [...current, entry]
      })}
      onShare={document => setShared(document.markdown)} />
    {shared && <pre aria-label="Shared Markdown">{shared}</pre>}
  </>
}

export const Review: Story = {
  globals: { theme: "dark" },
  parameters: storyDocumentation("Use DocumentReview for a resizable comment panel and share or agent actions. The consuming app supplies comments and handles submission and sharing."),
  render: () => <ReviewExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Comments" }))
    await userEvent.type(canvas.getByRole("textbox", { name: "Comment" }), "Pilot guide approved")
    await userEvent.keyboard("{Meta>}{Enter}{/Meta}")
    await expect(canvas.getByText("Pilot guide approved")).toBeVisible()
    const kickoffThread = canvas.getByText("Samira Chen").closest("article")!
    await userEvent.click(within(kickoffThread).getByRole("button", { name: "Reply" }))
    await userEvent.type(canvas.getByRole("textbox", { name: "Comment" }), "Contact included")
    await userEvent.click(canvas.getByRole("button", { name: "Comments" }))
    await userEvent.click(canvas.getByRole("button", { name: "Comments" }))
    await expect(canvas.getByText("Replying to Samira Chen")).toBeVisible()
    await userEvent.keyboard("{Meta>}{Enter}{/Meta}")
    const reopenedThread = canvas.getByText("Can we include the support contact in the kickoff note?").closest("article")!
    await expect(await within(reopenedThread).findByText("Contact included")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Comments" }))
    const capacity = canvas.getByRole("slider").closest("figure")!
    const preview = within(capacity)
    const slider = preview.getByRole("slider")
    const editSource = preview.getByRole("button", { name: "Edit source" })
    await userEvent.hover(slider)
    await expect(editSource.getBoundingClientRect().top).toBeGreaterThanOrEqual(slider.getBoundingClientRect().bottom)
    await userEvent.click(editSource)
    const backToPreview = preview.getByRole("button", { name: "Back to preview" })
    await userEvent.unhover(backToPreview)
    backToPreview.blur()
    await expect(backToPreview).toBeVisible()
    await userEvent.click(backToPreview)
    await expect(preview.getByRole("slider")).toBeVisible()
    editSource.focus()
    await userEvent.keyboard("{Enter}")
    await waitFor(() => expect(capacity.querySelector("pre")?.contains(canvasElement.ownerDocument.getSelection()?.anchorNode ?? null)).toBe(true))
    await userEvent.keyboard("{Escape}")
    await expect(preview.getByRole("slider")).toBeVisible()
    await expect(editSource).toHaveFocus()
    await userEvent.click(canvas.getByRole("button", { name: "Share" }))
    await expect(canvas.getByLabelText("Shared Markdown")).toHaveTextContent("Customer launch brief")
  },
}


export const Preview: Story = {
  globals: { theme: "dark" },
  parameters: storyDocumentation("The document review surface with the launch brief, its readiness table, and its Mermaid handoff diagram."),
  render: () => <ReviewExample />,
}
