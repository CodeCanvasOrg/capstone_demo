import { countTokens } from 'gpt-tokenizer'
import config from '#config/open_router'
import OpenRouterService from '#services/open_router_service'
import type { SourceChunk } from '#services/documents/chunk_metadata_service'
import {
  enforceBrandName,
  stripGapSentences,
  stripInlineCitations,
} from '../../../../shared/canvas/copy_rules.ts'
import { wordCount } from '../../../../shared/canvas/fit.ts'
import {
  coverOverBudget,
  fitCover,
  type BriefPage,
  type CoverPage,
  type DetailPage,
  type EntryPage,
  type PlanEntry,
} from '../../../../shared/canvas/portfolio/content.ts'
import {
  briefOverBudget,
  fitBrief,
  withoutResults,
} from '../../../../shared/canvas/portfolio/compose_brief.ts'
import { detailOverBudget, fitDetail } from '../../../../shared/canvas/portfolio/compose_detail.ts'
import {
  sanitizeBrief,
  sanitizeDetail,
  validateBrief,
  validateDetail,
  type CopyProblem,
} from '../../../../shared/canvas/portfolio/quality.ts'
import type { CanvasOptions } from '../../../../shared/canvas/options.ts'
import {
  briefSystem,
  condenseCorrective,
  coverSystem,
  detailPageLimit,
  detailSystem,
  problemCorrective,
  sourcesText,
} from './portfolio_prompts.ts'

/** Model rounds a page may spend repairing structure and citations before the fixes below apply. */
const ROUNDS = 2

/**
 * The brief is laid out with its picture card; the writer cannot know yet whether the picture is
 * generated or taken from the sources, so it writes for the tighter layout.
 */
const HAS_IMAGE = true

export type WriteContext = {
  title: string
  thesis: string
  audience: string
  /** Every planned entry, titles and purposes only, so entries do not repeat each other. */
  outline: { title: string; purpose: string }[]
  options: CanvasOptions
  /** The brand's name as it must be written everywhere; other spellings are corrected. */
  brand?: string
  guard: () => Promise<void>
}

export type Earlier = { entry: number; title: string; summary: string }

export type Written = {
  page: EntryPage
  /** Model calls this entry took. */
  attempts: number
  tokens: number
  notes: string[]
  /** Chunks the entry was given, to check citations against and to report. */
  supplied: SourceChunk[]
}

const evidenceOf = (chunks: readonly SourceChunk[]) =>
  new Map(chunks.map((chunk) => [chunk.id, chunk.content]))

const SKIP_KEYS = new Set(['chunks', 'evidence', 'reviewer_notes'])

/** Citation tags, gap sentences and brand spellings removed from every client-facing string. */
function tidyDeep<T>(value: T, tidy: (text: string) => string): T {
  const walk = (node: unknown, key?: string): unknown => {
    if (typeof node === 'string') return key && SKIP_KEYS.has(key) ? node : tidy(node)
    if (Array.isArray(node)) return node.map((n) => walk(n, key))
    if (node && typeof node === 'object')
      return Object.fromEntries(
        Object.entries(node).map(([k, v]) => [k, SKIP_KEYS.has(k) ? v : walk(v, k)])
      )
    return node
  }
  return walk(value) as T
}

function tidier(brand: string | undefined) {
  const gaps: string[] = []
  const tidy = (value: string) => {
    const stripped = stripGapSentences(stripInlineCitations(value))
    gaps.push(...stripped.gaps)
    return (brand ? enforceBrandName(stripped.text, brand) : stripped.text).trim()
  }
  return { tidy, gaps }
}

const withGaps = (notes: string[], gaps: string[]) =>
  [...new Set([...notes, ...gaps.map((g) => `Not in the sources: ${g}`)])].slice(0, 8)

