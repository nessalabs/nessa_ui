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
