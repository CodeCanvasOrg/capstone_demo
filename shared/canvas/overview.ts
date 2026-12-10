import { wordCount } from './fit.ts'
import type { CanvasDocument } from './model.ts'
import { citationNumbers } from './portfolio/citations.ts'
import { pageLabel } from './page_labels.ts'

// Pure and browser-safe: the case study page's overview and a unit test both load it.

export type OverviewPage = {
  index: number
  /** `pageLabel`: `Cover`, `Entry 2`, `Entry 2 · continued (2)`, `Sources`; `Page n` when the designs are unknown. */
  label: string
  design: string | null
  words: number
  images: number
}

export type CanvasSummary = {
  pages: OverviewPage[]
  /** Words on the pages, not counting the sources pages when the designs are known. */
  words: number
  images: number
  /** Portfolio entries (briefs and entries with no brief), or null when the designs are unknown. */
  entries: number | null
  /** Distinct chunks the pages cite. */
  citedChunkIds: string[]
}

/**
 * An `entry` page continues a brief when the nearest page before it that is not an `entry` is a
 * `brief`. An entry can run to several continuation pages, so the walk goes past them.
 */
function continuesBrief(designs: readonly string[], index: number) {
  let before = index - 1
  while (before >= 0 && designs[before] === 'entry') before -= 1
  return designs[before] === 'brief'
}

/** What a saved canvas holds. `designs` are the page designs of the run that wrote it, when known. */
export function summarizeCanvas(
  canvas: Pick<CanvasDocument, 'sheets'>,
  designs: readonly string[] | null
): CanvasSummary {
  const known = designs && designs.length === canvas.sheets.length ? designs : null
  const slots = known?.map((design) => ({ design }))
  const pages = canvas.sheets.map((sheet, index): OverviewPage => {
    let words = 0
    let images = 0
    for (const frame of sheet.frames) {
      if (frame.kind === 'text') words += wordCount(frame.doc)
      else if (frame.kind === 'image' && frame.imageId) images += 1
    }
    return {
      index,
      label: slots ? pageLabel(slots, index) : `Page ${index + 1}`,
      design: known?.[index] ?? null,
      words,
      images,
    }
  })
  return {
    pages,
    words: pages.reduce((sum, page) => sum + (page.design === 'sources' ? 0 : page.words), 0),
    images: pages.reduce((sum, page) => sum + page.images, 0),
    entries: known
      ? known.filter((d, i) => d === 'brief' || (d === 'entry' && !continuesBrief(known, i))).length
      : null,
    citedChunkIds: [...citationNumbers(canvas).keys()],
  }
}

export type CanvasOverview = {
  /** `generating`: a run is writing the pages; `not_laid_out`: no canvas saved yet. */
  state: 'ready' | 'empty' | 'generating' | 'failed' | 'not_laid_out'
  /** The running stage (`writing`, `images`...), while generating. */
  stage: string | null
  /** The latest run failed but an earlier canvas is still saved. */
  lastRunFailed: boolean
  pages: OverviewPage[]
  entries: number | null
  words: number
  images: number
  /** Distinct source files cited, and source files selected for the case study. */
  sources: { cited: number; selected: number }
  /** Average page fill as generated, 0 to 1; null once edited or when it was never measured. */
  fill: number | null
  /** When the current canvas version was saved. */
  savedAt: string | null
  /** When the last successful generation finished. */
  generatedAt: string | null
}
