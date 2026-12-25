"use client"

/** @responsibility Renders a folder as one button with its name and count, and swaps the name for a field while it is being renamed. */

import * as React from "react"
import { Folder } from "lucide-react"

import { useComposedRefs } from "@/lib/compose"
import { cn } from "@/lib/utils"

/** Properties accepted by the FolderTile. */
export interface FolderTileProps
  extends Omit<React.ComponentProps<"button">, "children" | "name"> {
  /** The folder's name. While renaming, the text the field starts with. */
  name: string
  /** How many things are inside. Zero and `undefined` draw no number. */
  count?: number
  /** Replaces the folder glyph. */
  icon?: React.ReactNode
  /** Whether something held over the folder would land in it if let go. */
  dropTarget?: boolean
  /** Shows the name as a field with its text selected and focused. */
  renaming?: boolean
  /**
   * Asks to end a rename: with the new name on Enter or when the field loses
   * focus, or with `null` when the name stays as it was — on Escape, or when
   * the field is empty or unchanged. The host ends it by clearing `renaming`,
   * at once or after saving; a host that refuses a name leaves `renaming` set
   * and the field carries on, so another press of Enter asks again; holding
   * the key does not. Leaving the field does not report a name that Enter
   * already did.
   */
  onRenameEnd?: (name: string | null) => void
  /** The field's accessible name. Defaults to "Folder name". */
  renameLabel?: string
}

const tileClassName =
  "flex h-11.5 w-full min-w-0 items-center gap-2.5 rounded-xl border-0 bg-foreground/4.5 px-3.5 text-start font-sans nessa-text-3 text-foreground"

/**
 * A folder in a grid of things. Pressing it opens it; while `renaming`, the
 * name is a field instead, and focus returns to the tile if the field still
 * has it when the rename ends. A held Enter acts once, so the press that ends a
 * rename does not go on to open the folder. The host owns the drag and says so with
 * `dropTarget`.
 *
 * Every other property, ref included, lands on the button, so the tile can be
 * the trigger of a `ContextMenu`. While renaming there is no button: `id`,
 * `style` and `className` stay on the tile and the rest wait. A dialog around
 * the tile hears Escape before the field does, so it should ignore Escape from
 * `[data-slot=folder-tile-field]`. A menu item that starts a rename should set
 * `renaming` from the menu's `onCloseAutoFocus`, after calling
 * `preventDefault()`, so that the closing menu does not take focus back from
 * the field.
 */
function FolderTile({
  name,
  count,
  icon,
  dropTarget = false,
  renaming = false,
  onRenameEnd,
  renameLabel = "Folder name",
  className,
  onKeyDown,
  ref: forwardedRef,
  ...props
}: FolderTileProps) {
  const buttonRef = React.useRef<HTMLButtonElement>(null)
  const composedRef = useComposedRefs(buttonRef, forwardedRef)
  const fieldHadFocus = React.useRef(false)

  React.useLayoutEffect(() => {
    if (renaming || !fieldHadFocus.current) return
    fieldHadFocus.current = false
    buttonRef.current?.focus()
  }, [renaming])

  const glyph = (
    <span
      aria-hidden="true"
      className="flex shrink-0 text-muted-foreground [&_svg]:size-4.25"
    >
      {icon ?? <Folder />}
    </span>
  )

  if (renaming) {
    return (
      <div
        data-slot="folder-tile"
        data-renaming=""
        id={props.id}
        style={props.style}
        className={cn(
          tileClassName,
          "bg-foreground/6.5 inset-ring inset-ring-foreground/30 forced-colors:outline-1 forced-colors:outline-solid forced-colors:-outline-offset-1",
          className,
        )}
      >
        {glyph}
        <FolderNameField
          name={name}
          label={renameLabel}
          hadFocus={fieldHadFocus}
          onEnd={(next) => onRenameEnd?.(next)}
        />
      </div>
    )
  }

  return (
    <button
      ref={composedRef}
      type="button"
      data-slot="folder-tile"
      data-drop-target={dropTarget || undefined}
      title={name}
      className={cn(
        tileClassName,
        "cursor-pointer select-none outline-none transition-colors duration-(--nessa-motion-duration-fast) hover:bg-foreground/6.5 focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring active:bg-foreground/8 disabled:pointer-events-none disabled:opacity-50 data-drop-target:bg-foreground/6.5 data-drop-target:inset-ring data-drop-target:inset-ring-foreground/30 data-drop-target:forced-colors:outline-1 data-drop-target:forced-colors:outline-solid data-drop-target:forced-colors:-outline-offset-1 motion-reduce:transition-none",
        className,
      )}
      onKeyDown={(event) => {
        onKeyDown?.(event)
        if (event.repeat && event.key === "Enter") event.preventDefault()
      }}
      {...props}
    >
      {glyph}
      <span data-slot="folder-tile-name" className="min-w-0 flex-1 truncate">
        {name}
      </span>
      {count ? (
        <span
          data-slot="folder-tile-count"
          className="shrink-0 text-muted-foreground tabular-nums"
        >
          {count}
        </span>
      ) : null}
    </button>
  )
}

function FolderNameField({
  name,
  label,
  hadFocus,
  onEnd,
}: {
  name: string
  label: string
  /** Set, as the field goes away, to whether it still held focus. */
  hadFocus: React.RefObject<boolean>
  onEnd: (name: string | null) => void
}) {
  const fieldRef = React.useRef<HTMLInputElement>(null)
  const entered = React.useRef<string | null>(null)
  const [draft, setDraft] = React.useState(name)

  React.useLayoutEffect(() => {
    const field = fieldRef.current
    if (!field) return
    hadFocus.current = false
    field.focus()
    field.select()
    return () => {
      hadFocus.current = field.ownerDocument.activeElement === field
    }
  }, [hadFocus])

  const end = () => {
    const next = draft.trim()
    onEnd(next !== "" && next !== name.trim() ? next : null)
  }

  return (
    <input
      ref={fieldRef}
      data-slot="folder-tile-field"
      aria-label={label}
      value={draft}
      spellCheck={false}
      autoComplete="off"
      className="min-w-0 flex-1 border-0 bg-transparent p-0 text-inherit outline-none [font:inherit]"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (entered.current !== draft) end()
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return
        if (event.key !== "Enter" && event.key !== "Escape") return
        event.preventDefault()
        event.stopPropagation()
        if (event.repeat) return
        entered.current = draft
        if (event.key === "Enter") end()
        else onEnd(null)
      }}
    />
  )
}

export { FolderTile }
