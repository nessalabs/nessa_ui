"use client"

import * as React from "react"
import mermaid from "mermaid"
import { Hand, Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react"

import { useOptionalNessaColorMode } from "@/provider/nessa-color-mode"
import { observeSize } from "@/lib/size-observer"
import { cn } from "@/lib/utils"
import { chartFetchesOnDraw } from "./mermaid-remote-content"
import { mermaidRenderQueue } from "./mermaid-render-queue"
import { CopyButton, useCodeBlockConfig, type CodeBlockMode } from "./code-block"
import { GeneratingSurface } from "./generating-surface"

let renderSequence = 0

/**
 * How long a dequeued Mermaid render may run before the diagram gives up and
 * shows its source instead, and before the shared queue moves on without it.
 * Far longer than any real render — it exists only so a render that never
 * resolves cannot pin this placeholder, or every later diagram's, forever.
 */
const RENDER_TIMEOUT = 10000

/** Mermaid's own locked settings, plus the label sanitizer below. */
const LOCKED_SETTINGS = [
  "secure", "securityLevel", "startOnLoad", "maxTextSize",
  "suppressErrorRendering", "maxEdges", "dompurifyConfig",
]

/** Label HTML keeps its text formatting and loses everything that loads. */
const LABEL_SANITIZER = {
  FORBID_TAGS: [
    "style", "img", "image", "feimage", "picture", "source",
    "video", "audio", "track", "input",
  ],
  FORBID_ATTR: ["src", "srcset", "poster", "background"],
}

const MIN_SCALE = 0.2
const MAX_SCALE = 8
/** Fit-to-screen never scales a small diagram beyond this. */
const MAX_FIT_SCALE = 2
/** Breathing room around a fitted diagram, in pixels. */
const FIT_PADDING = 48
/**
 * How small a diagram may be drawn in the page, as a part of its own size.
 * One too wide for that scrolls sideways, since smaller text can't be read.
 */
const MIN_INLINE_SCALE = 0.6
const LABEL_FONT_SIZE = 14
const LABEL_FONT_WAIT = 1000

/** The room the expand and copy controls take, with the gaps around them. */
const CONTROLS_WIDTH = 96

/** The size Mermaid laid a drawing out at, from its `viewBox`. */
function naturalSize(svg: string) {
  const [, , width, height] = (/\sviewBox="([^"]+)"/.exec(svg)?.[1] ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  return width > 0 && height > 0 ? { width, height } : null
}

interface ViewerTransform {
  x: number
  y: number
  scale: number
}

/**
 * The active interaction tool in the fullscreen viewer. `pan` drags the
 * canvas; the union leaves room for future tools (selection, annotation)
 * without reshaping the viewer.
 */
type ViewerTool = "pan" | null

const viewerButtonClass =
  "flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:size-4"

/**
 * Whether the pointer is on the page around an open dialog. Both ends of a
 * click are asked, because a drag across the panel's edge also ends in a
 * click on the dialog itself.
 */
function onDimmedPage(event: React.MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false
  const panel = event.currentTarget.getBoundingClientRect()
  return (
    event.clientX < panel.left ||
    event.clientX > panel.right ||
    event.clientY < panel.top ||
    event.clientY > panel.bottom
  )
}

/**
 * The diagram viewer: a modal panel over the page for diagrams too large to
 * read inline. It fills the window but for a margin, so what a host keeps at
 * the window's edge stays clear; a host with taller chrome at the top (a
 * desktop window's own buttons) sets `--nessa-viewer-top`. A click on the
 * dimmed page around it closes it. Drag-to-pan is active by default and the
 * hand tool toggles it, the wheel and toolbar zoom toward the cursor, and the
 * tool strip is a ViewerTool union so more interactions can slot in later.
 * The dialog element owns focus, and the viewer keeps every key from the page
 * behind it. Escape is taken before any other listener, since an overlay the
 * diagram sits in may listen for it on the document in the capture phase.
 */
