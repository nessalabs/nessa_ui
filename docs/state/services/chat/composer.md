---
id: "ui-composer"
title: "Drafts and attachments"
kind: "contract"
status: "implemented"
summary: "ChatComposer is a form whose input and footer slots can be composed independently. Submit hands control to the host; it does not create a durable message, upload files or clear a successful draft by itself."
parent: "ui-chat"
sources:
  [
    "packages/react/src/components/chat-composer.tsx",
    "packages/react/src/components/chat-composer-editor.tsx",
    "packages/react/src/components/chat-composer-markdown-editor.tsx",
    "packages/react/src/components/chat-composer-surface.tsx",
    "packages/react/src/components/chat-composer-chip-extension.ts",
    "packages/react/src/components/chat-composer-chip-model.ts",
    "packages/react/src/components/chat-composer-chips.tsx",
    "packages/react/src/components/file-drop-zone.tsx",
    "packages/react/src/components/chat-tray.tsx",
    "packages/react/src/components/chat-annotations.tsx",
    "packages/react/src/components/pill-composer.tsx",
  ]
sourceRevision: "50724388d9d3f2cc47a13dcd0ab6cf9b4f0a2896"
diagramLinks: {}
---

# Collect a draft and attachments

ChatComposer is a form whose input and footer slots can be composed independently. Submit hands control to the host; it does not create a durable message, upload files or clear a successful draft by itself.

The plain input, chip-capable ChatComposerEditor and ChatComposerMarkdownEditor expose editing operations used by trigger menus. A trigger reads the token at a collapsed caret, tracks its anchor, then replaces that token when the host chooses a result. Rich input preserves the distinction between visible chips and their text serialization. CodeEditor is a separate code-editing surface, not a chat transport.

ChatComposerEditor and ChatComposerMarkdownEditor are one editor over two draft formats. ChatComposerEditor's draft is the characters typed: each line is a line, and nothing becomes formatting. ChatComposerMarkdownEditor's draft is Markdown, and `#`, `-` or `**` become what they mean. Everything about chips, the clipboard and trigger menus is the same in both.

In either editor a chip is one character of the text around it: the caret steps over it, a selection covers it, and deleting, copying, pasting and undo treat it like a letter. `chips` is the host's list of rules for which words are drawn as chips. A rule is a pattern, a function that turns the match into a label, and an icon; `githubChips`, `skillChip` and `fileChip` are ready-made, and a host adds its own beside them. The first rule that matches a whole word wins. The word stays in the draft's text, so the pill is only how it is drawn. Words are asked about when they are pasted, restored, or finished with a space, and never inside code.

A host that keeps the draft itself passes it as `value`, as its text or, to keep the chips it inserted, as the whole content. It gives back what `onContentChange` reported; any other text, such as a cleared draft, a dictated word or another conversation's draft, replaces what is there with the caret after it.

`fileDrop` merges FileDropZone into the form and filters by accepted type, size and count. The host receives Files and creates its own attachments. Without that prop, the composer takes no attachments but still cancels file drops over itself to prevent browser navigation. Directory expansion and rejection are explicit FileDropZone options; rejected entries carry type, size, count or folder reasons. A partial accepted set is not an uploaded set.

The host must provide a keyboard-accessible attach control reaching the same handler and announce what the files became. The composer announces drag feedback only. ChatComposerAttachment, ChatTray and ChatAnnotations display host data and actions; removal callbacks do not delete remote bytes. Large paste handling is another callback boundary, so define whether your host turns it into text, an attachment or a refusal.

The composer measures footer/attachment chrome when height is constrained so the input can scroll without hiding controls. PillComposer offers a compact presentation. None of these components promises to restore an unsaved draft after unmount or reload; keep durable draft and attachment state above the view.
