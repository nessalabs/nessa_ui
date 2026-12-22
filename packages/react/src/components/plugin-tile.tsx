"use client"

/** @responsibility Renders one plugin in a gallery as a single button: its mark, name and line, and whether pressing it opens or adds it. */

import * as React from "react"
import { ChevronRight, Plus } from "lucide-react"

import { cn } from "@/lib/utils"

/** Properties accepted by the PluginTile. */
export interface PluginTileProps
  extends Omit<React.ComponentProps<"button">, "children" | "name"> {
  /** The plugin's mark, a glyph or logo. Decorative; the name says it. */
  icon: React.ReactNode
  /** The plugin's name. */
  name: string
  /** One short line: what it does, or its state. */
  description?: string
  /** Draws the line in the destructive colour, for a plugin that needs a person. */
  problem?: boolean
  /** Whether the plugin is already here: a chevron opens it, a plus adds it. */
  installed: boolean
  /** Names the button of a plugin that is not here yet. Defaults to "Add GitHub". */
  addLabel?: (name: string) => string
}

const plainAddLabel = (name: string) => `Add ${name}`

/**
 * One plugin in a gallery. The whole tile is one button and holds no other
 * control, so what else can be done with a plugin belongs on its own page.
 *
 * The name and line truncate. The hover wash reaches 10px past the mark, so a
 * host that lines the mark up with its heading gives the tile's grid a
 * matching negative inline margin.
 */
function PluginTile({
  icon,
  name,
  description,
  problem = false,
  installed,
  addLabel = plainAddLabel,
  className,
  ...props
}: PluginTileProps) {
  const descriptionId = React.useId()
  const Trailing = installed ? ChevronRight : Plus
  return (
    <button
      type="button"
      data-slot="plugin-tile"
      data-installed={installed || undefined}
      aria-label={installed ? name : addLabel(name)}
      aria-describedby={description ? descriptionId : undefined}
      className={cn(
        "flex w-full min-w-0 cursor-pointer select-none items-center gap-3 rounded-lg border-0 bg-transparent p-2.5 text-start font-sans text-foreground outline-none transition-colors duration-(--nessa-motion-duration-fast) hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring active:bg-foreground/8 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
        className,
      )}
      {...props}
    >
      <span
        data-slot="plugin-tile-icon"
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-md bg-foreground/5 [&_img]:size-4 [&_svg]:size-4"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span data-slot="plugin-tile-name" className="truncate nessa-text-3">
          {name}
        </span>
        {description ? (
          <span
            id={descriptionId}
            data-slot="plugin-tile-description"
            className={cn(
              "truncate nessa-text-2",
              problem
                ? "text-[color-mix(in_oklab,var(--destructive),var(--foreground)_18%)]"
                : "text-muted-foreground",
            )}
          >
            {description}
          </span>
        ) : null}
      </span>
      <Trailing aria-hidden="true" className="size-3.75 shrink-0 text-muted-foreground rtl:-scale-x-100" />
    </button>
  )
}

export { PluginTile }
