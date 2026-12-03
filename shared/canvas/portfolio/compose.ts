import {
  CANVAS_SCHEMA_VERSION,
  type CanvasDocument,
  type Frame,
  type FrameStyle,
  type Geo,
  type Sheet,
  type TipTapBlock,
  walkNodes,
} from '../model.ts'
import { citationNumbers } from './citations.ts'
import { composeBrief, type SheetContext } from './compose_brief.ts'
import {
  printedRows,
  rowText,
  type BriefPage,
  type ContinuationPage,
  type CoverMeta,
  type EntryPage,
  type EntryRow,
} from './content.ts'
import { balanceLines, lineCount, wrap } from './measure.ts'
import {
  COLORS,
  COVER,
  APPENDIX as APPENDIX_HEAD,
  APPENDIX_TYPE,
  ENTRY,
  HEADER,
  figureCells,
  rowLines,
  FOOTER,
  HAIRLINE,
  MARGIN,
  CONTENT_W,
  PAGE,
  SOURCES,
  TEMPLATE_ID,
  TEMPLATE_VERSION,
  appendixStyle,
  pt,
  style,
  TYPE,
  tone,
  type TypeRole,
} from './tokens.ts'

/**
 * Lays the navy and gold portfolio out as canvas sheets: a cover, then for each entry its brief
 * page and at most one continuation page, then one sources appendix for the whole document. Every frame sits where `tokens.json` puts its slot, in
 * the canvas unit, with exact type metrics, so the editor and the export draw the design.
 * Deterministic and browser-safe: nothing here reads the clock, a font file or the network.
 */

export type SourceInfo = {
  fileName: string
  pageNumber?: number | null
  chunkIndex: number
  /** How the chunk is named in a locator ("R01"); the 1-based index when absent. */
  chunkLabel?: string
  /** What the chunks are called in a locator: "chunks", "frames", "sessions". */
  unit?: string
}

/** `generated` marks an AI illustration: the figure prints its label and it is never evidence. */
export type PortfolioImage = { imageId: string; alt: string; generated?: boolean }

export type EntryInput = {
  page: EntryPage
  images?: PortfolioImage[]
  /** Pictures for the continuation page when the pipeline picks them; by default the real ones after the brief's. */
  continuationImages?: PortfolioImage[]
  /** Draws the design's sample thumbnails in the figure frame: for the template's own sample only. */
  sampleFigure?: boolean
}

export type CoverInput = {
  eyebrow?: string
  title: string
  subtitle: string
  meta: CoverMeta[]
}

export type PortfolioInput = {
  cover: CoverInput
  entries: EntryInput[]
  /** Every chunk an entry may cite, by id. */
  sources: ReadonlyMap<string, SourceInfo>
  /** The running title of the footer. */
  footer: string
}

export type Node = TipTapBlock
export const textNode = (value: string, bold = false): Node => ({
  type: 'text',
  text: value,
  ...(bold ? { marks: [{ type: 'bold' }] } : {}),
})

/** A paragraph from inline nodes; a newline in a run becomes a hard break. */
export const paragraph = (...inline: (Node | string | false | undefined)[]): Node => ({
  type: 'paragraph',
  content: inline
    .filter((n): n is Node | string => !!n)
    .flatMap((n): Node[] =>
      typeof n === 'string'
        ? n
            .split('\n')
            .flatMap((line, i) => (i ? [{ type: 'hardBreak' }, textNode(line)] : [textNode(line)]))
        : [n]
    ),
})
export const cite = (chunkId: string): Node => ({
  type: 'sourceCitation',
  attrs: { sourceChunkId: chunkId },
})

/** A frame id from the slot it carries: `entry.rows.3.body` on sheet `s2` is `s2-entry-rows-3-body`. */
export const frameIdFor = (sheetId: string, slot: string) =>
  `${sheetId}-${slot.replaceAll('.', '-').replaceAll('_', '')}`

/** Points to a canvas rectangle. */
export const box = (x: number, y: number, w: number, h: number): Geo => ({
  x: pt(x),
  y: pt(y),
  w: Math.max(pt(w), 2),
  h: Math.max(pt(h), 2),
})

