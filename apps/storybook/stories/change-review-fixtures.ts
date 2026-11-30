import type { ChangedFile, ChangeGuide } from "@nessalabs/ui";

export const allChangedFiles: readonly ChangedFile[] = [
  {
    "path": "src/desktop/workspace/ui/panes/split-panes.tsx",
    "oldPath": null,
    "status": "modified",
    "additions": 11,
    "deletions": 4,
    "binary": false,
    "newBlob": "n0",
    "oldBlob": "o0"
  },
  {
    "path": "src/desktop/workspace/model/pane-layout.ts",
    "oldPath": null,
    "status": "added",
    "additions": 16,
    "deletions": 0,
    "binary": false,
    "newBlob": "n1",
    "oldBlob": null
  },
  {
    "path": "src/desktop/workspace/ui/panes/panes.css",
    "oldPath": null,
    "status": "modified",
    "additions": 6,
    "deletions": 2,
    "binary": false,
    "newBlob": "n2",
    "oldBlob": "o2"
  },
  {
    "path": "crates/nessa-workspace/src/layout.rs",
    "oldPath": null,
    "status": "modified",
    "additions": 15,
    "deletions": 2,
    "binary": false,
    "newBlob": "n3",
    "oldBlob": "o3"
  },
  {
    "path": "docs/adr/0912-split-panes.md",
    "oldPath": null,
    "status": "added",
    "additions": 10,
    "deletions": 0,
    "binary": false,
    "newBlob": "n4",
    "oldBlob": null
  },
  {
    "path": "src/desktop/workspace/ui/panes/legacy-columns.tsx",
    "oldPath": null,
    "status": "deleted",
    "additions": 0,
    "deletions": 5,
    "binary": false,
    "newBlob": null,
    "oldBlob": "o5"
  },
  {
    "path": "src/desktop/workspace/model/pane-layout.test.ts",
    "oldPath": null,
    "status": "added",
    "additions": 8,
    "deletions": 0,
    "binary": false,
    "newBlob": "n6",
    "oldBlob": null
  },
  {
    "path": "src/desktop/workspace/model/drop-target.ts",
    "oldPath": null,
    "status": "added",
    "additions": 6,
    "deletions": 0,
    "binary": false,
    "newBlob": "n7",
    "oldBlob": null
  },
  {
    "path": "src/desktop/workspace/model/drop-target.test.ts",
    "oldPath": null,
    "status": "added",
    "additions": 6,
    "deletions": 0,
    "binary": false,
    "newBlob": "n8",
    "oldBlob": null
  },
  {
    "path": "src/desktop/workspace/model/focus.ts",
    "oldPath": null,
    "status": "modified",
    "additions": 4,
    "deletions": 2,
    "binary": false,
    "newBlob": "n9",
    "oldBlob": "o9"
  },
  {
    "path": "src/desktop/workspace/model/index.ts",
    "oldPath": null,
    "status": "modified",
    "additions": 2,
    "deletions": 2,
    "binary": false,
    "newBlob": "n10",
    "oldBlob": "o10"
  },
  {
    "path": "src/desktop/workspace/state/panes-slice.ts",
    "oldPath": null,
    "status": "modified",
    "additions": 2,
    "deletions": 2,
    "binary": false,
    "newBlob": "n11",
    "oldBlob": "o11"
  },
  {
    "path": "src/desktop/workspace/state/panes-slice.test.ts",
    "oldPath": null,
    "status": "modified",
    "additions": 4,
    "deletions": 2,
    "binary": false,
    "newBlob": "n12",
    "oldBlob": "o12"
  },
  {
    "path": "src/desktop/workspace/state/selectors.ts",
    "oldPath": null,
    "status": "modified",
    "additions": 2,
    "deletions": 2,
    "binary": false,
    "newBlob": "n13",
    "oldBlob": "o13"
  },
  {
    "path": "crates/nessa-workspace/src/lib.rs",
    "oldPath": null,
    "status": "modified",
    "additions": 2,
    "deletions": 2,
    "binary": false,
    "newBlob": "n14",
    "oldBlob": "o14"
  },
  {
    "path": "crates/nessa-workspace/src/layout_tests.rs",
    "oldPath": null,
    "status": "added",
    "additions": 9,
    "deletions": 0,
    "binary": false,
    "newBlob": "n15",
    "oldBlob": null
  },
  {
    "path": "crates/nessa-workspace/src/pane.rs",
    "oldPath": null,
    "status": "modified",
    "additions": 2,
    "deletions": 2,
    "binary": false,
    "newBlob": "n16",
    "oldBlob": "o16"
  }
];

