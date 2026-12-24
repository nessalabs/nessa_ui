"use client"

import { cn } from "@/lib/utils"
import { ChatComposerAttachmentIcon } from "./chat-composer"
import type { ChatComposerChip } from "./chat-composer-editor"

/**
 * Renders one editor chip inside its non-editable host: a pill drawn
 * within one line of text, on the baseline and type metrics of the message around
 * it, so a line reads and measures the same with a pill as without one. A
 * label longer than the line ends in an ellipsis rather than leaving the
 * composer; its whole text is the pill's title.
 */
export function ChatComposerChipView({
  chip,
  onPress,
  onHoverChange,
}: {
  chip: ChatComposerChip
  onPress?: (chip: ChatComposerChip) => void
  onHoverChange?: (
    chip: ChatComposerChip | null,
    element: HTMLElement | null,
  ) => void
}) {
  return (
    <span
      data-slot="chat-composer-chip"
      data-kind={chip.kind}
      title={chip.textValue && chip.textValue.length <= 200 ? chip.textValue : chip.label}
      onClick={onPress ? () => onPress(chip) : undefined}
      onMouseEnter={
        onHoverChange
          ? (event) => onHoverChange(chip, event.currentTarget)
          : undefined
      }
      onMouseLeave={onHoverChange ? () => onHoverChange(null, null) : undefined}
      className={cn(
        "relative inline-flex max-w-full min-w-0 select-none items-baseline gap-1 whitespace-nowrap leading-none px-[0.4em] text-accent-foreground [.ProseMirror-focused_[data-chip-selected]_&]:text-[var(--nessa-text-selection-foreground)]",
        // The box is shorter than the text around it and the surface is drawn past it, so a pill never sets a line's or a caret's height.
        "before:absolute before:inset-x-0 before:-inset-y-[0.14em] before:rounded-[0.4em] before:bg-accent [.ProseMirror-focused_[data-chip-selected]_&]:before:bg-[var(--nessa-text-selection)]",
        "cursor-default",
        chip.className,
      )}
    >
      <ChatComposerAttachmentIcon
        kind={chip.kind}
        icon={chip.icon}
        className="size-[1em] self-center [&_svg]:size-[1em] relative"
      />
      <span className="relative min-w-0 overflow-x-clip text-ellipsis">{chip.label}</span>
    </span>
  )
}

