import { z } from 'zod'
import { EVIDENCE_KINDS, evidenceKind, type SlotBudget } from '../copy_rules.ts'
import { charsPerLine, hasOverlongWord, lineCount, textWidth, trimToLines } from './measure.ts'
import { BLOCK_TYPE, CONT, CONTENT_W, PAGE_HEAD, type BlockRole, type TypeSpec } from './tokens.ts'

/**
 * The continuation page's block library. The writer picks an ordered list of blocks from these
 * eleven types and fills them; this file holds each block's JSON schema, its text budgets, its
 * measured height (the same line counts the composer draws with), the page layout with its fill
 * ratio, the deterministic fit, and the checks that keep the page from repeating the brief.
 * Browser-safe.
 */

/** Keys whose value may be undefined become optional, so hand-written content need not list them. */
export type Loose<T> = { [K in keyof T as undefined extends T[K] ? K : never]?: T[K] } & {
  [K in keyof T as undefined extends T[K] ? never : K]: T[K]
}

const text = (max: number) => z.string().trim().min(1).max(max)
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || undefined)
const ids = z.array(z.string().min(1).max(200)).max(6).default([])

/** One of the four evidence tags; models say "target" or "reported", the stored kind is one of the four. */
export const evidenceTagSchema = z.preprocess(
  // `evidenceKind` falls back to `measured`; on a brief an unrecognised word must not claim more
  // than the sources show, so it becomes the cautious `estimated`.
  (v) =>
    v === undefined || v === null
      ? 'estimated'
      : typeof v === 'string'
        ? evidenceKind(v) === 'measured' && !/^(measured|measurement|actual)$/i.test(v.trim())
          ? 'estimated'
          : evidenceKind(v)
        : v,
  z.enum(EVIDENCE_KINDS)
)

// -------------------------------------------------------------------- schemas

export const sectionHeaderSchema = z.object({
  type: z.literal('sectionHeader'),
  /** A plain bold section heading (never a page hero); `label` is a small eyebrow above it. */
  title: text(60),
  label: optional(28),
  /** One or two lines under the heading saying what this page adds. */
  lead: optional(170),
})

export const statRowSchema = z.object({
  type: z.literal('statRow'),
  items: z
    .array(
      z.object({
        value: text(14),
        label: text(70),
        /** Sentiment colour of the figure: navy (neutral, the default), red for a problem, green for a positive outcome. */
        tone: z.enum(['neutral', 'negative', 'positive']).optional(),
        evidence: evidenceTagSchema,
        chunks: ids,
      })
    )
    .min(2)
    .max(8),
})

export const twoColumnSchema = z.object({
  type: z.literal('twoColumn'),
  columns: z
    .array(z.object({ label: text(26), text: text(330), chunks: ids }))
    .min(2)
    .max(2),
})

export const stepsSchema = z.object({
  /** `howItWorks` is the same timeline for a product's mechanism. */
  type: z.enum(['steps', 'howItWorks']),
  title: optional(40),
  /** A vertical timeline of 3 to 5 numbered steps. */
  items: z
    .array(z.object({ title: text(36), body: text(170), chunks: ids }))
    .min(3)
    .max(5),
})

export const cardsSchema = z.object({
  /** `audience` (who it is for, 2 to 4) and `features` (key features, 3 to 6) share the card layout. */
  type: z.enum(['cards', 'audience', 'features']),
  title: optional(40),
  items: z
    .array(z.object({ title: text(36), body: text(150), chunks: ids }))
    .min(2)
    .max(6),
})

export const calloutSchema = z.object({
  /** `quote` is a client quote: its text must be word for word in a cited chunk. */
  type: z.enum(['callout', 'quote']),
  tone: z.enum(['yellow', 'navy']).default('yellow'),
  kind: z.enum(['quote', 'insight']).default('insight'),
  /** Small uppercase label; by default "Key insight" or "In their words". */
  label: optional(24),
  text: text(230),
  attribution: optional(60),
  chunks: ids,
})

export const comparisonSchema = z.object({
  type: z.literal('comparison'),
  title: optional(40),
  /** 2 or 3 column headings, the first naming what the rows are about. */
  columns: z.array(text(24)).min(2).max(3),
  rows: z
    .array(z.object({ cells: z.array(text(70)).min(2).max(3) }))
    .min(2)
    .max(4),
  chunks: ids,
})

export const bulletListSchema = z.object({
  /** `whatThisEnables` is the same list under that heading. */
  type: z.enum(['bulletList', 'whatThisEnables']),
  title: optional(36),
  items: z.array(text(130)).min(3).max(6),
  chunks: ids,
})

export const figureSchema = z.object({
  type: z.literal('figure'),
  caption: text(110),
})

export const roadmapSchema = z.object({
  /** `availability` is the same strip labelled Availability. */
  type: z.enum(['roadmap', 'availability']),
  label: optional(20),
  text: text(210),
})

export const ctaSchema = z.object({
  type: z.literal('cta'),
  text: text(70),
  button: text(24),
})

export const plainAbstractSchema = z.object({
  type: z.literal('plainAbstract'),
  label: optional(30),
  /** A research result in plain language. */
  text: text(420),
  chunks: ids,
})

export const researchMetaSchema = z.object({
  type: z.literal('researchMeta'),
  /** Only what the sources print: never guessed. */
  authors: optional(120),
  venue: optional(90),
  year: optional(12),
  chunks: ids,
})

export const keyFigureSchema = z.object({
  type: z.literal('keyFigure'),
  value: text(14),
  label: text(90),
  evidence: evidenceTagSchema,
  chunks: ids,
})

export const metricVsBaselineSchema = z.object({
  type: z.literal('metricVsBaseline'),
  metric: text(60),
  value: text(14),
  baseline: text(14),
  baselineLabel: optional(28),
  evidence: evidenceTagSchema,
  chunks: ids,
})

export const newsSummarySchema = z.object({
  type: z.literal('newsSummary'),
  date: optional(30),
  sentences: z.array(text(170)).min(2).max(3),
  chunks: ids,
})

export const blockSchema = z.discriminatedUnion('type', [
  sectionHeaderSchema,
  statRowSchema,
  twoColumnSchema,
  stepsSchema,
  cardsSchema,
  calloutSchema,
  comparisonSchema,
  bulletListSchema,
  figureSchema,
  roadmapSchema,
  ctaSchema,
  plainAbstractSchema,
  researchMetaSchema,
  keyFigureSchema,
  metricVsBaselineSchema,
  newsSummarySchema,
])