export class SheetBuilder {
  frames: Frame[] = []
  private n = 0
  constructor(readonly id: string) {}

  private next(role: string) {
    const i = this.n++
    return { id: frameIdFor(this.id, role), z: i, order: i }
  }

  /** A text frame whose first line sits at `y`; its height keeps one point of slack. */
  text(slot: string, x: number, y: number, w: number, h: number, nodes: Node[], st: FrameStyle) {
    if (!nodes.length) return
    this.frames.push({
      ...this.next(slot),
      kind: 'text',
      geo: box(x, y, w, h + 1),
      style: st,
      doc: nodes,
    })
  }

  rect(role: string, x: number, y: number, w: number, h: number, st: FrameStyle) {
    this.frames.push({
      ...this.next(role),
      kind: 'shape',
      shape: 'rect',
      geo: box(x, y, w, h),
      style: st,
    })
  }

  hairline(role: string, x: number, y: number, w: number, color: FrameStyle['fill'] = COLORS.line) {
    this.rect(role, x, y, w, HAIRLINE, { fill: color })
  }

  image(role: string, x: number, y: number, w: number, h: number, image: PortfolioImage) {
    this.frames.push({
      ...this.next(role),
      kind: 'image',
      geo: box(x, y, w, h),
      style: { fill: 'white', border: { width: 2, color: COLORS.line, style: 'solid' } },
      imageId: image.imageId,
      alt: image.alt.slice(0, 300),
      fit: 'contain',
    })
  }

  art(role: string, art: 'hexagons' | 'thumbnails', geo: Geo = box(0, 0, PAGE.w, PAGE.h)) {
    this.frames.push({ ...this.next(role), kind: 'art', geo, style: {}, art })
  }
}

export const linesHeight = (role: TypeRole, lines: number) => lines * styleLine(role)
export const styleLine = (role: TypeRole) => (style(role).lineHeight! * style(role).size!) / 100

/** The three composed lines of a cover title. */
export function titleLines(title: string): string[] {
  if (title.includes('\n')) return title.split('\n')
  return (
    balanceLines(title, COVER.title.w, 'coverTitle', COVER.title.lines) ??
    wrap(title, COVER.title.w, 'coverTitle')
  )
}

// ---------------------------------------------------------------------- cover

export function composeCover(input: CoverInput, sheetId = 's0'): Sheet {
  const b = new SheetBuilder(sheetId)
  b.rect('navy', 0, 0, PAGE.w, COVER.navyHeight, { fill: tone('navy') })
  b.art('hexagons', 'hexagons')
  if (input.eyebrow)
    b.text(
      'cover.eyebrow',
      COVER.left,
      COVER.eyebrow.y,
      COVER.eyebrow.w,
      TYPE_LINE.eyebrow,
      [paragraph(input.eyebrow)],
      style('eyebrow')
    )
  b.text(
    'cover.title',
    COVER.left,
    COVER.title.y,
    COVER.title.w,
    linesHeight('coverTitle', COVER.title.lines),
    [paragraph(titleLines(input.title).join('\n'))],
    style('coverTitle')
  )
  b.text(
    'cover.subtitle',
    COVER.left,
    COVER.subtitle.y,
    COVER.subtitle.w,
    linesHeight('coverSubtitle', COVER.subtitle.lines),
    [paragraph(input.subtitle)],
    style('coverSubtitle')
  )
  b.rect('rule', COVER.rule.x, COVER.rule.y, COVER.rule.w, COVER.rule.h, { fill: tone('gold') })
  // A column with no value is dropped; the others keep their places.
  input.meta.slice(0, 3).forEach((m, i) => {
    if (!m.value.trim()) return
    const x = COVER.left + i * (COVER.meta.w + COVER.meta.gap)
    const slot = `cover.meta.${i + 1}`
    const valueLines = Math.min(lineCount(m.value, COVER.meta.w, 'metaValue'), 2)
    b.text(
      `${slot}.label`,
      x,
      COVER.meta.y,
      COVER.meta.w,
      TYPE_LINE.metaLabel,
      [paragraph(m.label)],
      style('metaLabel')
    )
    const valueY = COVER.meta.y + TYPE_LINE.metaLabel + COVER.meta.valueGap
    b.text(
      `${slot}.value`,
      x,
      valueY,
      COVER.meta.w,
      linesHeight('metaValue', valueLines),
      [paragraph(m.value)],
      style('metaValue')
    )
    if (m.secondary?.trim())
      b.text(
        `${slot}.secondary`,
        x,
        valueY + linesHeight('metaValue', valueLines),
        COVER.meta.w,
        linesHeight('metaSecondary', 2),
        [paragraph(m.secondary)],
        style('metaSecondary')
      )
  })
  return { id: sheetId, background: 'surface', frames: b.frames }
}

