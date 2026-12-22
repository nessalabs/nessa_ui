"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { AvatarStack } from "./avatar-stack"
import { eachPerson, personColors } from "./document-editor/live/people"
import type { DocPerson } from "./document-editor/live/session"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "./dropdown-menu"
import { RandomAvatar } from "./random-avatar"

export interface DocumentPeopleProps extends Omit<React.ComponentProps<"button">, "children" | "onSelect"> {
  /** Everyone else in the document, as the live editor reports them. Several windows of one person count once. */
  people: readonly DocPerson[]
  /** Runs when someone in the list is chosen, with the window their caret is in. */
  onShowPerson?: (person: DocPerson) => void
}

/** Shows who else is in a document as a close pile of faces. A click lists everyone. */
export function DocumentPeople({ people, onShowPerson, className, ...props }: DocumentPeopleProps) {
  const everyone = React.useMemo(() => eachPerson(people), [people])
  const colors = React.useMemo(() => personColors(people), [people])
  if (!everyone.length) return null
  const label = everyone.length === 1 ? `${everyone[0].name} is here` : `${everyone.length} others are here`
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>
      <button type="button" aria-label={label} className={cn("nessa-document-people", className)} {...props}>
        <AvatarStack aria-hidden="true" size="md" label={label} items={everyone.map(({ id, name }) => ({ seed: id, name }))} />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="nessa-document-people-list">
      <DropdownMenuLabel>In this document</DropdownMenuLabel>
      {everyone.map(person => <DropdownMenuItem key={person.id} disabled={!person.at || !onShowPerson} className="nessa-document-people-row" onSelect={() => onShowPerson?.(person)}>
        <RandomAvatar seed={person.id} name={person.name} aria-hidden="true" className="size-6" />
        <span className="nessa-document-people-name">{person.name}</span>
        <span className="nessa-document-people-note">{!person.at ? "Reading" : person.kind === "agent" ? "Agent" : null}</span>
        {person.at && <span className="nessa-document-people-dot" style={{ "--nessa-live-color": `var(--nessa-chart-series-${colors.get(person.id)})` } as React.CSSProperties} />}
      </DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>
}
