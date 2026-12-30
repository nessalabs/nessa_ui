---
id: "ui-tables"
title: "Tables and large lists"
kind: "contract"
status: "implemented"
summary: "Table supplies semantic table chrome, scrolling and overflow affordances. VirtualList reduces mounted rows for a large fixed-height list. A host must choose between mounting every row and saving render work."
parent: "ui-workspace"
sources:
  [
    "packages/react/src/components/virtual-list.tsx",
    "packages/react/src/components/table/table.tsx",
    "packages/react/src/components/table/table-toolbar.tsx",
    "packages/react/src/components/table/table-pagination.tsx",
    "packages/react/src/components/git-history/index.tsx",
    "packages/react/src/components/file-diff-list.tsx",
    "packages/react/src/lib/size-observer.ts",
  ]
sourceRevision: "a32191c26ee27c2d8159ab6498a0f0530a93e3ea"
diagramLinks: {}
---

# Keep large lists readable

Table supplies semantic table chrome, scrolling and overflow affordances. VirtualList reduces mounted rows for a large fixed-height list. A host must choose between mounting every row and saving render work.

VirtualList defaults to a 400px viewport, 40px rows and five extra rows on each side. It requires positive finite dimensions and a nonnegative integer overscan, otherwise it throws RangeError. Give every item a stable key and ensure content fits the fixed row height. A focused row remains mounted even outside the normal window; other offscreen rows unmount. Keep durable row edits in the host.

Set `virtualize=false` when browser Find or complete DOM/accessibility traversal matters more than windowing. GitHistory defaults to virtualization; FileDiffList opts into it. Do not assume offscreen rows can be found just because the full dataset exists in memory. `itemAsChild` requires a child that forwards position/semantics props; `as="ul"` preserves native list composition.

Table makes its scroll container focusable only when it actually overflows, including a host-imposed height cap. Supply a container label for that region. Sticky headers need appropriate scroll padding so focused controls are not hidden beneath them. Edge fades indicate hidden columns, including physical left/right under RTL. TableToolbar and TablePagination offer controls; sorting, filtering and fetching belong to the host.

VirtualList's optional debug trace is bounded and removed on unmount. The shared size observer responds to size/content/font changes; pure math/unit checks are not proof of every browser's scrolling or focus behavior.

## Requirements

- **VLIST-001**: `VirtualList` only calls `flushSync` during scroll events when the rendered window `[start, end)` changes, avoiding per-pixel synchronous commits while still committing synchronously before paint whenever rows enter or leave the window.
  Required scenarios: sub-row-scroll-no-commit, window-change-sync-commit, resize-and-shrink-resync-top
- **TABLE-001**: `Table` caches computed text direction (`rtl` vs `ltr`) on layout/size observation instead of calling `getComputedStyle(element)` on every horizontal scroll event, while preserving physical left/right edge-fade detection in both LTR and RTL.
  Required scenarios: ltr-scroll-fade, rtl-scroll-fade, direction-change-via-observer

## Adversarial review

- In `VirtualList`, skipping `setTop` on same-window scrolls means React's `top` state can lag behind `element.scrollTop` by up to one row height; `ResizeObserver` and the `maximum`-clamping effect must read `element.scrollTop` so viewport or item-count changes never compute from a stale `top`.
- In `Table`, scrolling does not change `direction` or overflow state, but `observeSize` fires on layout/attribute/font changes and refreshes cached `isRtl` before updating fades.
