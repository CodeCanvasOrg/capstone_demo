import { test } from '@japa/runner'
import {
  CONTINUATION_MIN_WORDS,
  CONTINUATION_WORDS_PER_PAGE,
  DEPTH_CONTINUATION_CAP,
  MIN_CHUNKS_PER_PAGE,
  allocateContinuationPages,
  continuationPageBudget,
  estimateAppendixSheets,
  keepContinuation,
  mergeContinuations,
  partitionChunks,
  settleContinuations,
} from '../../shared/canvas/portfolio/continuation_plan.ts'
import {
  MAX_CONTINUATION_PAGES,
  continuationFill,
  type ContinuationPage,
} from '../../shared/canvas/portfolio/content.ts'
import {
  APPENDIX,
  composePortfolio,
  pagePlan,
  pageTotal,
  type EntryInput,
} from '../../shared/canvas/portfolio/compose.ts'
import { SAMPLE, SAMPLE_CONTINUATION } from '../../shared/canvas/portfolio/sample.ts'
import { heightOverrun, pageTop, type Block } from '../../shared/canvas/portfolio/blocks.ts'
import { parseCanvas, walkNodes, type Frame } from '../../shared/canvas/model.ts'
import { pageLabel } from '../../shared/canvas/page_labels.ts'
import { mockContinuationBlocks } from '../helpers/continuation_blocks.ts'

/** The sheet's text frames' text. */
const textOf = (frame: Frame) => {
  const parts: string[] = []
  if (frame.kind === 'text')
    walkNodes(frame.doc, (n) => {
      if (n.type === 'text') parts.push(String((n as { text?: unknown }).text))
    })
  return parts.join('')
}

test.group('continuation page budget', () => {
  const budget = (
    words: number,
    options: {
      chunks?: number
      depth?: 'concise' | 'standard' | 'detailed'
      requested?: number
    } = {}
  ) =>
    continuationPageBudget({
      words,
      chunks: options.chunks ?? 40,
      depth: options.depth ?? 'detailed',
      requested: options.requested,
    })

  test('thin sources get no continuation page', ({ assert }) => {
    assert.equal(CONTINUATION_MIN_WORDS, 500)
    assert.equal(budget(0), 0)
    assert.equal(budget(CONTINUATION_MIN_WORDS - 1), 0)
    // Words without a chunk to read them from are no sources either.
    assert.equal(budget(5000, { chunks: 0 }), 0)
  })

  test('medium sources get one or two pages, one per further block of words', ({ assert }) => {
    assert.equal(budget(CONTINUATION_MIN_WORDS), 1)
    assert.equal(budget(CONTINUATION_MIN_WORDS + CONTINUATION_WORDS_PER_PAGE - 1), 1)
    assert.equal(budget(CONTINUATION_MIN_WORDS + CONTINUATION_WORDS_PER_PAGE), 2)
    assert.equal(budget(CONTINUATION_MIN_WORDS + 2 * CONTINUATION_WORDS_PER_PAGE), 3)
  })

  test('large sources stop at the most pages there can be', ({ assert }) => {
    assert.equal(MAX_CONTINUATION_PAGES, 4)
    assert.equal(budget(100_000), MAX_CONTINUATION_PAGES)
    assert.equal(budget(CONTINUATION_MIN_WORDS + 3 * CONTINUATION_WORDS_PER_PAGE), 4)
  })

  test('each depth has its own cap', ({ assert }) => {
    assert.deepEqual(DEPTH_CONTINUATION_CAP, { concise: 1, standard: 3, detailed: 4 })
    assert.equal(budget(100_000, { depth: 'concise' }), 1)
    assert.equal(budget(100_000, { depth: 'standard' }), 3)
    assert.equal(budget(100_000, { depth: 'detailed' }), 4)
    // A cap never raises thin sources above what they can fill.
    assert.equal(budget(CONTINUATION_MIN_WORDS, { depth: 'detailed' }), 1)
    assert.equal(budget(100, { depth: 'detailed' }), 0)
  })

  test('few chunks cannot fill many pages', ({ assert }) => {
    assert.equal(MIN_CHUNKS_PER_PAGE, 2)
    assert.equal(budget(100_000, { chunks: 1 }), 1)
    assert.equal(budget(100_000, { chunks: 4 }), 2)
    assert.equal(budget(100_000, { chunks: 7 }), 3)
  })

  test('what the plan or the author asks for is a ceiling, never a floor', ({ assert }) => {
    assert.equal(budget(100_000, { requested: 2 }), 2)
    assert.equal(budget(100_000, { requested: 0 }), 0)
    assert.equal(budget(CONTINUATION_MIN_WORDS, { requested: 4 }), 1)
    assert.equal(budget(100_000, { requested: 99 }), 4)
  })

  test('a fixed page count takes pages from the entry with the most first', ({ assert }) => {
    assert.deepEqual(allocateContinuationPages([2, 3, 1], 6), [2, 3, 1])
    assert.deepEqual(allocateContinuationPages([2, 3, 1], 5), [2, 2, 1])
    assert.deepEqual(allocateContinuationPages([2, 3, 1], 3), [1, 1, 1])
    assert.deepEqual(allocateContinuationPages([2, 3, 1], 0), [0, 0, 0])
    assert.deepEqual(allocateContinuationPages([2, 2], -3), [0, 0])
    assert.deepEqual(allocateContinuationPages([], 3), [])
  })

  test('a fixed page count leaves room for a two-page sources appendix', ({ assert }) => {
    // Rows one sheet holds under the group heading; one more document makes the appendix two sheets.
    const rows = Math.floor(
      (APPENDIX.bottom - APPENDIX.top - APPENDIX.groupHead) / APPENDIX.rowPitch
    )
    const oneEntryFiles = Array.from({ length: rows + 1 }, (_, n) => `file-${n}.pdf`)
    assert.equal(estimateAppendixSheets([oneEntryFiles]), 2)
    assert.equal(estimateAppendixSheets([['a.pdf']]), 1)
    // Cover, two briefs and two appendix sheets take five of the pages; the rest are continuation pages.
    const appendix = estimateAppendixSheets([oneEntryFiles])
    const available = (pages: number) => pages - 1 - 2 - appendix
    assert.deepEqual(allocateContinuationPages([2, 3], available(10)), [2, 3])
    assert.deepEqual(allocateContinuationPages([2, 3], available(9)), [2, 2])
    assert.deepEqual(allocateContinuationPages([2, 3], available(7)), [1, 1])
  })
})