function MermaidViewer({ svg, onClose }: { svg: string; onClose: () => void }) {
  const dialogRef = React.useRef<HTMLDialogElement>(null)
  const stageRef = React.useRef<HTMLDivElement>(null)
  const contentRef = React.useRef<HTMLDivElement>(null)
  const [view, setView] = React.useState<ViewerTransform>({ x: 48, y: 48, scale: 1 })
  // Panning is the expected default; the hand tool toggles it off for
  // future interactions that want the pointer for something else.
  const [tool, setTool] = React.useState<ViewerTool>("pan")
  const [dragging, setDragging] = React.useState(false)
  const dragState = React.useRef({ pointerId: 0, lastX: 0, lastY: 0 })
  const pressedOutside = React.useRef(false)
  const size = naturalSize(svg)
  const viewRef = React.useRef(view)
  viewRef.current = view

  // Scales the diagram to fit the stage (never past MAX_FIT_SCALE) and
  // centers it — the state the viewer opens in, and what Reset returns to.
  const fit = React.useCallback(() => {
    const stage = stageRef.current
    const content = contentRef.current
    if (!stage || !content) return
    const stageRect = stage.getBoundingClientRect()
    const contentRect = content.getBoundingClientRect()
    const baseWidth = contentRect.width / viewRef.current.scale
    const baseHeight = contentRect.height / viewRef.current.scale
    if (baseWidth <= 0 || baseHeight <= 0) return
    const scale = Math.max(
      MIN_SCALE,
      Math.min(
        (stageRect.width - FIT_PADDING * 2) / baseWidth,
        (stageRect.height - FIT_PADDING * 2) / baseHeight,
        MAX_FIT_SCALE,
      ),
    )
    setView({
      scale,
      x: (stageRect.width - baseWidth * scale) / 2,
      y: (stageRect.height - baseHeight * scale) / 2,
    })
  }, [])

  React.useEffect(() => {
    dialogRef.current?.showModal()
    // Fit after the dialog has laid out so the measurements are real.
    const frame = requestAnimationFrame(fit)
    const stage = stageRef.current
    if (!stage) return () => cancelAnimationFrame(frame)
    // Zoom toward the cursor; a native non-passive listener is required to
    // preventDefault on wheel events. The factor scales with the wheel delta
    // (clamped per event) instead of a fixed step, so trackpads — which fire
    // many small-delta events per gesture — zoom at the same comfortable
    // rate as discrete mouse-wheel notches.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const factor = Math.min(1.2, Math.max(1 / 1.2, Math.exp(-event.deltaY * 0.002)))
      const rect = stage.getBoundingClientRect()
      const pointerX = event.clientX - rect.left
      const pointerY = event.clientY - rect.top
      setView((current) => {
        const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, current.scale * factor))
        const applied = scale / current.scale
        return {
          scale,
          x: pointerX - (pointerX - current.x) * applied,
          y: pointerY - (pointerY - current.y) * applied,
        }
      })
    }
    stage.addEventListener("wheel", onWheel, { passive: false })
    return () => {
      cancelAnimationFrame(frame)
      stage.removeEventListener("wheel", onWheel)
    }
  }, [fit])

  // Re-fit when the diagram changes underneath an open viewer — the host
  // regenerated the source while the user was reading it. Without this the
  // new drawing inherits the pan and zoom computed for the old one, which
  // lands the reader on an arbitrary crop of content they never framed.
  // The mount effect above already fits the first diagram; this skips that
  // pass rather than fighting it, and showModal() is deliberately left out
  // of it since re-opening an open dialog throws.
  // Holds the drawing that has been fitted, seeded with the one this
  // viewer opened on. Comparing values rather than counting runs keeps the
  // skip correct however many times the effect is invoked — a flag would
  // be consumed by StrictMode's simulated remount, and resetting that flag
  // from the cleanup would instead swallow every genuine re-fit, since
  // cleanup runs on each dependency change and not only on unmount.
  const fittedSvg = React.useRef(svg)
  React.useEffect(() => {
    if (fittedSvg.current === svg) return
    fittedSvg.current = svg
    const frame = requestAnimationFrame(fit)
    return () => cancelAnimationFrame(frame)
  }, [svg, fit])

  React.useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      event.stopPropagation()
      dialogRef.current?.close()
    }
    window.addEventListener("keydown", closeOnEscape, true)
    return () => window.removeEventListener("keydown", closeOnEscape, true)
  }, [])

  const zoomBy = (factor: number) => {
    const stage = stageRef.current
    const rect = stage?.getBoundingClientRect()
    const centerX = rect === undefined ? 0 : rect.width / 2
    const centerY = rect === undefined ? 0 : rect.height / 2
    setView((current) => {
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, current.scale * factor))
      const applied = scale / current.scale
      return {
        scale,
        x: centerX - (centerX - current.x) * applied,
        y: centerY - (centerY - current.y) * applied,
      }
    })
  }

  return (
    <dialog
      ref={dialogRef}
      data-slot="mermaid-viewer"
      aria-label="Diagram viewer"
      tabIndex={-1}
      onClose={onClose}
      onKeyDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        pressedOutside.current = onDimmedPage(event)
      }}
      onClick={(event) => {
        if (pressedOutside.current && onDimmedPage(event))
          event.currentTarget.close()
      }}
      className="mx-auto mb-0 mt-(--nessa-viewer-top,1.5rem) h-[calc(100dvh-var(--nessa-viewer-top,1.5rem)-1.5rem)] max-h-none w-[calc(100dvw-3rem)] max-w-none overflow-hidden rounded-2xl border outline-none border-hairline bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/55"
    >
      <div className="flex h-full flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-2">
          <span className="nessa-text-4 font-medium">Diagram</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Pan tool"
              aria-pressed={tool === "pan"}
              data-active={tool === "pan" ? "true" : undefined}
              className={cn(
                viewerButtonClass,
                "data-[active=true]:bg-muted data-[active=true]:text-foreground",
              )}
              onClick={() => setTool((current) => (current === "pan" ? null : "pan"))}
            >
              <Hand aria-hidden="true" />
            </button>
            <span aria-hidden="true" className="h-5 w-px bg-border" />
            <button
              type="button"
              aria-label="Zoom out"
              className={viewerButtonClass}
              onClick={() => zoomBy(1 / 1.25)}
            >
              <ZoomOut aria-hidden="true" />
            </button>
            <span className="w-12 text-center nessa-text-2 tabular-nums text-muted-foreground">
              {Math.round(view.scale * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in"
              className={viewerButtonClass}
              onClick={() => zoomBy(1.25)}
            >
              <ZoomIn aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Reset view"
              className={viewerButtonClass}
              onClick={fit}
            >
              <RotateCcw aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Close viewer"
              className={viewerButtonClass}
              onClick={() => dialogRef.current?.close()}
            >
              <X aria-hidden="true" />
            </button>
          </div>
        </div>
        <div
          ref={stageRef}
          data-tool={tool ?? undefined}
          data-dragging={dragging ? "true" : undefined}
          className="relative flex-1 touch-none overflow-hidden data-[tool=pan]:cursor-grab data-[dragging=true]:cursor-grabbing"
          onPointerDown={(event) => {
            if (tool !== "pan" || event.button !== 0) return
            event.currentTarget.setPointerCapture(event.pointerId)
            dragState.current = {
              pointerId: event.pointerId,
              lastX: event.clientX,
              lastY: event.clientY,
            }
            setDragging(true)
          }}
          onPointerMove={(event) => {
            if (!dragging || event.pointerId !== dragState.current.pointerId) return
            // Pan incrementally from the last pointer position rather than
            // from the pointer-down origin, so a wheel zoom mid-drag (which
            // retargets the translation toward the cursor) composes instead
            // of snapping back to the pre-zoom pan.
            const deltaX = event.clientX - dragState.current.lastX
            const deltaY = event.clientY - dragState.current.lastY
            dragState.current.lastX = event.clientX
            dragState.current.lastY = event.clientY
            setView((current) => ({
              ...current,
              x: current.x + deltaX,
              y: current.y + deltaY,
            }))
          }}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
        >
          <div
            ref={contentRef}
            className={cn(
              "absolute left-0 top-0 origin-top-left [&_svg]:max-w-none! [&_tspan]:[dominant-baseline:inherit]",
              size ? "[&_svg]:size-full" : "w-max [&_svg]:h-auto",
            )}
            style={{
              ...size,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
            }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      </div>
    </dialog>
  )
}

export interface MermaidDiagramProps
  extends Omit<React.ComponentProps<"div">, "children"> {
  /**
   * The Mermaid source: flowcharts, sequence diagrams, state and class
   * diagrams, gantt charts — anything Mermaid parses. Drawing never requests
   * anything: images in labels are dropped, and a chart that names a node
   * image, a CSS `url()`, or a sequence actor's `properties` or `details`
   * stays as its source text.
   */
  chart: string
  /**
   * Which theme renders: `system` follows the OS scheme, `light` and `dark`
   * pin one. Falls back to the nearest CodeBlockProvider's mode, so diagrams
   * follow the same app-wide setting as code blocks.
   */
  mode?: CodeBlockMode
  /**
   * While true, the generating placeholder holds the space even after the
   * source first parses, so a half-streamed diagram never reveals and then
   * reflows as more source arrives; the latest successful render is kept
   * ready behind it and morphs in when this flips false. MessageMarkdown
   * sets it automatically while a ```mermaid fence is still open. Passing
   * it once latches the instance into the streaming contract: from then on
   * a changed chart shows the placeholder until its own render lands (or
   * the raw source, if it never does) instead of keeping the previous
   * render on screen.
   */
  streaming?: boolean
  /** Uses the document editor's compact sequence-diagram geometry and palette. */
  appearance?: "default" | "document"
}

/**
 * A Mermaid diagram rendered to SVG — one component for every Mermaid
 * grammar, sequence diagrams included. While a diagram streams in, invalid
 * intermediate source keeps the last successful render on screen; until the
 * first successful parse a GeneratingSurface placeholder holds the space and
 * then morphs into the drawn diagram, so streaming never flashes raw source
 * text (the copy control still copies it). With the `streaming` prop the
 * placeholder holds until the source is final AND that final source has
 * rendered, and source that never parses settles into the muted raw text
 * instead of generating forever. The expand control
 * opens a viewer over the page with drag-to-pan and wheel zoom for large
 * diagrams, the copy control copies the Mermaid source, and MessageMarkdown
 * composes this automatically for ```mermaid fences.
 */
// Mermaid's stock xychart paints a fixed grey plot with blue bars in every
// theme. Charts in chat follow the ink of the surface they sit on instead:
// the host's resolved text color and background, mixed into shades. Mermaid
// needs concrete colors, so each shade is painted once on a canvas and read
// back; without a canvas the fixed shades below stand in.
const PLOT_SHADES = [1, 0.55, 0.78, 0.64, 0.9, 0.7]

function surfaceBackground(host: HTMLElement | null) {
  for (let node = host; node; node = node.parentElement) {
    const color = getComputedStyle(node).backgroundColor
    if (color && color !== "transparent" && !/rgba\(.*,\s*0\)$/.test(color)) {
      return color
    }
  }
  return null
}

function chartColors(host: HTMLElement | null, dark: boolean) {
  const fallback = dark
    ? { ink: "#ebe8e3", muted: "#8b8d93", line: "#3a3b3f", wash: "#1b1c1f",
        plots: ["#ebe8e3", "#8b8d93", "#c9c5bd", "#a8a7a6", "#dcd9d3", "#b6b4b0"] }
    : { ink: "#1c1b19", muted: "#6f6c66", line: "#d9d6d0", wash: "#f4f2ee",
        plots: ["#1c1b19", "#6f6c66", "#4a4843", "#5d5a55", "#33312e", "#565350"] }
  if (!host || typeof document === "undefined") return fallback
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
  const ink = getComputedStyle(host).color
  const background = surfaceBackground(host)
  if (!context || !ink || !background) return fallback
  context.canvas.width = 1
  context.canvas.height = 1
  const mix = (alpha: number) => {
    context.globalAlpha = 1
    context.fillStyle = background
    context.fillRect(0, 0, 1, 1)
    context.globalAlpha = alpha
    context.fillStyle = ink
    context.fillRect(0, 0, 1, 1)
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data
    return `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`
  }
  return { ink: mix(1), muted: mix(0.6), line: mix(0.18), wash: mix(0.05), plots: PLOT_SHADES.map(mix) }
}

function neutralChart(colors: ReturnType<typeof chartColors>) {
  return {
    backgroundColor: "transparent",
    titleColor: colors.ink,
    xAxisLabelColor: colors.muted,
    xAxisTitleColor: colors.muted,
    xAxisLineColor: colors.line,
    xAxisTickColor: colors.line,
    yAxisLabelColor: colors.muted,
    yAxisTitleColor: colors.muted,
    yAxisLineColor: colors.line,
    yAxisTickColor: colors.line,
    plotColorPalette: colors.plots.join(", "),
  }
}

/** Labels in the page's own face and size, not Mermaid's stock 16px Trebuchet. */
function pageLabels(host: HTMLElement | null) {
  const fontFamily = host ? getComputedStyle(host).fontFamily : "system-ui, sans-serif"
  return {
    config: {
      fontFamily,
      sequence: {
        actorFontFamily: fontFamily, messageFontFamily: fontFamily, noteFontFamily: fontFamily,
        actorFontSize: LABEL_FONT_SIZE, messageFontSize: LABEL_FONT_SIZE, noteFontSize: LABEL_FONT_SIZE,
      },
    },
    theme: { fontFamily, fontSize: `${LABEL_FONT_SIZE}px` },
  }
}

/**
 * Waits for the page's font, for a second at most. Mermaid measures each
 * label once and clips it to that width, so a font that arrives after the
 * drawing would cut the ends off. The source is passed along because a font
 * split by script loads only the files its text needs.
 */
async function labelFontReady(host: HTMLElement | null, text: string) {
  if (!host || !document.fonts) return
  await Promise.race([
    document.fonts
      .load(`${LABEL_FONT_SIZE}px ${getComputedStyle(host).fontFamily}`, text)
      .catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, LABEL_FONT_WAIT)),
  ])
}

