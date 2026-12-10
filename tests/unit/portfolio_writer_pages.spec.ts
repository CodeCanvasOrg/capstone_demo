import { test } from '@japa/runner'
import PortfolioWriter, {
  spareChunks,
  type WriteContext,
} from '../../app/services/canvas/portfolio/portfolio_writer.ts'
import type { SourceChunk } from '../../app/services/documents/chunk_metadata_service.ts'
import {
  briefPageSchema,
  citedChunks,
  type ContinuationPage,
} from '../../shared/canvas/portfolio/content.ts'
import { heightOverrun, pageTop, splitLead } from '../../shared/canvas/portfolio/blocks.ts'
import { canvasOptionsSchema } from '../../shared/canvas/options.ts'
import { mockContinuationBlocks } from '../helpers/continuation_blocks.ts'

const chunk = (n: number, words = 200): SourceChunk =>
  ({
    id: `c${n}`,
    fileName: 'report.pdf',
    chunkIndex: n,
    pageNumber: null,
    section: null,
    content: `Section ${n}. ${Array.from({ length: words }, (_, i) => `detail${n}x${i}`).join(' ')} The measured drop was 2.4 across 12 districts and 83 sensors.`,
  }) as unknown as SourceChunk

const plan = {
  title: 'Cooling',
  category: 'Urban heat',
  purpose: 'Show what worked.',
  questions: ['What changed?', 'How was it measured?'],
  keyTerms: [],
  wantsImages: false,
  continuationPages: 3,
}

const brief = () =>
  briefPageSchema.parse({
    title: 'Cooling',
    category: 'Urban heat',
    headline: 'Trees cool districts',
    subhead: 'How the planners did it.',
    challenge: { text: 'Hot streets.', chunks: ['c0'] },
    solution: { text: 'Plant trees.', chunks: ['c0'] },
    illustration: { subject: 's', scene: 'scene', objects: [] },
    summary: 'Brief summary.',
  })

function setup(figures = 0, shape?: (ids: string[], corrections: string[]) => ContinuationPage) {
  const calls: { sources: string[]; payload: any; system: string; corrections: string[] }[] = []
  const provider = {
    async writeCaseStudyBrief(input: { user: string }) {
      const ids = [...String(JSON.parse(input.user).sources).matchAll(/Source chunk ID: ([^;]+);/g)]
      const first = ids.slice(0, 1).map((m) => m[1])
      return {
        ...brief(),
        challenge: { text: 'Hot streets.', chunks: first },
        solution: { text: 'Plant trees.', chunks: first },
      }
    },
    async writeCaseStudyContinuation(input: {
      system: string
      user: string
      corrections?: string[]
    }) {
      const payload = JSON.parse(input.user)
      const ids = [...String(payload.sources).matchAll(/Source chunk ID: ([^;]+);/g)].map(
        (m) => m[1]
      )
      calls.push({
        sources: ids,
        payload,
        system: input.system,
        corrections: input.corrections ?? [],
      })
      const page = shape
        ? shape(ids, input.corrections ?? [])
        : mockContinuationBlocks(ids.slice(0, 1), `Page ${calls.length}`)
      return { ...page, summary: `Summary of page ${calls.length}.` } as ContinuationPage
    },
  }
  const ctx: WriteContext = {
    title: 'Portfolio',
    thesis: 'Thesis',
    audience: 'Planners',
    outline: [{ title: 'Cooling', purpose: 'Show what worked.' }],
    options: canvasOptionsSchema.parse({ depth: 'detailed' }),
    figures,
    guard: async () => {},
  }
  const writer = new PortfolioWriter(provider as never)
  return { calls, ctx, writer }
}