export type SectionHeaderBlock = Loose<z.infer<typeof sectionHeaderSchema>>
export type StatRowBlock = Loose<z.infer<typeof statRowSchema>>
export type TwoColumnBlock = Loose<z.infer<typeof twoColumnSchema>>
export type StepsBlock = Loose<z.infer<typeof stepsSchema>>
export type CardsBlock = Loose<z.infer<typeof cardsSchema>>
export type CalloutBlock = Loose<z.infer<typeof calloutSchema>>
export type ComparisonBlock = Loose<z.infer<typeof comparisonSchema>>
export type BulletListBlock = Loose<z.infer<typeof bulletListSchema>>
export type FigureBlock = Loose<z.infer<typeof figureSchema>>
export type RoadmapBlock = Loose<z.infer<typeof roadmapSchema>>
export type CtaBlock = Loose<z.infer<typeof ctaSchema>>
export type ResearchMetaBlock = Loose<z.infer<typeof researchMetaSchema>>
export type KeyFigureBlock = Loose<z.infer<typeof keyFigureSchema>>
export type MetricVsBaselineBlock = Loose<z.infer<typeof metricVsBaselineSchema>>
export type NewsSummaryBlock = Loose<z.infer<typeof newsSummarySchema>>
export type PlainAbstractBlock = Loose<z.infer<typeof plainAbstractSchema>>
export type Block =
  | SectionHeaderBlock
  | StatRowBlock
  | TwoColumnBlock
  | StepsBlock
  | CardsBlock
  | CalloutBlock
  | ComparisonBlock
  | BulletListBlock
  | FigureBlock
  | RoadmapBlock
  | CtaBlock
  | PlainAbstractBlock
  | ResearchMetaBlock
  | KeyFigureBlock
  | MetricVsBaselineBlock
  | NewsSummaryBlock
export type BlockType = Block['type']

export const BLOCK_TYPES: readonly BlockType[] = [
  'sectionHeader',
  'statRow',
  'twoColumn',
  'steps',
  'howItWorks',
  'cards',
  'audience',
  'features',
  'callout',
  'quote',
  'comparison',
  'bulletList',
  'whatThisEnables',
  'figure',
  'roadmap',
  'availability',
  'cta',
  'plainAbstract',
  'researchMeta',
  'keyFigure',
  'metricVsBaseline',
  'newsSummary',
]

/** What the entry is: the writer classifies it first, and the page follows that type's sections. */
export const CONTENT_TYPES = ['case_study', 'product', 'research', 'news'] as const
export type ContentType = (typeof CONTENT_TYPES)[number]

/**
 * The sections the reference (page 8 of the design feedback) gives each content type, as blocks.
 * The brief already covers a case study's hero, stat row, challenge, solution steps, capabilities,
 * roadmap and call to action, so a case study's continuation draws on `quote` and the page-7 visual
 * blocks; the other types need at least one block of their own sections, because their brief is the
 * case-study layout and does not carry them.
 */
export const TYPE_SECTIONS: Record<ContentType, readonly BlockType[]> = {
  case_study: ['quote', 'comparison', 'callout', 'bulletList', 'twoColumn', 'cards', 'steps'],
  product: ['audience', 'features', 'howItWorks', 'availability', 'figure'],
  research: [
    'researchMeta',
    'plainAbstract',
    'keyFigure',
    'metricVsBaseline',
    'whatThisEnables',
    'figure',
  ],
  news: ['newsSummary', 'figure'],
}

/** The brief's own order of bands: a continuation must not repeat it. */
export const BRIEF_SEQUENCE: readonly BlockType[] = [
  'statRow',
  'twoColumn',
  'steps',
  'cards',
  'roadmap',
  'cta',
]

/** The most a page may use each type: the library is for variety, not repetition. */
export const MAX_PER_TYPE: Record<BlockType, number> = {
  sectionHeader: 2,
  statRow: 1,
  twoColumn: 2,
  steps: 1,
  cards: 1,
  callout: 2,
  comparison: 1,
  bulletList: 2,
  figure: 1,
  roadmap: 1,
  cta: 1,
  howItWorks: 1,
  audience: 1,
  features: 1,
  quote: 1,
  whatThisEnables: 1,
  availability: 1,
  plainAbstract: 1,
  researchMeta: 1,
  keyFigure: 1,
  metricVsBaseline: 1,
  newsSummary: 1,
}

/** Blocks given up first when a page is over its height: lowest priority first. */
export const DROP_ORDER: readonly BlockType[] = [
  'cta',
  'availability',
  'roadmap',
  'figure',
  'whatThisEnables',
  'bulletList',
  'researchMeta',
  'comparison',
  'cards',
  'audience',
  'features',
  'callout',
  'quote',
  'steps',
  'howItWorks',
  'metricVsBaseline',
  'keyFigure',
  'twoColumn',
  'plainAbstract',
  'newsSummary',
  'statRow',
  'sectionHeader',
]

// ------------------------------------------------------------------- measuring

const spec = (role: BlockRole): TypeSpec => BLOCK_TYPE[role]
const line = (role: BlockRole) => BLOCK_TYPE[role].line
const lc = (value: string, width: number, role: BlockRole) => lineCount(value, width, spec(role))
const evenW = (n: number, gap: number) => (CONTENT_W - gap * Math.max(n - 1, 0)) / (n || 1)

/** Room for footnote superscripts at the end of a text: two characters per cited document, at most two. */
export const markRoom = (chunks: readonly string[]) =>
  '0'.repeat(Math.min(new Set(chunks).size, 2) * 2)

export function headerLayout(b: SectionHeaderBlock, extra = 0) {
  const c = CONT.header
  const leadLines = b.lead ? Math.min(lc(b.lead, CONTENT_W, 'lead'), c.leadLines) : 0
  const head = (b.label ? line('eyebrow') + c.labelGap : 0) + line('heading')
  return {
    head,
    leadLines,
    h: head + (leadLines ? c.leadGap + leadLines * line('lead') : 0) + extra,
  }
}

/** Columns of a stat grid: up to four across, five or six as 3 + 3, seven or eight as 4 + 4. */
export const statCols = (n: number) => (n <= 4 ? n : n <= 6 ? 3 : 4)

export function statLayout(b: StatRowBlock, extra = 0) {
  const c = CONT.statRow
  const n = b.items.length
  const cols = statCols(n)
  const rows = Math.ceil(n / cols)
  const w = evenW(cols, c.gap)
  const rowLines = Array.from({ length: rows }, (_, r) =>
    Math.max(
      1,
      ...b.items
        .slice(r * cols, r * cols + cols)
        .map((i) => Math.min(lc(i.label + markRoom(i.chunks), w, 'statLabel'), c.labelLines))
    )
  )
  const rowH = rowLines.map(
    (lines) =>
      c.rule + c.padTop + line('statValue') + c.valueGap + lines * line('statLabel') + extra / rows
  )
  return {
    n,
    cols,
    rows,
    w,
    inner: w,
    rowLines,
    rowH,
    h: rowH.reduce((a, v) => a + v, 0) + c.rowGap * (rows - 1),
  }
}

export function columnsLayout(b: TwoColumnBlock, extra = 0) {
  const c = CONT.twoColumn
  const w = evenW(2, c.gap)
  const lines = Math.max(
    1,
    ...b.columns.map((col) => Math.min(lc(col.text + markRoom(col.chunks), w, 'body'), c.bodyLines))
  )
  return {
    w,
    lines,
    h: c.rule + c.ruleGap + line('label') + c.labelGap + lines * line('body') + extra,
  }
}

const TITLE_ROOM = 6
const titleH = (title?: string) => (title ? line('heading') + TITLE_ROOM : 0)

