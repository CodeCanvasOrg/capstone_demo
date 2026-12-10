import { wordCount } from '../fit.ts'
import type { Depth } from '../options.ts'
import {
  heightOverrun,
  MAX_PER_TYPE,
  pageTop,
  splitLead,
  structureProblems,
  type Block,
  type BlockType,
} from './blocks.ts'
import { appendixPageCount } from './compose.ts'
import { continuationFill, MAX_CONTINUATION_PAGES, type ContinuationPage } from './content.ts'
import { CONT } from './tokens.ts'

/**
 * How many continuation pages an entry gets, how its source chunks are shared between them, and
 * what becomes of a page that did not fill. Pure and browser-safe: the pipeline, the writer and the
 * unit tests all read the same rules.
 */

/**
 * An entry's retrieved sources must hold this many words before a first continuation page is
 * attempted. About 350 words of them go into the brief; the rest, with the detail the brief has no
 * room for (evaluation, audience, features, lessons), is what the first page is made from.
 */
export const CONTINUATION_MIN_WORDS = 500

/** Every further page needs this many more source words, so each page has material of its own. */
export const CONTINUATION_WORDS_PER_PAGE = 500

/** A page is written from at least this many chunks; fewer chunks than that cannot support more pages. */
export const MIN_CHUNKS_PER_PAGE = 2

/** The most continuation pages each depth may reach (never above MAX_CONTINUATION_PAGES). */
export const DEPTH_CONTINUATION_CAP: Record<Depth, number> = {
  concise: 1,
  standard: 3,
  detailed: MAX_CONTINUATION_PAGES,
}

/** Whether a body of `words` source words can support a first continuation page. */
export const continuationAllowed = (words: number) => words >= CONTINUATION_MIN_WORDS

export type PageBudgetInput = {
  /** Words of the entry's retrieved chunks. */
  words: number
  /** Chunks retrieved for the entry; a page needs MIN_CHUNKS_PER_PAGE of them. */
  chunks: number
  depth: Depth
  /** Pages the plan asks for (the planner's wish, or what a fixed page count leaves); absent means no limit. */
  requested?: number
}

/**
 * The continuation pages an entry's sources can fill: none under CONTINUATION_MIN_WORDS, then one
 * more for each further CONTINUATION_WORDS_PER_PAGE words; held to the chunks available
 * (MIN_CHUNKS_PER_PAGE each), to the depth's cap, to MAX_CONTINUATION_PAGES and to `requested`.
 *
 *   words < 500             -> 0
 *   500 <= words < 1000     -> 1
 *   1000 <= words < 1500    -> 2, and so on up to the caps
 */
export function continuationPageBudget(input: PageBudgetInput): number {
  const { words, chunks, depth, requested } = input
  if (!continuationAllowed(words) || chunks < 1) return 0
  const bySources = 1 + Math.floor((words - CONTINUATION_MIN_WORDS) / CONTINUATION_WORDS_PER_PAGE)
  const byChunks = Math.max(1, Math.floor(chunks / MIN_CHUNKS_PER_PAGE))
  const caps = [
    bySources,
    byChunks,
    DEPTH_CONTINUATION_CAP[depth],
    MAX_CONTINUATION_PAGES,
    requested === undefined ? Number.POSITIVE_INFINITY : Math.max(requested, 0),
  ]
  return Math.max(Math.min(...caps), 0)
}

/**
 * Sheets the sources appendix will take, estimated before any page is written: `filesByEntry` lists
 * the source files each entry retrieved, in entry order, and every file counts under the first entry
 * that has it, as the appendix groups them. Retrieval is wider than what the text cites, so this can
 * overestimate by a sheet, which only leaves fewer continuation pages, never more than the count.
 */
export function estimateAppendixSheets(filesByEntry: readonly (readonly string[])[]): number {
  const seen = new Set<string>()
  const groups = filesByEntry.map((files) => ({
    refs: [...new Set(files)].filter((file) => {
      if (seen.has(file)) return false
      seen.add(file)
      return true
    }),
  }))
  return appendixPageCount(groups)
}

/**
 * Pages of every entry cut back to `available` in total (the pages an author's fixed page count
 * leaves after the cover, the briefs and the sources): the entry with the most pages gives one up
 * first, the last such entry first, until the total fits.
 */
export function allocateContinuationPages(counts: readonly number[], available: number): number[] {
  const out = [...counts]
  let total = out.reduce((n, c) => n + c, 0)
  const room = Math.max(available, 0)
  while (total > room) {
    const most = Math.max(...out)
    if (most <= 0) break
    out[out.lastIndexOf(most)]--
    total--
  }
  return out
}

/** What partitioning reads of a chunk; a retrieved source chunk has all of these. */
export type PartitionChunk = {
  id: string
  content: string
  fileName?: string
  chunkIndex?: number
  pageNumber?: number | null
}

const words = (c: PartitionChunk) => Math.max(wordCount(c.content), 1)

/**
 * The entry's chunks shared between `pages` continuation pages. Chunks keep the order of their
 * files (a page covers a coherent stretch of the sources, not a scatter of ranks) and are cut into
 * stretches of about the same number of words. No chunk is in two stretches, so pages cannot draw
 * on the same text. Fewer stretches come back than asked for when there are fewer chunks.
 */
