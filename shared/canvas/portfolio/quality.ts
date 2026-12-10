import { densityReport, type DensityReport, type ImageSize, type PageMetrics } from '../density.ts'
import { fitOf } from '../fit.ts'
import { walkNodes, type CanvasDocument, type Sheet, type TextFrame } from '../model.ts'
import { lineCount } from './measure.ts'
import type { BriefPage, EntryPage } from './content.ts'
import { blocksChunks } from './blocks.ts'
import {
  BRIEF,
  BRIEF_TYPE,
  CONT,
  CONTENT_W,
  ENTRY,
  FOOTER,
  PAGE_HEAD,
  PT,
  TEMPLATE_ID,
  pt,
  rowLines,
} from './tokens.ts'

/**
 * Quality of a portfolio canvas, read from its sheets alone (no stored page content), so the
 * report works on a canvas the author has edited. An entry's fill is the lines its rows use over
 * the lines the template budgets for them. Browser-safe.
 */
export const isPortfolio = (canvas: Pick<CanvasDocument, 'template'>) =>
  canvas.template?.id === TEMPLATE_ID

/** `entry` is the classic row page: the continuation after a brief, or a whole entry of an older canvas. */
export type PortfolioKind = 'cover' | 'brief' | 'entry' | 'sources'

/** What a sheet is, from the slots its frames carry (frame ids end in the slot's name). */
export function portfolioKind(sheet: Sheet): PortfolioKind | null {
  const has = (part: string) => sheet.frames.some((f) => f.id.includes(part))
  if (has('-cover-title')) return 'cover'
  if (has('-brief-headline')) return 'brief'
  if (has('-entry-title')) return 'entry'
  if (has('-sources-title')) return 'sources'
  return null
}

const textOf = (frame: TextFrame) => {
  const out: string[] = []
  walkNodes(frame.doc, (n) => {
    if (n.type === 'text') out.push(String((n as { text?: unknown }).text ?? ''))
  })
  return out.join('')
}

/**
 * How full an entry sheet is. A block page (the continuation) is measured by geometry: how far the
 * lowest block reaches from the top of the block area toward its foot. A classic row page (an older
 * canvas) by the lines its row bodies use over the lines budgeted for them. `blocks` counts the
 * blocks of the first kind or the rows of the second.
 */
export function entrySheetFill(sheet: Sheet): { fill: number; rows: number; blocks: boolean } {
  const bodies = sheet.frames.filter(
    (f): f is TextFrame => f.kind === 'text' && /-entry-rows-\d+-body$/.test(f.id)
  )
  if (!bodies.length) {
    // The blocks start under the header: a second title line or a lead pushes them below CONT.top.
    // The header's own frames, by exact id: a block's rule (`<sheet>-blkN-rule`) is not the header.
    const headIds = new Set([`${sheet.id}-rule`, `${sheet.id}-entry-lead`])
    const head = sheet.frames.filter((f) => headIds.has(f.id))
    const blocksTop = Math.max(
      CONT.top,
      ...head.map((f) => (f.geo.y + f.geo.h) / PT + PAGE_HEAD.after)
    )
    const top = pt(blocksTop - 1)
    const foot = pt(FOOTER.y - 1)
    const area = sheet.frames.filter((f) => f.geo.y >= top && f.geo.y < foot && !headIds.has(f.id))
    if (!area.length) return { fill: 0, rows: 0, blocks: true }
    const bottom = Math.max(...area.map((f) => f.geo.y + f.geo.h))
    const numbers = new Set(
      area.flatMap((f) => {
        const m = /-(?:entry-blocks|blk)-?(\d+)/.exec(f.id)
        return m ? [m[1]] : []
      })
    )
    return {
      fill: Number(
        Math.min(Math.max((bottom - pt(blocksTop)) / pt(CONT.bottom - blocksTop), 0), 1).toFixed(3)
      ),
      rows: numbers.size,
      blocks: true,
    }
  }
  const budgets = rowLines(bodies.length)
  // Geometry is in canvas units, so the narrow column is pt(ENTRY.rowsW) wide, not ENTRY.rowsW.
  const wide = bodies.some((f) => f.geo.w > pt(ENTRY.rowsW) + 2)
  const width = wide ? CONTENT_W : ENTRY.rowsW
  const used = bodies.reduce(
    (n, f, i) => n + Math.min(lineCount(textOf(f), width, 'rowBody'), budgets[i]),
    0
  )
  return {
    fill: Number((used / budgets.reduce((a, b) => a + b, 0)).toFixed(3)),
    rows: bodies.length,
    blocks: false,
  }
}

