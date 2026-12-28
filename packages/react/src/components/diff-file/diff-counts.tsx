"use client"

/** @responsibility The `+a −d` count pair of a changed file, apart from the diff surface so a row that only counts does not load it. */

import * as React from "react"

import { cn } from "@/lib/utils"

export interface DiffCountsProps extends React.ComponentProps<"span"> {
  additions: number
  deletions: number
  /** `calm` mutes both colours toward the muted foreground, for rows that repeat. */
  tone?: "strong" | "calm"
}

const grouped = new Intl.NumberFormat("en-US")

/** The `+a −d` pair in tabular monospace figures. */
function DiffCounts({ additions, deletions, tone = "strong", className, ...props }: DiffCountsProps) {
  return (
    <span
      data-slot="diff-counts"
      className={cn("inline-flex shrink-0 gap-1.5 font-mono nessa-text-2 tabular-nums", className)}
      {...props}
    >
      <span className="sr-only">{`${grouped.format(additions)} added, ${grouped.format(deletions)} removed`}</span>
      <span
        aria-hidden="true"
        className={cn(
          tone === "calm"
            ? "text-[color:light-dark(var(--nessa-diff-addition),color-mix(in_oklab,var(--nessa-diff-addition)_72%,var(--muted-foreground)))]"
            : "text-(--nessa-diff-addition)",
        )}
      >
        +{grouped.format(additions)}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          tone === "calm"
            ? "text-[color:light-dark(var(--nessa-diff-deletion),color-mix(in_oklab,var(--nessa-diff-deletion)_68%,var(--muted-foreground)))]"
            : "text-(--nessa-diff-deletion)",
        )}
      >
        {"−"}
        {grouped.format(deletions)}
      </span>
    </span>
  )
}

export { DiffCounts }