/** A brief with the model's citation and gap talk removed, and items emptied by that dropped. */
export function cleanBrief(page: BriefPage, brand?: string): BriefPage {
  const { tidy, gaps } = tidier(brand)
  let next = tidyDeep(page, tidy)
  const all = <T extends { title: string; body: string }>(items: T[]) =>
    items.every((i) => i.title && i.body) ? items : items.filter((i) => i.title && i.body)
  const incomplete = new Set(next.results.flatMap((r, i) => (r.value && r.label ? [] : [i])))
  next = withoutResults(next, incomplete)
  next.steps = all(next.steps)
  if (next.steps.length < 3) next.steps = []
  next.capabilities = all(next.capabilities)
  if (next.capabilities.length < 2) next.capabilities = []
  next.footnotes = next.footnotes.filter((f) => f.text)
  next.roadmap = next.roadmap || undefined
  if (!next.cta?.text || !next.cta.button) next.cta = undefined
  next.reviewer_notes = withGaps(page.reviewer_notes, gaps)
  return next
}

export function cleanDetail(page: DetailPage, brand?: string): DetailPage {
  const { tidy, gaps } = tidier(brand)
  const next = tidyDeep(page, tidy)
  next.reviewer_notes = withGaps(page.reviewer_notes, gaps)
  return next
}

/** Words of source text a set of chunks holds. */
export const sourceWords = (chunks: readonly SourceChunk[]) =>
  wordCount(chunks.map((c) => c.content).join(' '))

/** Detail pages this entry will be written with: the plan's, held down by its own sources. */
export const detailsFor = (plan: PlanEntry, chunks: readonly SourceChunk[]) =>
  Math.min(plan.detailPages ?? 0, detailPageLimit(sourceWords(chunks)))

const problemNote = (problem: CopyProblem) => {
  switch (problem.code) {
    case 'source_talk':
      return `${problem.field} still talks about the sources; rewrite it.`
    case 'duplicate_step':
    case 'duplicate_capability':
      return `${problem.field} repeats an earlier title (${problem.detail}).`
    case 'uncited':
    case 'result_uncited':
      return `${problem.field} has no source; check it against the sources.`
    case 'result_no_figure':
      return `${problem.field} was removed: its value has no figure (${problem.detail}).`
    case 'unsupported_number':
      return `${problem.field} has a figure its sources do not contain (${problem.detail}); check it.`
    default:
      return `${problem.field} has a figure its sources do not contain (${problem.detail}); it was removed.`
  }
}

/**
 * The portfolio's model calls. One call writes an entry's brief from its own evidence, and one
 * more call per planned detail page; each page is cleaned, checked (copy, citations, figures) and
 * corrected; then every field is measured against its slots and at most one condense call, then a
 * deterministic cut, fits it.
 */
export default class PortfolioWriter {
  constructor(private provider = new OpenRouterService()) {}

  /** The writing model: the planner's for concise depth, the writer's otherwise. */
  model(options: CanvasOptions) {
    return options.depth === 'concise' ? config.canvasPlannerModel : config.canvasWriterModel
  }

  private base(ctx: WriteContext, plan: PlanEntry, index: number) {
    return {
      title: ctx.title,
      thesis: ctx.thesis,
      audience: ctx.audience,
      plan: ctx.outline.map((p, i) => ({ entry: i + 1, ...p })),
      entry: {
        number: index + 1,
        title: plan.title,
        category: plan.category,
        purpose: plan.purpose,
        questions: plan.questions,
        keyTerms: plan.keyTerms,
      },
    }
  }

  private noSources = (chunks: SourceChunk[]) =>
    chunks.length ? {} : { note: 'There are no sources: write from the brief and the plan.' }

  private briefUser(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    earlier: Earlier[]
  ) {
    return JSON.stringify({
      ...this.base(ctx, plan, index),
      earlierEntries: earlier,
      sources: sourcesText(chunks),
      ...this.noSources(chunks),
    })
  }