/** Lines the brief's challenge and solution use over the lines budgeted for them (5 each). */
export function briefSheetFill(sheet: Sheet): { fill: number } {
  const width = (CONTENT_W - BRIEF.cols.gap) / 2
  const bodies = sheet.frames.filter(
    (f): f is TextFrame => f.kind === 'text' && /-brief-(challenge|solution)$/.test(f.id)
  )
  if (!bodies.length) return { fill: 0 }
  const used = bodies.reduce(
    (n, f) => n + Math.min(lineCount(textOf(f), width, BRIEF_TYPE.body), BRIEF.cols.bodyLines),
    0
  )
  return { fill: Number((used / (bodies.length * BRIEF.cols.bodyLines)).toFixed(3)) }
}

export type PortfolioPage = PageMetrics & {
  portfolio: PortfolioKind | null
  /** Blocks of a continuation page, or rows of a classic entry page. */
  rows: number
  /** The entry page is block-composed (a continuation), so it is held to the block rules. */
  blocks?: boolean
}

/** The density report with every entry sheet marked as a content page and given its fill. */
export function portfolioReport(
  canvas: CanvasDocument,
  options: { images?: ReadonlyMap<string, ImageSize> } = {}
): Omit<DensityReport, 'pages'> & { pages: PortfolioPage[] } {
  const report = densityReport(canvas, options)
  const pages = report.pages.map((m, i): PortfolioPage => {
    const kind = portfolioKind(canvas.sheets[i])
    if (kind === 'brief') {
      const { fill } = briefSheetFill(canvas.sheets[i])
      return { ...m, kind: 'content', fill, fit: fitOf(fill), portfolio: kind, rows: 0 }
    }
    if (kind !== 'entry') return { ...m, portfolio: kind, rows: 0 }
    const { fill, rows, blocks } = entrySheetFill(canvas.sheets[i])
    return { ...m, kind: 'content', fill, fit: fitOf(fill), portfolio: kind, rows, blocks }
  })
  const entries = pages.filter((p) => p.portfolio === 'entry' || p.portfolio === 'brief')
  return {
    ...report,
    pages,
    avgFill: entries.length
      ? Number((entries.reduce((n, p) => n + (p.fill ?? 0), 0) / entries.length).toFixed(3))
      : 0,
  }
}

export type PortfolioThresholds = {
  minFill: number
  minCitations: number
  minRows: number
  /** Floor of a block-composed continuation page's fill (default: the larger of minFill and CONT.fillTarget). */
  minBlockFill?: number
}
export const PORTFOLIO_THRESHOLDS: PortfolioThresholds = {
  minFill: 0.75,
  minCitations: 2,
  minRows: ENTRY.minRows,
  minBlockFill: CONT.fillTarget,
}

export type PortfolioProblem = { page: number; id: string; code: string; message: string }

