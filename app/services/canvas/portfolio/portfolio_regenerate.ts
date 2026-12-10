import CanvasGenerationPage from '#models/canvas_generation_page'
import CanvasGenerationRun from '#models/canvas_generation_run'
import DocumentImage from '#models/document_image'
import CanvasService from '#services/canvas/canvas_service'
import RetrievalService from '#services/documents/retrieval_service'
import EvidenceService from '#services/documents/evidence_service'
import { parseCanvas, type CanvasDocument, type Sheet } from '../../../../shared/canvas/model.ts'
import {
  briefChunks,
  composePortfolio,
  continuationChunks,
  entryChunks,
  pagePlan,
  representatives,
  type EntryInput,
  type PortfolioImage,
  type SourceInfo,
} from '../../../../shared/canvas/portfolio/compose.ts'
import {
  continuationsOf,
  normaliseEntryPage,
  type CoverPage,
  type EntryPage,
  type PlanEntry,
} from '../../../../shared/canvas/portfolio/content.ts'
import type { CanvasRunMetrics } from '#models/canvas_generation_run'
import type { GenerateInput, Generated, PageRecord } from '../generation/canvas_pipeline.ts'
import PortfolioWriter, {
  type Earlier,
  type WriteContext,
  type Written,
} from './portfolio_writer.ts'
import { portfolioReport } from '../../../../shared/canvas/portfolio/quality.ts'
import {
  brandName,
  coverMeta,
  oneLine,
  plannedPages,
  sourceInfo,
  type StoredPlan,
} from './portfolio_pipeline.ts'
import { ENTRY_RETRIEVAL } from './portfolio_planner.ts'

const unusable = (message: string) =>
  Object.assign(new Error(message), { status: 422, unusableOutput: true })

/**
 * The running footer title the canvas prints on its brief, entry and sources pages: the title the
 * PDF was composed with. Undefined when the canvas has no such page.
 */
export function runningFooter(canvas: CanvasDocument): string | undefined {
  for (const sheet of canvas.sheets)
    for (const frame of sheet.frames)
      if (frame.kind === 'text' && /-(brief|entry|sources)-doctitle$/.test(frame.id)) {
        const node = frame.doc[0] as { content?: { text?: string }[] }
        if (node.content?.[0]?.text) return node.content[0].text
      }
  return undefined
}

/**
 * True for a canvas written before the current layout: a `detail` row (v1), or an `entry` row that is not
 * directly after its `brief` row (pre-v1, which has only entry rows).
 */
export function olderLayout(rows: readonly { designId: string }[]): boolean {
  // An entry row continues the brief before it, or a continuation row that itself follows a brief.
  let open = false
  return rows.some((row) => {
    if (row.designId === 'detail') return true
    if (row.designId === 'brief') open = true
    else if (row.designId === 'entry') {
      if (!open) return true
    } else open = false
    return false
  })
}

/** A brief is its own entry's page; a continuation page belongs to the brief before it. */
const ownerOf = (stored: Pick<CanvasGenerationPage, 'pageIndex' | 'designId'>[], index: number) =>
  Math.max(0, stored.filter((r) => r.designId === 'brief' && r.pageIndex <= index).length - 1)

/**
 * The entry a page belongs to, rebuilt for a rewrite: its planned purpose, questions and
 * number of continuation pages, and the retrieval queries its own brief row was written from. `index` may be a continuation page,
 * so the owning brief row is used, never the clicked row.
 */
export function entryToRegenerate(
  stored: CanvasGenerationPage[],
  plan: StoredPlan,
  contents: EntryPage[],
  index: number
): { j: number; entry: PlanEntry; queries: string[] } {
  const briefs = stored.filter((r) => r.designId === 'brief')
  const j = ownerOf(stored, index)
  const planned = plan.pages[j]
  const queries = briefs[j].queries
  return {
    j,
    queries,
    entry: {
      title: contents[j].title,
      category: contents[j].category,
      purpose: planned?.purpose ?? briefs[j].purpose,
      questions: planned?.questions ?? queries.slice(1),
      keyTerms: planned?.keyTerms ?? [],
      wantsImages: false,
      continuationPages:
        planned?.continuationPages !== undefined || planned?.continuation !== undefined
          ? plannedPages(planned)
          : continuationsOf(contents[j]).length,
    },
  }
}

