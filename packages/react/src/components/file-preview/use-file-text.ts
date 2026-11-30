"use client"

/** @responsibility Shared text-fetching hook for the text-based preview renderers (text, markdown, json, csv). */

import * as React from "react"

import type { FilePreviewFile } from "./file-kind"

export type FileTextState =
  | { status: "loading"; text: null }
  | { status: "loaded"; text: string }
  | { status: "error"; text: null }

/**
 * Reads a file's contents as text: straight from its bytes when the host
 * passed them, otherwise by fetching its src, aborting a stale request when
 * the file changes or the consumer unmounts.
 */
export function useFileText(file: Pick<FilePreviewFile, "src" | "blob">): FileTextState {
  const { src, blob } = file
  const [state, setState] = React.useState<FileTextState>({
    status: "loading",
    text: null,
  })
  React.useEffect(() => {
    let current = true
    const controller = blob ? null : new AbortController()
    setState({ status: "loading", text: null })
    const read = blob
      ? blob.text()
      : fetch(src, { signal: controller!.signal }).then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          return response.text()
        })
    read.then(
      (text) => {
        if (current) setState({ status: "loaded", text })
      },
      () => {
        if (current) setState({ status: "error", text: null })
      },
    )
    return () => {
      current = false
      controller?.abort()
    }
  }, [src, blob])
  return state
}