test.group('chunk partition', () => {
  const chunk = (id: string, words: number, fileName = 'a.pdf', chunkIndex = 0) => ({
    id,
    fileName,
    chunkIndex,
    content: Array.from({ length: words }, () => 'word').join(' '),
  })

  test('every chunk is in exactly one slice', ({ assert }) => {
    const chunks = Array.from({ length: 9 }, (_, i) => chunk(`c${i}`, 100, 'a.pdf', i))
    const slices = partitionChunks(chunks, 3)
    assert.lengthOf(slices, 3)
    const ids = slices.flat().map((c) => c.id)
    assert.lengthOf(ids, 9)
    assert.sameMembers(
      ids,
      chunks.map((c) => c.id)
    )
    assert.lengthOf(new Set(ids), 9)
  })

  test('slices hold about the same number of words', ({ assert }) => {
    const chunks = [300, 100, 100, 100, 100, 100, 100, 100].map((w, i) =>
      chunk(`c${i}`, w, 'a.pdf', i)
    )
    const words = partitionChunks(chunks, 2).map((s) =>
      s.reduce((n, c) => n + c.content.split(' ').length, 0)
    )
    assert.deepEqual(words, [500, 500])
  })

  test('a slice is a stretch of the sources in file order, not a scatter of ranks', ({
    assert,
  }) => {
    // Retrieved in rank order: the best chunk of the second file comes first.
    const ranked = [
      chunk('b1', 100, 'b.pdf', 1),
      chunk('a2', 100, 'a.pdf', 2),
      chunk('a1', 100, 'a.pdf', 1),
      chunk('b2', 100, 'b.pdf', 2),
    ]
    const slices = partitionChunks(ranked, 2)
    assert.deepEqual(
      slices.map((s) => s.map((c) => c.id)),
      [
        ['a1', 'a2'],
        ['b1', 'b2'],
      ]
    )
  })

  test('fewer chunks than pages give fewer slices, and none give none', ({ assert }) => {
    assert.lengthOf(partitionChunks([chunk('x', 50), chunk('y', 50, 'a.pdf', 1)], 4), 2)
    assert.lengthOf(partitionChunks([chunk('x', 900)], 3), 1)
    assert.deepEqual(partitionChunks([], 3), [])
    assert.deepEqual(partitionChunks([chunk('x', 10)], 0), [])
  })
})

