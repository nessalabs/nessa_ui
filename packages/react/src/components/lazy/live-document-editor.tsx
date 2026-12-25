"use client"

import { lazy, Suspense } from "react"
import type { LiveDocumentEditorProps } from "../live-document-editor"

const LiveEditor = /* @__PURE__ */ lazy(() => import("@/components/document-editor/runtime").then(module => ({ default: module.LiveDocumentEditor })))

/** Loads the editor runtime only when an application renders it. */
export function LiveDocumentEditor(props: LiveDocumentEditorProps) {
  return <Suspense fallback={null}><LiveEditor {...props} /></Suspense>
}
