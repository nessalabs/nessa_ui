export type ChangedStatus = "added" | "modified" | "deleted" | "renamed" | "submodule"

export interface ChangedFile {
  path: string
  oldPath: string | null
  status: ChangedStatus
  additions: number
  deletions: number
  binary: boolean
  newBlob: string | null
  oldBlob: string | null
}

export interface FileRef {
  path: string
  lines?: { start: number; end: number }
}

export interface SequenceActor {
  id: string
  label: string
  mark?: "new" | "removed"
}

export interface SequenceStep {
  from: string
  to: string
  label: string
  reply?: boolean
}

export interface Sequence {
  actors: SequenceActor[]
  steps: SequenceStep[]
}

export interface GuidePart {
  title: string
  body: string
  files: FileRef[]
}

export interface ChangeFlow {
  before?: Sequence
  after?: Sequence
  unchanged?: string
}

export interface ChangeGuide {
  overview: {
    title: string
    summary: string
    points: string[]
    flow: ChangeFlow
  }
  parts: GuidePart[]
  /** `rest` names a last group holding, in path order, every changed file no part or group names. */
  smaller?: { summary: string; groups: { label: string; files: FileRef[] }[]; rest?: { label: string } }
}