/**
 * One page of the current portfolio again: the cover, or an entry (its brief and continuation page are
 * written together, so a continuation page regenerates its entry). The stored content of every entry is
 * the source of truth for the sources appendix, so it is always recomposed; the sheets of entries
 * the author did not ask about are kept as they are while the page structure stays the same.
 */
export default class PortfolioRegenerate {
  async run(
    input: GenerateInput & {
      run: CanvasGenerationRun
      baseVersionId: string | null
      index: number
      mode: 'rewrite' | 'expand' | 'condense'
    }
  ): Promise<Pick<Generated, 'canvas' | 'metrics'>> {
    const started = performance.now()
    const { options, guard, index, mode } = input
    const recorder = input.recorder
    const previous = await CanvasGenerationRun.query()
      .where({ documentId: input.documentId, status: 'ready' })
      .whereNot('id', input.run.id)
      .orderBy('createdAt', 'desc')
      .firstOrFail()
    const stored = await CanvasGenerationPage.query()
      .where('runId', previous.id)
      .orderBy('pageIndex')
    if (olderLayout(stored)) throw unusable('These pages use an older layout. Generate them again.')
    const current = input.baseVersionId
      ? await new CanvasService().forVersion(input.baseVersionId)
      : null
    if (!current || stored.length !== current.project.sheets.length)
      throw unusable('The pages changed after they were generated.')
    const row = stored.find((r) => r.pageIndex === index)
    if (!row || !['cover', 'brief', 'entry'].includes(row.designId))
      throw unusable('This page is written by the application; there is nothing to regenerate.')
    const plan = previous.plan as StoredPlan
    const entryRows = stored.filter((r) => r.designId === 'brief')
    // Stored content of an older run has one `continuation` page; it is read as `continuations`.
    const contents = entryRows.map((r) => normaliseEntryPage(r.content))
    const previousEntries = contents.map((page) => ({ page }))
    const ownerIndex = ownerOf(stored, index)
    const sources = new Map<string, SourceInfo>(Object.entries(plan.sources ?? {}))
    const writer = new PortfolioWriter()
    const ctx: WriteContext = {
      title: input.title,
      thesis: plan.thesis,
      audience: plan.audience,
      outline: plan.pages.map(({ title, purpose }) => ({ title, purpose })),
      options,
      brand: await brandName(input.context, input.documentId),
      guard,
    }
    const summariesBefore = (j: number): Earlier[] =>
      contents.slice(0, j).map((c, i) => ({ entry: i + 1, title: c.title, summary: c.summary }))
    let cover = stored.find((r) => r.designId === 'cover')!.content as CoverPage
    let target: {
      notes: string[]
      attempts: number
      tokens: number
      fill: number | null
      chunkIds?: string[]
    } = {
      notes: row.notes,
      attempts: row.attempts,
      tokens: 0,
      fill: null,
    }
    await recorder?.stage('writing')
    if (row.designId === 'cover') {
      const made = await writer.writeCover(
        ctx,
        contents.map((c) => ({ title: c.title, summary: c.summary }))
      )
      cover = made.cover
      target = {
        notes: [...made.notes, ...cover.reviewer_notes],
        attempts: made.calls,
        tokens: made.tokens,
        fill: null,
      }
    } else {
      const { j, entry, queries } = entryToRegenerate(stored, plan, contents, index)
      await recorder?.stage('retrieving')
      const [found] = await new RetrievalService().searchPages({
        context: input.context,
        documentId: input.documentId,
        pins: input.pins,
        guard,
        pages: [{ key: '0', label: entry.title, queries }],
        tokenBudget: ENTRY_RETRIEVAL[options.depth].tokens,
        maxText: ENTRY_RETRIEVAL[options.depth].chunks,
      })
      const chunks = found?.chunks ?? []
      const extra = found?.extra ?? []
      await recorder?.stage('fitting')
      let written: Written
      if (mode === 'rewrite')
        written = await writer.write(ctx, entry, j, chunks, summariesBefore(j), extra)
      else {
        // The entry keeps the evidence it already cites, even where this retrieval does not return it.
        const ids = [...new Set([...entryRows[j].chunkIds, ...entryChunks(contents[j])])]
        const ev = new EvidenceService()
        const rows = await ev.rows(input.context, input.documentId, ids, input.pins)
        const kept = rows.map((r) => ev.source(input.context, input.documentId, r))
        for (const c of kept) sources.set(c.id, sourceInfo(c))
        const base: Written = {
          page: contents[j],
          attempts: entryRows[j].attempts,
          tokens: 0,
          notes: entryRows[j].notes,
          supplied: [...new Map([...kept, ...chunks].map((c) => [c.id, c])).values()],
        }
        written = await writer.adjust(ctx, entry, j, base, extra, summariesBefore(j), mode)
      }
      contents[j] = written.page
      for (const c of [...chunks, ...extra]) sources.set(c.id, sourceInfo(c))
      target = {
        notes: [...new Set([...written.notes, ...contents[j].reviewer_notes])],
        attempts: written.attempts,
        tokens: written.tokens,
        fill: null,
        chunkIds: chunks.map((c) => c.id),
      }
    }
    await recorder?.stage('composing')
    // Pictures stay as the author left them on each entry's sheet; the stored ids give their alt text.
    const imageIds = [...new Set(stored.flatMap((r) => r.imageIds))]
    const found = imageIds.length
      ? await DocumentImage.query()
          .where('workspaceId', input.context.workspaceId)
          .whereIn('id', imageIds)
      : []
    const byId = new Map(found.map((image) => [image.id, image]))
    const pictures = (ids: string[]) =>
      ids.flatMap((id): PortfolioImage[] => {
        const image = byId.get(id)
        return image
          ? [
              {
                imageId: id,
                alt: image.altText ?? image.caption ?? image.filename,
                ...(image.origin === 'generated' ? { generated: true } : {}),
              },
            ]
          : []
      })
    // The continuation rows follow their brief row; the first one keeps the real pictures it was given.
    const continuationRows = (j: number) => {
      const at = stored.findIndex((r) => r === entryRows[j])
      const rows: CanvasGenerationPage[] = []
      for (let k = at + 1; stored[k]?.designId === 'entry'; k++) rows.push(stored[k])
      return rows
    }
    const continuationIds = (j: number) => continuationRows(j)[0]?.imageIds ?? []
    const entries: EntryInput[] = contents.map((page, j) => ({
      page,
      images: pictures(entryRows[j].imageIds),
      continuationImages: pictures(continuationIds(j)).filter((p) => !p.generated),
    }))
    const cited = new Set(entries.flatMap((e) => entryChunks(e.page)))
    const sourceCount = new Set([...cited].map((id) => sources.get(id)?.fileName).filter(Boolean))
      .size
    const composed = composePortfolio({
      cover: {
        eyebrow: cover.eyebrow ?? plan.eyebrow ?? 'Selected project portfolio',
        title: cover.title,
        subtitle: cover.subtitle,
        meta: await coverMeta(
          input.context,
          input.title || oneLine(cover.title),
          entries.length,
          sourceCount
        ),
      },
      entries,
      sources,
      footer: current.project.sheets.length ? this.footerOf(current.project) : input.title,
    })
    const canvas = this.carry(
      composed,
      current.project,
      stored,
      entries,
      previousEntries,
      sources,
      index,
      row.designId === 'cover' ? null : ownerIndex
    )
    if (!parseCanvas(canvas).ok) throw unusable('The composed canvas was not valid.')
    const report = portfolioReport(canvas)
    // Rows follow the new structure: the cover, each entry's brief and continuation page, then the appendix.
    const records: Partial<PageRecord>[] = [
      {
        design: 'cover',
        status: 'fitted',
        purpose: stored[0].purpose,
        queries: [],
        chunkIds: [],
        citedChunkIds: [],
        imageIds: [],
        content: cover,
        wordCount: report.pages[0].words,
        fillRatio: null,
        attempts: row.designId === 'cover' ? target.attempts : stored[0].attempts,
        notes: row.designId === 'cover' ? target.notes : stored[0].notes,
      },
    ]
    entries.forEach((entry, j) => {
      const r = entryRows[j]
      const mine = row.designId !== 'cover' && j === ownerIndex
      records.push({
        design: 'brief',
        status: 'fitted',
        purpose: r.purpose,
        queries: r.queries,
        chunkIds: mine && target.chunkIds ? target.chunkIds : r.chunkIds,
        citedChunkIds: briefChunks(entry.page),
        imageIds: r.imageIds,
        content: entry.page,
        wordCount: null,
        fillRatio: mine ? target.fill : r.fillRatio === null ? null : Number(r.fillRatio),
        attempts: mine ? target.attempts : r.attempts,
        notes: mine ? target.notes : r.notes,
      })
      continuationsOf(entry.page).forEach((continuation, n) => {
        records.push({
          design: 'entry',
          status: 'fitted',
          purpose: `Continuation page ${n + 1} of entry ${j + 1}: ${continuation.title}.`,
          queries: [],
          chunkIds: [],
          citedChunkIds: continuationChunks(continuation),
          imageIds: n === 0 ? continuationIds(j) : [],
          content: continuation,
          wordCount: null,
          fillRatio: null,
          attempts: mine ? target.attempts : r.attempts,
          notes: continuation.reviewer_notes,
        })
      })
    })
    const citedAll = [...cited]
    while (records.length < canvas.sheets.length)
      records.push({
        design: 'sources',
        status: 'fitted',
        purpose: 'Sources of every entry, once, at the end.',
        queries: [],
        chunkIds: [],
        citedChunkIds: citedAll,
        imageIds: [],
        content: null,
        wordCount: null,
        fillRatio: null,
        attempts: 1,
        notes: [],
      })
    records.forEach((record, i) => {
      record.index = i
      record.wordCount = report.pages[i]?.words ?? null
      // A brief's fill is read from its composed sheet, as the pipeline does.
      if (record.design === 'brief') record.fillRatio = report.pages[i]?.fill ?? null
    })
    await recorder?.pages(records as PageRecord[])
    await recorder?.plan(
      { ...plan, sources: Object.fromEntries(sources) },
      {
        planner: previous.plannerModel,
        writer: previous.writerModel,
      }
    )
    const metrics: CanvasRunMetrics = {
      pages: canvas.sheets.length,
      words: report.words,
      avgFill: report.avgFill,
      citations: report.citations,
      placeholders: 0,
      lowDpiImages: 0,
      durationMs: Math.round(performance.now() - started),
      tokens: target.tokens,
    }
    return { canvas, metrics }
  }

