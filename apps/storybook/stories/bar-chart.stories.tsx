import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test"
import { BarChart, type BarChartBar } from "@nessalabs/ui"

import { storyDocumentation } from "./story-documentation"

const opens = [
  3, 5, 4, 2, 6, 8, 5, 4, 7, 9, 6, 5, 8, 11, 7, 6, 9, 12, 10, 8, 14, 19, 12, 11, 16, 23,
  31, 18, 22, 27,
]

function days(values: readonly number[]): BarChartBar[] {
  return values.map((value, index) => {
    const date = new Date(Date.UTC(2026, 11, 22 - (values.length - 1 - index)))
    return {
      id: date.toISOString().slice(0, 10),
      label: date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
      value,
    }
  })
}

const meta = {
  title: "Charts/Bar Chart",
  component: BarChart,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "One series of values as bars on a baseline, such as visits per day. Pointing at a bar shows its label and value in a card. The chart is one stop in the tab order: arrow keys, Home and End walk its bars, and Escape puts the card away. The host words the values with `formatValue` and may rename the two ends with `startLabel` and `endLabel`.",
      },
    },
  },
  args: {
    bars: days(opens),
    "aria-label": "Opens per day",
    formatValue: (value) => (value === 1 ? "1 open" : `${value} opens`),
    endLabel: "Today",
  },
  decorators: [
    (Story) => (
      <div className="w-140 max-w-full pt-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BarChart>

export default meta
type Story = StoryObj<typeof meta>

const card = (root: HTMLElement) =>
  root.querySelector<HTMLElement>("[data-slot=chart-tooltip][data-placed=true]")

export const Playground: Story = {
  parameters: storyDocumentation(
    "Thirty days of visits. The play test proves the tallest bar fills the plot, others keep their share, pointing at a bar shows that day's card above it and inside the chart's sides, and leaving puts it away.",
  ),
  play: async ({ canvasElement }) => {
    const chart = canvasElement.querySelector<HTMLElement>("[data-slot=bar-chart]")!
    const plot = within(canvasElement).getByRole("slider", { name: "Opens per day" })
    const bars = [...canvasElement.querySelectorAll<HTMLElement>("[data-slot=bar-chart-bar]")]
    await expect(bars).toHaveLength(30)
    const tall = bars[26]!.getBoundingClientRect().height
    await expect(bars[0]!.getBoundingClientRect().height / tall).toBeCloseTo(3 / 31, 1)

    for (const [index, text] of [
      [0, "23 Nov3 opens"],
      [26, "19 Dec31 opens"],
      [29, "22 Dec27 opens"],
    ] as const) {
      const at = bars[index]!.getBoundingClientRect()
      await userEvent.pointer({
        target: plot,
        coords: { clientX: at.left + at.width / 2, clientY: at.top },
      })
      await waitFor(() => expect(card(canvasElement)).toHaveTextContent(text))
      const placed = card(canvasElement)!.getBoundingClientRect()
      const box = chart.getBoundingClientRect()
      await expect(placed.left).toBeGreaterThanOrEqual(box.left - 0.5)
      await expect(placed.right).toBeLessThanOrEqual(box.right + 0.5)
      await expect(placed.bottom).toBeLessThanOrEqual(at.top + 0.5)
    }
    await userEvent.unhover(plot)
    await waitFor(() => expect(card(canvasElement)).toBeNull())
  },
}

export const Keyboard: Story = {
  tags: ["cross-engine"],
  parameters: storyDocumentation(
    "Tab reaches the chart once and shows the newest day. The play test walks it with the arrows, jumps with Home and End, stops at the ends, and puts the card away with Escape and by leaving.",
  ),
  play: async ({ canvasElement }) => {
    const plot = within(canvasElement).getByRole("slider", { name: "Opens per day" })
    const reads = (text: string) =>
      waitFor(() => expect(plot).toHaveAttribute("aria-valuetext", text))
    await reads("22 Dec, 27 opens")
    await userEvent.tab()
    await expect(plot).toHaveFocus()
    await expect(getComputedStyle(plot).outlineStyle).toBe("solid")
    await waitFor(() => expect(card(canvasElement)).toHaveTextContent("22 Dec27 opens"))
    await userEvent.keyboard("{ArrowLeft}")
    await reads("21 Dec, 22 opens")
    await waitFor(() => expect(card(canvasElement)).toHaveTextContent("21 Dec"))
    await userEvent.keyboard("{Home}{ArrowLeft}")
    await reads("23 Nov, 3 opens")
    await userEvent.keyboard("{End}{ArrowRight}")
    await reads("22 Dec, 27 opens")
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(card(canvasElement)).toBeNull())
    await userEvent.keyboard("{Home}")
    await waitFor(() => expect(card(canvasElement)).toHaveTextContent("23 Nov"))
    await userEvent.tab()
    await waitFor(() => expect(card(canvasElement)).toBeNull())
  },
}

export const PointerAndKeyboard: Story = {
  parameters: storyDocumentation(
    "The pointer and the keyboard each keep their own place. The play test moves to the first day by key, passes the pointer across the chart, and finds the key's day still there; then a click keeps its day until focus leaves, and a cancelled touch, as when the page scrolls, leaves nothing behind.",
  ),
  play: async ({ canvasElement }) => {
    const plot = within(canvasElement).getByRole("slider")
    const columns = canvasElement.querySelectorAll("[data-slot=bar-chart-column]")
    const over = (index: number) => {
      const box = columns[index]!.getBoundingClientRect()
      return { target: plot, coords: { clientX: box.left + box.width / 2, clientY: box.top + 5 } }
    }
    await userEvent.tab()
    await userEvent.keyboard("{Home}")
    await userEvent.pointer(over(10))
    await waitFor(() => expect(card(canvasElement)).toHaveTextContent("3 Dec"))
    await expect(plot).toHaveAttribute("aria-valuetext", "23 Nov, 3 opens")
    await userEvent.unhover(plot)
    await waitFor(() => expect(card(canvasElement)).toHaveTextContent("23 Nov"))

    await userEvent.pointer({ ...over(5), keys: "[MouseLeft]" })
    await userEvent.unhover(plot)
    await waitFor(() => expect(card(canvasElement)).toHaveTextContent("28 Nov"))
    plot.blur()
    await waitFor(() => expect(card(canvasElement)).toBeNull())

    const touch = { ...over(5).coords, bubbles: true, pointerType: "touch" }
    fireEvent.pointerDown(plot, touch)
    await waitFor(() => expect(card(canvasElement)).toHaveTextContent("28 Nov"))
    fireEvent.pointerCancel(plot, touch)
    await waitFor(() => expect(card(canvasElement)).toBeNull())
  },
}

export const Empty: Story = {
  args: { bars: [], emptyLabel: "No visits yet" },
  parameters: storyDocumentation(
    "With no bars, the chart says so and is not a stop in the tab order.",
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole("img", { name: "Opens per day: No visits yet" })).toBeVisible()
    await expect(canvas.queryByRole("slider")).toBeNull()
  },
}

