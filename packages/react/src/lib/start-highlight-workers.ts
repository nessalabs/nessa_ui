import { setHighlightWorkers } from "./highlight-workers"

/**
 * Runs syntax highlighting in workers whose script the host's bundler emits
 * from this package's source, for a host that compiles it (Vite and webpack
 * both read the `new Worker(new URL(...))` form). Not part of the built
 * package, whose files cannot name a worker script; a host using that names
 * its own factory with `setHighlightWorkers`.
 */
export function startHighlightWorkers(count?: number): void {
  setHighlightWorkers(
    () =>
      new Worker(new URL("./highlight-worker.ts", import.meta.url), {
        type: "module",
        name: "nessa-highlight",
      }),
    count === undefined ? {} : { count },
  )
}
