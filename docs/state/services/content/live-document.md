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
    "packages/react/src/components/document-editor/live/splices.ts",
    "packages/react/src/components/document-editor/live/carets.ts",
    "packages/react/src/components/document-editor/list-numbers.ts",
    "packages/react/src/components/document-editor/live/covered.ts",
    "packages/react/src/components/document-editor/live/syntax.ts",
    "packages/react/src/components/document-editor/live/browser-caret.ts",
    "packages/react/src/components/document-editor/live/memory-session.ts",
    "packages/react/src/components/document-editor/copied-text.ts",
    "packages/react/src/components/document-editor/unwritten.ts",
  ]
sourceRevision: "e1cc8a95e16df4060e0473004c44542e54d9f713"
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

Whether the person may write has one answer: the document is open, the session allows it, and the host did not set `readOnly`. The text field, undo and the caret others see all follow it. Losing it writes what the editor holds. The word an input method is still composing is lost, because the browser gives its letters to the editor only when the word is done.

While it is joining, the editor is read-only and shows the `markdown` the host passed. Losing the connection does not leave Open: the person keeps typing and the session keeps their changes. When a document ends because access was taken away, it was deleted, or the owner stopped sharing, the text leaves the screen. `getMarkdown` still returns it, so a host never saves an empty document over a full one. When it ends because of a sign-out or a failure, the text stays and can be read and copied.

## While an agent fills in an outline

An agent can write the headings first and the text under them after. While it works, the host passes its name as `outlineWriter`. The editor then works out from the text which sections still hold nothing, subsections included. Those headings are faint, and the first carries the name. Nothing about this is stored: a heading turns solid once text stands under it, whoever wrote it, and every heading is solid once the host stops passing a name.

```mermaid
stateDiagram-v2
  [*] --> Later: A heading with nothing under it, and a writer
  Later --> Next: Every empty section before it was filled in or taken out
  Later --> Solid: Text stands under it
  Next --> Solid: Text stands under it
  Next --> Solid: The writer is done
  Later --> Solid: The writer is done
  Solid --> Later: Its text was taken out and the writer still works
```

The name stands at the first empty section, which is where an agent that works from top to bottom writes next. It is not a caret: `unwritten.ts` decides it from the headings alone, and its test goes through every document of up to six blocks.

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

One rule carries this editor: **every word, mark and block the editor can show has a way to be written as Markdown that reads back as the same thing.** So the shared text is the only truth and the screen is what it reads as. The one thing a screen has beyond the text is an empty paragraph.

The editor tries several ways to write a change and keeps the first one that reads back as what the person sees. It compares the words with their spaces and line breaks, what each block is, how deep it hangs, and its marks. When Markdown reads as other nodes than those on the screen, the editor draws them and puts the caret back between the same letters.

```mermaid
flowchart LR
  Seen["What the person sees"] --> Moved["Move only the change onto the source"]
  Moved -->|reads the same| Done["Write the letters that differ"]
  Moved -->|differs| Between["Write the changed blocks anew between their neighbours"]
  Between -->|reads the same| Done
  Between -->|differs| Whole["Write the whole group anew"]
  Whole -->|reads the same| Done
  Whole -->|differs| Filled["The same three ways, with something that stands for missing words"]
  Filled -->|reads the same| Done
  Filled -->|differs| Careful["The same three ways, with a space without width beside a mark that could not open or close"]
  Careful -->|reads the same| Done
  Careful -->|differs| Every["The same three ways, with it beside every mark"]
  Every -->|reads the same| Done
  Every -->|differs| Closest["Write the closest that has every letter"]
```

Nearly every key is done after the first way. A block written anew loses what the editor does not show, such as the title of a link or `&nbsp;` as a spelling. Where a mark seems to need the space without width is only a guess that keeps the text plain. The step after it needs no guess: after such a space any mark opens, and before it any mark closes. The last step is a guard, in which a text that lacks a letter never wins over one that has them all. LIVE-EDIT-021 lists every line of two marked runs with the words that marks find hard, every line of three with some of them, the hardest of these also in a heading, an item, a quote and a table cell, and every small document of lists, quotes and empty paragraphs. None of them reaches the guard. What can reach it is something nobody sees: the marks of a space in a link, or of a space without width by itself.

For example, Maya types "Note:" in bold and goes on with "text" right behind it. Markdown does not close bold between a colon and a letter, so `**Note:**text` would show the stars. The editor writes `**Note:**&#8203;text`. She types a space before "text", and it becomes `**Note:** text`.

Two things on the screen have no place in Markdown at all, so the editor makes them something that has:

- An empty paragraph without a depth is not written. Only the person who made it sees it, until it holds a word. It ends the list above it: items that hung under that list start a new one below it. Pressing Enter twice after "a" in `- a` with `- b` under it therefore gives `- a`, an empty paragraph, and `- b` at the first step.
- A paragraph with a depth that hangs under no item stands at the first step.

What others write elsewhere leaves that empty paragraph and the caret in it alone.

Markdown has no spelling for some things that a person has only just started:

