import type { Meta, StoryObj } from "@storybook/react-vite"
import {
  Activity,
  CalendarDays,
  FlaskConical,
  GitPullRequest,
  GraduationCap,
  HardDrive,
} from "lucide-react"
import { expect, fn, userEvent, within } from "storybook/test"
import { PluginTile } from "@nessalabs/ui"

import { storyDocumentation } from "./story-documentation"

const meta = {
  title: "Primitives/Plugin Tile",
  component: PluginTile,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "One plugin in a gallery as a single button. A chevron says pressing it opens the plugin; a plus says it can be added. There is no menu on the tile: what else can be done belongs on the plugin's own page. `problem` colours the line for a plugin that needs a person.",
      },
    },
  },
  args: {
    icon: <GraduationCap strokeWidth={1.7} />,
    name: "Student workspace",
    description: "Classes, deadlines and study",
    installed: true,
  },
  decorators: [
    (Story) => (
      <div className="w-72">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PluginTile>

export default meta
type Story = StoryObj<typeof meta>

const plugins = [
  { name: "Student workspace", description: "Classes, deadlines and study", Icon: GraduationCap, installed: true },
  { name: "GitHub", description: "Issues, pull requests and CI", Icon: GitPullRequest, installed: true },
  { name: "Google Drive", description: "Docs, Sheets and Slides", Icon: HardDrive, installed: false },
  { name: "Calendar", description: "Events and free time", Icon: CalendarDays, installed: false },
  { name: "Lab notes", description: "Sign in again to use it", Icon: FlaskConical, installed: true, problem: true },
  { name: "Ops console", description: "Services, alerts and deploys", Icon: Activity, installed: false },
]

function Gallery({ columns }: { columns: string }) {
  return (
    <div className={`-mx-2.5 grid gap-x-1 ${columns}`}>
      {plugins.map(({ Icon, ...plugin }) => (
        <PluginTile key={plugin.name} icon={<Icon strokeWidth={1.7} />} {...plugin} />
      ))}
    </div>
  )
}

export const Playground: Story = {
  args: { onClick: fn() },
  parameters: storyDocumentation(
    "An installed plugin. The play test proves the tile is one button named by the plugin, described by its line, and pressed by pointer and keyboard.",
  ),
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole("button", { name: "Student workspace" })
    await expect(button).toHaveAccessibleDescription("Classes, deadlines and study")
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

export const CanBeAdded: Story = {
  args: { icon: <HardDrive strokeWidth={1.7} />, name: "Google Drive", description: "Docs, Sheets and Slides", installed: false },
  parameters: storyDocumentation(
    "A plugin that is not here yet has a plus, and its button says so: \"Add Google Drive\".",
  ),
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("button", { name: "Add Google Drive" }),
    ).toBeVisible()
  },
}

export const NameOnly: Story = {
  args: { description: undefined },
  parameters: storyDocumentation("Without a line, the name sits centred on the mark."),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("button")).not.toHaveAttribute(
      "aria-describedby",
    )
  },
}

export const LongestText: Story = {
  args: {
    name: "Internationalisation-and-localisation-workbench for the whole company",
    description: "Donaudampfschifffahrtsgesellschaftskapitän, translations, reviews and glossaries",
  },
  parameters: storyDocumentation(
    "A long name and line each truncate on one row, and the chevron keeps its place. The play test proves nothing reaches past the tile.",
  ),
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button")
    await expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth)
    await expect(button.querySelector(":scope > svg")!.getBoundingClientRect().width).toBe(15)
  },
}

export const Narrow: Story = {
  parameters: storyDocumentation("A gallery in one column, 240px wide."),
  decorators: [(Story) => <div className="-mx-6 w-60"><Story /></div>],
  render: () => <Gallery columns="grid-cols-1" />,
}

export const Light: Story = {
  globals: { theme: "light" },
  parameters: storyDocumentation(
    "A gallery of installed plugins, plugins that can be added, and one that needs a person. The grid's negative margin lines the marks up with a heading above.",
  ),
  render: () => (
    <div className="-mx-34 w-140 font-sans">
      <h3 className="mb-2 nessa-text-5 font-medium">Plugins</h3>
      <Gallery columns="grid-cols-2" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const heading = within(canvasElement).getByRole("heading")
    const mark = canvasElement.querySelector("[data-slot=plugin-tile-icon]")!
    await expect(mark.getBoundingClientRect().left).toBeCloseTo(
      heading.getBoundingClientRect().left,
      0,
    )
  },
}

export const Dark: Story = {
  ...Light,
  globals: { theme: "dark" },
  parameters: storyDocumentation("The same gallery in Dark."),
}
