import type { Meta, StoryObj } from "@storybook/react-vite"
import { Sparkle } from "lucide-react"
import { DocumentToolButton } from "@nessalabs/ui"
import { expect, within } from "storybook/test"
import { storyDocumentation } from "./story-documentation"

const meta = { title: "Content/DocumentToolButton", component: DocumentToolButton, tags: ["autodocs", "test"], args: { label: "Ask agent" } } satisfies Meta<typeof DocumentToolButton>
export default meta
type Story = StoryObj<typeof meta>

export const HostAction: Story = {
  args: { wide: true, children: <><Sparkle />Ask agent</> },
  parameters: storyDocumentation("DocumentToolButton matches the DocumentEditor toolbar's own tools. Pass it through toolbarEnd for host actions; label names it for assistive technology and its hover title."),
  render: args => <div className="nessa-document-toolbar" role="group" aria-label="Document formatting"><DocumentToolButton {...args} /></div>,
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", { name: "Ask agent" })
    await expect(button).toHaveAttribute("title", "Ask agent")
    await expect(button).toHaveAttribute("type", "button")
  },
}