  /** What the brief already says, so a detail page adds to it. */
  private detailUser(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    brief: BriefPage,
    before: DetailPage[],
    n: number,
    total: number
  ) {
    return JSON.stringify({
      ...this.base(ctx, plan, index),
      detailPage: { number: n + 1, of: total },
      briefAlreadySays: {
        headline: brief.headline,
        subhead: brief.subhead,
        results: brief.results.map((r) => `${r.value} ${r.label}`),
        challenge: brief.challenge.text,
        solution: brief.solution.text,
        steps: brief.steps.map((s) => s.title),
        capabilities: brief.capabilities.map((c) => c.title),
      },
      earlierDetailPages: before.map((d) => ({ eyebrow: d.eyebrow, heading: d.heading })),
      sources: sourcesText(chunks),
      ...this.noSources(chunks),
    })
  }

  private async produceBrief(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    earlier: Earlier[],
    extra: string[] = []
  ) {
    const system = briefSystem()
    const user = this.briefUser(ctx, plan, index, chunks, earlier)
    const allowed = new Set(chunks.map((c) => c.id))
    const evidence = evidenceOf(chunks)
    let corrections = [...extra]
    let tokens = 0
    let calls = 0
    let page: BriefPage | undefined
    let problems: CopyProblem[] = []
    const notes: string[] = []
    for (let round = 0; round <= ROUNDS; round++) {
      const raw = await this.provider.writeCaseStudyBrief(
        { system, user, model: this.model(ctx.options), corrections },
        ctx.guard
      )
      calls++
      tokens +=
        countTokens(system) +
        countTokens(user) +
        corrections.reduce((n, c) => n + countTokens(c), 0) +
        countTokens(JSON.stringify(raw))
      const clean = sanitizeBrief(cleanBrief(raw, ctx.brand), allowed)
      page = clean.page
      problems = validateBrief(page, evidence)
      if (clean.dropped)
        notes.push('A citation pointed at a source that was not supplied and was removed.')
      if (!problems.length) break
      corrections = [
        ...extra,
        `The previous brief was:\n${JSON.stringify(page)}`,
        problemCorrective(problems, 'brief'),
      ]
    }
    // A figure the sources do not carry is never printed: its result is removed, with a note.
    const bad = new Set(
      problems
        .filter((p) => p.code.startsWith('result_'))
        .map((p) => Number(/\[(\d+)\]/.exec(p.field)![1]))
    )
    if (bad.size) page = withoutResults(page!, bad)
    for (const problem of problems) notes.push(problemNote(problem))
    page!.reviewer_notes = withGaps([...page!.reviewer_notes, ...notes], [])
    return { page: page!, calls, tokens, notes }
  }

  private async produceDetail(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    brief: BriefPage,
    before: DetailPage[],
    n: number,
    total: number,
    extra: string[] = []
  ) {
    const system = detailSystem()
    const user = this.detailUser(ctx, plan, index, chunks, brief, before, n, total)
    const allowed = new Set(chunks.map((c) => c.id))
    const evidence = evidenceOf(chunks)
    let corrections = [...extra]
    let tokens = 0
    let calls = 0
    let page: DetailPage | null = null
    let problems: CopyProblem[] = []
    const notes: string[] = []
    for (let round = 0; round <= ROUNDS; round++) {
      const raw = await this.provider.writeCaseStudyDetail(
        { system, user, model: this.model(ctx.options), corrections },
        ctx.guard
      )
      calls++
      tokens +=
        countTokens(system) +
        countTokens(user) +
        corrections.reduce((c, t) => c + countTokens(t), 0) +
        countTokens(JSON.stringify(raw))
      // The model says the evidence is not there: fewer pages, not a padded one.
      if (!raw) return { page: null, calls, tokens, notes }
      const clean = sanitizeDetail(cleanDetail(raw, ctx.brand), allowed)
      page = clean.page
      problems = validateDetail(page, evidence)
      if (clean.dropped)
        notes.push('A citation pointed at a source that was not supplied and was removed.')
      if (!problems.length) break
      corrections = [
        ...extra,
        `The previous detail page was:\n${JSON.stringify(page)}`,
        problemCorrective(problems, 'detail page'),
      ]
    }
    for (const problem of problems) notes.push(problemNote(problem))
    page!.reviewer_notes = withGaps([...page!.reviewer_notes, ...notes], [])
    return { page: page!, calls, tokens, notes }
  }