test.group('writer: continuation pages in turn', () => {
  test('each page is written from its own slice of chunks, none shared', async ({ assert }) => {
    const { calls, ctx, writer } = setup()
    const pool = Array.from({ length: 9 }, (_, i) => chunk(i))
    await writer.write(ctx, { ...plan, continuationPages: 3 }, 0, pool, [])
    const continuations = calls.filter((c) => c.payload.page)
    assert.isAtLeast(continuations.length, 2)
    const seen = new Set<string>()
    for (const call of continuations)
      for (const id of call.sources) {
        // A chunk goes to one page's first call; later calls of the same page (a fix or an expand) may
        // add spare chunks but never take another page's own slice before it is that page's turn.
        if (call.corrections.length === 0) {
          assert.isFalse(seen.has(id), `${id} is in two slices`)
          seen.add(id)
        }
      }
    // Position is told to the model: "page k of n".
    const first = continuations.find((c) => c.payload.page.number === 1)!
    assert.equal(first.payload.page.of, continuations[0].payload.page.of)
  })

  test('the next page is told what the earlier pages said', async ({ assert }) => {
    const { calls, ctx, writer } = setup()
    const pool = Array.from({ length: 9 }, (_, i) => chunk(i))
    await writer.write(ctx, { ...plan, continuationPages: 3 }, 0, pool, [])
    const second = calls.find((c) => c.payload.page?.number === 2)
    assert.isDefined(second)
    assert.lengthOf(second!.payload.earlierPages, 1)
    assert.equal(second!.payload.earlierPages[0].page, 1)
    assert.match(second!.payload.earlierPages[0].summary, /^Summary of page \d+\.$/)
    const first = calls.find((c) => c.payload.page?.number === 1)!
    assert.deepEqual(first.payload.earlierPages, [])
  })

  test('the number of pages follows the retrieved chunks, never more than planned', async ({
    assert,
  }) => {
    // 2 chunks of 100 words: under the minimum words, so no continuation call at all.
    const small = setup()
    await small.writer.write(small.ctx, plan, 0, [chunk(0, 100), chunk(1, 100)], [])
    assert.lengthOf(
      small.calls.filter((c) => c.payload.page || c.system.includes('continuation')),
      0
    )
    // Plenty of sources but the plan asks for none.
    const none = setup()
    await none.writer.write(
      none.ctx,
      { ...plan, continuationPages: 0 },
      0,
      Array.from({ length: 9 }, (_, i) => chunk(i)),
      []
    )
    assert.lengthOf(none.calls, 0)
    assert.equal(none.writer.pageBudget(none.ctx, [chunk(0, 5000), chunk(1, 5000)], 2), 1)
  })

  test('the prompt carries the page design: header, stats with tone, callout, a body that varies', async ({
    assert,
  }) => {
    const { calls, ctx, writer } = setup()
    await writer.write(
      ctx,
      { ...plan, continuationPages: 2 },
      0,
      Array.from({ length: 8 }, (_, i) => chunk(i)),
      []
    )
    const system = calls[0].system
    assert.include(system, 'Open with a sectionHeader')
    assert.include(system, 'skip the statRow rather than inventing one')
    assert.include(system, '"neutral"')
    assert.include(system, '"positive"')
    assert.include(system, '"negative"')
    assert.include(system, 'one callout')
    assert.include(system, 'This page leans towards')
    assert.include(system, 'page 1 of ')
  })
})

/**
 * A page whose blocks fit from the default top (141) but not from the top its own header needs: a
 * two-line title and a lead. The number of extra bullets is searched, so the case is asserted, not assumed.
 */
function pageBetweenTops(ids: string[]): ContinuationPage {
  const base = mockContinuationBlocks(
    ids,
    'How the cooling was checked against the baseline in every district'
  )
  for (let extra = 0; extra < 12; extra++) {
    const blocks = base.blocks.map((b) =>
      b.type === 'bulletList'
        ? {
            ...b,
            items: [
              ...b.items,
              ...Array.from(
                { length: extra },
                () => 'Keep the sensors where they are so each year is comparable.'
              ),
            ],
          }
        : b
    )
    const page = { ...base, blocks } as ContinuationPage
    if (
      heightOverrun(page.blocks) === 0 &&
      heightOverrun(splitLead(page).blocks, 0, pageTop(page)) > 0
    )
      return page
  }
  throw new Error('no test page fits the default top but not its own top')
}

