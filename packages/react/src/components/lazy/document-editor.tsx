"use client"

import { lazy, Suspense } from "react"
import type { DocumentEditorProps } from "../document-editor"

const PlateEditor = /* @__PURE__ */ lazy(() => import("@/components/document-editor/runtime").then(module => ({ default: module.DocumentEditor })))

/** Loads the editor runtime only when an application renders it. */
export function DocumentEditor(props: DocumentEditorProps) {
  return <Suspense fallback={null}><PlateEditor {...props} /></Suspense>
}