  /** The footer title the portfolio was generated with, read from the current canvas. */
  private footerOf(canvas: CanvasDocument) {
    return runningFooter(canvas) ?? 'Portfolio'
  }

  /**
   * The composed canvas, with every sheet of the entries the author did not ask about (and the
   * cover, unless it was asked) taken from the current canvas, exactly as it is, when the pages
   * line up one to one. The sources appendix is always the composed one.
   */
  private carry(
    composed: CanvasDocument,
    current: CanvasDocument,
    stored: CanvasGenerationPage[],
    entries: EntryInput[],
    previousEntries: Pick<EntryInput, 'page'>[],
    sources: ReadonlyMap<string, SourceInfo>,
    index: number,
    owner: number | null
  ): CanvasDocument {
    const plan = pagePlan(entries, sources)
    const designs = [
      'cover',
      ...plan.entries.flatMap((e) => [
        'brief',
        ...Array.from({ length: e.continuation }, () => 'entry'),
      ]),
    ]
    const sameStructure =
      composed.sheets.length === current.sheets.length &&
      stored.length === composed.sheets.length &&
      composed.sheets.every((_, i) => stored[i].designId === (designs[i] ?? 'sources'))
    if (!sameStructure) return composed
    // A kept sheet cites its documents by the chunk the earlier compose chose; the appendix uses
    // the chunk chosen now. Where those differ, every sheet is composed again.
    const before = representatives(previousEntries, sources)
    const after = representatives(entries, sources)
    const sameCitations =
      before.size === after.size && [...after].every(([file, id]) => before.get(file) === id)
    if (!sameCitations) return composed
    // The sheets of the entry that owns `index` are the ones rewritten.
    let entryOf = -1
    const entryAt = stored.map((r) =>
      r.designId === 'brief' ? ++entryOf : r.designId === 'entry' ? entryOf : -1
    )
    const sheets: Sheet[] = composed.sheets.map((sheet, i) => {
      const design = stored[i].designId
      if (design === 'sources') return sheet
      const asked = design === 'cover' ? i === index : owner !== null && entryAt[i] === owner
      return asked ? sheet : current.sheets[i]
    })
    return { ...composed, sheets }
  }
}
