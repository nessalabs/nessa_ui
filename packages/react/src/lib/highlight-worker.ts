/**
 * The script a syntax-highlighting worker runs: Pierre's own, which answers
 * the pool `setHighlightWorkers` makes. Its own module so a bundler can emit
 * it as a worker file, see `start-highlight-workers.ts`. The worker loads
 * each grammar as it first meets it, so the host bundles workers as modules
 * (Vite: `worker: { format: "es" }`).
 */
import * as pierreWorker from "@pierre/diffs/worker/worker.js"

// The package marks its files free of side effects, so a bare import of the
// worker's script would be dropped; holding its namespace keeps it.
Reflect.set(self, Symbol.for("nessa.highlight-worker"), pierreWorker)
