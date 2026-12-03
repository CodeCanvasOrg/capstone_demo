import { z } from 'zod'
import { EVIDENCE_KINDS, evidenceKind } from '../copy_rules.ts'
import { charsPerLine, lineCount, trimToLines } from './measure.ts'
import { COVER, type TYPE } from './tokens.ts'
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

export const planEntrySchema = z.object({
  /** One line of the entry page's heading. */
  title: text(60),
  /** The tag beside the section number: "Service design". */
  category: text(40),
  purpose: text(300),
  questions: z.array(text(200)).min(2).max(5),
  keyTerms: z.array(text(60)).max(6).default([]),
  wantsImages: z.boolean().default(false),
  /** How many detail pages the sources can fill after the brief; the writer may return fewer, never more. */
  detailPages: z.number().int().min(0).max(2).default(0),
})
/** `detailPages` is optional in the type so existing plans without it still compile: absent means 0. */
export type PlanEntry = Omit<Loose<z.infer<typeof planEntrySchema>>, 'detailPages'> & {
  detailPages?: number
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

// --------------------------------------------------------------------- detail

export const detailPageSchema = z.object({
  /** The section label: "How it works". */
  eyebrow: text(30),
  heading: text(48),
  lead: text(260),
  table: z
    .object({
      columns: z.array(text(24)).min(2).max(4),
      rows: z
        .array(z.object({ cells: z.array(text(160)).min(2).max(4), chunks: ids }))
        .min(2)
        .max(5),
    })
    .nullish()
    .transform((v) => v ?? undefined),
  cardsTitle: optional(48),
  cards: z
    .array(z.object({ title: text(40), body: text(180), chunks: ids }))
    .nullish()
    // Normalised, not refused: 4 or 5 cards become 3, 7 or more become 6, under 3 is dropped.
    .transform((v) =>
      !v?.length
        ? undefined
        : v.length >= 6
          ? v.slice(0, 6)
          : v.length >= 3
            ? v.slice(0, 3)
            : undefined
    ),
  callout: z
    .object({ title: text(40), body: text(260) })
    .nullish()
    .transform((v) => v ?? undefined),
  reviewer_notes: z.array(text(300)).max(8).default([]),
})
export type DetailPage = Loose<z.infer<typeof detailPageSchema>>

/** What the pipeline stores per entry: its brief and 0 to 2 detail pages. */
export const entryPageSchema = briefPageSchema.extend({
  details: z.array(detailPageSchema).max(2).default([]),
})
export type EntryPage = BriefPage & { details: DetailPage[] }

export const coverPageSchema = z.object({
  eyebrow: optional(40),
  title: text(80),
  subtitle: text(400),
  reviewer_notes: z.array(text(300)).max(8).default([]),
})
export type CoverPage = Loose<z.infer<typeof coverPageSchema>>

export type CoverMeta = { label: string; value: string; secondary?: string }

// -------------------------------------------------------------------- budgets

export type BudgetIssue = { field: string; lines: number; max: number }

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