export const changedFiles = allChangedFiles.slice(0, 6);

export const changeTexts: Readonly<Record<string, { oldText: string | null; newText: string | null }>> = {
  "src/desktop/workspace/ui/panes/split-panes.tsx": {
    "oldText": "import { SplitView } from \"@nessa-ui/react/split-view\"\nimport { Pane } from \"./pane\"\n\nexport function SplitPanes({ panes }: { panes: string[] }) {\n  return (\n    <SplitView orientation=\"horizontal\">\n      {panes.map((id) => (\n        <Pane key={id} id={id} />\n      ))}\n    </SplitView>\n  )\n}\n",
    "newText": "import { SplitView } from \"@nessa-ui/react/split-view\"\nimport { Pane } from \"./pane\"\nimport { fractionsFor, MAX_PANES } from \"../../model/pane-layout\"\n\nexport function SplitPanes({ panes, onDrop }: SplitPanesProps) {\n  const fractions = fractionsFor(panes)\n  return (\n    <SplitView orientation=\"horizontal\" sizes={fractions}>\n      {panes.slice(0, MAX_PANES).map((id) => (\n        <Pane key={id} id={id} onDrop={onDrop} />\n      ))}\n    </SplitView>\n  )\n}\n\ninterface SplitPanesProps {\n  panes: string[]\n  onDrop: (target: string, edge: \"left\" | \"right\") => void\n}\n"
  },
  "src/desktop/workspace/model/pane-layout.ts": {
    "oldText": null,
    "newText": "/** Panes hold fractions of the chat area, never pixels. */\nexport const MAX_PANES = 4\n\nexport function fractionsFor(panes: readonly string[]): number[] {\n  const shown = Math.min(panes.length, MAX_PANES)\n  return Array.from({ length: shown }, () => 1 / shown)\n}\n\nexport function dropInto(panes: string[], target: string, chat: string): string[] {\n  if (panes.length < MAX_PANES) {\n    const at = panes.indexOf(target) + 1\n    return [...panes.slice(0, at), chat, ...panes.slice(at)]\n  }\n  return panes.map((id) => (id === target ? chat : id))\n}\n"
  },
  "src/desktop/workspace/ui/panes/panes.css": {
    "oldText": ".workspace-pane {\n  display: flex;\n  min-width: 0;\n  flex-direction: column;\n}\n\n.workspace-pane[data-pane-focused] {\n  outline: 1px solid var(--border);\n}\n",
    "newText": ".workspace-pane {\n  display: flex;\n  min-width: 20rem;\n  flex-direction: column;\n}\n\n.workspace-pane[data-pane-focused] {\n  box-shadow: inset 0 0 0 1px var(--desktop-light-edge);\n}\n\n.workspace-pane[data-drop-edge] {\n  background: color-mix(in oklab, var(--foreground) 4%, transparent);\n}\n"
  },
  "crates/nessa-workspace/src/layout.rs": {
    "oldText": "pub struct Layout {\n    pub panes: Vec<PaneId>,\n}\n\nimpl Layout {\n    pub fn open(&mut self, pane: PaneId) {\n        self.panes.push(pane);\n    }\n}\n",
    "newText": "pub const MAX_PANES: usize = 4;\n\npub struct Layout {\n    pub panes: Vec<PaneId>,\n}\n\nimpl Layout {\n    pub fn open(&mut self, pane: PaneId, beside: Option<PaneId>) {\n        if self.panes.len() >= MAX_PANES {\n            if let Some(slot) = beside.and_then(|b| self.position(b)) {\n                self.panes[slot] = pane;\n            }\n            return;\n        }\n        let at = beside.and_then(|b| self.position(b)).map_or(self.panes.len(), |i| i + 1);\n        self.panes.insert(at, pane);\n    }\n\n    fn position(&self, pane: PaneId) -> Option<usize> {\n        self.panes.iter().position(|p| *p == pane)\n    }\n}\n"
  },
  "docs/adr/0912-split-panes.md": {
    "oldText": null,
    "newText": "# 912. Split panes\n\nThe chat area holds up to four conversations side by side.\n\n## Decision\n\n- Panes keep fractions, so resizing the window keeps each pane's share.\n- A dropped chat opens beside the pane under the pointer.\n- Past four panes, the drop replaces that pane instead.\n"
  },
  "src/desktop/workspace/ui/panes/legacy-columns.tsx": {
    "oldText": "/** The old fixed three-column layout. */\nexport function LegacyColumns() {\n  return <div className=\"workspace-columns\" />\n}\n",
    "newText": null
  },
  "src/desktop/workspace/model/pane-layout.test.ts": {
    "oldText": null,
    "newText": "import { MAX_PANES } from \"./pane-layout\"\n\nexport function paneLayout(panes: readonly string[]) {\n  return panes.slice(0, MAX_PANES)\n}\n\nexport const keep = true\n"
  },
  "src/desktop/workspace/model/drop-target.ts": {
    "oldText": null,
    "newText": "import { MAX_PANES } from \"./pane-layout\"\n\nexport function dropTarget(panes: readonly string[]) {\n  return panes.slice(0, MAX_PANES)\n}\n"
  },
  "src/desktop/workspace/model/drop-target.test.ts": {
    "oldText": null,
    "newText": "import { MAX_PANES } from \"./pane-layout\"\n\nexport function dropTarget(panes: readonly string[]) {\n  return panes.slice(0, MAX_PANES)\n}\n"
  },
  "src/desktop/workspace/model/focus.ts": {
    "oldText": "import { panes } from \"./panes\"\n\nexport function focus(panes: readonly string[]) {\n  return panes.slice(0, 3)\n}\n",
    "newText": "import { MAX_PANES } from \"./pane-layout\"\n\nexport function focus(panes: readonly string[]) {\n  return panes.slice(0, MAX_PANES)\n}\n\nexport const keep = true\n"
  },
  "src/desktop/workspace/model/index.ts": {
    "oldText": "import { panes } from \"./panes\"\n\nexport function index(panes: readonly string[]) {\n  return panes.slice(0, 3)\n}\n",
    "newText": "import { MAX_PANES } from \"./pane-layout\"\n\nexport function index(panes: readonly string[]) {\n  return panes.slice(0, MAX_PANES)\n}\n"
  },
  "src/desktop/workspace/state/panes-slice.ts": {
    "oldText": "import { panes } from \"./panes\"\n\nexport function panesSlice(panes: readonly string[]) {\n  return panes.slice(0, 3)\n}\n",
    "newText": "import { MAX_PANES } from \"./pane-layout\"\n\nexport function panesSlice(panes: readonly string[]) {\n  return panes.slice(0, MAX_PANES)\n}\n"
  },
  "src/desktop/workspace/state/panes-slice.test.ts": {
    "oldText": "import { panes } from \"./panes\"\n\nexport function panesSlice(panes: readonly string[]) {\n  return panes.slice(0, 3)\n}\n",
    "newText": "import { MAX_PANES } from \"./pane-layout\"\n\nexport function panesSlice(panes: readonly string[]) {\n  return panes.slice(0, MAX_PANES)\n}\n\nexport const keep = true\n"
  },
  "src/desktop/workspace/state/selectors.ts": {
    "oldText": "import { panes } from \"./panes\"\n\nexport function selectors(panes: readonly string[]) {\n  return panes.slice(0, 3)\n}\n",
    "newText": "import { MAX_PANES } from \"./pane-layout\"\n\nexport function selectors(panes: readonly string[]) {\n  return panes.slice(0, MAX_PANES)\n}\n"
  },
  "crates/nessa-workspace/src/lib.rs": {
    "oldText": "use crate::Layout;\n\npub fn lib(panes: &[PaneId]) -> usize {\n    panes.len().min(3)\n}\n",
    "newText": "use crate::{Layout, MAX_PANES};\n\npub fn lib(panes: &[PaneId]) -> usize {\n    panes.len().min(MAX_PANES)\n}\n"
  },
  "crates/nessa-workspace/src/layout_tests.rs": {
    "oldText": null,
    "newText": "use crate::{Layout, MAX_PANES};\n\npub fn layouttests(panes: &[PaneId]) -> usize {\n    panes.len().min(MAX_PANES)\n}\n\n#[cfg(test)]\nmod tests {}\n"
  },
  "crates/nessa-workspace/src/pane.rs": {
    "oldText": "use crate::Layout;\n\npub fn pane(panes: &[PaneId]) -> usize {\n    panes.len().min(3)\n}\n",
    "newText": "use crate::{Layout, MAX_PANES};\n\npub fn pane(panes: &[PaneId]) -> usize {\n    panes.len().min(MAX_PANES)\n}\n"
  }
};