/** Groups and notes as a faint wash of the page's ink; the stock themes fill them yellow or mid-grey. */
function quietSurfaces(colors: ReturnType<typeof chartColors>) {
  return {
    clusterBkg: colors.wash,
    clusterBorder: colors.line,
    noteBkgColor: colors.wash,
    noteBorderColor: colors.line,
    noteTextColor: colors.ink,
  }
}

/**
 * The drawing in the page: at its own size in the middle where it fits,
 * shrunk to `MIN_INLINE_SCALE` where it does not, and scrolled sideways past
 * that. A tab stop only while it scrolls, so the keyboard reaches all of it.
 */
function InlineDrawing({ svg }: { svg: string }) {
  const ref = React.useRef<HTMLDivElement>(null)
  const [overflows, setOverflows] = React.useState(false)
  React.useEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () =>
      setOverflows(element.scrollWidth > element.clientWidth + 1)
    measure()
    return observeSize(element, measure)
  }, [svg])
  return (
    <div
      ref={ref}
      role={overflows ? "region" : undefined}
      aria-label={overflows ? "Diagram" : undefined}
      tabIndex={overflows ? 0 : undefined}
      className="overflow-x-auto [&_svg]:h-auto [&_svg]:max-w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:mx-auto [&_svg]:block [&_svg]:min-w-(--diagram-min-width) [&_tspan]:[dominant-baseline:inherit]"
      style={
        {
          "--diagram-min-width": `${Math.round((naturalSize(svg)?.width ?? 0) * MIN_INLINE_SCALE)}px`,
        } as React.CSSProperties
      }
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}