/** What an entry page falls short of; a brief is held to its fill and citations; the continuation page is checked by `validateEntry`; the cover and the sources pages have nothing to measure. */
export function portfolioProblems(
  page: PortfolioPage,
  thresholds: PortfolioThresholds = PORTFOLIO_THRESHOLDS
): PortfolioProblem[] {
  if (page.portfolio !== 'entry' && page.portfolio !== 'brief') return []
  const found: PortfolioProblem[] = []
  const add = (code: string, message: string) =>
    found.push({ page: page.index + 1, id: page.id, code, message })
  // A brief has fixed bands rather than rows: its fill is that of its challenge and solution, held
  // to half the entry floor because two short paragraphs are the design.
  if (page.portfolio === 'brief') {
    const floor = thresholds.minFill / 2
    if (page.fill !== null && page.fill < floor)
      add(
        'fill',
        `${Math.round(page.fill * 100)}% of its challenge and solution space used, under ${Math.round(floor * 100)}%`
      )
    if (page.citations < thresholds.minCitations)
      add('citations', `${page.citations} citations, under ${thresholds.minCitations}`)
    return found
  }
  if (page.blocks) {
    const floor = thresholds.minBlockFill ?? Math.max(thresholds.minFill, CONT.fillTarget)
    if (page.rows < CONT.minBlocks) add('rows', `${page.rows} blocks, under ${CONT.minBlocks}`)
    if (page.fill !== null && page.fill < floor)
      add(
        'fill',
        `${Math.round(page.fill * 100)}% of the page filled by its blocks, under ${Math.round(floor * 100)}%`
      )
    if (page.citations < thresholds.minCitations)
      add('citations', `${page.citations} citations, under ${thresholds.minCitations}`)
    return found
  }
  if (page.rows < thresholds.minRows) add('rows', `${page.rows} rows, under ${thresholds.minRows}`)
  if (page.fill !== null && page.fill < thresholds.minFill)
    add(
      'fill',
      `${Math.round(page.fill * 100)}% of its row space used, under ${Math.round(thresholds.minFill * 100)}%`
    )
  if (page.citations < thresholds.minCitations)
    add('citations', `${page.citations} citations, under ${thresholds.minCitations}`)
  return found
}

// ------------------------------------------------------------ brief copy

/**
 * Talk about the evidence itself, which is never client copy: "the source", "the case study does
 * not", a chunk, a bracket (an id or a footnote number), "not stated", "no information".
 */
