"use client"

import { lazy, Suspense } from "react"
import type { DocumentReviewProps } from "../document-review"

const PlateReview = /* @__PURE__ */ lazy(() => import("@/components/document-editor/runtime").then(module => ({ default: module.DocumentReview })))

/** Loads the complete review surface without adding Plate to unrelated consumers. */
export function DocumentReview(props: DocumentReviewProps) {
  return <Suspense fallback={null}><PlateReview {...props} /></Suspense>
}
