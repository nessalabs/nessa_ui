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
    "packages/react/src/components/document-editor/live/rewrite.ts",
    "packages/react/src/components/document-editor/live/blocks.ts",
    "packages/react/src/components/document-editor/live/markdown.ts",
    "packages/react/src/components/document-editor/live/waiting.ts",
    "packages/react/src/components/document-editor/live/splices.ts",
    "packages/react/src/components/document-editor/live/carets.ts",
    "packages/react/src/components/document-editor/list-numbers.ts",
    "packages/react/src/components/document-editor/live/covered.ts",
    "packages/react/src/components/document-editor/live/browser-caret.ts",
    "packages/react/src/components/document-editor/live/memory-session.ts",
  ]
sourceRevision: "bfdfe3c9ff3c33f81cef2c3368b4c62f83af3a40"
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
  Open --> Joining: The content can't be read, so it waits to join again
  Joining --> Ended: The session is over
  Open --> Ended: The session is over
  Open --> [*]: The editor left
  Ended --> [*]
```

Whether the person may write has one answer: the document is open, the session allows it, and the host did not set `readOnly`. The text field, undo and the caret others see all follow it. Losing it in the middle of a composed word writes what was typed so far and ends the composing.

While it is joining, the editor is read-only and shows the `markdown` the host passed. Losing the connection does not leave Open: the person keeps typing and the session keeps their changes. When a document ends because access was taken away, it was deleted, or the owner stopped sharing, the text leaves the screen. `getMarkdown` still returns it, so a host never saves an empty document over a full one. When it ends because of a sign-out or a failure, the text stays and can be read and copied.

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

## How an edit is written

The editor tries several ways to write a change, and keeps the first one that reads back as what the person sees. It compares the words with their spaces and line breaks, what each block is, how deep it hangs, and its marks. When Markdown reads as other nodes than those on the screen, the editor draws them and puts the caret back between the same letters.

```mermaid
flowchart LR
  Seen["What the person sees"] --> Moved["Move only the change onto the source"]
  Moved -->|reads the same| Done["Write the letters that differ"]
  Moved -->|differs| Between["Write the changed blocks anew between their neighbours"]
  Between -->|reads the same| Done
  Between -->|differs| Whole["Write the whole group anew"]
  Whole -->|reads the same| Done
  Whole -->|differs| Filled["Try all three again, with something that stands for missing words"]
  Filled -->|reads the same| Done
  Filled -->|differs| Closest["Write the closest: every letter, and none that nobody typed"]
  Closest --> Waits["The screen waits around the caret"]
```

Nearly every key is done after the first way. A block written anew loses what the editor does not show, such as the title of a link or `&nbsp;` as a spelling.

## What waits on the screen

A person passes through things that Markdown can't say yet. Enter twice in an item with others under it makes an empty paragraph between them, and Markdown has no such thing until the paragraph holds a word. The editor never draws because of the person's own key in the place they are typing. It writes the closest Markdown, with every letter, and leaves the screen as the person made it.

```mermaid
stateDiagram-v2
  [*] --> Written
  Written --> Written: A key that Markdown can say
  Written --> Waiting: A key that it can't say yet
  Waiting --> Waiting: More keys, or others write beside it
  Waiting --> Written: A key that makes it something Markdown can say
  Waiting --> Written: The caret leaves, someone else writes in it, undo, or no right to write. The screen now shows what the text reads as
