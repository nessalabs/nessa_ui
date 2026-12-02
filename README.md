# Nessa UI

The design system for Nessa apps: React components, design tokens and themes,
built on [shadcn/ui](https://ui.shadcn.com). Storybook shows every component
and is where you try them out.

You can use the components two ways:

- **Copy the source** into your app with the shadcn CLI, and own it from then
  on.
- **Install the package** `@nessalabs/ui`. It is not on npm yet, so for now
  use the registry or a local build.

## Start Storybook

You need Node.js 22.13+ and pnpm 11.9.0.

```bash
./start.sh
```

Then open <http://localhost:6006>. The script checks your Node and pnpm
versions, installs from the lockfile, and starts Storybook. Set
`NESSA_STORYBOOK_HOST` or `NESSA_STORYBOOK_PORT` to change the address.

## Copy a component into your app

```bash
pnpm dlx shadcn@latest add nessalabs/nessa_ui/button
```

This also brings the shared files the component needs. If you copy a file by
hand, copy everything in its `registryDependencies` too, or its imports (such
as `@/lib/size-observer`) will not resolve.

## Use the package

```tsx
import { Button } from "@nessalabs/ui"
import "@fontsource-variable/geist"
import "@fontsource-variable/geist-mono"
import "@nessalabs/ui/styles.css"

export function Example() {
  return <Button>Continue</Button>
}
```

Import `styles.css` before your own styles. It does not reset your page, and
your Tailwind classes still win. Nessa's own apps use `app.css` instead, which
adds the reset and page defaults; `theme.css` holds only the tokens. To change
colors, override the semantic variables after the import:

```css
:root {
  --primary: oklch(0.45 0.2 260);
  --primary-foreground: oklch(0.985 0 0);
  --ring: oklch(0.55 0.17 260);
}
```

## What is where

```text
apps/storybook      stories, visual and accessibility tests
packages/react      the components, tokens and package entry points
registry.json       the list of components the shadcn CLI can install
public/r            generated registry files
docs/architecture   the design-system contract
skills              guides for agents working in this repo
```

Every change follows the
[design-system contract](./docs/architecture/design-system-contract.md).
Changing the contract itself needs an architecture review.

## Commands

| Command | Does |
| --- | --- |
| `pnpm storybook` | Start Storybook |
| `pnpm build` | Build the package and theme CSS |
| `pnpm build:registry` | Build the registry files |
| `pnpm test` | Render and accessibility checks in Chromium |
| `pnpm typecheck` | Type-check every package |
| `pnpm validate` | Quick check against the contract |
| `pnpm validate:full` | The full check CI runs |

More on checks in [validation/README.md](./validation/README.md). The
[state atlas](docs/state/README.md) maps each component family and how it is
tested. Before contributing, read [CONTRIBUTING.md](./CONTRIBUTING.md); agents
also follow [AGENTS.md](./AGENTS.md).

## License

[MIT](./LICENSE) © 2026 nessalabs
