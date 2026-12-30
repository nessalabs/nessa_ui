import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fireEvent, fn, userEvent, within } from "storybook/test"
import { Slider, type SliderProps } from "@nessalabs/ui"

import { storyDocumentation } from "./story-documentation"

function HeldSlider({ value, onValueChange, ...props }: SliderProps) {
  const [held, setHeld] = React.useState(value)
  return (
    <Slider
      {...props}
      value={held}
      onValueChange={(next) => {
        setHeld(next)
        onValueChange(next)
      }}
    />
  )
}

const meta = {
  title: "Primitives/Slider",
  component: Slider,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "One value on a line, moved by dragging, tapping the line, or the arrow keys. It is a native range input drawn over, so a form submits it and the keyboard and right-to-left work as the browser has them; the whole 44px height takes the pointer. It draws no number, so put the value beside it, and say it with `valueText` when the bare number is not enough. Name it with `aria-label`, `aria-labelledby` or a `<label>`. The filled part is the foreground ink, or `--nessa-slider-color` where a host sets it.",
      },
    },
  },
  args: {
    value: 18,
    min: 0,
    max: 30,
    "aria-label": "Tip",
    valueText: "18 percent",
    onValueChange: fn(),
  },
  render: (args) => <HeldSlider {...args} />,
  decorators: [
    (Story) => (
      <div className="w-72">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Slider>

export default meta
type Story = StoryObj<typeof meta>

function parts(root: ParentNode) {
  const slider = root.querySelector<HTMLElement>("[data-slot=slider]")!
  const thumb = slider.querySelector<HTMLElement>("[data-slot=slider-thumb]")!
  const fill = slider.querySelector<HTMLElement>("[data-slot=slider-fill]")!
  return { slider, thumb, fill }
}

/** What the browser sends for a drag or an arrow key; synthetic keys do not move a native range. */
const moveTo = (input: HTMLElement, value: number) => fireEvent.change(input, { target: { value: String(value) } })

const centre = (element: Element) => {
  const box = element.getBoundingClientRect()
  return box.left + box.width / 2
}

export const Playground: Story = {
  parameters: storyDocumentation(
    "A tip between 0 and 30 percent. The play test proves each move is reported, the fill always ends under the thumb, the thumb stays on the line at both ends, and focus is drawn around the thumb.",
  ),
  play: async ({ canvasElement, args }) => {
    const input = within(canvasElement).getByRole("slider", { name: "Tip" })
    const { slider, thumb, fill } = parts(canvasElement)
    await expect(input).toHaveAttribute("aria-valuetext", "18 percent")
    await expect(slider.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
    await userEvent.tab()
    await expect(input).toHaveFocus()
    await expect(getComputedStyle(thumb).outlineStyle).toBe("solid")
    await moveTo(input, 19)
    await expect(args.onValueChange).toHaveBeenLastCalledWith(19)
    await expect(Math.abs(fill.getBoundingClientRect().right - centre(thumb))).toBeLessThan(1)
    await moveTo(input, 0)
    await expect(args.onValueChange).toHaveBeenLastCalledWith(0)
    await expect(Math.abs(thumb.getBoundingClientRect().left - slider.getBoundingClientRect().left)).toBeLessThan(1)
    await moveTo(input, 30)
    await expect(args.onValueChange).toHaveBeenLastCalledWith(30)
    await expect(Math.abs(thumb.getBoundingClientRect().right - slider.getBoundingClientRect().right)).toBeLessThan(1)
  },
}

export const RightToLeft: Story = {
  parameters: storyDocumentation(
    "In a right-to-left scope, or with its own `dir`, the line fills from the right. The play test proves the thumb and the fill start from that side, and that the input under them runs the same way.",
  ),
  args: { value: 6 },
  render: (args) => (
    <div>
      <div dir="rtl" data-testid="scope">
        <HeldSlider {...args} />
      </div>
      <div data-testid="own">
        <HeldSlider {...args} dir="rtl" />
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    for (const id of ["scope", "own"]) {
      const { slider, thumb, fill } = parts(within(canvasElement).getByTestId(id))
      const line = slider.getBoundingClientRect()
      await expect(centre(thumb)).toBeGreaterThan(line.left + line.width / 2)
      await expect(Math.abs(fill.getBoundingClientRect().right - line.right)).toBeLessThan(1)
      await expect(getComputedStyle(slider.querySelector("input")!).direction).toBe("rtl")
    }
  },
}

export const Disabled: Story = {
  parameters: storyDocumentation(
    "A disabled slider keeps showing its value, dimmed. The play test proves it is out of the tab order.",
  ),
  args: { disabled: true },
  play: async ({ canvasElement, args }) => {
    const input = within(canvasElement).getByRole("slider")
    await expect(input).toBeDisabled()
    await userEvent.tab()
    await expect(input).not.toHaveFocus()
    await expect(args.onValueChange).not.toHaveBeenCalled()
  },
}

export const Scaled: Story = {
  parameters: storyDocumentation(
    "The slider under the smallest and largest scale presets. The play test proves the thumb still ends exactly at the ends of the line, and the fill under the thumb's centre.",
  ),
  args: { value: 30 },
  render: (args) => (
    <div className="flex flex-col">
      {(["90", "125"] as const).map((scale) => (
        <div key={scale} data-nessa-scale={scale} data-testid={scale}>
          <HeldSlider {...args} />
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    for (const scale of ["90", "125"]) {
      const { slider, thumb, fill } = parts(within(canvasElement).getByTestId(scale))
      await expect(Math.abs(thumb.getBoundingClientRect().right - slider.getBoundingClientRect().right)).toBeLessThan(1)
      await expect(Math.abs(fill.getBoundingClientRect().right - centre(thumb))).toBeLessThan(1)
    }
  },
}

export const BetweenSteps: Story = {
  parameters: storyDocumentation(
    "A value that is not on a step is drawn at the step the input holds. The play test proves the thumb sits where the input's own value is: 50 in steps of 20 is 60, 100 in steps of 30 is 90, 0.3 in steps of 0.1 stays 0.3, 0.15 in steps of 0.1 from 0.1 is 0.2, a step of 0 counts as 1, and a very large value keeps its last digit.",
  ),
  render: () => (
    <div className="flex flex-col">
      <HeldSlider data-expect="60" aria-label="Twenties" value={50} step={20} onValueChange={() => {}} />
      <HeldSlider data-expect="90" aria-label="Thirties" value={100} step={30} onValueChange={() => {}} />
      <HeldSlider data-expect="0.3" aria-label="Tenths" value={0.3} max={1} step={0.1} onValueChange={() => {}} />
      <HeldSlider data-expect="0.2" aria-label="Offset tenths" value={0.15} min={0.1} max={0.5} step={0.1} onValueChange={() => {}} />
      <HeldSlider data-expect="0" aria-label="No step" value={0.25} max={1} step={0} onValueChange={() => {}} />
      <HeldSlider data-expect="1000000000001" aria-label="Large" value={1000000000001} min={1000000000000} max={1000000000010} onValueChange={() => {}} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    for (const slider of canvasElement.querySelectorAll<HTMLElement>("[data-slot=slider]")) {
      const input = slider.querySelector("input")!
      await expect(input.value).toBe(input.dataset.expect)
      const line = slider.getBoundingClientRect()
      const thumb = slider.querySelector("[data-slot=slider-thumb]")!
      const share = (input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min))
      const expected = line.left + thumb.clientWidth / 2 + share * (line.width - thumb.getBoundingClientRect().width)
      await expect(Math.abs(centre(thumb) - expected)).toBeLessThan(2)
    }
  },
}