```

For example, Maya presses Enter twice after "a" while Tom fixes a word three lines down. Her empty paragraph stays, and so does her caret. She types "x": the text now has a paragraph "x", and Tom sees it. Had Tom written in the item right under her caret instead, the empty paragraph would have gone.

While something waits, others see the closest Markdown. It can lack a mark or an indent that Markdown can't hold, never a letter.

Markdown has no spelling for some things that a person has only just started:

- A checklist item without words is written as `- [ ]`. Other apps show those brackets until something is typed.
- An item just hung under another one, and an empty paragraph in a quote or an item, are written with `&#8203;`, a space without width. It goes away with the first word. Other apps show nothing for it.
- A space at the end of bold, italic or struck text, at the start of a paragraph, or beside a link in a table cell is written as `&#x20;`. At the end of a mark it becomes a plain space with the next word. After a line break the first space is written the same way.
- A line break is written as `\` at the end of the line. In a heading and a table cell, and at the edge of a link or a mark, it is written as `<br />`.
- Words typed at the edge of a bare address stand beside the link, not in it. When Markdown would read the address and the words as one, the address is written as `[https://x.y](https://x.y)`.
- An empty paragraph anywhere else is not written. Only the person who made it sees it, until it holds a word. Between an item and what hangs under it, it goes away when the caret leaves.

A new item in a numbered list gets the next number. The numbers of the other items stay as they are written, even when two are then the same, because a list counts by itself and someone else may be typing in those lines.

When the content can't be read, or a new editor opens the same session, the editor holds nothing. The session then includes what was typed and is not saved yet in the next `joined`, because only the session still has it.

## Rules and their checks

Every rule is a test in `packages/react/src/components/document-editor/live`, except LIVE-EDIT-019, which needs a browser and is the story MovingAndTyping. LIVE-EDIT-001 and LIVE-EDIT-020 visit every state their pure transition functions can reach. The rules that say "whatever" run random documents and edits; `LIVE_EDIT_SEEDS` sets how many.

| Rule          | What holds                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| LIVE-EDIT-001 | Nothing is sent without access, shown while a word is composed, or done after the end.                 |
| LIVE-EDIT-002 | Reading only what a change touched gives the same blocks as reading the whole document.                |
| LIVE-EDIT-003 | Written changes are the smallest that turn one text into the other, and never split a character.       |
| LIVE-EDIT-004 | Writing a block that was read loses none of its letters.                                               |
| LIVE-EDIT-005 | The editor holds the nodes the document reads as.                                                      |
| LIVE-EDIT-006 | An edit reads back as the words, kinds and nesting the person saw, and leaves its neighbours alone.     |
| LIVE-EDIT-007 | Someone else's change shows as if the document had been opened with it.                                |
| LIVE-EDIT-008 | A caret stays between the same words while others write elsewhere.                                     |
| LIVE-EDIT-009 | Everyone ends with the same bytes, whatever the network delayed, repeated, reordered or cut.           |
| LIVE-EDIT-010 | When a document starts over, nothing of the old text is handed over.                                   |
| LIVE-EDIT-011 | Undo takes back only what the person wrote, a table or a paste by itself, and puts their caret back.   |
| LIVE-EDIT-012 | Nothing from others is shown, written or taken back while a word is being composed.                    |
| LIVE-EDIT-013 | Someone who may not write changes nothing and has no caret for others.                                 |
| LIVE-EDIT-014 | A caret is reported at most ten times a second, its last place always, and again after joining again.  |
| LIVE-EDIT-015 | Bytes and text made to break an editor do no harm. Content that can't be read waits to be replaced.    |
| LIVE-EDIT-016 | The text leaves the screen when the person may no longer see it. What was typed last goes out first.   |
| LIVE-EDIT-017 | Leaving hands over what was just typed, once. The host hears of a text only when it is a new one.       |
| LIVE-EDIT-018 | Eight people have eight colors that stay theirs, and one with several windows is listed once.          |
| LIVE-EDIT-019 | A caret the person just moved stays where they put it, whatever is drawn at that moment.              |
| LIVE-EDIT-020 | The person's own keys never move their caret or change what they made. What Markdown can't say waits.  |

When two people change the same marks at once, the result can be Markdown that does not close, such as `**bold`. It is shown as those letters. No text is dropped to repair it.

## What a live document leaves out

- Picture files can't be added or pasted. A picture written as Markdown shows when its address starts with `https:`, or holds the picture itself.
- Footnotes and link definitions show as the text they are written in. Links that use a definition work.
- A block shows as the text it is written in when one of its lines nests 30 or more lists or quotes, when it nests deeper than 60 levels, when one paragraph, item or cell row in it holds more than 500 emphasis and link marks, or when more than 1,000 lines in a row go on without the mark of their list or quote. Code is not affected.
- An emphasis mark typed straight after a bare address, or emphasis that begins at a backslash inside a word, can show an extra mark. Markdown has no spelling for them that the editor uses.
- An item that hangs more than one step deeper than the item above it is lifted to one step, and a paragraph that hangs under no item stands by itself.
- Words typed at the end of the text at the same moment as someone else starts a paragraph there can land in that paragraph.
- A list or heading pasted into a table cell becomes plain text, because a Markdown table can't hold it.

## Trying it without a server

`@nessalabs/ui/document-session-memory` exports MemoryRoom, MemorySession and MemoryWriter. A room takes the function that carries each message, so a host's tests can delay, reorder or drop them, cut a connection, and take access away.

A key is written by reading its own block again, so its cost follows the size of that block and not of the document. An item of a list is a block of its own. A table is one block: with about 100 rows a key takes about 100 ms, and a new row more, which is several frames. A code block of 2,000 lines takes about as long.

`pnpm measure:live-document` types into a long document in a production build, alone and beside five other people, and prints the frame times.
