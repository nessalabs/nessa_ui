import type { Meta, StoryObj } from "@storybook/react-vite"
import { DocumentPeople, type LivePerson } from "@nessalabs/ui"
import { expect, fn, userEvent, waitFor, within } from "storybook/test"
import { storyDocumentation } from "./story-documentation"

const here = new Uint8Array([1])
const people: LivePerson[] = [
  { key: "maya-1", id: "maya", name: "Maya", kind: "person", color: 1, at: here },
  { key: "maya-2", id: "maya", name: "Maya", kind: "person", color: 1 },
  { key: "tom-1", id: "tom", name: "Tom", kind: "person", color: 2 },
  { key: "scout-1", id: "scout", name: "Scout", kind: "agent", color: 3, at: here },
  { key: "ines-1", id: "ines", name: "Inês Albuquerque de Vasconcelos", kind: "person", color: 4 },
  { key: "ada-1", id: "ada", name: "Ada", kind: "person", color: 5 },
]

const meta = {
  title: "Content/DocumentPeople",
  component: DocumentPeople,
  tags: ["autodocs", "test"],
  args: { people, onShowPerson: fn() },
} satisfies Meta<typeof DocumentPeople>
export default meta
type Story = StoryObj<typeof meta>

export const Everyone: Story = {
  parameters: storyDocumentation("Give DocumentPeople what LiveDocumentEditor reports through onPeople. Two windows of one person count once. Choosing someone with a caret calls onShowPerson, which can call showPerson on the editor."),
  play: async ({ args, canvasElement }) => {
    const pile = within(canvasElement).getByRole("button", { name: "5 others are here" })
    await expect(pile).toHaveTextContent("+2")
    await userEvent.click(pile)
    const list = within(await within(document.body).findByRole("menu"))
    await expect(list.getAllByRole("menuitem")).toHaveLength(5)
    await expect(list.getByRole("menuitem", { name: /Tom/ })).toHaveAttribute("aria-disabled", "true")
    await userEvent.click(list.getByRole("menuitem", { name: /Scout/ }))
    await expect(args.onShowPerson).toHaveBeenCalledWith(expect.objectContaining({ key: "scout-1" }))
    await waitFor(() => expect(within(document.body).queryByRole("menu")).toBeNull())
  },
}

export const OnePerson: Story = {
  args: { people: people.slice(0, 2) },
  parameters: storyDocumentation("With one other person the pile is a single face. With nobody else it draws nothing."),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("button", { name: "Maya is here" })).toBeVisible()
  },
}

const long = "Bartholomew-Maximilian-Featherstonehaugh-Cholmondeley-Warner"

export const ManyPeople: Story = {
  args: {
    people: Array.from({ length: 140 }, (_, index): LivePerson => ({
      key: `${index}`, id: `${index}`, kind: index % 9 ? "person" : "agent", at: index % 2 ? here : undefined, color: index % 8 + 1,
      name: [long, "Z", "美咲 田中", "محمد الأمين", "🦊 Fox"][index % 5],
    })),
  },
  parameters: storyDocumentation("A crowd, long names and other scripts stay inside the list, which scrolls."),
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "140 others are here" }))
    const menu = await within(document.body).findByRole("menu")
    await expect(menu.scrollWidth).toBe(menu.clientWidth)
    await expect(menu.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight)
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(within(document.body).queryByRole("menu")).toBeNull())
  },
}
