import { defineConfig } from "tsup"

export default defineConfig({
  clean: false,
  dts: true,
  entry: {
    index: "src/index.ts",
    "file-preview": "src/components/file-preview/file-preview-root.tsx",
    ...Object.fromEntries(
      ["audio", "csv", "image", "json", "markdown", "pdf", "text", "video"].map(kind => [
        `file-preview-${kind}`,
        `src/components/file-preview/file-preview-${kind}.tsx`,
      ]),
    ),
  },
  // `@nessalabs/agent-stream` is a declared dependency, so tsup externalizes it
  // anyway; naming it here states the intent, because inlining it would put the
  // parser back inside the module tree that `ensure-use-client.mjs` stamps.
  external: ["react", "react-dom", "@nessalabs/agent-stream"],
  format: ["esm"],
  minify: false,
  // Rollup's tree-shake pass strips leading directives, so the client
  // boundary is re-stamped onto every built module afterwards.
  onSuccess: "node scripts/ensure-use-client.mjs",
  sourcemap: true,
  splitting: true,
  target: "es2022",
  treeshake: true,
})