/** A numbered table: number, bold title and description per row, hairlines between rows. */
export function stepsLayout(b: StepsBlock, extra = 0) {
  const c = CONT.steps
  const w = CONTENT_W - c.numberW - c.titleW
  const titleW = c.titleW - 10
  const lines = b.items.map((item) => ({
    title: Math.min(lc(item.title, titleW, 'itemTitle'), c.titleLines),
    body: Math.min(lc(item.body + markRoom(item.chunks), w, 'small'), c.bodyLines),
  }))
  const heights = lines.map(
    (l) =>
      c.padY * 2 +
      Math.max(l.title * line('itemTitle'), l.body * line('small')) +
      extra / b.items.length
  )
  const head = titleH(b.title)
  return { w, titleW, lines, heights, head, h: head + heights.reduce((a, v) => a + v, 0) }
}

/** Columns of a card grid: a row for 2 or 3, a 2 by 2 grid for 4, three across for 5 or 6. */
export const cardCols = (n: number) => (n === 4 ? 2 : n >= 5 ? 3 : n)

export function cardsLayout(b: CardsBlock, extra = 0) {
  const c = CONT.cards
  const n = b.items.length
  const cols = cardCols(n)
  const rows = Math.ceil(n / cols)
  const w = evenW(cols, c.gap)
  const inner = w - c.pad * 2
  const rowH = Array.from({ length: rows }, (_, r) => {
    const lines = Math.max(
      1,
      ...b.items
        .slice(r * cols, r * cols + cols)
        .map((i) => Math.min(lc(i.body + markRoom(i.chunks), inner, 'small'), c.bodyLines))
    )
    return c.pad * 2 + line('itemTitle') + c.titleGap + lines * line('small') + extra / rows
  })
  const head = titleH(b.title)
  return {
    cols,
    rows,
    w,
    inner,
    rowH,
    head,
    h: head + rowH.reduce((a, v) => a + v, 0) + c.gap * (rows - 1),
  }
}

export const calloutRole = (b: Pick<CalloutBlock, 'kind'>): BlockRole =>
  b.kind === 'quote' ? 'quote' : 'calloutText'

export const calloutLabel = (b: Pick<CalloutBlock, 'kind' | 'label'>) =>
  b.label || (b.kind === 'quote' ? 'In their words' : 'Key insight')

export function calloutLayout(b: CalloutBlock, extra = 0) {
  const c = CONT.callout
  const w = CONTENT_W - c.padX * 2 - c.bar
  const role = calloutRole(b)
  const lines = Math.min(lc(b.text + markRoom(b.chunks), w, role), c.textLines)
  const h =
    c.padY * 2 +
    line('calloutLabel') +
    c.labelGap +
    lines * line(role) +
    (b.attribution ? c.attrGap + line('attribution') : 0) +
    extra
  return { w, lines, h }
}

/** Column widths of a comparison: the first column is the narrowest, the rest share the remainder. */
export function comparisonWidths(n: number): number[] {
  const first = CONT.comparison.firstCol[n === 2 ? 0 : 1] * CONTENT_W
  return Array.from({ length: n }, (_, i) => (i === 0 ? first : (CONTENT_W - first) / (n - 1)))
}

export function comparisonLayout(b: ComparisonBlock, extra = 0) {
  const c = CONT.comparison
  const widths = comparisonWidths(b.columns.length)
  const rowLines = b.rows.map((row) =>
    Math.max(
      1,
      ...row.cells.map((cell, i) =>
        Math.min(lc(cell, widths[i] - c.cellPad * 2, i ? 'tableCell' : 'tableFirst'), c.cellLines)
      )
    )
  )
  const rowH = rowLines.map((n) => c.rowPad * 2 + n * line('tableCell') + extra / b.rows.length)
  const head = titleH(b.title)
  return {
    widths,
    rowLines,
    rowH,
    head,
    h: head + c.headH + rowH.reduce((a, v) => a + v, 0),
  }
}

export function listLayout(b: BulletListBlock, extra = 0) {
  const c = CONT.list
  const w = CONTENT_W - c.indent
  const lines = b.items.map((item, i) =>
    Math.min(
      lc(item + (i === b.items.length - 1 ? markRoom(b.chunks) : ''), w, 'body'),
      c.itemLines
    )
  )
  const gap = c.gap + (b.items.length > 1 ? extra / (b.items.length - 1) : 0)
  const head = titleH(b.title)
  return {
    w,
    lines,
    gap,
    head,
    h: head + lines.reduce((a, n) => a + n * line('body'), 0) + gap * (b.items.length - 1),
  }
}

export function figureLayout(b: FigureBlock, extra = 0) {
  const c = CONT.figure
  const captionLines = Math.min(lc(b.caption, CONTENT_W, 'caption'), c.captionLines)
  const imageH = c.h + extra
  return { imageH, captionLines, h: imageH + c.captionGap + captionLines * line('caption') }
}

export function roadmapLayout(b: RoadmapBlock, extra = 0) {
  const c = CONT.roadmap
  const w = CONTENT_W - c.padX * 2 - c.labelW
  const lines = Math.min(lc(b.text, w, 'small'), c.lines)
  return { w, lines, h: Math.max(24, c.padY * 2 + lines * line('small')) + extra }
}

export function ctaLayout(b: CtaBlock, extra = 0) {
  const c = CONT.cta
  const button = Math.min(
    c.buttonMaxW,
    Math.ceil(textWidth(b.button, spec('ctaButton'))) + c.buttonPadX * 2
  )
  return { button, textW: CONTENT_W - c.padX * 2 - c.gap - button, h: c.h + extra }
}

export function abstractLayout(b: PlainAbstractBlock, extra = 0) {
  const c = CONT.twoColumn
  const lines = Math.min(lc(b.text + markRoom(b.chunks), CONTENT_W, 'body'), CONT.abstract.lines)
  return {
    lines,
    h: c.rule + c.ruleGap + line('label') + c.labelGap + lines * line('body') + extra,
  }
}

/** The fields a research strip shows, with their share of the width. */
export function metaFields(b: ResearchMetaBlock) {
  const all = [
    { key: 'authors', label: 'Authors', share: 0.55, value: b.authors },
    { key: 'venue', label: 'Venue', share: 0.3, value: b.venue },
    { key: 'year', label: 'Year', share: 0.15, value: b.year },
  ] as const
  const present = all.filter((f) => f.value)
  const total = present.reduce((n, f) => n + f.share, 0) || 1
  const inner = CONTENT_W - CONT.meta.pad * 2
  return present.map((f) => ({ ...f, w: (f.share / total) * inner }))
}

export function metaLayout(b: ResearchMetaBlock, extra = 0) {
  const c = CONT.meta
  const fields = metaFields(b)
  const lines = Math.max(
    1,
    ...fields.map((f) =>
      Math.min(lc(String(f.value) + markRoom(b.chunks), f.w - 8, 'body'), c.lines)
    )
  )
  return {
    fields,
    lines,
    h: c.pad * 2 + line('label') + c.labelGap + lines * line('body') + extra,
  }
}

export function keyFigureLayout(b: KeyFigureBlock, extra = 0) {
  const c = CONT.keyFigure
  const valueW = Math.ceil(textWidth(b.value, spec('keyValue')))
  const labelW = CONTENT_W - c.pad * 2 - c.bar - valueW - c.gap
  const labelLines = Math.min(lc(b.label + markRoom(b.chunks), labelW, 'keyLabel'), c.labelLines)
  const inner = Math.max(line('keyValue'), labelLines * line('keyLabel') + c.tagGap + c.tagH)
  return { valueW, labelW, labelLines, h: c.pad * 2 + inner + extra }
}