export const TYPE_LINE = {
  eyebrow: 12,
  metaLabel: 12,
  tag: 13.5,
  footer: 10,
}

// ------------------------------------------------------------------ page chrome

export function footer(
  b: SheetBuilder,
  kind: 'entry' | 'sources' | 'brief',
  title: string,
  page: number,
  total: number,
  color?: FrameStyle['color']
) {
  const tint: FrameStyle = color ? { color } : {}
  b.text(
    `${kind}.doc_title`,
    MARGIN,
    FOOTER.y,
    400,
    FOOTER.h,
    [paragraph(title)],
    style('footer', tint)
  )
  b.text(
    `${kind}.page_counter`,
    MARGIN + CONTENT_W - 100,
    FOOTER.y,
    100,
    FOOTER.h,
    [paragraph(`${page} / ${total}`)],
    style('footer', { align: 'right', ...tint })
  )
}

export const two = (n: number) => String(n).padStart(2, '0')

// ---------------------------------------------------------------------- entries

export type Representatives = ReadonlyMap<string, string>

/**
 * The chunk ids an entry cites, in order of first mention without repeats: brief results,
 * challenge, solution, steps and capabilities, then the continuation page's rows.
 */
export function entryChunks(page: EntryPage): string[] {
  const out: string[] = []
  const add = (chunks: readonly string[]) => {
    for (const id of chunks) if (!out.includes(id)) out.push(id)
  }
  add(briefChunks(page))
  if (page.continuation) add(continuationChunks(page.continuation))
  return out
}

/** The chunk ids a brief cites, in order of first mention: results, challenge, solution, steps, capabilities. */
export function briefChunks(page: BriefPage): string[] {
  return uniqueIds([
    ...page.results.flatMap((r) => r.chunks),
    ...page.challenge.chunks,
    ...page.solution.chunks,
    ...page.steps.flatMap((s) => s.chunks),
    ...page.capabilities.flatMap((c) => c.chunks),
  ])
}

/** The chunk ids a continuation page cites, in order of first mention: its rows. */
export function continuationChunks(page: Pick<ContinuationPage, 'rows'>): string[] {
  return uniqueIds(page.rows.flatMap((r) => r.chunks))
}

const uniqueIds = (ids: readonly string[]) => [...new Set(ids)]

/** One representative chunk per source document, so footnote numbers count documents. */
export function representatives(
  entries: readonly Pick<EntryInput, 'page'>[],
  sources: ReadonlyMap<string, SourceInfo>
): Map<string, string> {
  const reps = new Map<string, string>()
  for (const { page } of entries)
    for (const id of entryChunks(page)) {
      const info = sources.get(id)
      if (info && !reps.has(info.fileName)) reps.set(info.fileName, id)
    }
  return reps
}

// -------------------------------------------------------------------- sources

export type Reference = {
  number: number
  name: string
  locator: string
  note: string
}

/** The documents first cited by one entry, under that entry's number and title. */
export type SourcesGroup = { index: number; title: string; refs: Reference[] }

const stripExtension = (name: string) => name.replace(/\.[A-Za-z0-9]{2,4}$/, '').replace(/_/g, ' ')

