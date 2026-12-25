---
id: "ui-mermaid"
title: "Diagram rendering"
kind: "statechart"
status: "implemented"
summary: "MermaidDiagram queues diagram rendering because Mermaid initialization
  changes shared configuration. One active render must finish before another can
  initialize a different theme. An unresponsive render falls back to source
  instead of leaving every later caller waiting forever."
parent: "ui-chat"
sources:
  [
    "packages/react/src/components/mermaid-remote-content.ts",
    "packages/react/src/components/mermaid-render-queue.ts",
    "packages/react/src/components/mermaid-diagram.tsx",
    "packages/react/src/components/mermaid-render-queue.test.ts",
  ]
sourceRevision: "a32191c26ee27c2d8159ab6498a0f0530a93e3ea"
diagramLinks: {}
diagramDetails:
  [
    {
      "diagram": 0,
      "node": "TimedOut",
      "section": "What timeout and cancellation leave behind",
    },
    {
      "diagram": 0,
      "node": "Quarantined",
      "section": "What timeout and cancellation leave behind",
    },
    {
      "diagram": 0,
      "node": "Cancelled",
      "section": "What timeout and cancellation leave behind",
    },
  ]
model:
  { "spec": "tla/MermaidOwnership.tla", "config": "tla/MermaidOwnership.cfg" }
modelCheck:
  sourceRevision: "a32191c26ee27c2d8159ab6498a0f0530a93e3ea"
  checker: tlc-1.7.4
  date: 2026-11-03T09:13:48.912Z
  config: tla/MermaidOwnership.cfg
  modelDigest: 79591b24d930e27d42ae735e321ccfc1360622176d37d8d529d2428a59440d6e
  states: 13
  held:
    - ExclusiveConfig
    - TimeoutKeepsOwner
  broke: []
  unchecked: []
---

# Render diagrams without sharing a race

MermaidDiagram queues diagram rendering because Mermaid initialization changes shared configuration. One active render must finish before another can initialize a different theme. An unresponsive render falls back to source instead of leaving every later caller waiting forever.

For example, diagram A starts and never settles. Its deadline begins when it leaves the queue, not while waiting behind another job. When the deadline expires, A returns timed-out and the queue advances. The actual Mermaid render cannot be aborted, so the queue enters quarantine: later jobs return quarantined without calling initialize or render. Only settlement of A's underlying Promise lifts that quarantine.

```mermaid
stateDiagram-v2
  [*] --> Waiting
  Waiting --> Cancelled: Caller gone before dequeue
  Waiting --> Quarantined: Earlier render still owns config
  Waiting --> Rendering: Wanted and no quarantine
  Rendering --> Rendered: Promise resolves in time
  Rendering --> Failed: Start throws or promise rejects
  Rendering --> TimedOut: Deadline expires
  TimedOut --> QuarantineHeld: Underlying render still unsettled
  QuarantineHeld --> Available: That same promise settles
```

## What timeout and cancellation leave behind

TimedOut and Quarantined do not mean Mermaid stopped. They release the caller's wait while protecting shared configuration. A render that never settles can keep new rendering unavailable for the page's module lifetime; there is no timeout-based forced reset. The component can show source fallback, and a future attempt can render only after quarantine clears. The queue does not automatically rerun a refused job.

The caller's `stillWanted` check runs once at dequeue. If the component disappears after start, the job retains its deadline and the actual render retains its ownership. Cleanup cannot undo that work. The queue identifies the exact Promise that raised quarantine before clearing it, so an unrelated late settlement cannot clear a newer owner's protection.

The bounded model abstracts two render identities, job start, timeout and underlying settlement. It checks that new rendering never overlaps an unsettled owner and a timed-out underlying render retains quarantine until it settles. The exact-Promise cleanup guard is source-reviewed, not separately modeled. It does not execute Mermaid or prove visual output. Existing unit tests exercise the real queue using controlled promises/clocks; those are part of the executed unit suite.

## Drawing requests nothing

Diagram source is often written by a model, so a chart that loads a picture could carry the conversation to another server in the picture's address. Drawing therefore never requests anything a person did not click. Links stay, because they wait for a click.

Two rules hold this, both before Mermaid touches the page:

- Label HTML loses every element and attribute that loads (`img`, `video`, `input`, `src`, `poster`, `background` and the like). The chart still draws. The sanitizer settings are in Mermaid's `secure` list, so a directive or front matter cannot replace them.
- `chartFetchesOnDraw` refuses the whole chart when its source names a node image (`img` in `@{ }`), a CSS `url()` or `image-set()`, or a sequence actor's `properties` or `details`. It also refuses a chart longer than the 50,000 characters Mermaid draws. A refused chart never enters the queue: the component drops any earlier drawing and shows the source. Cleaning the drawn SVG would be too late: Mermaid lays the chart out in the live page, and loads a node image itself, before it returns.

The check reads the source as written and again with directives removed and with entities, JSON and YAML escapes, and CSS escapes resolved, because Mermaid resolves all of these. Mermaid also takes text out after a chart is written, which can join two harmless halves into `url(` or `img`: the front matter, directives, comments, the last semicolon of a line that looks like a `style` or `classDef` with a colour, every semicolon of a state's style, and CSS comments. So the check reads the source again after each of the first four, in Mermaid's order, and once more at every step with no semicolons or CSS comments at all. Only `url()` around nothing but a plain `#id` counts as local, because `#sol;` is an entity and not an id. Refusal is chosen over precision: a label that contains the literal text `url(`, or a chart that uses `@{ }` and also has the word `img` after it, shows its source instead of a drawing.

`mermaid-remote-content.test.ts` covers the decision and the `RemoteContent` story counts the requests a real browser makes. The `RefusedAfterDrawn` story covers a drawn chart replaced by a refused one.

## How a drawing is sized and opened

Mermaid writes the size it laid the drawing out at into the SVG's `viewBox`. In the page a drawing is never larger than that. A narrower one sits in the middle, and a wider one shrinks to at most 0.6 of its own size before it scrolls sideways, because its labels could not be read any smaller. Labels take the page's font at 14px, and a drawing waits up to a second for that font, because Mermaid measures a label once and clips it to that width. Groups and notes are a faint wash of the page's text color.

The viewer is a modal panel, not a full window. It keeps 24px free on every side, and a host sets `--nessa-viewer-top` when its own controls need more at the top. It fits the drawing from the same `viewBox`. Its keys stay inside it, so Escape closes the viewer and not also a dialog the diagram sits in, and a click on the dimmed page closes it too. The `FullscreenViewer` and `SmallAndWide` stories cover this.
