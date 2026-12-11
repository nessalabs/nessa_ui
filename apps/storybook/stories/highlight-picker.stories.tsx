import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, userEvent, waitFor, within } from "storybook/test"
import { Copy } from "lucide-react"
import {
  HIGHLIGHT_SWATCHES,
  HighlightPicker,
  SelectionTooltip,
  SelectionTooltipAction,
  SelectionTooltipLabel,
  SelectionTooltipSeparator,
  type HighlightSwatch,
} from "@nessalabs/ui"

import { storyDocumentation } from "./story-documentation"

const meta = {
  title: "Components/HighlightPicker",
  component: HighlightPicker,
  tags: ["autodocs", "test"],
  parameters: {
    docs: {
      description: {
        component:
          "A highlighter pen for a selection callout. The lead colour highlights in one click; hovering or focusing fans the other pens out beside it, one after another, with + at the end to slide out more colours to add. The host owns what a highlight is.",
      },
    },
  },
  args: {
    colors: HIGHLIGHT_SWATCHES.slice(0, 3),
    onPick: () => {},
  },
} satisfies Meta<typeof HighlightPicker>

export default meta
type Story = StoryObj<typeof meta>

/** A pill wired the way a reader uses it: picks paint the paragraph, + grows the rail. */
function ReaderPill({ marked }: { marked?: boolean }) {
  const [colors, setColors] = React.useState<HighlightSwatch[]>(() =>
    HIGHLIGHT_SWATCHES.slice(0, 3),
  )
  const [paint, setPaint] = React.useState<HighlightSwatch | undefined>(
    marked ? HIGHLIGHT_SWATCHES[0] : undefined,
  )
  const more = HIGHLIGHT_SWATCHES.filter(
    (swatch) => !colors.some((color) => color.id === swatch.id),
  )
  return (
    <div className="relative w-[28rem] rounded-3xl border border-border bg-card p-6 pt-20">
      <SelectionTooltip className="absolute left-6 top-4">
        <HighlightPicker
          colors={colors}
          more={more}
          onPick={setPaint}
          onAdd={(swatch) => {
            setColors([...colors, swatch])
            setPaint(swatch)
          }}
          onClear={paint ? () => setPaint(undefined) : undefined}
        />
        <SelectionTooltipSeparator />
        <SelectionTooltipAction aria-label="Copy">
          <Copy aria-hidden="true" />
          <SelectionTooltipLabel>Copy</SelectionTooltipLabel>
        </SelectionTooltipAction>
      </SelectionTooltip>
      <p className="font-sans text-sm leading-6 text-card-foreground">
        The planner checks{" "}
        <span
          data-testid="passage"
          data-color={paint?.id ?? "none"}
          className="rounded-sm px-0.5"
          style={
            paint
              ? {
                  background: `color-mix(in oklab, ${paint.color} 45%, transparent)`,
                }
              : undefined
          }
        >
          every numbered variant
        </span>{" "}
        before minting another one.
      </p>
    </div>
  )
}

/** How wide the rail of other pens has opened. */
const railWidth = (canvasElement: HTMLElement) =>
  canvasElement
    .querySelector<HTMLElement>('[data-slot="highlight-picker-rail"]')!
    .getBoundingClientRect().width

export const InSelectionTooltip: Story = {
  parameters: storyDocumentation(
    "At rest only the yellow lead shows. Hover the dot: green and pink grow in one after the other, then +. + turns into a close and slides out the colours left to add; picking one joins the rail.",
  ),
  render: () => <ReaderPill />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const passage = canvas.getByTestId("passage")
    await expect(railWidth(canvasElement)).toBe(0)

    await userEvent.click(canvas.getByRole("button", { name: "Highlight yellow" }))
    await expect(passage).toHaveAttribute("data-color", "yellow")

    await userEvent.hover(canvas.getByRole("button", { name: "Highlight yellow" }))
    await waitFor(() => expect(railWidth(canvasElement)).toBeGreaterThan(64))
    await userEvent.click(canvas.getByRole("button", { name: "Highlight pink" }))
    await expect(passage).toHaveAttribute("data-color", "pink")

    await userEvent.click(canvas.getByRole("button", { name: "More colours" }))
    await userEvent.click(canvas.getByRole("button", { name: "Add blue" }))
    await expect(passage).toHaveAttribute("data-color", "blue")
    await expect(
      canvas.getByRole("button", { name: "Highlight blue" }),
    ).toBeInTheDocument()

    await userEvent.click(canvas.getByRole("button", { name: "Remove highlight" }))
    await expect(passage).toHaveAttribute("data-color", "none")

    await userEvent.unhover(canvas.getByRole("group", { name: "Highlight" }))
    await waitFor(() => expect(railWidth(canvasElement)).toBe(0))
  },
}

export const KeyboardOpensTheRail: Story = {
  parameters: storyDocumentation(
    "Focus opens the rail as hover does, so Tab walks from the lead through every pen; focus leaving the picker closes it.",
  ),
  render: () => <ReaderPill marked />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.tab()
    await expect(
      canvas.getByRole("button", { name: "Highlight yellow" }),
    ).toHaveFocus()
    await waitFor(() => expect(railWidth(canvasElement)).toBeGreaterThan(64))
    await userEvent.tab()
    await expect(
      canvas.getByRole("button", { name: "Highlight green" }),
    ).toHaveFocus()
    canvas.getByRole("button", { name: "Copy" }).focus()
    await waitFor(() => expect(railWidth(canvasElement)).toBe(0))
  },
}

export const DefaultPalette: Story = {
  parameters: storyDocumentation(
    "All six HIGHLIGHT_SWATCHES on one rail: yellow, green, pink, orange, blue, purple. Hover to fan them out.",
  ),
  render: () => (
    <SelectionTooltip>
      <HighlightPicker colors={HIGHLIGHT_SWATCHES} onPick={() => {}} />
    </SelectionTooltip>
  ),
}

/** Your own pens: any CSS colour, with your own ids and labels. */
const BRAND_SWATCHES: readonly HighlightSwatch[] = [
  { id: "mint", label: "Mint", color: "#7ee0b5" },
  { id: "coral", label: "Coral", color: "oklch(0.78 0.14 30)" },
  { id: "sky", label: "Sky", color: "#74c0fc" },
]

export const CustomColors: Story = {
  parameters: storyDocumentation(
    "Two ways to change the pens. Pass your own swatches to colors and more, in any CSS colour (left). Or keep HIGHLIGHT_SWATCHES and set the --nessa-highlight-* tokens on any ancestor (right).",
  ),
  render: () => (
    <div className="flex gap-6">
      <SelectionTooltip>
        <HighlightPicker colors={BRAND_SWATCHES} onPick={() => {}} />
      </SelectionTooltip>
      <div
        data-testid="token-override"
        style={
          {
            "--nessa-highlight-yellow": "#ffe066",
            "--nessa-highlight-green": "#8ce99a",
            "--nessa-highlight-pink": "#faa2c1",
          } as React.CSSProperties
        }
      >
        <SelectionTooltip>
          <HighlightPicker
            aria-label="Themed highlight"
            colors={HIGHLIGHT_SWATCHES.slice(0, 3)}
            onPick={() => {}}
          />
        </SelectionTooltip>
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole("button", { name: "Highlight mint" }),
    ).toBeInTheDocument()
    const dot = within(canvas.getByRole("group", { name: "Themed highlight" }))
      .getByRole("button", { name: "Highlight yellow" })
      .querySelector("span")!
    await expect(getComputedStyle(dot).backgroundColor).toBe("rgb(255, 224, 102)")
  },
}