export function metricLayout(_b: MetricVsBaselineBlock, extra = 0) {
  const c = CONT.metric
  const half = (CONTENT_W - c.pad * 2) / 2
  return {
    half,
    h:
      c.pad * 2 +
      line('label') +
      c.gap +
      line('statValue') +
      2 +
      line('caption') +
      c.tagGap +
      c.tagH +
      extra,
  }
}

export function newsLayout(b: NewsSummaryBlock, extra = 0) {
  const c = CONT.news
  const w = CONTENT_W - c.indent
  const lines = Math.min(lc(b.sentences.join(' ') + markRoom(b.chunks), w, 'lead'), c.lines)
  return {
    w,
    lines,
    h: (b.date ? line('label') + c.labelGap : 0) + lines * line('lead') + extra,
  }
}

/** The height of a block with `extra` points of its own stretch. */
export function blockHeight(block: Block, extra = 0): number {
  switch (block.type) {
    case 'sectionHeader':
      return headerLayout(block, extra).h
    case 'statRow':
      return statLayout(block, extra).h
    case 'twoColumn':
      return columnsLayout(block, extra).h
    case 'steps':
    case 'howItWorks':
      return stepsLayout(block, extra).h
    case 'cards':
    case 'audience':
    case 'features':
      return cardsLayout(block, extra).h
    case 'callout':
    case 'quote':
      return calloutLayout(block, extra).h
    case 'comparison':
      return comparisonLayout(block, extra).h
    case 'bulletList':
    case 'whatThisEnables':
      return listLayout(block, extra).h
    case 'figure':
      return figureLayout(block, extra).h
    case 'roadmap':
    case 'availability':
      return roadmapLayout(block, extra).h
    case 'cta':
      return ctaLayout(block, extra).h
    case 'plainAbstract':
      return abstractLayout(block, extra).h
    case 'researchMeta':
      return metaLayout(block, extra).h
    case 'keyFigure':
      return keyFigureLayout(block, extra).h
    case 'metricVsBaseline':
      return metricLayout(block, extra).h
    case 'newsSummary':
      return newsLayout(block, extra).h
  }
}

/** The most extra height a block takes into its own padding or item spacing. */
export function maxStretch(block: Block): number {
  switch (block.type) {
    case 'sectionHeader':
      return 0
    case 'statRow':
      return 14 * statLayout(block).rows
    case 'twoColumn':
      return 0
    case 'steps':
    case 'howItWorks':
      return block.items.length * 4
    case 'cards':
    case 'audience':
    case 'features':
      return 12 * Math.ceil(block.items.length / cardCols(block.items.length))
    case 'callout':
    case 'quote':
      return 28
    case 'comparison':
      return block.rows.length * 6
    case 'bulletList':
    case 'whatThisEnables':
      return (block.items.length - 1) * 4
    case 'figure':
      return 20
    case 'roadmap':
    case 'availability':
      return 6
    case 'cta':
      return 6
    case 'researchMeta':
      return 8
    case 'keyFigure':
    case 'metricVsBaseline':
      return 14
    case 'plainAbstract':
    case 'newsSummary':
      return 0
  }
}

// ---------------------------------------------------------------- page layout

/** Points between the top and the bottom of the stack under the shortest header. */
export const CONT_SPACE = CONT.bottom - CONT.top

/**
 * The continuation page's header zone: the title takes one or two lines and an optional lead
 * paragraph up to four more; the blocks start under it, so a longer header leaves less room.
 */
export function pageHead(title: string, lead?: string) {
  const titleLines = Math.min(
    Math.max(lineCount(title, CONTENT_W, spec('pageTitle')), 1),
    PAGE_HEAD.title.maxLines
  )
  const leadLines = lead?.trim()
    ? Math.min(lc(lead, CONTENT_W, 'pageLead'), PAGE_HEAD.leadLines)
    : 0
  return { titleLines, leadLines, ...headGeometry(titleLines, leadLines) }
}

/** Where the rule, the lead and the blocks of a header with the given line counts sit. */
function headGeometry(titleLines: number, leadLines: number) {
  const ruleY = PAGE_HEAD.title.y + titleLines * PAGE_HEAD.title.line + PAGE_HEAD.ruleGap
  const leadY = ruleY + PAGE_HEAD.rule.h + PAGE_HEAD.leadGap
  const bottom = leadLines ? leadY + leadLines * line('pageLead') : ruleY + PAGE_HEAD.rule.h
  return { ruleY, leadY, top: bottom + PAGE_HEAD.after }
}

/**
 * Points between the blocks' top and the bottom of the stack under a one-line title and a two-line
 * lead: the space a continuation page's prompt quotes, since the model writes a headline and a lead.
 */
export const CONT_SPACE_WITH_LEAD = CONT.bottom - headGeometry(1, 2).top

/**
 * The lead of a page and the blocks that follow it. A page without its own `lead` takes the lead of
 * a first `sectionHeader` block (the first plain text of the page), which is then printed as a
 * heading alone.
 */
export function splitLead(page: { lead?: string; blocks: readonly Block[] }): {
  lead?: string
  blocks: Block[]
} {
  const [first, ...rest] = page.blocks
  if (page.lead?.trim()) return { lead: page.lead, blocks: [...page.blocks] }
  if (first?.type === 'sectionHeader' && first.lead?.trim()) {
    const { lead, ...heading } = first
    return { lead, blocks: [heading as Block, ...rest] }
  }
  return { blocks: [...page.blocks] }
}

/** Top of the blocks of a page, in points. */
export const pageTop = (page: { title: string; lead?: string; blocks: readonly Block[] }) => {
  const { lead } = splitLead(page)
  return pageHead(page.title, lead).top
}

export type Placed = { block: Block; y: number; h: number; extra: number }

export type BlockLayout = {
  placed: Placed[]
  /** Blocks removed because the stack was taller than the page, lowest priority first. */
  dropped: Block[]
  /** Height of the stack at its natural gaps, in points. */
  natural: number
  /** The natural stack's share of the page, 0 to 1. */
  naturalFill: number
  /** The laid-out stack's share of the page after leftover space is handed out. */
  fill: number
}

/**
 * Blocks that can be printed: a figure needs a picture; a list with too few items, a comparison
 * whose cells do not match its columns, a stat whose value is wider than its card, a call to
 * action that is not last, and every block past the ninth are removed or clipped.
 */
