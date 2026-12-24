"use client"

import * as React from "react"
import { Book, CircleDot, FileCode, GitCommitHorizontal, GitPullRequest } from "lucide-react"
import type { ChatComposerChip } from "./chat-composer-editor"

/**
 * One kind of pill: which words become it, and what it shows. Give the rule to
 * the composer's `chips` and it works for typing, pasting and restored drafts.
 *
 * ```tsx
 * const ticketChip: ChipRule = {
 *   pattern: /https:\/\/linear\.app\/\w+\/issue\/(\w+-\d+)(?:\/\S+)?/,
 *   icon: <Ticket />,
 *   label: ([, id]) => id,
 * }
 * ```
 */
export interface ChipRule {
  /** The whole word has to match, so `^` and `$` are not needed. */
  pattern: RegExp
  /** What the pill says, given the match and its groups. Null leaves the word as text. */
  label: (match: RegExpExecArray) => string | null | undefined
  /** Drawn before the label. */
  icon?: React.ReactNode
  /** Uses a built-in icon, and marks the pill with `data-kind` for the host. */
  kind?: ChatComposerChip["kind"]
  /** Only for the first word of the message, where a command stands. */
  first?: boolean
}

const wholeWord = new WeakMap<RegExp, RegExp>()

function matchWord(pattern: RegExp, word: string): RegExpExecArray | null {
  let whole = wholeWord.get(pattern)
  if (!whole) {
    // A pattern marked `g` or `y` remembers where it stopped, which would make every other word miss.
    whole = new RegExp(`^(?:${pattern.source})$`, pattern.flags.replace(/[gy]/g, ""))
    wholeWord.set(pattern, whole)
  }
  return whole.exec(word)
}

/** The pill for a word: that of the first rule with something to show for it. */
export function chipForWord(rules: readonly ChipRule[], word: string, first: boolean): ChatComposerChip | null {
  for (const { pattern, label, icon, kind, first: onlyFirst } of rules) {
    if (onlyFirst && !first) continue
    const match = matchWord(pattern, word)
    const shown = match && label(match)
    if (shown) return { id: crypto.randomUUID(), label: shown, icon, kind, textValue: word }
  }
  return null
}

/** GitHub pull requests, issues, commits, files and repositories. */
export const githubChips: readonly ChipRule[] = [
  {
    pattern: /https:\/\/github\.com\/[\w.-]+\/([\w.-]+)\/pull\/(\d+)(?:[/?#]\S*)?/,
    icon: <GitPullRequest />,
    label: ([, repository, number]) => `${repository} #${number}`,
  },
  {
    pattern: /https:\/\/github\.com\/[\w.-]+\/([\w.-]+)\/issues\/(\d+)(?:[/?#]\S*)?/,
    icon: <CircleDot />,
    label: ([, repository, number]) => `${repository} #${number}`,
  },
  {
    pattern: /https:\/\/github\.com\/[\w.-]+\/([\w.-]+)\/commit\/([\da-f]{7})[\da-f]{0,33}(?:[/?#]\S*)?/,
    icon: <GitCommitHorizontal />,
    label: ([, repository, commit]) => `${repository} ${commit}`,
  },
  {
    pattern: /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/blob\/[^?#\s]+\/([^/?#\s]+)(?:[?#]\S*)?/,
    icon: <FileCode />,
    label: ([, file]) => file,
  },
  {
    pattern: /https:\/\/github\.com\/([\w.-]+\/[\w.-]*[\w-])\/?/,
    icon: <Book />,
    label: ([, repository]) => repository,
  },
]

/** `/skill` or `/plugin:skill` at the start of a message. */
export const skillChip: ChipRule = {
  pattern: /\/([a-z][\w-]*(?::[a-z][\w-]*)*)/i,
  kind: "skill",
  first: true,
  label: ([, name]) => name,
}

/** `@path/to/file.ts`. A name without an extension stays text, since it may be a person or a package. */
export const fileChip: ChipRule = {
  pattern: /@(?:[\w./-]*\/)?([\w.-]*[\w-]\.[a-z][a-z0-9]{0,4})/i,
  kind: "file",
  label: ([, name]) => name,
}