test.group('writer: header height is measured from the page top', () => {
  test('a page that fits from 141 but not under its own two-line header is condensed', async ({
    assert,
  }) => {
    const { calls, ctx, writer } = setup(0, (ids, corrections) =>
      corrections.length
        ? mockContinuationBlocks(ids.slice(0, 1), 'Condensed')
        : pageBetweenTops(ids)
    )
    await writer.write(
      ctx,
      { ...plan, continuationPages: 2 },
      0,
      Array.from({ length: 8 }, (_, i) => chunk(i)),
      []
    )
    const condense = calls.filter((c) =>
      c.corrections.some((m) => /points taller than the page/.test(m))
    )
    assert.isAtLeast(condense.length, 1)
  })
})

test.group('writer: spare chunks for the expand call', () => {
  const pool = Array.from({ length: 6 }, (_, i) => chunk(i, 150))
  const slices = [pool.slice(0, 2), pool.slice(2, 4), pool.slice(4)]

  test('spare chunks are never the page’s own and stay within the word cap', ({ assert }) => {
    const spare = spareChunks(pool, slices, 1, [])
    assert.isTrue(spare.every((c) => !slices[1].some((own) => own.id === c.id)))
    assert.isAtMost(spare.length, 3)
    assert.isAbove(spare.length, 0)
  })

  test('chunks an earlier page cited are not offered again', ({ assert }) => {
    const earlier = {
      ...mockContinuationBlocks(['c4', 'c5']),
    } as ContinuationPage
    const spare = spareChunks(pool, slices, 1, [earlier]).map((c) => c.id)
    assert.notInclude(spare, 'c4')
    assert.notInclude(spare, 'c5')
  })
})

test.group('writer: adjust keeps the citations of an existing continuation page', () => {
  test('a rewritten page keeps the chunks it cited even when another slice holds them', async ({
    assert,
  }) => {
    // The stub hands the page back unchanged, as a model that is told to keep every chunk id would.
    const provider = {
      async writeCaseStudyBrief() {
        return brief()
      },
      async writeCaseStudyContinuation(input: { user: string; corrections?: string[] }) {
        const old = input.corrections?.[0]?.split('The continuation page you wrote:\n')[1]
        if (old) return JSON.parse(old) as ContinuationPage
        // Pages with no earlier version (the later slices) get a fresh page from their own sources.
        const ids = [
          ...String(JSON.parse(input.user).sources).matchAll(/Source chunk ID: ([^;]+);/g),
        ]
        return { ...mockContinuationBlocks([ids[0][1]], 'Fresh'), summary: 'Fresh summary.' }
      },
    }
    const { ctx } = setup()
    const writer = new PortfolioWriter(provider as never)
    const pool = Array.from({ length: 9 }, (_, i) => chunk(i))
    // The existing page cites chunks from the first and the last slice of the pool.
    const existingPage = {
      ...mockContinuationBlocks(['c0', 'c7', 'c8'], 'Page 1'),
      summary: 'Old summary.',
    } as ContinuationPage
    const written = {
      page: { ...brief(), continuations: [existingPage] },
      attempts: 0,
      tokens: 0,
      notes: [] as string[],
      supplied: pool,
    }
    const result = await writer.adjust(ctx, plan, 0, written, [], [], 'expand')
    const rewritten = result.page.continuations ?? []
    assert.lengthOf(rewritten, 1)
    const kept = new Set(citedChunks(rewritten[0]))
    for (const id of ['c0', 'c7', 'c8']) assert.isTrue(kept.has(id), `${id} was removed`)
    assert.notInclude(result.notes.join(' '), 'was not supplied')
  })
})