export function normalizeBlocks(blocks: readonly Block[], imageCount = 0): Block[] {
  const out: Block[] = []
  for (const raw of blocks) {
    const block = structuredClone(raw)
    switch (block.type) {
      case 'figure':
        if (imageCount < 1) continue
        break
      case 'statRow': {
        block.items = block.items.slice(0, 8)
        const inner = statLayout(block).inner
        block.items = block.items.filter(
          (i) =>
            textWidth(i.value, spec('statValue')) <= inner &&
            !hasOverlongWord(i.label, inner, spec('statLabel'))
        )
        if (block.items.length < 2) continue
        break
      }
      case 'twoColumn':
        if (block.columns.length !== 2) continue
        break
      case 'steps':
      case 'howItWorks':
        block.items = block.items.slice(0, 5)
        if (block.items.length < 3) continue
        if (block.type === 'howItWorks') block.title ||= 'How it works'
        break
      case 'cards':
      case 'audience':
      case 'features': {
        const max = block.type === 'features' ? 6 : 4
        block.items = block.items.slice(0, max)
        if (block.items.length < (block.type === 'features' ? 3 : 2)) continue
        if (block.type === 'audience') block.title ||= 'Who it is for'
        if (block.type === 'features') block.title ||= 'Key features'
        break
      }
      case 'quote':
        block.kind = 'quote'
        break
      case 'availability':
        block.label ||= 'Availability'
        break
      case 'researchMeta':
        if (!block.authors && !block.venue) continue
        break
      case 'newsSummary':
        block.sentences = block.sentences.slice(0, 3)
        if (block.sentences.length < 2) continue
        break
      case 'comparison': {
        block.columns = block.columns.slice(0, 3)
        const n = block.columns.length
        block.rows = block.rows.filter((r) => r.cells.length === n).slice(0, 4)
        if (n < 2 || block.rows.length < 2) continue
        break
      }
      case 'bulletList':
      case 'whatThisEnables':
        block.items = block.items.slice(0, 6)
        if (block.items.length < 2) continue
        if (block.type === 'whatThisEnables') block.title ||= 'What this enables'
        break
      case 'cta':
        if (raw !== blocks[blocks.length - 1]) continue
        break
    }
    out.push(block)
  }
  return out.slice(0, CONT.maxBlocks)
}

const stackHeight = (blocks: readonly Block[]) =>
  blocks.reduce((n, b) => n + blockHeight(b), 0) + CONT.gap * Math.max(blocks.length - 1, 0)

/**
 * The page's blocks stacked from CONT.top. Blocks over the page's height are dropped in DROP_ORDER
 * (the last of a type first); leftover space is handed out as extra gap between blocks (each capped
 * at CONT.gapCap), then as each block's own padding or item spacing, so a slightly short page still
 * ends at the foot of the page instead of leaving white above the footer.
 */
export function layoutBlocks(
  blocks: readonly Block[],
  imageCount = 0,
  top: number = CONT.top
): BlockLayout {
  const space = CONT.bottom - top
  let kept = normalizeBlocks(blocks, imageCount)
  const dropped: Block[] = []
  while (kept.length > 1 && stackHeight(kept) > space) {
    const type = DROP_ORDER.find((t) => kept.some((b) => b.type === t))!
    const at = kept.map((b) => b.type).lastIndexOf(type)
    dropped.push(kept[at])
    kept = kept.filter((_, i) => i !== at)
  }
  const natural = stackHeight(kept)
  const slack = Math.max(space - natural, 0)
  const gaps = Math.max(kept.length - 1, 0)
  const gapExtra = gaps ? Math.min(CONT.gapCap, slack / gaps) : 0
  const rest = slack - gapExtra * gaps
  const stretch = kept.map(maxStretch)
  const room = stretch.reduce((a, v) => a + v, 0)
  const f = room > 0 ? Math.min(1, rest / room) : 0
  let y = top
  const placed = kept.map((block, i): Placed => {
    const extra = stretch[i] * f
    const h = blockHeight(block, extra)
    const at = { block, y, h, extra }
    y += h + CONT.gap + gapExtra
    return at
  })
  const bottom = placed.length ? placed[placed.length - 1].y + placed[placed.length - 1].h : top
  return {
    placed,
    dropped,
    natural,
    naturalFill: Math.min(natural / space, 1),
    fill: Math.min((bottom - top) / space, 1),
  }
}

// ------------------------------------------------------------------- fields

/** One text of a block: where it is, the room it has and who holds it, for budgets, fit and checks. */
export type BlockField = {
  field: string
  holder: Record<string, unknown>
  key: string
  width: number
  role: BlockRole
  maxLines: number
  marks: string
  chunks: readonly string[]
}

const valueOf = (f: BlockField) => String(f.holder[f.key] ?? '')

export function fieldsOf(block: Block, i: number): BlockField[] {
  const p = `blocks[${i}]`
  const out: BlockField[] = []
  const add = (
    field: string,
    holder: object,
    key: string,
    width: number,
    role: BlockRole,
    maxLines: number,
    chunks: readonly string[] = []
  ) => {
    if (typeof (holder as Record<string, unknown>)[key] !== 'string') return
    out.push({
      field: `${p}.${field}`,
      holder: holder as Record<string, unknown>,
      key,
      width,
      role,
      maxLines,
      marks: markRoom(chunks),
      chunks,
    })
  }
  switch (block.type) {
    case 'sectionHeader':
      add('title', block, 'title', CONTENT_W, 'heading', 1)
      add('label', block, 'label', CONTENT_W, 'eyebrow', 1)
      add('lead', block, 'lead', CONTENT_W, 'lead', CONT.header.leadLines)
      break
    case 'statRow': {
      const { inner } = statLayout(block)
      block.items.forEach((item, k) => {
        add(`items[${k}].value`, item, 'value', inner, 'statValue', 1)
        add(
          `items[${k}].label`,
          item,
          'label',
          inner,
          'statLabel',
          CONT.statRow.labelLines,
          item.chunks
        )
      })
      break
    }
    case 'twoColumn': {
      const { w } = columnsLayout(block)
      block.columns.forEach((col, k) => {
        add(`columns[${k}].label`, col, 'label', w, 'label', 1)
        add(`columns[${k}].text`, col, 'text', w, 'body', CONT.twoColumn.bodyLines, col.chunks)
      })
      break
    }
    case 'steps':
    case 'howItWorks': {
      const { w, titleW } = stepsLayout(block)
      add('title', block, 'title', CONTENT_W, 'heading', 1)
      block.items.forEach((item, k) => {
        add(`items[${k}].title`, item, 'title', titleW, 'itemTitle', CONT.steps.titleLines)
        add(`items[${k}].body`, item, 'body', w, 'small', CONT.steps.bodyLines, item.chunks)
      })
      break
    }
    case 'cards':
    case 'audience':
    case 'features': {
      const { inner } = cardsLayout(block)
      add('title', block, 'title', CONTENT_W, 'heading', 1)
      block.items.forEach((item, k) => {
        add(`items[${k}].title`, item, 'title', inner, 'itemTitle', 1)
        add(`items[${k}].body`, item, 'body', inner, 'small', CONT.cards.bodyLines, item.chunks)
      })
      break
    }
    case 'callout':
    case 'quote': {
      const { w } = calloutLayout(block)
      add('text', block, 'text', w, calloutRole(block), CONT.callout.textLines, block.chunks)
      add('label', block, 'label', w, 'calloutLabel', 1)
      add('attribution', block, 'attribution', w, 'attribution', 1)
      break
    }
    case 'comparison': {
      const widths = comparisonWidths(block.columns.length)
      const cell = CONT.comparison.cellPad * 2
      add('title', block, 'title', CONTENT_W, 'heading', 1)
      block.rows.forEach((row, r) =>
        row.cells.forEach((_, k) =>
          add(
            `rows[${r}].cells[${k}]`,
            row.cells as unknown as object,
            String(k),
            (widths[k] ?? widths[0]) - cell,
            k ? 'tableCell' : 'tableFirst',
            CONT.comparison.cellLines
          )
        )
      )
      break
    }
    case 'bulletList':
    case 'whatThisEnables': {
      const { w } = listLayout(block)
      add('title', block, 'title', CONTENT_W, 'heading', 1)
      block.items.forEach((_, k) =>
        add(
          `items[${k}]`,
          block.items as unknown as object,
          String(k),
          w,
          'body',
          CONT.list.itemLines,
          k === block.items.length - 1 ? block.chunks : []
        )
      )
      break
    }
    case 'figure':
      add('caption', block, 'caption', CONTENT_W, 'caption', CONT.figure.captionLines)
      break
    case 'roadmap':
    case 'availability': {
      const { w } = roadmapLayout(block)
      add('text', block, 'text', w, 'small', CONT.roadmap.lines)
      add('label', block, 'label', CONT.roadmap.labelW, 'label', 1)
      break
    }
    case 'cta': {
      const { textW } = ctaLayout(block)
      add('text', block, 'text', textW, 'ctaText', 1)
      add('button', block, 'button', CONT.cta.buttonMaxW - CONT.cta.buttonPadX * 2, 'ctaButton', 1)
      break
    }
    case 'plainAbstract':
      add('text', block, 'text', CONTENT_W, 'body', CONT.abstract.lines, block.chunks)
      add('label', block, 'label', CONTENT_W, 'label', 1)
      break
    case 'researchMeta':
      for (const f of metaFields(block))
        add(
          f.key,
          block,
          f.key,
          f.w - 8,
          'body',
          f.key === 'year' ? 1 : CONT.meta.lines,
          block.chunks
        )
      break
    case 'keyFigure': {
      const { labelW } = keyFigureLayout(block)
      add('value', block, 'value', CONTENT_W / 2, 'keyValue', 1)
      add('label', block, 'label', labelW, 'keyLabel', CONT.keyFigure.labelLines, block.chunks)
      break
    }
    case 'metricVsBaseline': {
      const { half } = metricLayout(block)
      add('metric', block, 'metric', CONTENT_W - CONT.metric.pad * 2, 'label', 1)
      add('value', block, 'value', half - 8, 'statValue', 1)
      add('baseline', block, 'baseline', half - 8, 'statValue', 1)
      add('baselineLabel', block, 'baselineLabel', half - 8, 'caption', 1)
      break
    }
    case 'newsSummary': {
      const { w } = newsLayout(block)
      add('date', block, 'date', w, 'label', 1)
      block.sentences.forEach((_, k) =>
        add(
          `sentences[${k}]`,
          block.sentences as unknown as object,
          String(k),
          w,
          'lead',
          CONT.news.lines,
          block.chunks
        )
      )
      break
    }
  }
  return out
}

