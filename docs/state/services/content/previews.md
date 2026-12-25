---
id: "ui-preview"
title: "File previews"
kind: "statechart"
status: "implemented"
summary: "FilePreview accepts a URL descriptor or a Blob/File and chooses a
  renderer. When the selected text file changes, the old request is cancelled
  and its late completion must not replace the new file's contents."
parent: "ui-content"
sources:
  [
    "packages/react/src/components/file-preview/file-preview.tsx",
    "packages/react/src/components/file-preview/file-preview-root.tsx",
    "packages/react/src/components/file-preview/use-file-text.ts",
    "packages/react/src/components/file-preview/file-kind.ts",
    "packages/react/src/components/file-preview/file-preview-renderers.ts",
    "packages/react/src/components/file-preview/delimited-text.ts",
  ]
sourceRevision: "6322ad9298e2743f8196fd6653c056e5191a7a40"
diagramLinks: {}
diagramDetails:
  [
    {
      "diagram": 0,
      "node": "Retired",
      "section": "What changing the file cancels",
    },
    {
      "diagram": 0,
      "node": "Ignored",
      "section": "What changing the file cancels",
    },
    {
      "diagram": 0,
      "node": "Error",
      "section": "What changing the file cancels",
    },
  ]
model:
  {
    "spec": "tla/FileTextGeneration.tla",
    "config": "tla/FileTextGeneration.cfg",
  }
modelCheck:
  sourceRevision: "a32191c26ee27c2d8159ab6498a0f0530a93e3ea"
  checker: tlc-1.7.4
  date: 2026-11-03T09:13:59.594Z
  config: tla/FileTextGeneration.cfg
  modelDigest: 6f226ae23deee9a77ad1f30e10aaf90a24e6e615ea903e0e36ad8fc69b4c5efa
  states: 21
  held:
    - OnlyCurrentPublishes
  broke: []
  unchecked: []
---

# Preview a changing file safely

FilePreview accepts a URL descriptor or a Blob/File and chooses a renderer. When the selected text file changes, the old request is cancelled and its late completion must not replace the new file's contents.

Give exactly one of `file` or `blob`; development builds warn if both or neither are supplied. For a Blob, the component creates and later revokes its own object URL. During a Blob swap it reports no URL until the new Blob has a matching one, so new metadata is not briefly paired with the old content. URLs supplied by the host remain the host's responsibility.

```mermaid
stateDiagram-v2
  [*] --> Loading
  Loading --> Loaded: Current request returns successful text
  Loading --> Error: Current request fails or HTTP is not OK
  Loading --> Retired: Source changes or view unmounts
  Loaded --> Loading: Source changes
  Error --> Loading: Source changes
  Retired --> Ignored: Old success or failure arrives
```

## Choosing which renderers ship

`FilePreview` merges overrides over all eight built-ins. For a limited set of
kinds, import `FilePreviewRoot` from `@nessalabs/ui/file-preview` and supply
the complete renderer map. Each built-in is available at
`@nessalabs/ui/file-preview/<kind>`. For example, an attachment viewer that
registers only the image entry can show images and offers a download for PDFs.

```mermaid
flowchart TD
  Kind[Resolved file kind] --> Registered{In the supplied map?}
  Registered -->|No| Fallback[Download fallback]
  Registered -->|Yes| Ready{Renderer available?}
  Ready -->|Yes| Preview[Show selected preview]
  Ready -->|Pending| Loading[Show header and loading skeleton]
  Loading -->|Module resolves for the current kind| Preview
```

The image-only consumer fixture checks every built module opened by the bundler,
including inputs it later discards. The SelectedRenderers story switches to a
pending image renderer in a React transition and checks that the new header and
skeleton appear before the image.

A Markdown file's pictures and link icons load as soon as they are drawn. For a
file the reader did not write, register a `markdown` renderer that passes
`components` to `FilePreviewMarkdown`, the same map `MessageMarkdown` takes, and
draw `img` and `a` in the host's own way. `FileBrowser` takes the same
`renderers`. Its own Markdown renderer, `FileBrowserMarkdown`, takes
`components` too, so the file keeps the reading layout.

## What changing the file cancels

Text, Markdown, JSON and CSV previews share `useFileText`. When a Blob is available, the hook reads its text directly. For a URL it fetches with an AbortController. On cleanup, the hook retires the current read and aborts any URL fetch. Both success and error callbacks check whether the read is still current before updating the preview. A source change schedules another effect.

Current fetch failures produce an error state without automatically retrying. Changing the source or remounting creates another attempt; the host can present a retry policy, but the hook does not choose one. A loaded text response is not proof that JSON/CSV syntax or a media decoder will succeed.

Built-in renderers cover image, PDF, video, audio, Markdown, JSON, CSV and text. Office formats and camera RAW can be detected but need a host renderer/conversion pipeline; otherwise they use fallback. MIME and extension detection are identity hints, not decode validation. HEIC/HEIF support depends on the browser. An explicit `kind` or renderer map can override routing. Header download is a link with an optional callback, not proof the browser saved a file.

The model uses two fetch generations and delayed success/error callbacks; it checks that publication uses the currently active generation. It abstracts the post-cleanup boundary and excludes transport cancellation guarantees, actual browser decoders and format parsing. Executed unit tests cover kind detection and delimited-text parsing, not this React fetch hook in a browser.
