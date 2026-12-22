---
id: "ui-live-document"
title: "Live documents"
kind: "contract"
status: "implemented"
summary: "LiveDocumentEditor lets several people and agents write in one Markdown document. The host supplies a session that carries bytes; the editor owns the text, merging, carets and undo."
parent: "ui-content"
sources:
  [
    "packages/react/src/components/live-document-editor.tsx",
    "packages/react/src/components/document-people.tsx",
    "packages/react/src/components/document-editor/live/session.ts",
    "packages/react/src/components/document-editor/live/live-state.ts",
    "packages/react/src/components/document-editor/live/live-document.ts",
    "packages/react/src/components/document-editor/live/view.ts",
    "packages/react/src/components/document-editor/live/blocks.ts",
    "packages/react/src/components/document-editor/live/markdown.ts",
    "packages/react/src/components/document-editor/live/browser-caret.ts",
    "packages/react/src/components/document-editor/live/memory-session.ts",
  ]
sourceRevision: "56bf5b2504ed827598f825cbb3c7de9f347547f6"
diagramLinks: {}
---

# Write in one document with other people

LiveDocumentEditor shows a Markdown document that other people and agents may be writing in at the same moment. A host gives it a DocSession, which carries Yjs updates and carets as bytes. The session saves, sends again after a lost connection, and joins again. The editor merges text, draws carets and keeps undo. Neither knows how the other does its part.

For example, Maya renames a heading while Tom's connection is gone and he adds a list item. When Tom is back, his session sends his item and hands him Maya's change. Both screens show the new heading and the item. Tom's caret is still where he was typing, and his undo takes back the item and leaves the heading.

## What a live document goes through

```mermaid
stateDiagram-v2
  [*] --> Joining
  Joining --> Open: The session joined and gave the text
  Open --> Open: Someone typed, or access changed
  Open --> Open: Joined again, only the missing part arrives
  Joining --> Ended: The session is over
  Open --> Ended: The session is over
  Open --> [*]: The editor left
  Ended --> [*]
```

While it is joining, the editor is read-only and shows the `markdown` the host passed. Losing the connection does not leave Open: the person keeps typing and the session keeps their changes. When a document ends because access was taken away, it was deleted, or the owner stopped sharing, the text leaves the screen. When it ends because of a sign-out or a failure, the text stays and can be read and copied.

## How one change travels

```mermaid
sequenceDiagram
  participant Maya as Maya's editor
  participant MS as Maya's session
  participant TS as Tom's session
  participant Tom as Tom's editor
  Maya->>Maya: Write the edited block as Markdown
  Maya->>Maya: Put only the differing letters in the shared text
  Maya->>MS: change(update)
  MS->>TS: The host's own way
  TS->>Tom: changed(update)
  Note over Tom: Wait for the next frame, and for a word being composed
  Tom->>Tom: Read the touched blocks again
  Tom->>Tom: Change only the nodes that differ
```

## Rules and their checks

Every rule is a test in `packages/react/src/components/document-editor/live`, except LIVE-EDIT-019, which needs a browser and is the story MovingAndTyping. LIVE-EDIT-001 visits every state the pure transition function can reach. The rules that say "whatever" run random documents and edits; `LIVE_EDIT_SEEDS` sets how many.

| Rule          | What holds                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| LIVE-EDIT-001 | Nothing is sent without access, shown while a word is composed, or done after the end.                 |
| LIVE-EDIT-002 | Reading only what a change touched gives the same blocks as reading the whole document.                |
| LIVE-EDIT-003 | Written changes are the smallest that turn one text into the other, and never split a character.       |
| LIVE-EDIT-004 | Writing a block that was read loses none of its letters.                                               |
| LIVE-EDIT-005 | The editor holds the nodes the document reads as.                                                      |
| LIVE-EDIT-006 | After an edit is written, the editor shows what the text now reads as.                                 |
| LIVE-EDIT-007 | Someone else's change shows as if the document had been opened with it.                                |
| LIVE-EDIT-008 | A caret stays between the same words while others write elsewhere.                                     |
| LIVE-EDIT-009 | Everyone ends with the same bytes, whatever the network delayed, repeated, reordered or cut.           |
| LIVE-EDIT-010 | When a document starts over, nothing of the old text is handed over.                                   |
| LIVE-EDIT-011 | Undo takes back only what the person wrote and puts their caret back.                                  |
| LIVE-EDIT-012 | Nothing from others is shown while a word is being composed.                                           |
| LIVE-EDIT-013 | Someone who may not write changes nothing and has no caret for others.                                 |
| LIVE-EDIT-014 | A caret is reported at most ten times a second, and its last place always is.                          |
| LIVE-EDIT-015 | Bytes that are no update or no caret do no harm.                                                       |
| LIVE-EDIT-016 | The text leaves the screen when the person may no longer see it.                                       |
| LIVE-EDIT-017 | Leaving hands over what was just typed, once, and reports nothing after.                               |
| LIVE-EDIT-018 | Eight people have eight colors, and a person with several windows is listed once.                      |
| LIVE-EDIT-019 | A caret the person just moved stays where they put it, whatever is drawn at that moment.              |

When two people change the same marks at once, the result can be Markdown that does not close, such as `**bold`. It is shown as those letters. No text is dropped to repair it.

## What a live document leaves out

- Pictures can't be added or pasted. Pictures already in the text show when their address is `https:` or `data:`.
- Footnotes and link definitions show as the text they are written in. Links that use a definition work.
- A list or heading pasted into a table cell becomes plain text, because a Markdown table can't hold it.

## Trying it without a server

`@nessalabs/ui/document-session-memory` exports MemoryRoom, MemorySession and MemoryWriter. A room takes the function that carries each message, so a host's tests can delay, reorder or drop them, cut a connection, and take access away.

`pnpm measure:live-document` types into a long document in a production build, alone and beside five other people, and prints the frame times.