export function partitionChunks<T extends PartitionChunk>(
  chunks: readonly T[],
  pages: number
): T[][] {
  const n = Math.max(Math.floor(pages), 0)
  if (!n || !chunks.length) return []
  const ordered = chunks
    .map((chunk, rank) => ({ chunk, rank }))
    .sort(
      (a, b) =>
        (a.chunk.fileName ?? '').localeCompare(b.chunk.fileName ?? '') ||
        (a.chunk.chunkIndex ?? 0) - (b.chunk.chunkIndex ?? 0) ||
        a.rank - b.rank
    )
    .map((o) => o.chunk)
  const total = ordered.reduce((sum, c) => sum + words(c), 0)
  const groups: T[][] = Array.from({ length: Math.min(n, ordered.length) }, () => [])
  let before = 0
  for (const chunk of ordered) {
    // The group a chunk belongs to is read from the middle of the chunk, so a big chunk is not split.
    const middle = before + words(chunk) / 2
    const at = Math.min(Math.floor((middle / total) * groups.length), groups.length - 1)
    groups[at].push(chunk)
    before += words(chunk)
  }
  return groups.filter((g) => g.length)
}

// ------------------------------------------------------------------ fill rules

/** A page is kept only with at least this many blocks ... */
export const CONTINUATION_MIN_BLOCKS = CONT.minBlocks
/** ... and when its blocks, with leftover space handed out, fill at least this share of the page. */
export const CONTINUATION_MIN_FILL = CONT.fillTarget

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

const clip = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value

/**
 * `next` folded into `previous`: its blocks follow the previous page's (headers and calls to action
 * of the thin page are left out, a type the page already uses its maximum of is skipped, and the
 * previous page's call to action stays last). Null when the result is taller than the page or not
 * kept; a page that is merged never grows past one printed page.
 */
export function mergeContinuations(
  previous: ContinuationPage,
  next: ContinuationPage,
  imageCount = 0
): ContinuationPage | null {
  const count = new Map<BlockType, number>()
  const add = (b: Block) => count.set(b.type, (count.get(b.type) ?? 0) + 1)
  previous.blocks.forEach(add)
  const extra = next.blocks.filter((b) => {
    if (b.type === 'sectionHeader' || b.type === 'cta' || b.type === 'figure') return false
    if ((count.get(b.type) ?? 0) >= MAX_PER_TYPE[b.type]) return false
    add(b)
    return true
  })
  if (!extra.length) return null
  const last = previous.blocks.at(-1)
  const body = last?.type === 'cta' ? previous.blocks.slice(0, -1) : previous.blocks
  const blocks = [...body, ...extra, ...(last?.type === 'cta' ? [last] : [])]
  // A printed page holds at most CONT.maxBlocks blocks; more would be cut at print time.
  if (blocks.length > CONT.maxBlocks) return null
  const merged: ContinuationPage = {
    ...previous,
    blocks,
    summary: clip(`${previous.summary} ${next.summary}`.trim(), 300),
    reviewer_notes: [...new Set([...previous.reviewer_notes, ...next.reviewer_notes])].slice(0, 8),
  }
  // Measured as the page prints: its lead is hoisted into the header, and the blocks start under the
  // merged page's own top (a longer title or a lead pushes them down).
  if (heightOverrun(splitLead(merged).blocks, imageCount, pageTop(merged)) > 0) return null
  return keepContinuation(merged, imageCount) ? merged : null
}

export type WrittenPage = { page: ContinuationPage; figures?: number }

export type Settled = {
  pages: ContinuationPage[]
  /** What happened to each written page, in order: `kept`, `merged` into the page before it, or `dropped`. */
  outcomes: ('kept' | 'merged' | 'dropped')[]
  notes: string[]
}

/**
 * What the written pages become. A page that is full (keepContinuation) is kept. A page that is
 * not is merged into the page before it when its blocks fit there, and otherwise dropped (a first
 * page that is thin has nothing before it, so it is dropped). The pages that remain keep their
 * order, so a dropped page never leaves a hole, and none under the fill threshold is ever printed.
 */
export function settleContinuations(written: readonly WrittenPage[]): Settled {
  const pages: ContinuationPage[] = []
  const figures: number[] = []
  const outcomes: Settled['outcomes'] = []
  const notes: string[] = []
  written.forEach(({ page, figures: imageCount = 0 }, i) => {
    if (keepContinuation(page, imageCount)) {
      pages.push(page)
      figures.push(imageCount)
      outcomes.push('kept')
      return
    }
    const merged = pages.length
      ? mergeContinuations(pages[pages.length - 1], page, figures[figures.length - 1])
      : null
    if (merged) {
      pages[pages.length - 1] = merged
      outcomes.push('merged')
      notes.push(`Continuation page ${i + 1} was thin and was merged into the page before it.`)
      return
    }
    outcomes.push('dropped')
    notes.push(`Continuation page ${i + 1} dropped: not enough material to fill it.`)
    for (const n of page.reviewer_notes) notes.push(n)
  })
  return { pages, outcomes, notes }
}