  /** A brief made to fit: one condense call when over budget, then the deterministic cut. */
  private async fitBriefPage(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    earlier: Earlier[],
    first: { page: BriefPage; calls: number; tokens: number; notes: string[] }
  ) {
    let { page } = first
    let calls = first.calls
    let tokens = first.tokens
    const notes = [...first.notes]
    const over = briefOverBudget(page, HAS_IMAGE)
    if (over.length) {
      const made = await this.produceBrief(ctx, plan, index, chunks, earlier, [
        `The brief you wrote:\n${JSON.stringify(page)}`,
        condenseCorrective(over, 'brief'),
      ])
      calls += made.calls
      tokens += made.tokens
      if (briefOverBudget(made.page, HAS_IMAGE).length < over.length) page = made.page
      notes.push(...made.notes)
    }
    const fitted = fitBrief(page, HAS_IMAGE)
    page = { ...fitted.page, reviewer_notes: withGaps(fitted.page.reviewer_notes, []) }
    page.reviewer_notes = [...new Set([...page.reviewer_notes, ...fitted.cut])].slice(0, 8)
    return { page, calls, tokens, notes: [...notes, ...fitted.cut] }
  }

  private async fitDetailPage(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    brief: BriefPage,
    before: DetailPage[],
    n: number,
    total: number,
    first: { page: DetailPage; calls: number; tokens: number; notes: string[] }
  ) {
    let { page } = first
    let calls = first.calls
    let tokens = first.tokens
    const notes = [...first.notes]
    const over = detailOverBudget(page)
    if (over.length) {
      const made = await this.produceDetail(ctx, plan, index, chunks, brief, before, n, total, [
        `The detail page you wrote:\n${JSON.stringify(page)}`,
        condenseCorrective(over, 'detail page'),
      ])
      calls += made.calls
      tokens += made.tokens
      if (made.page && detailOverBudget(made.page).length < over.length) page = made.page
      notes.push(...made.notes)
    }
    const fitted = fitDetail(page)
    page = fitted.page
    page.reviewer_notes = [...new Set([...page.reviewer_notes, ...fitted.cut])].slice(0, 8)
    return { page, calls, tokens, notes: [...notes, ...fitted.cut] }
  }

  /** One entry: its brief, then each planned detail page, every page fitted to its slots. */
  async write(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    earlier: Earlier[],
    extra: SourceChunk[] = []
  ): Promise<Written> {
    // TODO: `extra` (the next best evidence) only serves "Add depth" (adjust) now that the page has no rows.
    void extra
    const first = await this.produceBrief(ctx, plan, index, chunks, earlier)
    const brief = await this.fitBriefPage(ctx, plan, index, chunks, earlier, first)
    let calls = brief.calls
    let tokens = brief.tokens
    const notes = [...brief.notes]
    const details = await this.writeDetails(ctx, plan, index, chunks, brief.page, [])
    calls += details.calls
    tokens += details.tokens
    notes.push(...details.notes)
    return {
      page: { ...brief.page, details: details.pages },
      attempts: calls,
      tokens,
      notes,
      supplied: [...chunks],
    }
  }