export const SOURCE_TALK =
  /\b(?:the\s+sources?|(?:source|document)s?\s+(?:state|say|show|mention|provide|contain)s?|case\s+study\s+(?:does|do|doesn't|did)|chunks?|not\s+stated|no\s+information)\b|\[/i

export type CopyProblem = {
  code:
    | 'source_talk'
    | 'result_no_figure'
    | 'result_unsupported'
    | 'result_uncited'
    | 'uncited'
    | 'unsupported_number'
    | 'duplicate_step'
    | 'duplicate_capability'
  field: string
  detail?: string
}

const figures = (value: string) =>
  (value.match(/\d[\d.,]*/g) ?? []).map((n) => n.replace(/[.,]+$/, '').replaceAll(',', ''))

/** Figures in `text` that none of the chunks it cites contain. Nothing is checked without citations. */
const unsupportedFigures = (
  text: string,
  chunks: readonly string[],
  evidence: ReadonlyMap<string, string>
) => {
  if (!chunks.length) return []
  const have = new Set(figures(chunks.map((id) => evidence.get(id) ?? '').join('\n')))
  return [...new Set(figures(text).filter((n) => !have.has(n)))]
}

/** Every client-facing string of a brief, with the field it prints in. */
export function briefCopy(page: BriefPage): [field: string, value: string][] {
  const out: [string, string | undefined][] = [
    ['headline', page.headline],
    ['subhead', page.subhead],
    ['challenge', page.challenge.text],
    ['solution', page.solution.text],
    ['roadmap', page.roadmap],
    ['cta.text', page.cta?.text],
    ['cta.button', page.cta?.button],
    ...page.results.flatMap((r, i): [string, string][] => [
      [`results[${i}].value`, r.value],
      [`results[${i}].label`, r.label],
    ]),
    ...page.steps.flatMap((s, i): [string, string][] => [
      [`steps[${i}].title`, s.title],
      [`steps[${i}].body`, s.body],
    ]),
    ...page.capabilities.flatMap((c, i): [string, string][] => [
      [`capabilities[${i}].title`, c.title],
      [`capabilities[${i}].body`, c.body],
    ]),
    ...page.footnotes.map((f, i): [string, string] => [`footnotes[${i}]`, f.text]),
  ]
  return out.filter((e): e is [string, string] => Boolean(e[1]))
}

const norm = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/**
 * What the model must fix on a retry. Source talk is always checked. Citation checks apply when
 * there are sources: a result needs a figure that one of its cited chunks contains, and
 * the challenge and the solution cite at least one chunk. Step titles must differ.
 */
export function validateBrief(
  page: BriefPage,
  evidence: ReadonlyMap<string, string>
): CopyProblem[] {
  const found: CopyProblem[] = []
  for (const [field, value] of briefCopy(page))
    if (SOURCE_TALK.test(value))
      found.push({ code: 'source_talk', field, detail: value.slice(0, 60) })
  const seen = new Set<string>()
  page.steps.forEach((step, i) => {
    const key = norm(step.title)
    if (seen.has(key))
      found.push({ code: 'duplicate_step', field: `steps[${i}].title`, detail: step.title })
    seen.add(key)
  })
  const caps = new Set<string>()
  page.capabilities.forEach((cap, i) => {
    const key = norm(cap.title)
    if (caps.has(key))
      found.push({
        code: 'duplicate_capability',
        field: `capabilities[${i}].title`,
        detail: cap.title,
      })
    caps.add(key)
  })
  if (!evidence.size) return found
  page.results.forEach((result, i) => {
    const field = `results[${i}]`
    const wanted = figures(result.value)
    if (!wanted.length)
      return void found.push({ code: 'result_no_figure', field, detail: result.value })
    if (!result.chunks.length) return void found.push({ code: 'result_uncited', field })
    const have = new Set(figures(result.chunks.map((id) => evidence.get(id) ?? '').join('\n')))
    const missing = wanted.filter((n) => !have.has(n))
    if (missing.length)
      found.push({ code: 'result_unsupported', field, detail: missing.join(', ') })
  })
  const figuresOf = (field: string, text: string, chunks: readonly string[]) => {
    const missing = unsupportedFigures(text, chunks, evidence)
    if (missing.length)
      found.push({ code: 'unsupported_number', field, detail: missing.join(', ') })
  }
  figuresOf('challenge', page.challenge.text, page.challenge.chunks)
  figuresOf('solution', page.solution.text, page.solution.chunks)
  page.steps.forEach((s, i) => figuresOf(`steps[${i}].body`, s.body, s.chunks))
  page.capabilities.forEach((c, i) => figuresOf(`capabilities[${i}].body`, c.body, c.chunks))
  if (!page.challenge.chunks.length) found.push({ code: 'uncited', field: 'challenge' })
  if (!page.solution.chunks.length) found.push({ code: 'uncited', field: 'solution' })
  return found
}

/** Chunk ids a brief cites, in reading order without repeats. */
export function briefCitedChunks(page: BriefPage): string[] {
  const ids = [
    ...page.results.flatMap((r) => r.chunks),
    ...page.challenge.chunks,
    ...page.solution.chunks,
    ...page.steps.flatMap((s) => s.chunks),
    ...page.capabilities.flatMap((c) => c.chunks),
  ]
  return [...new Set(ids)]
}

/** Every chunk an entry (brief and continuation page) cites. */
export const entryCitedChunks = (page: EntryPage): string[] => [
  ...new Set([
    ...briefCitedChunks(page),
    ...(page.continuations ?? []).flatMap((c) => blocksChunks(c.blocks)),
  ]),
]

/** Drops chunk ids the application never supplied: the model chooses among ids, never creates one. */
export function sanitizeBrief(page: BriefPage, allowed: ReadonlySet<string>) {
  let dropped = false
  const keep = (chunks: string[]) =>
    chunks.filter((id) => allowed.has(id) || ((dropped = true), false))
  const next: BriefPage = {
    ...page,
    results: page.results.map((r) => ({ ...r, chunks: keep(r.chunks) })),
    challenge: { ...page.challenge, chunks: keep(page.challenge.chunks) },
    solution: { ...page.solution, chunks: keep(page.solution.chunks) },
    steps: page.steps.map((s) => ({ ...s, chunks: keep(s.chunks) })),
    capabilities: page.capabilities.map((c) => ({ ...c, chunks: keep(c.chunks) })),
  }
  return { page: next, dropped }
}
