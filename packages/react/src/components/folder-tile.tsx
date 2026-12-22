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
   * Ends a rename, once: with the new name on Enter or when the field loses
   * focus, or with `null` when the name stays as it was — on Escape, or when
   * the field is empty or unchanged. The host then clears `renaming`.
   */
  onRenameEnd?: (name: string | null) => void
  /** The field's accessible name. Defaults to "Folder name". */
  renameLabel?: string
}

const tileClassName =
  "flex h-11.5 w-full min-w-0 items-center gap-2.5 rounded-xl border-0 bg-foreground/4.5 px-3.5 text-start font-sans nessa-text-3 text-foreground"

/**
 * A folder in a grid of things. Pressing it opens it; while `renaming`, the
 * name is a field instead, and focus returns to the tile when a key ends the
 * rename. The host owns the drag and says so with `dropTarget`.
 *
 * Every other property, ref included, lands on the button, so the tile can be
 * the trigger of a `ContextMenu`. A menu item that starts a rename should set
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
  ref: forwardedRef,
  ...props
}: FolderTileProps) {
  const buttonRef = React.useRef<HTMLButtonElement>(null)
  const composedRef = useComposedRefs(buttonRef, forwardedRef)
  const returnFocus = React.useRef(false)

  React.useLayoutEffect(() => {
    if (renaming || !returnFocus.current) return
    returnFocus.current = false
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
        className={cn(
          tileClassName,
          "bg-foreground/6.5 inset-ring inset-ring-foreground/30",
          className,
        )}
      >
        {glyph}
        <FolderNameField
          name={name}
          label={renameLabel}
          onEnd={(next, byKey) => {
            returnFocus.current = byKey
            onRenameEnd?.(next)
          }}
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
        "cursor-pointer select-none outline-none transition-colors duration-(--nessa-motion-duration-fast) hover:bg-foreground/6.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring active:bg-foreground/8 disabled:pointer-events-none disabled:opacity-50 data-drop-target:bg-foreground/6.5 data-drop-target:inset-ring data-drop-target:inset-ring-foreground/30 motion-reduce:transition-none",
        className,
      )}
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
  onEnd,
}: {
  name: string
  label: string
  onEnd: (name: string | null, byKey: boolean) => void
}) {
  const fieldRef = React.useRef<HTMLInputElement>(null)
  const ended = React.useRef(false)
  const [draft, setDraft] = React.useState(name)

  React.useLayoutEffect(() => {
    fieldRef.current?.focus()
    fieldRef.current?.select()
  }, [])

  const end = (keep: boolean, byKey: boolean) => {
    if (ended.current) return
    ended.current = true
    const next = draft.trim()
    onEnd(keep && next !== "" && next !== name ? next : null, byKey)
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
      onChange={(event) => {
        ended.current = false
        setDraft(event.target.value)
      }}
      onBlur={() => end(true, false)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return
        if (event.key !== "Enter" && event.key !== "Escape") return
        event.preventDefault()
        event.stopPropagation()
        end(event.key === "Enter", true)
      }}
    />
  )
}

export { FolderTile }