function MermaidDiagram({
  chart,
  mode,
  streaming = false,
  appearance = "default",
  className,
  ...props
}: MermaidDiagramProps) {
  const config = useCodeBlockConfig()
  const requestedMode = mode ?? config.mode ?? "system"
  // A Nessa provider above this diagram has already resolved what "system"
  // means, and its answer is the one the surrounding surfaces are drawn in.
  // Asking the OS separately is how a dark panel ends up holding a light
  // diagram. Without a provider this falls through to the media query below,
  // so adopting one is not all-or-nothing.
  const nessa = useOptionalNessaColorMode()
  const resolvedMode =
    requestedMode === "system" && nessa ? nessa.resolvedMode : requestedMode
  // The svg is stored with the chart it was rendered from, so "is the
  // on-screen render current?" is answerable — after streaming ends, the
  // reveal must wait for the final chart's render, not a stale prefix that
  // happened to parse during a lull.
  const [rendered, setRendered] = React.useState<{
    chart: string
    svg: string
  } | null>(null)
  // The most recent chart whose render failed: with streaming source that
  // is routine mid-stream noise, but once the source is final it is the
  // terminal state — without it an unparseable chart would shimmer
  // "Drawing diagram" forever.
  const [failedChart, setFailedChart] = React.useState<string | null>(null)
  const [expanded, setExpanded] = React.useState(false)
  // Whether the reveal morph has finished; the expand control stays out of
  // the tab order until the diagram is actually visible.
  const [settled, setSettled] = React.useState(false)
  // Once a host drives the streaming prop, the instance latches into the
  // stricter contract for good: reveals are gated on the render being
  // current, and a final source that fails falls back to raw text even
  // over a stale prefix render. Hosts that never pass it keep the original
  // keep-last-render-on-screen behavior for changing charts. Latched in an
  // effect so a discarded render can't flip it.
  const everStreamed = React.useRef(false)
  const hostRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (streaming) everStreamed.current = true
  }, [streaming])
  // Track the OS scheme live so `system` diagrams re-render when it flips,
  // matching how code blocks follow the scheme through Pierre.
  const [systemDark, setSystemDark] = React.useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches,
  )
  React.useEffect(() => {
    if (resolvedMode !== "system" || typeof window === "undefined") return
    const media = window.matchMedia("(prefers-color-scheme: dark)")
    setSystemDark(media.matches)
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    media.addEventListener("change", onChange)
    return () => media.removeEventListener("change", onChange)
  }, [resolvedMode])
  const isDark =
    resolvedMode === "dark" || (resolvedMode === "system" && systemDark)

  React.useEffect(() => {
    let cancelled = false
    // Debounce until the source goes quiet: while a diagram streams in, the
    // chart changes on every animation frame and many prefixes parse
    // successfully, so rendering eagerly re-lays out the whole SVG dozens of
    // times — visible jitter, especially for sequence diagrams. Waiting for
    // a short pause renders once per lull instead, and a static chart (the
    // usual case outside streaming) only defers its first paint by the delay.
    const timer = window.setTimeout(() => {
      if (chartFetchesOnDraw(chart)) {
        setRendered(null)
        setFailedChart(chart)
        return
      }
      // Outside the queue, so diagrams wait for the font together.
      void labelFontReady(hostRef.current, chart)
        .then(() => mermaidRenderQueue.run(() => {
          const labels = pageLabels(hostRef.current)
          const colors = chartColors(hostRef.current, isDark)
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            secure: LOCKED_SETTINGS,
            dompurifyConfig: LABEL_SANITIZER,
            suppressErrorRendering: true,
            theme: appearance === "document" ? "base" : isDark ? "dark" : "default",
            ...(appearance === "document" ? {
              htmlLabels: false,
              sequence: {
                mirrorActors: true, width: 107, height: 42, actorMargin: 38, boxMargin: 3,
                diagramMarginX: 2, diagramMarginY: 3,
                actorFontSize: 13, messageFontSize: 13,
              },
            } : labels.config),
            // Mermaid's stock dark edge-label background leaves label text at
            // 4.43:1 — just under WCAG AA. A darker backdrop clears it.
            themeVariables: appearance === "document" && isDark ? {
              darkMode: true, background: "#0d0d0d", fontFamily: "system-ui, sans-serif", fontSize: "13px",
              actorBkg: "#171c33", actorBorder: "#73a8fc", actorTextColor: "#ededf2", actorLineColor: "#73737c",
              signalColor: "#a3a3ab", signalTextColor: "#e1e1e5", labelBoxBkgColor: "#171c33",
              labelBoxBorderColor: "#73a8fc", labelTextColor: "#ededf2", sequenceNumberColor: "#0d0d0d",
            } : appearance === "document"
              ? undefined
              : isDark
                ? { ...labels.theme, ...quietSurfaces(colors), edgeLabelBackground: "#1f1f1f", xyChart: neutralChart(colors) }
                : { ...labels.theme, ...quietSurfaces(colors), xyChart: neutralChart(colors) },
          })
          return mermaid.render(`nessa-mermaid-${++renderSequence}`, chart)
        }, RENDER_TIMEOUT, () => !cancelled))
        .then((outcome) => {
          // `cancelled` did two different jobs above and here. At dequeue
          // time it withdrew the job entirely, so a diagram whose chart
          // changed while it waited never takes a turn — and never holds one
          // open long enough to quarantine the diagram behind it. From the
          // moment the render started it means only this: stop writing to a
          // component that has moved on. The queue's deadline and quarantine
          // stay out of the effect's reach either way, because a cleanup that
          // could cancel them would strand every later diagram.
          if (cancelled) return
          if (outcome.status === "rendered") {
            setRendered({ chart, svg: outcome.value.svg })
            setFailedChart(null)
            return
          }
          // Everything else settles into the readable source. Mid-stream
          // source is often momentarily invalid, so the previous successful
          // render stays on screen; recording the failure is what lets a
          // chart that never parses stop generating forever.
          setFailedChart(chart)
        })
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [chart, isDark, appearance])

  // Terminal failure: the source is final and its render failed, so the
  // surface settles instead of generating forever.
  const failedCurrent = !streaming && failedChart === chart
  // What a failed final source settles into. A render of *this* chart
  // always wins: re-renders fire on every theme flip, and one of those
  // failing must never discard a diagram that is already correct on
  // screen. Otherwise a streaming host prefers the muted raw source over a
  // stale prefix render — a truncated diagram would read as finished —
  // while a keep-last host only falls back when nothing ever rendered.
  const showSourceFallback =
    failedCurrent &&
    rendered?.chart !== chart &&
    (rendered === null || everStreamed.current)
  const generating =
    streaming ||
    (rendered === null
      ? !failedCurrent
      : everStreamed.current && rendered.chart !== chart && !failedCurrent)

  React.useEffect(() => {
    if (generating) setSettled(false)
  }, [generating])

  // Whether the diagram is on screen and readable, which is exactly when
  // expanding it makes sense. Derived during render rather than in an
  // effect so the control disappears in the same commit that starts a new
  // generation, instead of lingering for one painted frame.
  const expandable =
    rendered !== null && !showSourceFallback && !generating && settled
  const drawnWidth =
    rendered !== null && !showSourceFallback && !generating
      ? naturalSize(rendered.svg)?.width
      : undefined
  const frameWidth =
    drawnWidth === undefined || drawnWidth >= CONTROLS_WIDTH
      ? drawnWidth
      : drawnWidth + 2 * CONTROLS_WIDTH

  return (
    <div
      ref={hostRef}
      data-slot="mermaid-diagram"
      className={cn(
        "group/copy relative min-w-0 max-w-full",
        className,
      )}
      {...props}
    >
      {/* As wide as the drawing, so the controls sit inside its corner. A
          drawing too small to hold them keeps them clear at its side. */}
      <div
        className={cn(
          "relative mx-auto",
          frameWidth !== undefined && "max-w-(--diagram-width)",
        )}
        style={{ "--diagram-width": `${frameWidth}px` } as React.CSSProperties}
      >
        <GeneratingSurface
          generating={generating}
          label="Drawing diagram"
          onSettled={() => setSettled(true)}
        >
          {showSourceFallback ? (
            <pre className="overflow-x-auto whitespace-pre-wrap py-1 font-mono text-[0.8125em] text-muted-foreground">
              {chart}
            </pre>
          ) : rendered !== null ? (
            <InlineDrawing svg={rendered.svg} />
          ) : null}
        </GeneratingSurface>
        {(expandable || expanded) && (
          <button
            type="button"
            aria-label="Expand diagram"
            onClick={() => setExpanded(true)}
            className="absolute right-11 top-2 flex size-7 items-center justify-center rounded-md border border-border bg-background/80 text-muted-foreground opacity-0 backdrop-blur transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring group-hover/copy:opacity-100 group-focus-within/copy:opacity-100 [&_svg]:size-3.5"
          >
            <Maximize2 aria-hidden="true" />
          </button>
        )}
        <CopyButton text={chart} label="Copy diagram source" />
      </div>
      {/*
        The viewer and its trigger are mounted together for as long as the
        viewer is open — the trigger's gate above keeps it alive while
        `expanded`. A modal dialog restores focus to whatever was focused
        when it opened, so letting the viewer outlive its trigger (a chunk
        arriving mid-read puts the diagram back to generating) would drop
        the keyboard user to the top of the document on close.
      */}
      {expanded && rendered !== null && (
        <MermaidViewer svg={rendered.svg} onClose={() => setExpanded(false)} />
      )}
    </div>
  )
}

export { MermaidDiagram }