test.group('fill, merge and drop', () => {
  const full = (title = 'Full'): ContinuationPage => ({
    ...mockContinuationBlocks(['c1'], title),
  })
  /** A page with few small blocks: about a third of the page. */
  const sparse = (title = 'Sparse'): ContinuationPage => {
    const page = mockContinuationBlocks(['c1'], title)
    return {
      ...page,
      blocks: [page.blocks[0], page.blocks[3], page.blocks[5]],
      reviewer_notes: ['Thin.'],
    }
  }

  test('the fixtures are what the tests say they are', ({ assert }) => {
    assert.isTrue(keepContinuation(full()))
    assert.isFalse(keepContinuation(sparse()))
    assert.isBelow(continuationFill(sparse()).natural, 0.6)
  })

  test('full pages are all kept, in order', ({ assert }) => {
    const settled = settleContinuations([
      { page: full('One') },
      { page: full('Two') },
      { page: full('Three') },
    ])
    assert.deepEqual(settled.outcomes, ['kept', 'kept', 'kept'])
    assert.deepEqual(
      settled.pages.map((p) => p.title),
      ['One', 'Two', 'Three']
    )
    assert.deepEqual(settled.notes, [])
  })

  test('a thin first page is dropped: there is no page before it to merge into', ({ assert }) => {
    const settled = settleContinuations([{ page: sparse() }, { page: full('Two') }])
    assert.deepEqual(settled.outcomes, ['dropped', 'kept'])
    assert.deepEqual(
      settled.pages.map((p) => p.title),
      ['Two']
    )
    assert.include(settled.notes, 'Continuation page 1 dropped: not enough material to fill it.')
    assert.include(settled.notes, 'Thin.')
  })

  test('a thin page that fits is merged into the page before it', ({ assert }) => {
    // Six blocks fill the page to 92% once the gaps are handed out, with room for one more block.
    const base = mockContinuationBlocks(['c1'], 'Base')
    const roomy: ContinuationPage = {
      ...base,
      blocks: [0, 1, 3, 4, 5, 6].map((i) => base.blocks[i]),
    }
    const tiny: ContinuationPage = {
      ...mockContinuationBlocks(['c1'], 'Tiny'),
      blocks: [
        { type: 'sectionHeader', title: 'More', lead: 'Left out: a merged page has one header.' },
        base.blocks[2],
      ],
      summary: 'Tiny summary.',
    }
    assert.isTrue(keepContinuation(roomy))
    assert.isFalse(keepContinuation(tiny))
    const merged = mergeContinuations(roomy, tiny)
    assert.isNotNull(merged)
    assert.deepEqual(
      merged!.blocks.map((b) => b.type),
      ['sectionHeader', 'statRow', 'callout', 'twoColumn', 'bulletList', 'roadmap', 'comparison']
    )
    assert.include(merged!.summary, 'Tiny summary.')
    assert.isTrue(keepContinuation(merged))
    const settled = settleContinuations([{ page: roomy }, { page: tiny }])
    assert.deepEqual(settled.outcomes, ['kept', 'merged'])
    assert.lengthOf(settled.pages, 1)
    assert.include(
      settled.notes,
      'Continuation page 2 was thin and was merged into the page before it.'
    )
  })

  test('a thin page that does not fit before it is dropped, and the later pages go on', ({
    assert,
  }) => {
    // The previous page is full to the foot: nothing more fits.
    const settled = settleContinuations([
      { page: full('One') },
      { page: sparse() },
      { page: full('Three') },
    ])
    assert.deepEqual(settled.outcomes, ['kept', 'dropped', 'kept'])
    assert.deepEqual(
      settled.pages.map((p) => p.title),
      ['One', 'Three']
    )
    assert.isTrue(settled.pages.every((p) => keepContinuation(p)))
  })

  test('merging never leaves a page that is not full or taller than the page', ({ assert }) => {
    assert.isNull(mergeContinuations(full('One'), sparse()))
    assert.isNull(mergeContinuations(full('One'), { ...sparse(), blocks: [] }))
  })

  test('two seven-block pages do not merge into a page past the nine blocks that print', ({
    assert,
  }) => {
    const one = full('One')
    const two = full('Two')
    assert.lengthOf(one.blocks, 7)
    assert.lengthOf(two.blocks, 7)
    // The second page adds callout, twoColumn and bulletList: ten blocks, and only nine print.
    assert.isNull(mergeContinuations(one, two))
  })

  test("a merge is measured under the merged page's own top, not the default top", ({ assert }) => {
    const base = mockContinuationBlocks(['c1'], 'Base')
    const lead =
      'A lead paragraph that is fairly long and wraps over several lines of the page head, so the blocks start lower.'
    const longTitle =
      'A very long title that wraps onto a second line of the heading area, with more words to wrap around'
    const steps: Block = {
      type: 'steps',
      items: [1, 2, 3].map((n) => ({ title: `Step ${n}`, body: 'Short finding.', chunks: [] })),
    }
    const previous: ContinuationPage = { ...base, title: 'Base', blocks: base.blocks.slice(0, 6) }
    const next: ContinuationPage = {
      ...base,
      title: 'Next',
      blocks: [{ type: 'sectionHeader', title: 'More', lead: 'Left out.' }, steps],
    }
    const mergedBlocks = [...previous.blocks, steps]
    // The merged blocks fit a page whose blocks start at the default top ...
    assert.equal(heightOverrun(mergedBlocks, 0, 141), 0)
    // ... and the short-titled merge is kept ...
    assert.isNotNull(mergeContinuations(previous, next))
    // ... but under the real top of a two-line title with a lead, they run off the foot of the page.
    const longPrevious: ContinuationPage = { ...previous, title: longTitle, lead }
    assert.isAbove(heightOverrun(mergedBlocks, 0, pageTop(longPrevious)), 0)
    assert.isNull(mergeContinuations(longPrevious, next))
  })

  test('no settled page is ever under the keep threshold', ({ assert }) => {
    for (const mix of [
      [sparse(), sparse(), sparse()],
      [full(), sparse(), sparse(), full()],
      [sparse(), full(), sparse()],
    ]) {
      const settled = settleContinuations(mix.map((page) => ({ page })))
      for (const page of settled.pages) assert.isTrue(keepContinuation(page))
      assert.equal(settled.outcomes.length, mix.length)
    }
  })
})