  /** The detail pages the plan asks for (held down by the sources), stopping where the model skips. */
  private async writeDetails(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    brief: BriefPage,
    kept: DetailPage[]
  ) {
    const total = detailsFor(plan, chunks)
    const pages = [...kept]
    let calls = 0
    let tokens = 0
    const notes: string[] = []
    for (let n = pages.length; n < total; n++) {
      const made = await this.produceDetail(ctx, plan, index, chunks, brief, pages, n, total)
      calls += made.calls
      tokens += made.tokens
      if (!made.page) break
      const fitted = await this.fitDetailPage(ctx, plan, index, chunks, brief, pages, n, total, {
        ...made,
        page: made.page,
      })
      calls += fitted.calls - made.calls
      tokens += fitted.tokens - made.tokens
      notes.push(...fitted.notes)
      pages.push(fitted.page)
    }
    return { pages, calls, tokens, notes }
  }

  /**
   * Asked for by the author ("Add depth", "Make shorter"): one call on the brief as it stands,
   * which keeps its chunk ids; detail pages are kept, and expanding adds one the plan allows if
   * the sources now support it. Expanding may use the next best evidence.
   */
  async adjust(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    written: Written,
    extra: SourceChunk[],
    earlier: Earlier[],
    mode: 'expand' | 'condense'
  ): Promise<Written> {
    const supplied = mode === 'expand' ? [...written.supplied, ...extra] : written.supplied
    const { details, ...current } = written.page
    const correction =
      mode === 'expand'
        ? 'Give the brief more depth: use each field to its full length with a concrete detail from the sources. Keep every existing figure and chunk id.'
        : 'Shorten the brief: merge overlapping sentences, drop restatement and keep only the strongest facts. Keep every figure and chunk id that still applies.'
    const made = await this.produceBrief(ctx, plan, index, supplied, earlier, [
      `The brief you wrote:\n${JSON.stringify(current)}`,
      correction,
    ])
    const brief = await this.fitBriefPage(ctx, plan, index, supplied, earlier, made)
    let calls = written.attempts + brief.calls
    let tokens = written.tokens + brief.tokens
    const notes = [...written.notes, ...brief.notes]
    let pages = details
    if (mode === 'expand') {
      const more = await this.writeDetails(ctx, plan, index, supplied, brief.page, details)
      pages = more.pages
      calls += more.calls
      tokens += more.tokens
      notes.push(...more.notes)
    }
    return {
      page: { ...brief.page, details: pages },
      attempts: calls,
      tokens,
      notes,
      supplied,
    }
  }

  /** The cover, written last from the summaries of every entry. */
  async writeCover(
    ctx: WriteContext,
    entries: { title: string; summary: string }[]
  ): Promise<{ cover: CoverPage; tokens: number; calls: number; notes: string[] }> {
    const system = coverSystem()
    const user = JSON.stringify({
      title: ctx.title,
      thesis: ctx.thesis,
      audience: ctx.audience,
      entries,
    })
    let raw = await this.provider.writePortfolioCover(
      { system, user, model: this.model(ctx.options) },
      ctx.guard
    )
    let calls = 1
    let tokens = countTokens(system) + countTokens(user) + countTokens(JSON.stringify(raw))
    const issues = coverOverBudget(raw as never)
    if (issues.length) {
      const corrections = [
        `The cover you wrote:\n${JSON.stringify(raw)}`,
        condenseCorrective(issues).replace('entry', 'cover'),
      ]
      const again = await this.provider.writePortfolioCover(
        { system, user, model: this.model(ctx.options), corrections },
        ctx.guard
      )
      calls++
      tokens += countTokens(JSON.stringify(corrections)) + countTokens(JSON.stringify(again))
      if (coverOverBudget(again as never).length <= issues.length) raw = again
    }
    const tidy = (value: string) =>
      (ctx.brand
        ? enforceBrandName(stripGapSentences(stripInlineCitations(value)).text, ctx.brand)
        : stripGapSentences(stripInlineCitations(value)).text
      ).trim()
    const { cover, notes } = fitCover({
      ...raw,
      title: tidy(raw.title),
      subtitle: tidy(raw.subtitle),
      eyebrow: raw.eyebrow ? tidy(raw.eyebrow) : undefined,
    })
    return { cover: { ...raw, ...cover } as CoverPage, tokens, calls, notes }
  }
}
