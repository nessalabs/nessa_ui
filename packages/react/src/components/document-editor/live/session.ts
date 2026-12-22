/** The name of the Yjs text that holds a document's Markdown. */
export const markdownRoot = "markdown"

/** Hosts a shared document: carries Yjs updates and carets, and owns saving and joining again. */
export interface DocSession {
  /** Joins the document and reports to the listener until `leave` is called. */
  open(listener: DocSessionListener): DocConnection
}

/** What the editor hands to its session. */
export interface DocConnection {
  /** Takes one Yjs update the person made. It is given once, in order, and also while away. */
  change(update: Uint8Array): void
  /** Takes the person's caret as opaque bytes, or null when there is none. It is given again after each `joined`. */
  presence(at: Uint8Array | null): void
  /** Ends the session's reports for good. */
  leave(): void
}

/** What a session reports to the editor. */
export interface DocSessionListener {
  /** Returns the Yjs state vector of what the editor holds, or undefined while it holds nothing it can read. */
  have(): Uint8Array | undefined
  /** Reports each successful join, first and after every new connection. Content that can't be read waits for the next one. */
  joined(joined: DocJoined): void
  /** Reports a Yjs update from someone else. Repeated, late and reordered updates are fine. */
  changed(update: Uint8Array): void
  /** Reports everyone else who is here, as a whole list. */
  people(people: readonly DocPerson[]): void
  /** Reports that the person may now write, or may not. */
  access(canWrite: boolean): void
  /** Reports whether the session is connected. */
  status(status: DocSessionStatus): void
  /** Reports that the session is over. The editor may call `change` once more before this returns, with what was typed last. Nothing follows. */
  ended(reason: DocEnded): void
}

export type DocSessionStatus = "together" | "away"

export interface DocJoined {
  /** The Yjs client id to write under. Nobody may have used it before for this document. */
  readonly writer: number
  readonly canWrite: boolean
  /** The Yjs update the editor lacks, or the whole state. When `have` gave nothing, it also holds what was typed here and is not saved yet. */
  readonly update: Uint8Array
  /** Replaces the whole text with `update` and drops what was typed and not saved. */
  readonly startOver: boolean
}

export interface DocPerson {
  /** One open window. */
  readonly key: string
  /** One person or agent, the same in all of their windows. */
  readonly id: string
  readonly name: string
  readonly kind: "person" | "agent"
  /** The bytes their editor gave to `presence`. Someone who only reads has none. */
  readonly at?: Uint8Array
}

export type DocEnded = "no_access" | "deleted" | "stopped" | "signed_out" | "failed"
