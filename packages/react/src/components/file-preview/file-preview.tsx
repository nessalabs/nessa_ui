"use client"

/** @responsibility Provides FilePreview with its built-in renderers and per-use overrides. */

import * as React from "react"
import { FilePreviewRoot, type FilePreviewRootProps } from "./file-preview-root"
import type { FilePreviewKind } from "./file-kind"
import type { FilePreviewRendererMap } from "./file-preview-context"
import { defaultFilePreviewRenderers } from "./file-preview-renderers"

export {
  FilePreviewContent,
  FilePreviewHeader,
  type FilePreviewContentProps,
  type FilePreviewHeaderProps,
} from "./file-preview-root"

export interface FilePreviewProps extends Omit<FilePreviewRootProps, "renderers"> {
  /** Extra or replacement renderers, merged over the built-in registry. */
  renderers?: FilePreviewRendererMap
}

/** Previews a file with the built-in renderers, applying optional per-kind overrides. */
export function FilePreview({ renderers, ...props }: FilePreviewProps) {
  const registry = React.useMemo(
    () => ({ ...defaultFilePreviewRenderers, ...renderers }),
    [renderers],
  )
  return <FilePreviewRoot<FilePreviewKind> renderers={registry} {...props} />
}
