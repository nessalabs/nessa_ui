import { readFile } from "node:fs/promises"
import { dirname } from "node:path"
import { defineConfig, type Options } from "tsup"

const shared: Options = {
  clean: false,
  // `@nessalabs/agent-stream` is a declared dependency, so tsup externalizes it
  // anyway; naming it here states the intent, because inlining it would put the
  // parser back inside the module tree that `ensure-use-client.mjs` stamps.
  external: ["react", "react-dom", "@nessalabs/agent-stream"],
  format: ["esm"],
  minify: false,
  sourcemap: true,
  splitting: true,
  target: "es2022",
  treeshake: true,
}

export default defineConfig([
  {
    ...shared,
    dts: true,
    entry: {
      index: "src/index.ts",
      "document-session-memory": "src/components/document-editor/live/memory-session.ts",
      "file-preview": "src/components/file-preview/file-preview-root.tsx",
      ...Object.fromEntries(
        ["audio", "csv", "image", "json", "markdown", "pdf", "text", "video"].map(kind => [
          `file-preview-${kind}`,
          `src/components/file-preview/file-preview-${kind}.tsx`,
        ]),
      ),
    },
    esbuildPlugins: [{
      name: "document-editor-runtime-boundary",
      setup(build) {
        // Building both graphs together can hoist Plate into a root chunk
        // shared with Button and other controls.
        build.onResolve({ filter: /^@\/components\/document-editor\/runtime$/ }, ({ kind }) =>
          kind === "dynamic-import" ? { path: "./document-editor-runtime.js", external: true } : undefined,
        )
      },
    }],
  },
  {
    ...shared,
    entry: { "document-editor-runtime": "src/components/document-editor/runtime.ts" },
    platform: "browser",
    // Own editor-only parser inputs in this graph. Otherwise the consumer
    // bundler can put their shared dependencies in the root's initial chunk.
    noExternal: [/^@platejs\//, "platejs", "remark-gfm", "radix-ui", "lucide-react"],
    esbuildPlugins: [{
      name: "document-editor-react-peer",
      setup(build) {
        // Some of the bundled dependencies load React through CommonJS.
        // Adapt those calls to the same external React peer in the browser.
        build.onLoad({ filter: /[\\/](react-compiler-runtime|use-sync-external-store)[\\/].*\.js$/ }, async ({ path }) => {
          const source = await readFile(path, "utf8")
          const requireReact = /\brequire\(["']react["']\)/g
          if (!source.match(requireReact)) return
          return {
            contents: `import reactPeer from "react";\n${source.replace(requireReact, "reactPeer")}`,
            resolveDir: dirname(path),
          }
        })
      },
    }],
  },
])