- A checklist item without words is written as `- [ ]`. Other apps show those brackets until something is typed.
- An item just hung under another one, and an empty paragraph in a quote or an item, are written with `&#8203;`, a space without width. It goes away with the first word. Other apps show nothing for it.
- A space at the end of bold, italic or struck text, at the start of a paragraph, or beside a link in a table cell is written as `&#x20;`. At the end of a mark it becomes a plain space with the next word. After a line break the first space is written the same way.
- A line break is written as `\` at the end of the line. In a heading and a table cell, and at the edge of a link or a mark, it is written as `<br />`.
- Words typed at the edge of a bare address stand beside the link, not in it. When Markdown would read the address and the words as one, the address is written as `[https://x.y](https://x.y)`.
- Two marks that touch, bold and italic beside a letter, and a mark that ends with a point or bracket right before a letter have `&#8203;` between them. It goes away once a space or a point there makes it needless.

### The space without width

`&#8203;` is a spelling, not a letter. The live editor never shows it, counts it or copies it. The same character typed or pasted by a person is a letter, is kept, and is written as itself.

- **Agents** that edit the Markdown see it. Find-and-replace of "Note:text" finds nothing in `**Note:**&#8203;text`, as it finds nothing in `**Note:** text` either, and the host's answer says so.
- **DocumentEditor**, the editor for one person, keeps it as a character without width and writes it back as `&#x200B;`. The live editor reads that as the same spelling.
- **Copying** from either editor leaves it out of the text and the HTML that other apps get. Inside code and between letters of a script without spaces, such as Khmer or Thai (including across inline formatting tags), it stays, because a person put it there.

A new item in a numbered list gets the next number. The numbers of the other items stay as they are written, even when two are then the same, because a list counts by itself and someone else may be typing in those lines.

When the content can't be read, or a new editor opens the same session, the editor holds nothing. The session then includes what was typed and is not saved yet in the next `joined`, because only the session still has it.

## Rules and their checks

Every rule is a test in `packages/react/src/components/document-editor/live`, except LIVE-EDIT-019, which needs a browser and is the story MovingAndTyping. LIVE-EDIT-001 visits every state its pure transition function can reach. LIVE-EDIT-021 lists every case up to a size instead of choosing some at random. The rules that say "whatever" run random documents and edits. `LIVE_EDIT_SEEDS` sets how many, and above 100 it also makes the listing complete.

Without a browser the editor behaves differently from Chromium: where typed letters go beside a mark or a link, and which node holds the caret. `pnpm type:live-document` presses real keys in Chromium, first in set stories and then in random ones, with pasting and emoji among them, and after each key compares the screen, the text and the caret with what the person made.

| Rule          | What holds                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| LIVE-EDIT-001 | Nothing is sent without access, shown while a word is composed, or done after the end.                 |
| LIVE-EDIT-002 | Reading only what a change touched gives the same blocks as reading the whole document.                |
| LIVE-EDIT-003 | Written changes are the smallest, split no character, and stand where the caret shows they were made.  |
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
| LIVE-EDIT-020 | The person's own keys never move their caret or change what they made, and the text has every letter.   |
| LIVE-EDIT-021 | Everything the editor can show has a spelling that reads back as the same thing.                       |

When two people change the same marks at once, the result can be Markdown that does not close, such as `**bold`. It is shown as those letters. No text is dropped to repair it.

## What a live document leaves out

- Picture files can't be added or pasted. A picture written as Markdown shows when its address starts with `https:`, or holds the picture itself.
- Footnotes and link definitions show as the text they are written in. Links that use a definition work.
- A block shows as the text it is written in when one of its lines nests 30 or more lists or quotes, when it nests deeper than 60 levels, when one paragraph, item or cell row in it holds more than 500 emphasis, link, code and HTML marks, when it is longer than 20,000 characters and holds a `[`, a `<` or a backtick, when it is longer than 50,000 characters, when 500 punctuation marks follow each other, or when more than 1,000 lines in a row go on without the mark of their list or quote. Code and HTML blocks are not affected. The parser first says where the words stand, with everything that is read inside words turned off, and only those words are covered. So covering never moves a block.
- An emphasis mark typed straight after a bare address, or emphasis that begins at a backslash inside a word, can show an extra mark. Markdown has no spelling for them that the editor uses.
- An item that hangs more than one step deeper than the item above it is lifted to one step.
- A numbered list that goes on below an empty paragraph counts anew.
- When undo takes back an empty paragraph that split a list, the items under it get their depth back with the next undo.
- Words typed at the end of the text at the same moment as someone else starts a paragraph there can land in that paragraph.
- A list or heading pasted into a table cell becomes plain text, because a Markdown table can't hold it.

## Trying it without a server

`@nessalabs/ui/document-session-memory` exports MemoryRoom, MemorySession and MemoryWriter. A room takes the function that carries each message, so a host's tests can delay, reorder or drop them, cut a connection, and take access away.

A key is written by reading its own block again, so its cost follows the size of that block and not of the document. An item of a list is a block of its own. A table is one block: with about 100 rows a key takes about 100 ms, and a new row more, which is several frames. A code block of 2,000 lines takes about as long.

`pnpm measure:live-document` types into a long document in a production build, alone and beside five other people, and prints the frame times.
