import { z } from 'zod'
import { charsPerLine, lineCount, trimToLines } from './measure.ts'
import { BLOCK_TYPE, CONTENT_W, COVER, PAGE_HEAD, type TYPE } from './tokens.ts'
import {
  blockSchema,
  blocksChunks,
  blocksOverBudget,
  evidenceTagSchema,
  fitBlocks,
  layoutBlocks,
  pageHead,
  pageTop,
  sanitizeBlocks,
  splitLead,
  validateBlocks,
  blockSlotBudgets,
  type BlockProblem,
  type BriefFacts,
} from './blocks.ts'
import type { SlotBudget } from '../copy_rules.ts'

/**
 * What the portfolio pipeline's model calls return, and how it is checked against the
 * template's slot budgets. The model writes structured content, never canvas JSON;
 * `compose.ts` lays it out. Browser-safe.
 */
/** Keys whose value may be undefined become optional, so hand-written content need not list them. */
type Loose<T> = { [K in keyof T as undefined extends T[K] ? K : never]?: T[K] } & {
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

// ----------------------------------------------------------------------- plan

/**
 * The most continuation pages one entry may have after its brief. The pipeline derives the real
 * number per entry from the sources (`continuation_plan.ts`); this is the ceiling of any depth.
 */
export const MAX_CONTINUATION_PAGES = 4

/** An entry of a plan stored before `continuationPages`: `continuation: true` is one page, false none. */
const legacyPlanEntry = (value: unknown) => {
  if (!value || typeof value !== 'object' || !('continuation' in value)) return value
  const { continuation, ...rest } = value as Record<string, unknown>
  if ((rest as { continuationPages?: unknown }).continuationPages !== undefined) return rest
  return { ...rest, continuationPages: continuation ? 1 : 0 }
}

const planEntryObject = z.object({
  /** One line of the entry page's heading. */
  title: text(60),
  /** The tag beside the section number: "Service design". */
  category: text(40),
  purpose: text(300),
  questions: z.array(text(200)).min(2).max(5),
  keyTerms: z.array(text(60)).max(6).default([]),
  wantsImages: z.boolean().default(false),
  /**
   * How many continuation pages the entry is planned to have, 0 to MAX_CONTINUATION_PAGES. The
   * pipeline lowers it to what the entry's retrieved sources can fill, and the writer drops a page
   * that cannot fill.
   */
  continuationPages: z
    .number()
    .int()
    .min(0)
    .transform((n) => Math.min(n, MAX_CONTINUATION_PAGES))
    .default(0),
})
/** An old plan's `continuation: boolean` is read as 0 or 1 `continuationPages`. */
export const planEntrySchema = z.preprocess(legacyPlanEntry, planEntryObject)
/** `continuationPages` is optional in the type so hand-written plans need not list it: absent means 0. */
export type PlanEntry = Omit<Loose<z.infer<typeof planEntryObject>>, 'continuationPages'> & {
  continuationPages?: number
}

export const portfolioPlanSchema = z.object({
  /** The cover's title: three composed lines. */
  title: text(80),
  eyebrow: optional(40),
  thesis: text(400),
  audience: text(200),
  entries: z.array(planEntrySchema).min(1).max(8),
  coverageGaps: z.array(text(300)).max(10).default([]),
})
export type PortfolioPlan = Omit<Loose<z.infer<typeof portfolioPlanSchema>>, 'entries'> & {
  entries: PlanEntry[]
}

// ---------------------------------------------------------------------- brief

export { evidenceTagSchema }

export const briefPageSchema = z.object({
  /** Entry heading, used by the page strip and regenerate. */
  title: text(60),
  /** "Trade and customs", used in the eyebrow. */
  category: text(40),
  headline: text(70),
  subhead: text(200),
  results: z
    .array(
      z.object({
        value: text(16),
        label: text(70),
        evidence: evidenceTagSchema,
        chunks: ids,
      })
    )
    .max(3)
    .default([]),
  challenge: z.object({ text: text(420), chunks: ids }),
  solution: z.object({ text: text(420), chunks: ids }),
  steps: z
    .array(z.object({ title: text(30), body: text(110), chunks: ids }))
    // Normalised, not refused: a model's 2 or 5 steps must not fail the whole call.
    .transform((a) => (a.length < 3 ? [] : a.slice(0, 4)))
    .default([]),
  capabilities: z
    .array(z.object({ title: text(40), body: text(130), chunks: ids }))
    .transform((a) => (a.length < 2 ? [] : a.slice(0, 3)))
    .default([]),
  roadmap: optional(160),
  cta: z
    .object({ text: text(70), button: text(24) })
    .nullish()
    .transform((v) => v ?? undefined),
  /** Caveats behind the evidence tags: not chunk references. */
  footnotes: z
    .array(z.object({ text: text(200) }))
    .max(3)
    .default([]),
  illustration: z.object({
    subject: text(200),
    scene: text(400),
    objects: z.array(text(60)).max(6).default([]),
  }),
  /** One line for the entries written after this one; never part of the layout. */
  summary: text(300),
  reviewer_notes: z.array(text(300)).max(8).default([]),
})
export type BriefPage = Loose<z.infer<typeof briefPageSchema>>

// --------------------------------------------------------------- continuation

export {
  blockSchema,
  BLOCK_TYPES,
  CONTENT_TYPES,
  type Block,
  type BlockType,
  type ContentType,
} from './blocks.ts'
import { CONTENT_TYPES, type Block } from './blocks.ts'

/**
 * The continuation page: a compact header (entry number, category, title) and an ordered list of
 * typed blocks the writer chose from the block library (`blocks.ts`).
 */
export const continuationPageSchema = z.object({
  title: text(60),
  category: text(40),
  /** What the entry is, classified by the writer from the sources; the page follows that type's sections. */
  contentType: z.enum(CONTENT_TYPES).optional(),
  /** The paragraph under the headline; without it a first section header's `lead` takes its place. */
  lead: optional(260),
  blocks: z.array(blockSchema).min(1).max(12),
  /** One line for the entries written after this one; never part of the layout. */
  summary: text(300),
  reviewer_notes: z.array(text(300)).max(8).default([]),
})
export type ContinuationPage = Omit<Loose<z.infer<typeof continuationPageSchema>>, 'blocks'> & {
  blocks: Block[]
}

/**
 * What the pipeline stores per entry: its brief and its continuation pages in reading order. An
 * entry stored with the single `continuation` page is read as one entry in `continuations`.
 */
const entryPageObject = briefPageSchema.extend({
  continuations: z.array(continuationPageSchema).max(MAX_CONTINUATION_PAGES).default([]),
})
export const entryPageSchema = z.preprocess(legacyEntryPage, entryPageObject)
export type EntryPage = BriefPage & { continuations?: ContinuationPage[] }

/** The entry as `entryPageSchema` reads it: the old `continuation` object becomes `continuations`. */
function legacyEntryPage(value: unknown) {
  if (!value || typeof value !== 'object' || !('continuation' in value)) return value
  const { continuation, ...rest } = value as Record<string, unknown>
  const have = (rest as { continuations?: unknown }).continuations
  if (Array.isArray(have)) return rest
  return { ...rest, continuations: continuation ? [continuation] : [] }
}

/**
 * Stored content read back as an entry of the current shape, without validating it: the old
 * `continuation` page becomes the only item of `continuations`.
 */
export function normaliseEntryPage(stored: unknown): EntryPage {
  const { continuation, continuations, ...rest } = (stored ?? {}) as Record<string, unknown>
  const list = Array.isArray(continuations)
    ? continuations
    : continuation && typeof continuation === 'object'
      ? [continuation]
      : []
  return { ...rest, continuations: list } as EntryPage
}

/** The continuation pages of an entry, in order (none when it has none). */
export const continuationsOf = (page: Pick<EntryPage, 'continuations'>): ContinuationPage[] =>
  page.continuations ?? []

export const coverPageSchema = z.object({
  eyebrow: optional(40),
  title: text(80),
  subtitle: text(400),
  reviewer_notes: z.array(text(300)).max(8).default([]),
})
export type CoverPage = Loose<z.infer<typeof coverPageSchema>>

export type CoverMeta = { label: string; value: string; secondary?: string }

// -------------------------------------------------------------------- budgets

export type { BudgetIssue } from './blocks.ts'
import type { BudgetIssue } from './blocks.ts'

/** The cover's fields over their budgets. */
export function coverOverBudget(cover: {
  eyebrow?: string
  title: string
  subtitle: string
  meta?: CoverMeta[]
}): BudgetIssue[] {
  const issues: BudgetIssue[] = []
  const add = (field: string, lines: number, max: number) => {
    if (lines > max) issues.push({ field, lines, max })
  }
  if (cover.eyebrow) add('eyebrow', lineCount(cover.eyebrow, COVER.eyebrow.w, 'eyebrow'), 1)
  const titleLines = cover.title.includes('\n')
    ? cover.title.split('\n').length
    : lineCount(cover.title, COVER.title.w, 'coverTitle')
  add('title', titleLines, COVER.title.lines)
  add(
    'subtitle',
    lineCount(cover.subtitle, COVER.subtitle.w, 'coverSubtitle'),
    COVER.subtitle.lines
  )
  cover.meta?.forEach((m, i) => {
    add(`meta[${i}].label`, lineCount(m.label, COVER.meta.w, 'metaLabel'), 1)
    add(`meta[${i}].value`, lineCount(m.value, COVER.meta.w, 'metaValue'), 2)
    if (m.secondary)
      add(`meta[${i}].secondary`, lineCount(m.secondary, COVER.meta.w, 'metaSecondary'), 2)
  })
  return issues
}

export function coverSlotBudgets(): SlotBudget[] {
  return [
    { name: 'eyebrow', maxChars: 30 },
    { name: 'title', maxLines: COVER.title.lines, charsPerLine: 20 },
    {
      name: 'subtitle',
      maxLines: COVER.subtitle.lines,
      charsPerLine: charsPerLine(COVER.subtitle.w, 'coverSubtitle'),
    },
  ]
}

/** Cover fields cut to their budgets. */
export function fitCover<T extends { eyebrow?: string; title: string; subtitle: string }>(
  cover: T
) {
  const notes: string[] = []
  const out = { ...cover }
  const cut = (
    field: string,
    value: string,
    width: number,
    role: keyof typeof TYPE,
    max: number
  ) => {
    const r = trimToLines(value, width, role, max)
    if (r.cut) notes.push(`The cover ${field} was shortened to fit its space.`)
    return r.text
  }
  if (out.eyebrow) out.eyebrow = cut('eyebrow', out.eyebrow, COVER.eyebrow.w, 'eyebrow', 1)
  out.title = cut('title', out.title, COVER.title.w, 'coverTitle', COVER.title.lines)
  out.subtitle = cut(
    'subtitle',
    out.subtitle,
    COVER.subtitle.w,
    'coverSubtitle',
    COVER.subtitle.lines
  )
  return { cover: out, notes }
}

/** Chunk ids a continuation page cites, in reading order without repeats. */
export const citedChunks = (page: Pick<ContinuationPage, 'blocks'>): string[] =>
  blocksChunks(page.blocks)

/** Fields of a continuation page over their line budget, and the page height when over the page. */
export function continuationOverBudget(page: ContinuationPage): BudgetIssue[] {
  return blocksOverBudget(page.blocks)
}

/** The continuation page's slots as budgets for the prompt's "length per slot" lines. */
export const continuationSlotBudgets = blockSlotBudgets

/**
 * A continuation page made to fit without the model: over-long text is cut, blocks that cannot
 * print are removed and blocks over the page's height are dropped, lowest priority first.
 */
export function fitContinuation(
  page: ContinuationPage,
  imageCount = 0
): { page: ContinuationPage; notes: string[] } {
  const { lead, blocks } = splitLead(page)
  const fitted = fitBlocks(blocks, imageCount, pageHead(page.title, lead).top)
  const notes = fitted.notes
  let kept = lead
  if (lead) {
    const cut = trimToLines(lead, CONTENT_W, BLOCK_TYPE.pageLead, PAGE_HEAD.leadLines)
    kept = cut.text
    if (cut.cut) notes.push('lead was shortened to fit its space.')
  }
  return { page: { ...page, ...(kept ? { lead: kept } : {}), blocks: fitted.blocks }, notes }
}

/** Drops chunk ids the application never supplied: the model may choose among ids, never create one. */
export function sanitizeContinuation(page: ContinuationPage, allowed: ReadonlySet<string>) {
  const clean = sanitizeBlocks(page.blocks, allowed)
  return { page: { ...page, blocks: clean.blocks }, dropped: clean.dropped }
}

export type ContinuationProblem = BlockProblem

/** What the model must fix on a retry; see `validateBlocks`. */
export function validateContinuation(
  page: ContinuationPage,
  evidence: ReadonlyMap<string, string>,
  brief?: BriefFacts,
  imageCount = 0
): ContinuationProblem[] {
  return validateBlocks(page.blocks, evidence, brief, imageCount, page.contentType)
}

/**
 * How full a continuation page is, 0 to 1: `natural` is the share of the page the blocks use at
 * their natural gaps; `fill` is the share after leftover space has been handed out between and
 * inside the blocks (capped), which is what prints. A page is kept at `fill` of 0.9 or more.
 */
export function continuationFill(
  page: Pick<ContinuationPage, 'blocks'> & Partial<Pick<ContinuationPage, 'title' | 'lead'>>,
  imageCount = 0
) {
  const laid =
    page.title === undefined
      ? layoutBlocks(page.blocks, imageCount)
      : layoutBlocks(splitLead(page).blocks, imageCount, pageTop({ ...page, title: page.title }))
  return {
    natural: Number(laid.naturalFill.toFixed(3)),
    fill: Number(laid.fill.toFixed(3)),
    blocks: laid.placed.length,
  }
}