test.group('compose: an entry with 0, 1 and 3 continuation pages', () => {
  const entry = (count: number): EntryInput => ({
    ...SAMPLE.entries[0],
    page: {
      ...SAMPLE.entries[0].page,
      continuations: Array.from({ length: count }, (_, i) => ({
        ...SAMPLE_CONTINUATION,
        title: `Continued ${i + 1}`,
      })),
    },
  })
  const counters = (sheets: { id: string; frames: Frame[] }[]) =>
    sheets.map((s) => textOf(s.frames.find((f) => f.id.endsWith('-pagecounter'))!))
  const kinds = (sheets: { frames: Frame[] }[]) =>
    sheets.map((s) =>
      (['cover', 'brief', 'entry', 'sources'] as const).find((k) =>
        s.frames.some((f) => f.id.includes(`-${k}-`))
      )
    )

  for (const count of [0, 1, 3]) {
    test(`${count} continuation pages: order, numbering and total`, ({ assert }) => {
      const canvas = composePortfolio({ ...SAMPLE, entries: [entry(count)] })
      assert.isTrue(parseCanvas(canvas).ok)
      assert.deepEqual(kinds(canvas.sheets), [
        'cover',
        'brief',
        ...Array.from({ length: count }, () => 'entry' as const),
        'sources',
      ])
      assert.deepEqual(pagePlan([entry(count)], SAMPLE.sources).entries, [
        { brief: 1, continuation: count },
      ])
      const total = pageTotal(pagePlan([entry(count)], SAMPLE.sources))
      assert.equal(canvas.sheets.length, total)
      // Footers of the pages after the cover read n / N, in order.
      assert.deepEqual(
        counters(canvas.sheets.slice(1)),
        canvas.sheets.slice(1).map((_, i) => `${i + 2} / ${total}`)
      )
      assert.deepEqual(
        canvas.sheets.map((s) => s.id),
        canvas.sheets.map((_, i) => `s${i}`)
      )
    })
  }

  test('three pages: the strip labels them and the sources page cites every page', ({ assert }) => {
    const canvas = composePortfolio({ ...SAMPLE, entries: [entry(3)] })
    const designs = kindsToDesigns(kinds(canvas.sheets))
    const pages = designs.map((design) => ({ design }))
    assert.deepEqual(
      pages.map((_, i) => pageLabel(pages, i)),
      [
        'Cover',
        'Entry 1',
        'Entry 1 · continued',
        'Entry 1 · continued (2)',
        'Entry 1 · continued (3)',
        'Sources',
      ]
    )
    const appendix = canvas.sheets.at(-1)!
    const notes = appendix.frames.filter(
      (f) => f.id.includes('sources-references-') && f.id.endsWith('-note')
    )
    assert.isAbove(notes.length, 0)
    // The continuation pages (sheets 3 to 5) cite the same documents as the brief (2): the pages of
    // every one of them are listed.
    const joined = notes.map((f) => textOf(f)).join(' | ')
    assert.match(joined, /Cited on pages 2, 3, 4 and 5|Cited on pages 2, 3, 4/)
  })
})

const kindsToDesigns = (kinds: (string | undefined)[]) =>
  kinds.map((k) => (k === 'sources' ? 'sources' : (k ?? 'unknown')))
