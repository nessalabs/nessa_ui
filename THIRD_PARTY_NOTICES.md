# Third-party notices

## react-resizable-panels

Portions of `packages/react/src/components/split-view/split-view-math.ts`
are adapted from
[react-resizable-panels](https://github.com/bvaughn/react-resizable-panels)
at commit
[`f9c422714a66e14f671a17f340a3560d8032fcdc`](https://github.com/bvaughn/react-resizable-panels/tree/f9c422714a66e14f671a17f340a3560d8032fcdc)
(version 4.12.3).

Adapted functions: `adjustLayoutByDelta`, `validatePanelGroupLayout`,
`validatePanelSize`, `calculateDefaultLayout`,
`calculateSeparatorAriaValues`, and the layout-number tolerance helpers.
The adaptations remove the upstream library's global mutable state,
disabled-panel handling, and non-px/% units; the algorithms are otherwise
preserved. No upstream code is redistributed unmodified, and
react-resizable-panels is not a runtime dependency of this project.

The MIT License (MIT)

Copyright (c) 2018 Brian Vaughn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Nucleo Icons

The icons in the Storybook Nucleo inventory are licensed from
[Nucleo](https://nucleoapp.com/).

Current tracked Nucleo icon count: 15

The canonical inventory is maintained in
`apps/storybook/stories/icons/nucleo/inventory.ts`.

Copyright © Nucleo

- Redistribution of icons is prohibited.
- Icons are restricted for use only within the product they are bundled with.

See the [Nucleo Icons License](https://nucleoapp.com/license) for details.

## Lobe Icons

The OpenAI, theme-specific Kimi, and Claude model assets used by the Storybook
model-picker examples come from the MIT-licensed
[Lobe Icons](https://github.com/lobehub/lobe-icons) set.

The depicted logos are trademarks of their respective owners and are used for
identification only; the MIT license covers the asset files, not the marks.

The MIT License (MIT)

Copyright (c) LobeHub

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## @pierre/trees

`@pierre/trees` (version 1.0.0) is a runtime dependency of `@nessalabs/ui`:
`FileTree` renders it, and `FileIcon` draws its built-in file icons through
its exported `createFileTreeIconResolver` and `getBuiltInSpriteSheet`. The
file-type colour assignments in
`packages/react/src/components/file-tree/file-icon.tsx` and the
`--nessa-file-icon-*` values in `packages/react/src/theme.css` are adapted
from the package's stylesheet, so an icon drawn outside the tree matches the
tree's own.

Copyright 2025 Pierre Computer Company

Licensed under the Apache License, Version 2.0 (the "License"); you may not
use this file except in compliance with the License. You may obtain a copy of
the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS, WITHOUT
WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the
License for the specific language governing permissions and limitations under
the License.