export const changeGuide: ChangeGuide = {
  "overview": {
    "title": "Split panes for the chat workspace",
    "summary": "The chat area can now hold up to four conversations side by side. Dragging a chat onto the chat area opens it in a split beside the pane you dropped it on. The pane sizes are proportions, so resizing the window keeps every pane's share.",
    "points": [
      "A new pane model, `pane-layout.ts`, owns the rules: the cap, the fractions, and where a drop lands.",
      "The Rust `Layout` follows the same rule, so the gateway and the window agree.",
      "The old fixed three-column layout is removed."
    ],
    "flow": {
      "before": {
        "actors": [
          {
            "id": "you",
            "label": "You"
          },
          {
            "id": "workspace",
            "label": "Workspace"
          },
          {
            "id": "legacycolumns",
            "label": "LegacyColumns",
            "mark": "removed"
          }
        ],
        "steps": [
          {
            "from": "you",
            "to": "workspace",
            "label": "drop a chat"
          },
          {
            "from": "workspace",
            "to": "legacycolumns",
            "label": "render 3 fixed columns"
          },
          {
            "from": "legacycolumns",
            "to": "you",
            "label": "chat replaces a column",
            "reply": true
          }
        ]
      },
      "after": {
        "actors": [
          {
            "id": "you",
            "label": "You"
          },
          {
            "id": "splitpanes",
            "label": "SplitPanes",
            "mark": "new"
          },
          {
            "id": "panelayout",
            "label": "pane-layout",
            "mark": "new"
          },
          {
            "id": "layoutrust",
            "label": "Layout (Rust)"
          }
        ],
        "steps": [
          {
            "from": "you",
            "to": "splitpanes",
            "label": "drop on a pane's edge"
          },
          {
            "from": "splitpanes",
            "to": "panelayout",
            "label": "dropInto(panes, target)"
          },
          {
            "from": "panelayout",
            "to": "splitpanes",
            "label": "panes, at most 4",
            "reply": true
          },
          {
            "from": "splitpanes",
            "to": "panelayout",
            "label": "fractionsFor(panes)"
          },
          {
            "from": "panelayout",
            "to": "splitpanes",
            "label": "fractions",
            "reply": true
          },
          {
            "from": "splitpanes",
            "to": "layoutrust",
            "label": "open(pane, beside)"
          },
          {
            "from": "splitpanes",
            "to": "you",
            "label": "panes side by side",
            "reply": true
          }
        ]
      }
    }
  },
  "parts": [
    {
      "title": "Pane rules",
      "body": "The desktop and the Rust layout now follow one rule. The chat area holds up to four panes, and each one keeps a fraction of the width rather than pixels. A dropped chat opens beside the pane under the pointer. Past four panes, it replaces that pane instead of squeezing a fifth one in.",
      "files": [
        {
          "path": "src/desktop/workspace/model/pane-layout.ts"
        },
        {
          "path": "crates/nessa-workspace/src/layout.rs"
        }
      ]
    },
    {
      "title": "Split panes view",
      "body": "`SplitPanes` takes its sizes from `fractionsFor` and hands drops to `onDrop`. Each pane keeps at least 20rem. The focused pane gets the light edge, and a drop target tints softly while you drag.",
      "files": [
        {
          "path": "src/desktop/workspace/ui/panes/split-panes.tsx"
        },
        {
          "path": "src/desktop/workspace/ui/panes/panes.css"
        }
      ]
    },
    {
      "title": "Old columns removed",
      "body": "The fixed three-column layout is deleted. Nothing imports it anymore, so there's no fallback path left to keep in sync.",
      "files": [
        {
          "path": "src/desktop/workspace/ui/panes/legacy-columns.tsx"
        }
      ]
    }
  ],
  "smaller": {
    "summary": "Changes that follow from the parts above: tests, docs and tidy-ups. Worth a skim rather than a close read.",
    "groups": [
      {
        "label": "Docs",
        "files": [
          {
            "path": "docs/adr/0912-split-panes.md"
          }
        ]
      }
    ]
  }
};