/** Every text field of the page's blocks. */
export const pageFields = (blocks: readonly Block[]) => blocks.flatMap(fieldsOf)

export type BudgetIssue = { field: string; lines: number; max: number }

/** Fields over their line budget (or with a word wider than the frame). */
export function blocksOverBudget(blocks: readonly Block[]): BudgetIssue[] {
  const issues: BudgetIssue[] = []
  for (const f of pageFields(blocks)) {
    const value = valueOf(f)
    if (!value.trim()) continue
    const lines = lineCount(value + f.marks, f.width, spec(f.role))
    if (hasOverlongWord(value, f.width, spec(f.role)))
      issues.push({ field: f.field, lines: 99, max: f.maxLines })
    else if (lines > f.maxLines) issues.push({ field: f.field, lines, max: f.maxLines })
  }
  return issues
}

/** Points by which the page's stack is taller than the page (0 when it fits). */
export function heightOverrun(
  blocks: readonly Block[],
  imageCount = 0,
  top: number = CONT.top
): number {
  const kept = normalizeBlocks(blocks, imageCount)
  return Math.max(Math.ceil(stackHeight(kept) - (CONT.bottom - top)), 0)
}

/**
 * The page's blocks made to fit without the model: over-long text is cut at a sentence or word,
 * blocks that cannot be printed are removed, and blocks over the page's height are dropped, lowest
 * priority first. Returns what was done, for reviewer notes.
 */
export function fitBlocks(
  blocks: readonly Block[],
  imageCount = 0,
  top: number = CONT.top
): { blocks: Block[]; notes: string[] } {
  const notes: string[] = []
  const next = normalizeBlocks(blocks, imageCount)
  if (next.length < blocks.length)
    notes.push('Blocks that could not be printed as written were removed.')
  next.forEach((block, i) => {
    for (const f of fieldsOf(block, i)) {
      const value = valueOf(f)
      if (!value) continue
      const out = trimToLines(value, f.width, spec(f.role), f.maxLines, f.marks)
      if (out.cut) {
        f.holder[f.key] = out.text
        notes.push(`${f.field} was shortened to fit its space.`)
      }
    }
  })
  const normalized = normalizeBlocks(next, imageCount)
  const laid = layoutBlocks(normalized, imageCount, top)
  if (laid.dropped.length)
    notes.push(
      `${laid.dropped.map((b) => b.type).join(', ')} ${laid.dropped.length === 1 ? 'block was' : 'blocks were'} dropped: the page was too tall.`
    )
  return { blocks: laid.placed.map((p) => p.block), notes }
}

/** Slot budgets for the prompt's "length per slot" lines, derived from the geometry. */
export function blockSlotBudgets(): SlotBudget[] {
  const cpl = (w: number, role: BlockRole) => charsPerLine(w, spec(role))
  const half = evenW(2, CONT.twoColumn.gap)
  const third = evenW(3, CONT.cards.gap) - CONT.cards.pad * 2
  const card = (evenW(2, CONT.cards.gap) - CONT.cards.pad * 2 + third) / 2
  const stat = evenW(4, CONT.statRow.gap)
  return [
    { name: 'sectionHeader.title', maxChars: 56 },
    {
      name: 'sectionHeader.lead',
      maxLines: CONT.header.leadLines,
      charsPerLine: cpl(CONTENT_W, 'lead'),
    },
    { name: 'statRow.items[].value', maxChars: 12 },
    {
      name: 'statRow.items[].label',
      maxLines: CONT.statRow.labelLines,
      charsPerLine: cpl(stat, 'statLabel'),
    },
    {
      name: 'twoColumn.columns[].text',
      maxLines: CONT.twoColumn.bodyLines,
      charsPerLine: cpl(half, 'body') - 2,
    },
    { name: 'steps.items[].title', maxChars: 34 },
    {
      name: 'steps.items[].body',
      maxLines: CONT.steps.bodyLines,
      charsPerLine: cpl(CONTENT_W - CONT.steps.numberW - CONT.steps.titleW, 'small') - 2,
    },
    { name: 'cards.items[].title', maxChars: 34 },
    {
      name: 'cards.items[].body',
      maxLines: CONT.cards.bodyLines - 1,
      charsPerLine: cpl(card, 'small') - 2,
    },
    {
      name: 'callout.text',
      maxLines: CONT.callout.textLines,
      charsPerLine: cpl(CONTENT_W - CONT.callout.padX * 2 - CONT.callout.bar, 'calloutText') - 2,
    },
    { name: 'comparison.rows[].cells[]', maxChars: 56 },
    {
      name: 'bulletList.items[]',
      maxLines: CONT.list.itemLines,
      charsPerLine: cpl(CONTENT_W - CONT.list.indent, 'body') - 2,
    },
    {
      name: 'roadmap.text',
      maxLines: CONT.roadmap.lines,
      charsPerLine: cpl(CONTENT_W - CONT.roadmap.padX * 2 - CONT.roadmap.labelW, 'small'),
    },
  ]
}

