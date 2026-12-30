---
id: "ui-messages"
title: "Message rendering"
kind: "contract"
status: "implemented"
summary: "Message arranges an avatar and content for a supplied participant. MessageMarkdown renders supplied Markdown with element overrides; ReplyMarkdown renders an agent's streamed reply with Words, parsing only the unfinished tail on each update; CodeBlock, MathBlock and MermaidDiagram handle their own content formats. The host chooses the message order and what is final."
parent: "ui-chat"
sources:
  [
    "packages/react/src/components/message.tsx",
    "packages/react/src/components/message-markdown.tsx",
    "packages/react/src/components/reply-markdown.tsx",
    "packages/react/src/components/message-scroller.tsx",
    "packages/react/src/components/message-actions/index.ts",
    "packages/react/src/components/code-block.tsx",
    "packages/react/src/components/math-block.tsx",
    "packages/react/src/components/generating-surface.tsx",
    "packages/agent-stream/src/transcript/fold.ts",
  ]
sourceRevision: "a32191c26ee27c2d8159ab6498a0f0530a93e3ea"
diagramLinks: {}
---

# Read messages and streaming output

Message arranges an avatar and content for a supplied participant. MessageMarkdown renders supplied Markdown with element overrides; ReplyMarkdown renders an agent's streamed reply with Words, parsing only the unfinished tail on each update; CodeBlock, MathBlock and MermaidDiagram handle their own content formats. The host chooses the message order and what is final.

Use MessageScroller to keep a reader at the live edge while following new content and to offer a return to the newest content after they move away. A scroll position is a reading choice, not evidence that the agent completed. MessageActions, ChatBubbles, TranscriptDivider and SelectionTooltip expose actions or reading affordances for supplied content. GeneratingSurface and LoadingText announce progress the host asks them to show; their animation does not measure backend liveness.

CodeBlockProvider supplies shared code appearance with per-block overrides. Mermaid diagrams require the [shared renderer queue](mermaid.md), whose timeout fallback preserves source text. A syntax or rendering failure is a display failure; it does not prove the agent's surrounding operation failed.

When consuming normalized deltas, treat them as previews for a block and let committed content supersede them rather than appending both as separate answers. The [transcript fold](../streams/transcript.md) groups tools and removes the closing duplicate answer in its returned turns. A host rendering raw events instead must implement that presentation policy itself.

## Requirements

- **MSG-STREAM-001**: `useMessageStreamText` reuses a shared `Intl.Segmenter` and segments only the unrevealed suffix on each streaming update so total reveal work stays O(n) in message length while preserving grapheme boundaries and rewrite resets.
  Required scenarios: incremental-append, rewritten-prefix, emoji-grapheme-boundary
- **VSTACK-001**: `VirtualStack` computes `paintScale` once per layout `pass()` and avoids writing `floor.style.top = "0px"` before reading `scroller.scrollHeight` on unchanged scroll passes, while still resetting the floor on layout/size passes so permanent shrinks are followed down.
  Required scenarios: steady-scroll-no-floor-reset, momentary-shrink-holds-position, permanent-shrink-follows-end

## Adversarial review

- In `useMessageStreamText`, if a frame has insufficient budget to advance past the first unrevealed grapheme (`index === 0`), `revealed` must stay at `base` (never reset to `0`).
- In `VirtualStack`, skipping the floor reset is only safe when `cause === "scroll"` and no measured row height or stack width changed (`!changed`); any size/mutation/settle pass must still reset a non-zero floor before measuring `scroller.scrollHeight`.