/** Locator of the cited chunks of one document: pages and chunk labels, each as a range. */
export function locatorOf(infos: readonly SourceInfo[]) {
  const pages = [...new Set(infos.map((i) => i.pageNumber).filter((p): p is number => !!p))].sort(
    (a, b) => a - b
  )
  const ordered = [...infos].sort((a, b) => a.chunkIndex - b.chunkIndex)
  const labels = ordered.map((i) => i.chunkLabel ?? String(i.chunkIndex + 1))
  const unit = infos[0]?.unit ?? 'chunks'
  const span = (first: string, last: string) => (first === last ? first : `${first}–${last}`)
  const pageText = pages.length ? span(String(pages[0]), String(pages.at(-1))) : ''
  const chunkText = labels.length ? span(labels[0], labels.at(-1)!) : ''
  const parts = [
    pageText && `${pages.length > 1 ? 'Pages' : 'Page'} ${pageText}`,
    chunkText && `${unit} ${chunkText}`,
  ].filter(Boolean) as string[]
  const short = [pageText && `${pages.length > 1 ? 'pp.' : 'p.'} ${pageText}`, chunkText]
    .filter(Boolean)
    .join(' / ')
  // Capitalise the first part only: "Pages 3–7 · chunks 1–6".
  return { locator: parts.join(' · ').replace(/^./, (c) => c.toUpperCase()), short }
}

const ellipsis = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value

export const EVIDENCE_LABEL = {
  measured: 'Measured result',
  estimated: 'Estimate',
  client_reported: 'Client reported',
  design_target: 'Objective, not measured',
} as const

