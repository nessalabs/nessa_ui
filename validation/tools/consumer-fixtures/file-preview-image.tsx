import { FilePreviewRoot, type FilePreviewRootProps } from "@nessalabs/ui/file-preview"
import { FilePreviewImage } from "@nessalabs/ui/file-preview/image"

const renderers = { image: FilePreviewImage } satisfies FilePreviewRootProps["renderers"]

/** An attachment viewer that only ships the image renderer. */
export function App() {
  return <FilePreviewRoot file={{ src: "/attachments/team-photo.png" }} renderers={renderers} />
}