// ------------------------------------------------------------- chunks and text

/** The objects of a block that carry their own `chunks`. */
export function chunkHolders(block: Block): { chunks: string[] }[] {
  switch (block.type) {
    case 'statRow':
    case 'steps':
    case 'howItWorks':
    case 'cards':
    case 'audience':
    case 'features':
      return block.items as { chunks: string[] }[]
    case 'twoColumn':
      return block.columns
    case 'callout':
    case 'quote':
    case 'comparison':
    case 'bulletList':
    case 'whatThisEnables':
    case 'plainAbstract':
    case 'researchMeta':
    case 'keyFigure':
    case 'metricVsBaseline':
    case 'newsSummary':
      return [block]
    default:
      return []
  }
}

/** The chunk ids a block cites, in order of first mention without repeats. */
export const blockChunks = (block: Block): string[] => [
  ...new Set(chunkHolders(block).flatMap((h) => h.chunks)),
]

/** Chunk ids of a page's blocks. */
export const blocksChunks = (blocks: readonly Block[]): string[] => [
  ...new Set(blocks.flatMap(blockChunks)),
]

/** The text units of a block, each with the chunks that support it. */
export function blockTexts(block: Block): { field: string; text: string; chunks: string[] }[] {
  switch (block.type) {
    case 'sectionHeader':
      return [block.lead ?? ''].filter(Boolean).map((t) => ({ field: 'lead', text: t, chunks: [] }))
    case 'statRow':
      return block.items.map((s, k) => ({
        field: `items[${k}]`,
        text: `${s.value} ${s.label}`,
        chunks: s.chunks,
      }))
    case 'twoColumn':
      return block.columns.map((c, k) => ({
        field: `columns[${k}]`,
        text: c.text,
        chunks: c.chunks,
      }))
    case 'steps':
    case 'howItWorks':
    case 'cards':
    case 'audience':
    case 'features':
      return block.items.map((s, k) => ({
        field: `items[${k}]`,
        text: `${s.title}. ${s.body}`,
        chunks: s.chunks,
      }))
    case 'callout':
    case 'quote':
      return [{ field: 'text', text: block.text, chunks: block.chunks }]
    case 'comparison':
      return [
        {
          field: 'rows',
          text: block.rows.map((r) => r.cells.join(' ')).join('. '),
          chunks: block.chunks,
        },
      ]
    case 'bulletList':
    case 'whatThisEnables':
      return [{ field: 'items', text: block.items.join('. '), chunks: block.chunks }]
    case 'roadmap':
    case 'availability':
      return [{ field: 'text', text: block.text, chunks: [] }]
    case 'plainAbstract':
      return [{ field: 'text', text: block.text, chunks: block.chunks }]
    case 'researchMeta':
      return [
        {
          field: 'meta',
          text: [block.authors, block.venue, block.year].filter(Boolean).join(' '),
          chunks: block.chunks,
        },
      ]
    case 'keyFigure':
      return [{ field: 'value', text: `${block.value} ${block.label}`, chunks: block.chunks }]
    case 'metricVsBaseline':
      return [
        {
          field: 'metric',
          text: `${block.metric} ${block.value} ${block.baseline}`,
          chunks: block.chunks,
        },
      ]
    case 'newsSummary':
      return [
        {
          field: 'sentences',
          text: [block.date, ...block.sentences].filter(Boolean).join(' '),
          chunks: block.chunks,
        },
      ]
    default:
      return []
  }
}

/** Every client-facing string of a page's blocks with its field. */
export function blockCopy(blocks: readonly Block[]): [field: string, value: string][] {
  return blocks.flatMap((block, i) =>
    fieldsOf(block, i)
      .map((f): [string, string] => [f.field, valueOf(f)])
      .filter(([, v]) => v.trim())
  )
}

/** Drops chunk ids the application never supplied; reports whether any was dropped. */
export function sanitizeBlocks(blocks: readonly Block[], allowed: ReadonlySet<string>) {
  let dropped = false
  const next = structuredClone(blocks) as Block[]
  for (const block of next)
    for (const holder of chunkHolders(block))
      holder.chunks = holder.chunks.filter((id) => allowed.has(id) || ((dropped = true), false))
  return { blocks: next, dropped }
}

// ---------------------------------------------------------------- validation

/** What the brief already says, as the checks need it. */
export type BriefFacts = {
  headline: string
  subhead: string
  challenge: { text: string }
  solution: { text: string }
  steps: { title: string; body: string }[]
  capabilities: { title: string; body: string }[]
  results: { value: string; label: string }[]
  roadmap?: string
  cta?: { text: string; button: string } | undefined
  /** Statements of the entry's earlier continuation pages, so a later page does not repeat them. */
  earlier?: string[]
}

/** The brief's statements, one string each, for the repeat check and the prompt. */
export function briefStatements(brief: BriefFacts): string[] {
  return [
    brief.headline,
    brief.subhead,
    brief.challenge.text,
    brief.solution.text,
    ...brief.steps.map((s) => `${s.title}. ${s.body}`),
    ...brief.capabilities.map((c) => `${c.title}. ${c.body}`),
    ...brief.results.map((r) => `${r.value} ${r.label}`),
    brief.roadmap ?? '',
    brief.cta?.text ?? '',
    ...(brief.earlier ?? []),
  ].filter((s) => s.trim())
}

const norm = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const wordsOf = (value: string, min: number) =>
  new Set(
    norm(value)
      .split(' ')
      .filter((w) => w.length >= min || /\d/.test(w))
  )

/** The share of the smaller word set that the other contains: 1 when one text restates the other. */
export function overlap(a: string, b: string, minWords = 5): number {
  const A = wordsOf(a, 4)
  const B = wordsOf(b, 4)
  if (A.size < minWords || B.size < minWords) return 0
  let same = 0
  for (const w of A) if (B.has(w)) same++
  return same / Math.min(A.size, B.size)
}

/** Length of the longest common subsequence of two type lists. */
function commonRun(a: readonly string[], b: readonly string[]) {
  const t = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0))
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      t[i][j] = a[i - 1] === b[j - 1] ? t[i - 1][j - 1] + 1 : Math.max(t[i - 1][j], t[i][j - 1])
  return t[a.length][b.length]
}

export type BlockProblem = {
  code:
    | 'too_few_blocks'
    | 'too_few_types'
    | 'type_repeated'
    | 'starts_like_brief'
    | 'same_sequence_as_brief'
    | 'repeats_brief'
    | 'figure_without_image'
    | 'cta_not_last'
    | 'comparison_shape'
    | 'uncited'
    | 'unsupported_number'
    | 'quote_not_in_source'
    | 'meta_not_in_source'
    | 'missing_type_section'
    | 'source_talk'
  field: string
  detail?: string
}

/**
 * What is wrong with the order and mix of block types alone: too few blocks or kinds, a type used
 * too often, a call to action that is not last, and anything that reads as the brief again (the
 * same opening, or the same order of bands).
 */
