import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, userEvent, within } from "storybook/test"
import { UsageMeter } from "@nessalabs/ui"

import { storyDocumentation } from "./story-documentation"

const meta = {
  title: "Primitives/Usage Meter",
  component: UsageMeter,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "How much of an allowance is used: a named figure and its limit over a thin meter. `limit={null}` means no limit and draws the figure alone. `onOpen` makes the whole meter open what it counts, as one button named by the label. Built from `Stat` and `Meter`; use those directly for a figure that is not an allowance.",
      },
    },
  },
  args: { label: "Published", used: 2, limit: 3 },
  decorators: [
    (Story) => (
      <div className="w-48">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof UsageMeter>

export default meta
type Story = StoryObj<typeof meta>

function Row({ width }: { width: string }) {
  return (
    <div className={width}>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-5.5">
        <UsageMeter label="Published" used={2} limit={3} onOpen={() => {}} />
        <UsageMeter label="Live time" used={12} limit={50} unit="hours" />
        <UsageMeter label="Synced" used={146} limit={500} unit="MB" onOpen={() => {}} />
      </div>
    </div>
  )
}

const fillShare = (meter: HTMLElement) =>
  meter.querySelector("[data-slot=meter-fill]")!.getBoundingClientRect().width /
  meter.getBoundingClientRect().width

export const Playground: Story = {
  parameters: storyDocumentation(
    "One allowance. The play test proves the figure is read whole, as \"2 of 3\", and that a meter that opens nothing is not a button.",
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const meter = canvas.getByRole("meter", { name: "Published" })
    await expect(meter).toHaveAttribute("aria-valuetext", "2 of 3")
    await expect(fillShare(meter)).toBeCloseTo(2 / 3, 1)
    await expect(canvas.queryByRole("button")).toBeNull()
  },
}

export const Edges: Story = {
  parameters: storyDocumentation(
    "Nothing used, all used, past the limit, a limit of zero, and no limit. Past the limit the meter is full and the figure stays true. The play test proves each fill, and that no limit draws no meter.",
  ),
  render: () => (
    <div className="flex flex-col gap-6">
      <UsageMeter label="Nothing used" used={0} limit={3} />
      <UsageMeter label="All used" used={3} limit={3} />
      <UsageMeter label="Past the limit" used={5} limit={3} tone="bad" />
      <UsageMeter label="Zero limit" used={0} limit={0} />
      <UsageMeter label="No limit" used={1204} limit={null} unit="MB" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const cases = [
      ["Nothing used", 0],
      ["All used", 1],
      ["Past the limit", 1],
      ["Zero limit", 1],
    ] as const
    for (const [name, share] of cases) {
      await expect(fillShare(canvas.getByRole("meter", { name }))).toBeCloseTo(share, 2)
    }
    await expect(canvas.queryByRole("meter", { name: "No limit" })).toBeNull()
    await expect(canvasElement).toHaveTextContent("1204 MB")
    await expect(canvasElement).toHaveTextContent("5 of 3")
  },
}

export const Opens: Story = {
  args: { onOpen: fn() },
  parameters: storyDocumentation(
    "With `onOpen`, a click anywhere on the meter opens what it counts, and the keyboard reaches one button named by the label. The play test presses the figure, not the label, and then uses Enter; the meter stays readable beside the button.",
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const root = canvasElement.querySelector("[data-slot=usage-meter]")!
    const box = root.getBoundingClientRect()
    const hit = canvasElement.ownerDocument.elementFromPoint(
      box.left + box.width / 2,
      box.bottom - 2,
    )
    const button = canvas.getByRole("button", { name: "Published" })
    await expect(hit).toBe(button)
    await userEvent.click(button)
    button.blur()
    await userEvent.tab()
    await expect(button).toHaveFocus()
    await expect(getComputedStyle(button).outlineStyle).toBe("solid")
    await userEvent.keyboard("{Enter}")
    await expect(args.onOpen).toHaveBeenCalledTimes(2)
    await expect(canvas.getByRole("meter", { name: "Published" })).toBeVisible()
    button.blur()
  },
}

export const LongestText: Story = {
  parameters: storyDocumentation(
    "A label longer than its column truncates and keeps its chevron; the figure wraps under itself and is never cut. The play test proves nothing reaches past the column.",
  ),
  args: {
    label: "Encrypted copies kept for reading away from this computer",
    used: 1234567,
    limit: 10000000,
    unit: "megabytes",
    formatValue: (value) => value.toLocaleString("en-US"),
    onOpen: () => {},
  },
  play: async ({ canvasElement }) => {
    const root = canvasElement.querySelector<HTMLElement>("[data-slot=usage-meter]")!
    const right = root.getBoundingClientRect().right
    for (const part of root.querySelectorAll("svg, [data-slot=stat-value]")) {
      await expect(part.getBoundingClientRect().right).toBeLessThanOrEqual(right + 0.5)
    }
  },
}

export const Narrow: Story = {
  parameters: storyDocumentation(
    "Several side by side reflow to one column when there is no room for two.",
  ),
  decorators: [(Story) => <Story />],
  render: () => <Row width="w-60" />,
}

export const Light: Story = {
  globals: { theme: "light" },
  parameters: storyDocumentation("Three allowances in a row, in Light."),
  render: () => <Row width="-mx-46 w-140" />,
}

export const Dark: Story = {
  globals: { theme: "dark" },
  parameters: storyDocumentation("The same row in Dark."),
  render: () => <Row width="-mx-46 w-140" />,
}