export const AllZero: Story = {
  args: { bars: days([0, 0, 0, 0, 0, 0, 0]) },
  parameters: storyDocumentation(
    "A quiet week draws only the baseline, and its days can still be read.",
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[data-slot=bar-chart-bar]")).toBeNull()
    await expect(within(canvasElement).getByRole("slider")).toHaveAttribute(
      "aria-valuetext",
      "22 Dec, 0 opens",
    )
  },
}

export const One: Story = {
  args: { bars: days([12]) },
  parameters: storyDocumentation(
    "A single day is one bar in the middle, named once. It stops widening at 24px.",
  ),
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelector("[data-slot=bar-chart-bar]")!.getBoundingClientRect().width,
    ).toBe(24)
    await expect(
      canvasElement.querySelector("[data-slot=bar-chart-ends]"),
    ).toHaveTextContent(/^Today$/)
  },
}

export const Many: Story = {
  args: {
    bars: days(Array.from({ length: 365 }, (_, index) => (index === 200 ? 50000 : (index * 37) % 90))),
  },
  parameters: storyDocumentation(
    "A year of days, with one busy day. The bars thin instead of overflowing, and a small day beside the busy one still draws. The play test proves both.",
  ),
  play: async ({ canvasElement }) => {
    const plot = canvasElement.querySelector<HTMLElement>("[data-slot=bar-chart-plot]")!
    await expect(plot.scrollWidth).toBeLessThanOrEqual(plot.clientWidth + 1)
    for (const bar of canvasElement.querySelectorAll("[data-slot=bar-chart-bar]")) {
      await expect(bar.getBoundingClientRect().height).toBeGreaterThanOrEqual(2)
    }
  },
}

export const LongestText: Story = {
  args: {
    bars: days(opens.slice(-7)).map((bar) => ({
      ...bar,
      label: `Wednesday ${bar.label} 2026, all regions and every device`,
    })),
    endLabel: undefined,
  },
  parameters: storyDocumentation(
    "Long labels under the axis truncate instead of meeting, and the card wraps its words and stays inside the chart.",
  ),
  decorators: [(Story) => <div className="w-80"><Story /></div>],
  play: async ({ canvasElement }) => {
    const ends = canvasElement.querySelector<HTMLElement>("[data-slot=bar-chart-ends]")!
    const [first, last] = [...ends.children].map((each) => each.getBoundingClientRect())
    await expect(first!.right).toBeLessThan(last!.left)
    const plot = within(canvasElement).getByRole("slider")
    plot.focus()
    await userEvent.keyboard("{Home}")
    await waitFor(() => expect(card(canvasElement)).not.toBeNull())
    await expect(card(canvasElement)!.getBoundingClientRect().right).toBeLessThanOrEqual(
      plot.getBoundingClientRect().right + 0.5,
    )
    await expect(card(canvasElement)!.scrollWidth).toBeLessThanOrEqual(
      card(canvasElement)!.clientWidth,
    )
    plot.blur()
  },
}

export const Narrow: Story = {
  parameters: storyDocumentation("Thirty days at 240px."),
  decorators: [(Story) => <div className="w-60"><Story /></div>],
}

export const RightToLeft: Story = {
  parameters: storyDocumentation(
    "In a right-to-left scope the first bar is on the right, and the left arrow moves on to the next one.",
  ),
  decorators: [(Story) => <div dir="rtl"><Story /></div>],
  play: async ({ canvasElement }) => {
    const plot = within(canvasElement).getByRole("slider")
    plot.focus()
    await userEvent.keyboard("{Home}{ArrowLeft}")
    await waitFor(() => expect(card(canvasElement)).toHaveTextContent("24 Nov"))
    const column = canvasElement.querySelector("[data-shown]")!.getBoundingClientRect()
    const placed = card(canvasElement)!.getBoundingClientRect()
    await expect(placed.left).toBeLessThan(column.right)
    await expect(placed.right).toBeGreaterThan(column.left)
    plot.blur()
  },
}

export const Light: Story = {
  globals: { theme: "light" },
  parameters: storyDocumentation("The chart in Light."),
}

export const Dark: Story = {
  globals: { theme: "dark" },
  parameters: storyDocumentation("The chart in Dark."),
}