export function structureProblems(types: readonly BlockType[]): BlockProblem[] {
  const found: BlockProblem[] = []
  if (types.length < CONT.minBlocks)
    found.push({
      code: 'too_few_blocks',
      field: 'blocks',
      detail: `need at least ${CONT.minBlocks}`,
    })
  if (new Set(types).size < CONT.minTypes)
    found.push({
      code: 'too_few_types',
      field: 'blocks',
      detail: `use at least ${CONT.minTypes} different block types`,
    })
  for (const type of BLOCK_TYPES)
    if (types.filter((t) => t === type).length > MAX_PER_TYPE[type])
      found.push({
        code: 'type_repeated',
        field: 'blocks',
        detail: `${type} at most ${MAX_PER_TYPE[type]} time${MAX_PER_TYPE[type] === 1 ? '' : 's'}`,
      })
  if (
    types[0] === 'cta' ||
    types[0] === 'roadmap' ||
    (types[0] === 'statRow' && types[1] === 'twoColumn')
  )
    found.push({
      code: 'starts_like_brief',
      field: 'blocks[0]',
      detail: 'open with a different block than the brief does (stats, then two columns)',
    })
  if (commonRun(types, BRIEF_SEQUENCE) >= 4)
    found.push({
      code: 'same_sequence_as_brief',
      field: 'blocks',
      detail: `do not follow the brief's order ${BRIEF_SEQUENCE.join(', ')}`,
    })
  types.forEach((t, i) => {
    if (t === 'cta' && i !== types.length - 1)
      found.push({ code: 'cta_not_last', field: `blocks[${i}]` })
  })
  return found
}

const ORDER_CODES = new Set(['starts_like_brief', 'same_sequence_as_brief', 'cta_not_last'])

/**
 * Corrects an order that reads as the brief again without changing any block: the fewest moves of
 * one block to another place (at most three; a call to action stays last) that leave no order
 * problem. Returns the blocks unchanged when they are already fine and null when no such moves help.
 */
export function correctOrder(blocks: readonly Block[]): Block[] | null {
  const bad = (list: readonly Block[]) =>
    structureProblems(list.map((b) => b.type)).some((p) => ORDER_CODES.has(p.code))
  if (!bad(blocks)) return [...blocks]
  const pinned = blocks.at(-1)?.type === 'cta' ? 1 : 0
  const movable = blocks.length - pinned
  const moves = (list: Block[]): Block[][] => {
    const out: Block[][] = []
    for (let from = 0; from < movable; from++)
      for (let to = 0; to < movable; to++) {
        if (from === to) continue
        const next = [...list]
        const [moved] = next.splice(from, 1)
        next.splice(to, 0, moved)
        out.push(next)
      }
    return out
  }
  let level: Block[][] = [[...blocks]]
  for (let depth = 0; depth < 3; depth++) {
    level = level.flatMap(moves)
    const found = level.find((l) => !bad(l))
    if (found) return found
  }
  return null
}

const figures = (value: string) =>
  (value.match(/\d[\d.,]*/g) ?? []).map((n) => n.replace(/[.,]+$/, '').replaceAll(',', ''))

/** Talk about the evidence itself, which is never client copy. */
const SOURCE_TALK =
  /\b(?:the\s+sources?|(?:source|document)s?\s+(?:state|say|show|mention|provide|contain)s?|case\s+study\s+(?:does|do|doesn't|did)|chunks?|not\s+stated|no\s+information)\b|\[/i

/**
 * What the model must fix on a retry. Structure: at least CONT.minBlocks blocks of CONT.minTypes
 * kinds, each type within MAX_PER_TYPE, a call to action only last, no figure without a picture.
 * Not the brief again: the page must not open with the brief's first two bands, must not follow
 * the brief's order of bands, and no block may restate a brief statement. Evidence (when there is
 * any): every block with facts cites chunks, its figures appear in them and a quotation is in them.
 */
export function validateBlocks(
  blocks: readonly Block[],
  evidence: ReadonlyMap<string, string>,
  brief?: BriefFacts,
  imageCount = 0,
  contentType: ContentType = 'case_study'
): BlockProblem[] {
  const found: BlockProblem[] = [...structureProblems(blocks.map((b) => b.type))]
  if (
    contentType !== 'case_study' &&
    !blocks.some((b) => TYPE_SECTIONS[contentType].includes(b.type))
  )
    found.push({
      code: 'missing_type_section',
      field: 'blocks',
      detail: `a ${contentType} page uses at least one of ${TYPE_SECTIONS[contentType].join(', ')}`,
    })
  blocks.forEach((block, i) => {
    if (block.type === 'figure' && imageCount < 1)
      found.push({ code: 'figure_without_image', field: `blocks[${i}]` })
  })
  blocks.forEach((block, i) => {
    if (
      block.type === 'comparison' &&
      block.rows.some((r) => r.cells.length !== block.columns.length)
    )
      found.push({ code: 'comparison_shape', field: `blocks[${i}].rows` })
  })
  for (const [field, value] of blockCopy(blocks))
    if (SOURCE_TALK.test(value))
      found.push({ code: 'source_talk', field, detail: value.slice(0, 60) })

  if (brief) {
    const said = briefStatements(brief)
    blocks.forEach((block, i) => {
      if (block.type === 'cta' && brief.cta && norm(block.text) === norm(brief.cta.text))
        found.push({
          code: 'repeats_brief',
          field: `blocks[${i}].text`,
          detail: "the brief's call to action",
        })
      for (const unit of blockTexts(block)) {
        const hit = said.find(
          (s) =>
            overlap(
              unit.text,
              s,
              ['statRow', 'keyFigure', 'metricVsBaseline'].includes(block.type) ? 2 : 5
            ) >= 0.6
        )
        if (hit)
          found.push({
            code: 'repeats_brief',
            field: `blocks[${i}].${unit.field}`,
            detail: hit.slice(0, 60),
          })
      }
    })
  }

  if (!evidence.size) return found
  blocks.forEach((block, i) => {
    for (const unit of blockTexts(block)) {
      if (
        block.type === 'sectionHeader' ||
        block.type === 'roadmap' ||
        block.type === 'availability'
      )
        continue
      const field = `blocks[${i}].${unit.field}`
      if (!unit.chunks.length) {
        found.push({ code: 'uncited', field })
        continue
      }
      const cited = unit.chunks.map((id) => evidence.get(id) ?? '').join('\n')
      const have = new Set(figures(cited))
      const missing = [...new Set(figures(unit.text).filter((n) => !have.has(n)))]
      if (missing.length)
        found.push({ code: 'unsupported_number', field, detail: missing.join(', ') })
      if (block.type === 'researchMeta') {
        const haystack = norm(cited)
        for (const v of [block.authors, block.venue, block.year])
          if (v && !haystack.includes(norm(v)))
            found.push({ code: 'meta_not_in_source', field, detail: v.slice(0, 60) })
      }
      if (block.type === 'quote' || (block.type === 'callout' && block.kind === 'quote')) {
        const quote = norm(block.text)
        if (quote && !norm(cited).includes(quote))
          found.push({ code: 'quote_not_in_source', field, detail: block.text.slice(0, 60) })
      }
    }
  })
  return found
}