export const manyFilesGuide: ChangeGuide = {
  "overview": {
    "title": "Split panes for the chat workspace",
    "summary": "The chat area can now hold up to four conversations side by side. Dragging a chat onto the chat area opens it in a split beside the pane you dropped it on. The pane sizes are proportions, so resizing the window keeps every pane's share.",
    "points": [
      "A new pane model, `pane-layout.ts`, owns the rules: the cap, the fractions, and where a drop lands.",
      "The Rust `Layout` follows the same rule, so the gateway and the window agree.",
      "The old fixed three-column layout is removed."
    ],
    "flow": {
      "before": {
        "actors": [
          {
            "id": "you",
            "label": "You"
          },
          {
            "id": "workspace",
            "label": "Workspace"
          },
          {
            "id": "legacycolumns",
            "label": "LegacyColumns",
            "mark": "removed"
          }
        ],
        "steps": [
          {
            "from": "you",
            "to": "workspace",
            "label": "drop a chat"
          },
          {
            "from": "workspace",
            "to": "legacycolumns",
            "label": "render 3 fixed columns"
          },
          {
            "from": "legacycolumns",
            "to": "you",
            "label": "chat replaces a column",
            "reply": true
          }
        ]
      },
      "after": {
        "actors": [
          {
            "id": "you",
            "label": "You"
          },
          {
            "id": "splitpanes",
            "label": "SplitPanes",
            "mark": "new"
          },
          {
            "id": "panelayout",
            "label": "pane-layout",
            "mark": "new"
          },
          {
            "id": "layoutrust",
            "label": "Layout (Rust)"
          }
        ],
        "steps": [
          {
            "from": "you",
            "to": "splitpanes",
            "label": "drop on a pane's edge"
          },
          {
            "from": "splitpanes",
            "to": "panelayout",
            "label": "dropInto(panes, target)"
          },
          {
            "from": "panelayout",
            "to": "splitpanes",
            "label": "panes, at most 4",
            "reply": true
          },
          {
            "from": "splitpanes",
            "to": "panelayout",
            "label": "fractionsFor(panes)"
          },
          {
            "from": "panelayout",
            "to": "splitpanes",
            "label": "fractions",
            "reply": true
          },
          {
            "from": "splitpanes",
            "to": "layoutrust",
            "label": "open(pane, beside)"
          },
          {
            "from": "splitpanes",
            "to": "you",
            "label": "panes side by side",
            "reply": true
          }
        ]
      }
    }
  },
  "parts": [
    {
      "title": "Pane rules",
      "body": "The desktop and the Rust layout now follow one rule. The chat area holds up to four panes, and each one keeps a fraction of the width rather than pixels. A dropped chat opens beside the pane under the pointer. Past four panes, it replaces that pane instead of squeezing a fifth one in.",
      "files": [
        {
          "path": "src/desktop/workspace/model/pane-layout.ts"
        },
        {
          "path": "crates/nessa-workspace/src/layout.rs"
        },
        {
          "path": "src/desktop/workspace/model/drop-target.ts"
        },
        {
          "path": "src/desktop/workspace/model/focus.ts"
        },
        {
          "path": "src/desktop/workspace/model/index.ts"
        },
        {
          "path": "src/desktop/workspace/state/panes-slice.ts"
        },
        {
          "path": "crates/nessa-workspace/src/pane.rs"
        }
      ]
    },
    {
      "title": "Split panes view",
      "body": "`SplitPanes` takes its sizes from `fractionsFor` and hands drops to `onDrop`. Each pane keeps at least 20rem. The focused pane gets the light edge, and a drop target tints softly while you drag.",
      "files": [
        {
          "path": "src/desktop/workspace/ui/panes/split-panes.tsx"
        },
        {
          "path": "src/desktop/workspace/ui/panes/panes.css"
        }
      ]
    },
    {
      "title": "Old columns removed",
      "body": "The fixed three-column layout is deleted. Nothing imports it anymore, so there's no fallback path left to keep in sync.",
      "files": [
        {
          "path": "src/desktop/workspace/ui/panes/legacy-columns.tsx"
        }
      ]
    }
  ],
  "smaller": {
    "summary": "Changes that follow from the parts above: tests, docs and tidy-ups. Worth a skim rather than a close read.",
    "groups": [
      {
        "label": "Tests",
        "files": [
          {
            "path": "src/desktop/workspace/model/pane-layout.test.ts"
          },
          {
            "path": "src/desktop/workspace/model/drop-target.test.ts"
          },
          {
            "path": "src/desktop/workspace/state/panes-slice.test.ts"
          },
          {
            "path": "crates/nessa-workspace/src/layout_tests.rs"
          }
        ]
      },
      {
        "label": "Refactors",
        "files": [
          {
            "path": "src/desktop/workspace/state/selectors.ts"
          },
          {
            "path": "crates/nessa-workspace/src/lib.rs"
          }
        ]
      },
      {
        "label": "Docs",
        "files": [
          {
            "path": "docs/adr/0912-split-panes.md"
          }
        ]
      }
    ]
  }
};
