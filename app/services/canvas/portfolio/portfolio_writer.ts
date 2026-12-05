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
  continuationFill,
  continuationOverBudget,
  coverOverBudget,
  fitContinuation,
  fitCover,
  sanitizeContinuation,
  validateContinuation,
  type BriefPage,
  type ContinuationPage,
  type CoverPage,
  type EntryPage,
  type PlanEntry,
} from '../../../../shared/canvas/portfolio/content.ts'
import { CONT } from '../../../../shared/canvas/portfolio/tokens.ts'
import {
  correctOrder,
  heightOverrun,
  structureProblems,
  type Block,
} from '../../../../shared/canvas/portfolio/blocks.ts'
import {
  briefFill,
  briefOverBudget,
  briefShortFields,
  briefTargets,
  fitBrief,
  withoutResults,
} from '../../../../shared/canvas/portfolio/compose_brief.ts'
import {
  sanitizeBrief,
  validateBrief,
  type CopyProblem,
} from '../../../../shared/canvas/portfolio/quality.ts'
import type { CanvasOptions } from '../../../../shared/canvas/options.ts'
import {
  briefSystem,
  condenseCorrective,
  continuationAllowed,
  continuationSystem,
  coverSystem,
  expandContinuationCorrective,
  expandCorrective,
  heightCorrective,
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

/** A brief filling less of its page than this gets one expand call. */
export const BRIEF_FILL_TARGET = 0.9
/** A continuation page is kept only with at least this many blocks ... */
export const CONTINUATION_MIN_BLOCKS = CONT.minBlocks
/** ... and when its blocks, with leftover space handed out, fill at least this share of the page. */
export const CONTINUATION_MIN_FILL = CONT.fillTarget

/** Whether a brief that fills `fill` of its page is expanded. */
export const needsExpand = (fill: number) => fill < BRIEF_FILL_TARGET

/**
 * Whether a written continuation page is full enough to print: enough blocks, an order that does
 * not read as the brief, and a layout that reaches the foot of the page (after the capped gap and
 * padding distribution). `imageCount` is the number of real pictures its figure block may use.
 */
export const keepContinuation = (
  page: ContinuationPage | null | undefined,
  imageCount = 0
): boolean =>
  !!page &&
  page.blocks.length >= CONTINUATION_MIN_BLOCKS &&
  !structureProblems(page.blocks.map((b) => b.type)).some((p) =>
    ['starts_like_brief', 'same_sequence_as_brief', 'cta_not_last'].includes(p.code)
  ) &&
  continuationFill(page, imageCount).fill >= CONTINUATION_MIN_FILL

/** Optional slots of a brief that are empty or under their usual count. */
export function emptySlots(page: BriefPage): string[] {
  const out: string[] = []
  if (page.results.length < 3) out.push('results')
  if (page.steps.length < 4) out.push('steps')
  if (page.capabilities.length < 3) out.push('capabilities')
  if (!page.roadmap) out.push('roadmap')
  if (!page.cta) out.push('cta')
  return out
}

/** The brief with its continuation page, or without it (its notes moved to the brief) when not full. */
export function decideContinuation(
  brief: BriefPage,
  continuation: ContinuationPage,
  imageCount = 0
) {
  if (keepContinuation(continuation, imageCount))
    return { page: { ...brief, continuation } as EntryPage }
  const notes = [...new Set([...brief.reviewer_notes, ...continuation.reviewer_notes])]
  return {
    page: {
      ...brief,
      reviewer_notes: [
        ...notes.slice(0, 7),
        'Continuation page dropped: not enough material to fill it.',
      ],
    } as EntryPage,
  }
}

type PageProblem = { code: string; field: string; detail?: string }

export type WriteContext = {
  title: string
  thesis: string
  audience: string
  /** Every planned entry, titles and purposes only, so entries do not repeat each other. */
  outline: { title: string; purpose: string }[]
  options: CanvasOptions
  /** Real pictures a continuation page's figure block may use (0 when none are known yet). */
  figures?: number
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

/** Words of source text a set of chunks holds. */
export const sourceWords = (chunks: readonly SourceChunk[]) =>
  wordCount(chunks.map((c) => c.content).join(' '))

/**
 * Whether an expand call can find anything new: the entry's extra chunks, or sources holding at
 * least twice the words the brief already prints.
 */
export function hasMoreMaterial(
  page: BriefPage,
  chunks: readonly SourceChunk[],
  extra: readonly SourceChunk[]
): boolean {
  const printed = [
    page.challenge.text,
    page.solution.text,
    ...page.steps.map((s) => s.body),
    ...page.capabilities.map((c) => c.body),
    ...page.results.map((r) => r.label),
    page.roadmap ?? '',
  ].join(' ')
  return extra.length > 0 || sourceWords(chunks) >= 2 * wordCount(printed)
}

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
 * more call for its continuation page (phase 2); each page is cleaned, checked (copy, citations, figures) and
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

  /**
   * After the first valid brief: when it fills under BRIEF_FILL_TARGET of its page, one expand call
   * names the short fields and asks for them to be lengthened from the supplied chunks (the
   * entry's own plus `extra`, the next best evidence). The result goes through the normal fit.
   */
  private async expandBrief(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    extra: SourceChunk[],
    earlier: Earlier[],
    first: { page: BriefPage; calls: number; tokens: number; notes: string[] }
  ) {
    const fill = briefFill(first.page, HAS_IMAGE)
    const short = briefShortFields(first.page, HAS_IMAGE)
    if (!needsExpand(fill) || !short.length) return { first, supplied: chunks }
    // Over budget, the brief is already too long: lengthening it would only be cut again.
    if (briefOverBudget(first.page, HAS_IMAGE).length > 0) return { first, supplied: chunks }
    if (!hasMoreMaterial(first.page, chunks, extra)) return { first, supplied: chunks }
    const known = new Set(chunks.map((c) => c.id))
    const supplied = [...chunks, ...extra.filter((c) => !known.has(c.id))]
    const targets = briefTargets()
    const made = await this.produceBrief(ctx, plan, index, supplied, earlier, [
      `The brief you wrote:\n${JSON.stringify(first.page)}`,
      expandCorrective(
        short.map((f) => ({
          field: f.field,
          lines: f.lines,
          target:
            targets.find((t) => t.field === f.field.replace(/\[\d+\]/, '[]'))?.minLines ?? f.max,
        })),
        emptySlots(first.page)
      ),
    ])
    const calls = first.calls + made.calls
    const tokens = first.tokens + made.tokens
    // The longer brief is kept only when it fills more of the page.
    if (briefFill(made.page, HAS_IMAGE) <= fill)
      return { first: { ...first, calls, tokens }, supplied: chunks }
    return {
      first: { page: made.page, calls, tokens, notes: [...first.notes, ...made.notes] },
      supplied,
    }
  }

  /** One entry: its brief fitted to its slots, then its continuation page when the sources hold one. */
  async write(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    earlier: Earlier[],
    extra: SourceChunk[] = []
  ): Promise<Written> {
    const first = await this.produceBrief(ctx, plan, index, chunks, earlier)
    const expanded = await this.expandBrief(ctx, plan, index, chunks, extra, earlier, first)
    const brief = await this.fitBriefPage(
      ctx,
      plan,
      index,
      expanded.supplied,
      earlier,
      expanded.first
    )
    let calls = brief.calls
    let tokens = brief.tokens
    const notes = [...brief.notes]
    let page: EntryPage = brief.page
    const fill = briefFill(page, HAS_IMAGE)
    if (needsExpand(fill))
      page.reviewer_notes = [
        ...page.reviewer_notes,
        `Brief fills ${Math.round(fill * 100)}% of the page; the sources do not support more.`,
      ].slice(0, 8)
    if (plan.continuation && continuationAllowed(sourceWords(expanded.supplied))) {
      const made = await this.writeContinuation(ctx, plan, index, expanded.supplied, page, earlier)
      calls += made.calls
      tokens += made.tokens
      page = made.page
      notes.push(...made.notes)
    }
    return { page, attempts: calls, tokens, notes, supplied: [...expanded.supplied] }
  }

  private continuationUser(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    brief: BriefPage,
    earlier: Earlier[]
  ) {
    return JSON.stringify({
      ...this.base(ctx, plan, index),
      // Everything the brief prints, so the page adds to it and never repeats it.
      brief: {
        headline: brief.headline,
        subhead: brief.subhead,
        challenge: brief.challenge.text,
        solution: brief.solution.text,
        steps: brief.steps.map((s) => `${s.title}: ${s.body}`),
        capabilities: brief.capabilities.map((c) => `${c.title}: ${c.body}`),
        results: brief.results.map((r) => `${r.value} ${r.label}`),
        roadmap: brief.roadmap,
        cta: brief.cta?.text,
      },
      earlierEntries: earlier,
      sources: sourcesText(chunks),
    })
  }

  /** Why a continuation page must be rewritten: its structure, repeats, citations and source talk. */
  private continuationProblems(
    page: ContinuationPage,
    evidence: ReadonlyMap<string, string>,
    brief: BriefPage,
    figures: number
  ): PageProblem[] {
    return validateContinuation(page, evidence, brief, figures)
  }

  /** One continuation call with its repair rounds; null when the model reports nothing new to add. */
  private async produceContinuation(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    brief: BriefPage,
    earlier: Earlier[],
    extra: string[] = []
  ) {
    const figures = ctx.figures ?? 0
    const system = continuationSystem(figures)
    const user = this.continuationUser(ctx, plan, index, chunks, brief, earlier)
    const allowed = new Set(chunks.map((c) => c.id))
    const evidence = evidenceOf(chunks)
    let corrections = [...extra]
    let tokens = 0
    let calls = 0
    let page: ContinuationPage | undefined
    let problems: PageProblem[] = []
    const notes: string[] = []
    for (let round = 0; round <= ROUNDS; round++) {
      const raw = await this.provider.writeCaseStudyContinuation(
        { system, user, model: this.model(ctx.options), corrections },
        ctx.guard
      )
      calls++
      tokens +=
        countTokens(system) +
        countTokens(user) +
        corrections.reduce((n, c) => n + countTokens(c), 0) +
        countTokens(JSON.stringify(raw))
      if (!raw) return { page: null, calls, tokens, notes }
      const { tidy, gaps } = tidier(ctx.brand)
      const clean = sanitizeContinuation(tidyDeep(raw, tidy), allowed)
      page = { ...clean.page, reviewer_notes: withGaps(raw.reviewer_notes, gaps) }
      problems = this.continuationProblems(page, evidence, brief, figures)
      if (clean.dropped)
        notes.push('A citation pointed at a source that was not supplied and was removed.')
      if (!problems.length) break
      corrections = [
        ...extra,
        `The previous continuation page was:\n${JSON.stringify(page)}`,
        problemCorrective(problems, 'continuation page'),
      ]
    }
    // A block with a figure, a quotation or a claim the sources do not carry, one that repeats the
    // brief, or a figure without a picture is never printed.
    const bad = new Set(
      problems.flatMap((p) => {
        const m = /^blocks\[(\d+)\]/.exec(p.field)
        return m &&
          [
            'uncited',
            'unsupported_number',
            'source_talk',
            'quote_not_in_source',
            'meta_not_in_source',
            'repeats_brief',
            'figure_without_image',
            'comparison_shape',
          ].includes(p.code)
          ? [Number(m[1])]
          : []
      })
    )
    if (bad.size) {
      page = { ...page!, blocks: page!.blocks.filter((_, i) => !bad.has(i)) }
      notes.push(
        `${bad.size} continuation ${bad.size === 1 ? 'block was' : 'blocks were'} removed: not supported by the sources or repeating the brief.`
      )
    }
    // An order that reads as the brief again is corrected by moving one block; a page that cannot
    // be corrected is dropped by `keepContinuation`.
    const ordered = correctOrder(page!.blocks)
    if (ordered && ordered.some((b, i) => b !== page!.blocks[i])) {
      page = { ...page!, blocks: ordered }
      notes.push('The blocks were reordered so the page does not follow the brief.')
    }
    return { page: page!, calls, tokens, notes }
  }

  /** A continuation page made to fit: one condense call when over budget or too tall, then the deterministic fit. */
  private async fitContinuationPage(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    brief: BriefPage,
    earlier: Earlier[],
    first: { page: ContinuationPage; calls: number; tokens: number; notes: string[] }
  ) {
    const figures = ctx.figures ?? 0
    let { page } = first
    let calls = first.calls
    let tokens = first.tokens
    const notes = [...first.notes]
    const over = continuationOverBudget(page)
    const tall = heightOverrun(page.blocks, figures)
    if (over.length || tall) {
      const types = page.blocks.map((b) => b.type)
      const made = await this.produceContinuation(ctx, plan, index, chunks, brief, earlier, [
        `The continuation page you wrote:\n${JSON.stringify(page)}`,
        [
          over.length ? condenseCorrective(over, 'continuation page') : '',
          tall ? heightCorrective(tall, types) : '',
        ]
          .filter(Boolean)
          .join(' '),
      ])
      calls += made.calls
      tokens += made.tokens
      if (
        made.page &&
        continuationOverBudget(made.page).length +
          (heightOverrun(made.page.blocks, figures) ? 1 : 0) <
          over.length + (tall ? 1 : 0)
      )
        page = made.page
      notes.push(...made.notes)
    }
    const fitted = fitContinuation(page, figures)
    return { page: fitted.page, calls, tokens, notes: [...notes, ...fitted.notes] }
  }

  /**
   * One expand call for a continuation page that fills less than the target: more and longer blocks
   * from the supplied chunks. The result replaces the page only when it fills more.
   */
  private async expandContinuationPage(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    brief: BriefPage,
    earlier: Earlier[],
    first: { page: ContinuationPage; calls: number; tokens: number; notes: string[] }
  ) {
    const figures = ctx.figures ?? 0
    const natural = continuationFill(first.page, figures).natural
    if (natural >= CONT.fillTarget) return first
    const made = await this.produceContinuation(ctx, plan, index, chunks, brief, earlier, [
      `The continuation page you wrote:\n${JSON.stringify(first.page)}`,
      expandContinuationCorrective(
        natural,
        first.page.blocks.map((b: Block) => b.type)
      ),
    ])
    const calls = first.calls + made.calls
    const tokens = first.tokens + made.tokens
    if (!made.page) return { ...first, calls, tokens }
    const fitted = fitContinuation(made.page, figures)
    const better = continuationFill(fitted.page, figures).natural > natural
    return {
      page: better ? fitted.page : first.page,
      calls,
      tokens,
      notes: [...first.notes, ...made.notes, ...(better ? fitted.notes : [])],
    }
  }

  /**
   * The continuation page of an entry, written from the same chunks as its brief, checked and fitted.
   * A page that fills less than the target gets one expand call; leftover space is then handed out
   * between blocks. It is kept only when it is full (keepContinuation); otherwise it is dropped and
   * its reviewer notes move to the brief.
   */
  private async writeContinuation(
    ctx: WriteContext,
    plan: PlanEntry,
    index: number,
    chunks: SourceChunk[],
    page: EntryPage,
    earlier: Earlier[]
  ): Promise<{ page: EntryPage; calls: number; tokens: number; notes: string[] }> {
    const brief = { ...page, continuation: undefined }
    delete brief.continuation
    const first = await this.produceContinuation(ctx, plan, index, chunks, brief, earlier)
    if (!first.page)
      return { page: brief, calls: first.calls, tokens: first.tokens, notes: first.notes }
    const fitted = await this.fitContinuationPage(ctx, plan, index, chunks, brief, earlier, {
      ...first,
      page: first.page,
    })
    const full = await this.expandContinuationPage(ctx, plan, index, chunks, brief, earlier, fitted)
    return {
      ...decideContinuation(brief, full.page, ctx.figures ?? 0),
      calls: full.calls,
      tokens: full.tokens,
      notes: full.notes,
    }
  }

  /**
   * Asked for by the author ("Add depth", "Make shorter"): one call on the brief as it stands, which
   * keeps its chunk ids, and one on its continuation page. Expanding may use the next best evidence
   * and may add a continuation page once the sources hold enough words; shortening shortens both.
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
    const { continuation, ...current } = written.page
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
    let page: EntryPage = brief.page
    if (continuation) {
      // Rewritten at the same depth as its brief; a page that is no longer full is dropped.
      const first = await this.produceContinuation(
        ctx,
        plan,
        index,
        supplied,
        brief.page,
        earlier,
        [
          `The continuation page you wrote:\n${JSON.stringify(continuation)}`,
          mode === 'expand'
            ? 'Give the continuation page more depth: use each block to its full length with a concrete detail from the sources. Keep every existing figure and chunk id.'
            : 'Shorten the continuation page: merge overlapping sentences, drop restatement and keep only the strongest facts. Keep every figure and chunk id that still applies.',
        ]
      )
      calls += first.calls
      tokens += first.tokens
      notes.push(...first.notes)
      if (first.page) {
        const fitted = await this.fitContinuationPage(
          ctx,
          plan,
          index,
          supplied,
          brief.page,
          earlier,
          {
            ...first,
            page: first.page,
          }
        )
        calls += fitted.calls - first.calls
        tokens += fitted.tokens - first.tokens
        notes.push(...fitted.notes.slice(first.notes.length))
        // A page that is no longer full is dropped, its notes moved to the brief.
        page = decideContinuation(brief.page, fitted.page, ctx.figures ?? 0).page
      } else page = { ...brief.page, continuation }
    } else if (mode === 'expand' && continuationAllowed(sourceWords(supplied))) {
      const added = await this.writeContinuation(ctx, plan, index, supplied, brief.page, earlier)
      calls += added.calls
      tokens += added.tokens
      notes.push(...added.notes)
      page = added.page
    }
    return { page, attempts: calls, tokens, notes, supplied }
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