/** Page numbers as prose: "page 2", "pages 2 and 4", "pages 2, 3 and 5". */
function pagesText(pages: readonly number[]) {
  const shown = pages.slice(0, 6).map(String)
  const list =
    shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}` : (shown[0] ?? '')
  return `${pages.length === 1 ? 'page' : 'pages'} ${list}${pages.length > 6 ? ' and more' : ''}`
}

/** For each footnote number, the pages (1-based sheet positions, `firstPage` being the first sheet's) that print it. */
function citationPages(sheets: readonly Sheet[]) {
  const pages = new Map<string, number[]>()
  sheets.forEach((sheet, i) => {
    for (const frame of sheet.frames) {
      if (frame.kind !== 'text') continue
      walkNodes(frame.doc, (node) => {
        const id = node.type === 'sourceCitation' ? node.attrs?.sourceChunkId : undefined
        if (typeof id !== 'string') return
        const list = pages.get(id) ?? []
        if (!list.includes(i + 1)) list.push(i + 1)
        pages.set(id, list)
      })
    }
  })
  return pages
}

/** Documents first cited by each entry, in order of first mention, with every chunk cited anywhere. */
function documentsByEntry(
  entries: readonly Pick<EntryInput, 'page'>[],
  sources: ReadonlyMap<string, SourceInfo>
) {
  const chunks = new Map<string, string[]>()
  for (const { page } of entries)
    for (const id of entryChunks(page)) {
      const info = sources.get(id)
      if (!info) continue
      const list = chunks.get(info.fileName) ?? []
      if (!list.includes(id)) list.push(id)
      chunks.set(info.fileName, list)
    }
  const seen = new Set<string>()
  return entries.map(({ page }) => {
    const files: string[] = []
    for (const id of entryChunks(page)) {
      const info = sources.get(id)
      if (!info || seen.has(info.fileName)) continue
      seen.add(info.fileName)
      files.push(info.fileName)
    }
    return files.map((fileName) => ({ fileName, chunks: chunks.get(fileName)! }))
  })
}

/**
 * The appendix's content once the entry sheets exist: every cited document once, numbered by
 * the document-wide `citationNumbers` of `sheets`, under the entry that first cites it. A document
 * whose citation did not reach a sheet has no number and is left out.
 */
export function sourcesGroups(
  entries: readonly Pick<EntryInput, 'page'>[],
  sheets: readonly Sheet[],
  sources: ReadonlyMap<string, SourceInfo>,
  reps: Representatives
): SourcesGroup[] {
  const numbers = citationNumbers(sheets)
  const where = citationPages(sheets)
  return documentsByEntry(entries, sources).map((docs, k) => ({
    index: k + 1,
    title: entries[k].page.title,
    refs: docs
      .flatMap(({ fileName, chunks }): Reference[] => {
        const rep = reps.get(fileName)
        const number = rep ? numbers.get(rep) : undefined
        if (!rep || !number) return []
        return [
          {
            number,
            name: ellipsis(stripExtension(fileName), 90),
            locator: ellipsis(locatorOf(chunks.map((id) => sources.get(id)!)).locator, 70),
            note: `Cited on ${pagesText(where.get(rep) ?? [])}`,
          },
        ]
      })
      .sort((a, b) => a.number - b.number),
  }))
}

/** Top of the appendix's lead, placed under the heading and gold rule. */
const APPENDIX_LEAD_TOP =
  APPENDIX_HEAD.heading.y +
  APPENDIX_TYPE.heading.line +
  APPENDIX_HEAD.rule.gap +
  APPENDIX_HEAD.rule.h +
  APPENDIX_HEAD.lead.gap

export const APPENDIX = {
  /** The lead is one line, then a block gap before the first group. */
  top: APPENDIX_LEAD_TOP + APPENDIX_TYPE.lead.line + APPENDIX_HEAD.blockGap,
  /** Last point a row may reach: clear of the footer. */
  bottom: FOOTER.y - 24,
  groupHead: 30,
  rowPitch: SOURCES.rowPitch,
} as const

export type AppendixItem =
  | { kind: 'group'; index: number; title: string; continued: boolean }
  | { kind: 'ref'; ref: Reference }

/**
 * Splits the groups over pages by geometry: a subheading always has at least one row under it,
 * and a group that runs over repeats its subheading on the next page.
 */
export function paginateAppendix<T>(
  groups: readonly { index: number; title: string; refs: readonly T[] }[]
): { index: number; title: string; continued: boolean; refs: T[] }[][] {
  const pages: { index: number; title: string; continued: boolean; refs: T[] }[][] = [[]]
  let y = APPENDIX.top
  const room = (h: number) => y + h <= APPENDIX.bottom
  for (const group of groups) {
    let at = 0
    let continued = false
    while (at < group.refs.length) {
      if (!room(APPENDIX.groupHead + APPENDIX.rowPitch)) {
        pages.push([])
        y = APPENDIX.top
      }
      const part: T[] = []
      y += APPENDIX.groupHead
      while (at < group.refs.length && room(APPENDIX.rowPitch)) {
        part.push(group.refs[at++])
        y += APPENDIX.rowPitch
      }
      pages.at(-1)!.push({ index: group.index, title: group.title, continued, refs: part })
      continued = true
    }
  }
  return pages
}

/** Sheets the appendix takes: always at least one. */
export const appendixPageCount = (groups: readonly { refs: readonly unknown[] }[]) =>
  paginateAppendix(groups.map((g, i) => ({ index: i, title: '', refs: g.refs }))).length

export const SOURCES_LEAD = 'Superscript numbers in the text refer to the documents below.'

/** The appendix header, drawn with its own header geometry: badge "S", eyebrow, heading, gold rule, lead. */
function appendixHeader(b: SheetBuilder, lead: string) {
  const badge = APPENDIX_HEAD.badge
  const eyebrowLine = APPENDIX_TYPE.eyebrow.line
  b.text(
    'sources.section_number',
    MARGIN,
    APPENDIX_HEAD.top,
    badge.w,
    badge.h,
    [paragraph('S')],
    appendixStyle('badge', {
      fill: tone('navy'),
      radius: pt(badge.radius),
      align: 'center',
      valign: 'middle',
    })
  )
  b.text(
    'sources.section_label',
    MARGIN + badge.w + badge.gap,
    APPENDIX_HEAD.top + (badge.h - eyebrowLine) / 2,
    CONTENT_W - badge.w - badge.gap,
    eyebrowLine,
    [paragraph('SOURCES')],
    appendixStyle('eyebrow')
  )
  b.text(
    'sources.title',
    MARGIN,
    APPENDIX_HEAD.heading.y,
    CONTENT_W,
    APPENDIX_TYPE.heading.line,
    [paragraph('Sources and evidence')],
    appendixStyle('heading')
  )
  b.rect(
    'sources-rule',
    MARGIN,
    APPENDIX_HEAD.heading.y + APPENDIX_TYPE.heading.line + APPENDIX_HEAD.rule.gap,
    APPENDIX_HEAD.rule.w,
    APPENDIX_HEAD.rule.h,
    { fill: tone('gold') }
  )
  b.text(
    'sources.intro',
    MARGIN,
    APPENDIX_LEAD_TOP,
    APPENDIX_HEAD.lead.w,
    APPENDIX_TYPE.lead.line,
    [paragraph(lead)],
    appendixStyle('lead')
  )
}

/**
 * The sources appendix: one or more sheets with its own header (badge "S", eyebrow
 * "SOURCES"), a subheading per entry and a row per document. Sheet `n` is `s${firstSheet + n}`.
 */
export function composeSourcesAppendix(
  groups: readonly SourcesGroup[],
  ctx: { firstSheet: number; footer: string; firstPage: number; total: number }
): Sheet[] {
  const pages = paginateAppendix(groups)
  return pages.map((blocks, p) => {
    const b = new SheetBuilder(`s${ctx.firstSheet + p}`)
    appendixHeader(
      b,
      groups.some((g) => g.refs.length) ? SOURCES_LEAD : 'No source documents are cited.'
    )
    let y = APPENDIX.top
    let k = 0
    for (const block of blocks) {
      b.text(
        `sources.groups.${block.index}.title`,
        MARGIN,
        y + 4,
        CONTENT_W,
        TYPE.evidenceTitle.line,
        [
          paragraph(
            `${two(block.index)} · ${ellipsis(block.title, 70)}${block.continued ? ' (continued)' : ''}`
          ),
        ],
        style('evidenceTitle')
      )
      y += APPENDIX.groupHead
      for (const ref of block.refs) {
        const top = y
        const ty = top + SOURCES.rowPad
        const slot = `sources.references.${++k}`
        b.text(
          `${slot}.number`,
          MARGIN,
          ty - 0.75,
          SOURCES.numberW,
          8.5,
          [paragraph(String(ref.number))],
          style('sourceNumber')
        )
        b.text(
          `${slot}.document`,
          SOURCES.textX,
          ty,
          SOURCES.textW,
          13.5,
          [paragraph(ref.name)],
          style('sourceName')
        )
        b.text(
          `${slot}.locator`,
          SOURCES.textX,
          ty + 13.5 + 3,
          SOURCES.textW,
          12,
          [paragraph(ref.locator)],
          style('sourceLocator')
        )
        if (ref.note)
          b.text(
            `${slot}.note`,
            SOURCES.textX,
            ty + 13.5 + 3 + 12 + 3,
            SOURCES.textW,
            13.5,
            [paragraph(ref.note)],
            style('sourceNote')
          )
        b.hairline(`sep-${k}`, MARGIN, top + APPENDIX.rowPitch - HAIRLINE, CONTENT_W)
        y += APPENDIX.rowPitch
      }
    }
    footer(b, 'sources', ctx.footer, ctx.firstPage + p, ctx.total)
    return { id: `s${ctx.firstSheet + p}`, background: 'white' as const, frames: b.frames }
  })
}

// --------------------------------------------------------------- continuation

/** Every text of the continuation page is black; only the pill number on the navy fill is white. */
const BLACK = tone('black')
const blackText = (role: TypeRole, extra: FrameStyle = {}) =>
  style(role, { color: BLACK, ...extra })

/** The citation nodes of a row: one per source document, in order of first mention. */
function rowCitations(
  row: EntryRow,
  sources: ReadonlyMap<string, SourceInfo>,
  reps: Representatives
) {
  const docs: string[] = []
  for (const id of row.chunks) {
    const info = sources.get(id)
    if (info && !docs.includes(info.fileName)) docs.push(info.fileName)
  }
  return docs.flatMap((doc) => (reps.has(doc) ? [cite(reps.get(doc)!)] : []))
}

/** The continuation page's header: pill with the entry number, section label, title, gold rule, intro. */
function header(
  b: SheetBuilder,
  kind: 'entry',
  number: string,
  label: string,
  title: string,
  intro: string
) {
  const slot = (name: string) => `${kind}.${name}`
  b.text(
    slot('section_number'),
    MARGIN,
    HEADER.tag.y,
    HEADER.tag.w,
    HEADER.tag.h,
    [paragraph(number)],
    {
      ...style('tagNumber'),
      fill: tone('navy'),
      radius: pt(HEADER.tag.radius),
      align: 'center',
      valign: 'middle',
    }
  )
  const labelX = MARGIN + HEADER.tag.w + HEADER.tag.gap
  b.text(
    slot('section_label'),
    labelX,
    HEADER.label.y,
    250,
    TYPE_LINE.metaLabel,
    [paragraph(label)],
    blackText('tagLabel')
  )
  b.text(
    slot('title'),
    MARGIN,
    HEADER.title.y,
    HEADER.title.w,
    HEADER.title.h,
    [paragraph(title)],
    blackText('heading')
  )
  b.rect('rule', MARGIN, HEADER.rule.y, HEADER.rule.w, HEADER.rule.h, { fill: tone('gold') })
  b.text(
    slot('intro'),
    MARGIN,
    HEADER.intro.y,
    HEADER.intro.w,
    linesHeight('intro', HEADER.intro.lines),
    [paragraph(intro)],
    blackText('intro')
  )
}

/**
 * The continuation page of an entry (design `entry`, the classic row layout of the pre-brief
 * portfolio): header, a figure frame with one to four real pictures (the wide layout when there
 * are none), labelled rows with hairlines and citations, the footer. All text is black.
 */
export function composeContinuation(
  page: ContinuationPage,
  ctx: SheetContext & { images?: PortfolioImage[]; sampleFigure?: boolean }
): Sheet {
  const b = new SheetBuilder(ctx.sheetId)
  const images = (ctx.images ?? []).slice(0, 4)
  header(b, 'entry', two(ctx.index), page.category, page.title, page.intro)
  const wide = images.length === 0 && !ctx.sampleFigure
  if (!wide) {
    const f = ENTRY.figure
    b.rect('figure', f.x, f.y, f.w, f.h, {
      fill: 'white',
      radius: pt(f.radius),
      border: { width: pt(f.hairline), color: COLORS.line, style: 'solid' },
    })
    if (ctx.sampleFigure) b.art('thumbnails', 'thumbnails', box(f.x, f.y, f.w, f.h))
    else
      figureCells(images.length).forEach((cell, i) =>
        b.image(`figure-${i + 1}`, f.x + cell.x, f.y + cell.y, cell.w, cell.h, images[i])
      )
  }
  const x = wide ? MARGIN : ENTRY.rowsX
  const w = wide ? CONTENT_W : ENTRY.rowsW
  // Rows with nothing to say are dropped, and the rest are laid out from the top again.
  const rows = printedRows(page.rows).slice(0, ENTRY.maxRows)
  const budgets = rowLines(rows.length)
  // Each row takes the lines its text needs at this width (at most its budget); the room left
  // above ENTRY.bottom is shared out, so the rows reach the foot of the page.
  const lines = rows.map((row, i) =>
    Math.min(
      budgets[i],
      Math.max(1, lineCount(rowText(row) + '00'.repeat(new Set(row.chunks).size), w, 'rowBody'))
    )
  )
  const base = lines.map((n) => Math.round((26.4 + 13.2 * n) * 4) / 4)
  const slack = ENTRY.bottom - ENTRY.bodyTop - base.reduce((sum, h) => sum + h, 0)
  const extra = slack > 0 ? Math.min(ENTRY.rowSpreadMax, slack / rows.length) : 0
  let top = ENTRY.bodyTop
  rows.forEach((row, i) => {
    const slot = `entry.rows.${i + 1}`
    const labelY = top + ENTRY.rowPad
    const bodyY = labelY + styleLine('rowLabel')
    b.text(
      `${slot}.label`,
      x,
      labelY,
      w,
      styleLine('rowLabel'),
      [paragraph(row.label)],
      blackText('rowLabel')
    )
    b.text(
      `${slot}.body`,
      x,
      bodyY,
      w,
      linesHeight('rowBody', lines[i]),
      [
        paragraph(
          row.constraint ? textNode(row.constraint, true) : false,
          row.body && (row.constraint ? ` ${row.body}` : row.body),
          ...rowCitations(row, ctx.sources, ctx.reps)
        ),
      ],
      blackText('rowBody', { weight: 400, strongColor: BLACK, citeColor: BLACK, citeSize: 7 })
    )
    const height = base[i] + extra
    b.hairline(`sep-${i + 1}`, x, top + height - HAIRLINE, w)
    top += height
  })
  footer(b, 'entry', ctx.footer, ctx.page, ctx.total, BLACK)
  return { id: ctx.sheetId, background: 'white', frames: b.frames }
}

// ------------------------------------------------------------------- document

/** Sheets of the document: the brief and continuation page of each entry, then the appendix. */
export type PagePlan = {
  entries: { brief: 1; continuation: number }[]
  /** Sheets of the sources appendix at the end. */
  appendix: number
}

/** Sheets in the whole document, cover included. */
export const pageTotal = (plan: PagePlan) =>
  1 + plan.entries.reduce((n, e) => n + e.brief + e.continuation, 0) + plan.appendix

/**
 * The pages of the document, from the content alone: per entry one brief and its continuation page
 * (at most one), plus the appendix, whose length follows from how many documents each entry
 * is first to cite.
 */
export function pagePlan(
  entries: readonly Pick<EntryInput, 'page'>[],
  sources: ReadonlyMap<string, SourceInfo>
): PagePlan {
  const docs = documentsByEntry(entries, sources)
  return {
    entries: entries.map((e) => ({ brief: 1, continuation: e.page.continuation ? 1 : 0 })),
    appendix: appendixPageCount(
      docs.map((files, k) => ({ index: k + 1, title: entries[k].page.title, refs: files }))
    ),
  }
}

/**
 * The pictures of an entry's continuation page: real source or uploaded pictures only, and never
 * the one the brief already shows (the first of `images`). `continuationImages` wins when set.
 */
export function continuationImages(entry: Pick<EntryInput, 'images' | 'continuationImages'>) {
  if (entry.continuationImages) return entry.continuationImages.filter((i) => !i.generated)
  return (entry.images ?? []).slice(1).filter((i) => !i.generated)
}

export function composePortfolio(input: PortfolioInput): CanvasDocument {
  const reps = representatives(input.entries, input.sources)
  const plan = pagePlan(input.entries, input.sources)
  const build = (total: number) => {
    const sheets: Sheet[] = [composeCover(input.cover, 's0')]
    input.entries.forEach((entry, k) => {
      const ctx = () => ({
        sheetId: `s${sheets.length}`,
        index: k + 1,
        sources: input.sources,
        reps,
        footer: input.footer,
        page: sheets.length + 1,
        total,
      })
      sheets.push(composeBrief(entry, ctx()))
      if (entry.page.continuation)
        sheets.push(
          composeContinuation(entry.page.continuation, {
            ...ctx(),
            images: continuationImages(entry),
            sampleFigure: entry.sampleFigure,
          })
        )
    })
    const groups = sourcesGroups(input.entries, sheets, input.sources, reps)
    const appendix = composeSourcesAppendix(groups, {
      firstSheet: sheets.length,
      footer: input.footer,
      firstPage: sheets.length + 1,
      total,
    })
    return { sheets: [...sheets, ...appendix], appendix: appendix.length }
  }
  // The appendix length follows from the citations the sheets really print; when it differs from
  // the plan's estimate the sheets are composed again with the true total.
  let built = build(pageTotal(plan))
  if (built.appendix !== plan.appendix)
    built = build(pageTotal({ ...plan, appendix: built.appendix }))
  return {
    schemaVersion: CANVAS_SCHEMA_VERSION,
    template: { id: TEMPLATE_ID, version: TEMPLATE_VERSION },
    sheets: built.sheets,
  }
}
