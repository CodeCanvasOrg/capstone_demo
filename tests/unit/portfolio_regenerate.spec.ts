import { test } from '@japa/runner'
import type CanvasGenerationPage from '#models/canvas_generation_page'
import {
  entryToRegenerate,
  olderLayout,
} from '../../app/services/canvas/portfolio/portfolio_regenerate.ts'
import type { StoredPlan } from '../../app/services/canvas/portfolio/portfolio_pipeline.ts'
import type { ContinuationPage, EntryPage } from '../../shared/canvas/portfolio/content.ts'

/** Stored rows: a cover, entry A (brief and its continuation page), entry B (brief and its continuation page). */
const stored = [
  { pageIndex: 0, designId: 'cover', purpose: 'Cover.', queries: [] },
  {
    pageIndex: 1,
    designId: 'brief',
    purpose: 'Purpose A.',
    queries: ['Entry A subject', 'Question A1', 'Question A2'],
  },
  { pageIndex: 2, designId: 'entry', purpose: 'Continuation of A.', queries: [] },
  {
    pageIndex: 3,
    designId: 'brief',
    purpose: 'Purpose B.',
    queries: ['Entry B subject', 'Question B1'],
  },
  { pageIndex: 4, designId: 'entry', purpose: 'Continuation of B.', queries: [] },
] as unknown as CanvasGenerationPage[]

const continuation = (title: string) => ({ title }) as unknown as ContinuationPage
const contents = [
  {
    title: 'Entry A',
    category: 'Service design',
    summary: 'A summary.',
    continuation: continuation('A continued'),
  },
  {
    title: 'Entry B',
    category: 'Research',
    summary: 'B summary.',
    continuation: continuation('B continued'),
  },
] as unknown as EntryPage[]

const plan = {
  title: 'Plan',
  thesis: 'Thesis',
  audience: 'Audience',
  coverageGaps: [],
  pages: [
    {
      design: 'brief',
      title: 'Entry A',
      purpose: 'Planned purpose A.',
      questions: ['Planned question A1', 'Planned question A2'],
      keyTerms: ['term'],
      wantsImage: false,
      continuation: true,
    },
    {
      design: 'brief',
      title: 'Entry B',
      purpose: 'Planned purpose B.',
      questions: ['Planned question B1', 'Planned question B2'],
      keyTerms: [],
      wantsImage: false,
    },
  ],
} as unknown as StoredPlan

test.group('entryToRegenerate', () => {
  test('a continuation row resolves to its brief entry and that brief row queries', ({
    assert,
  }) => {
    const { j, queries, entry } = entryToRegenerate(stored, plan, contents, 2)
    assert.equal(j, 0)
    assert.deepEqual(queries, ['Entry A subject', 'Question A1', 'Question A2'])
    assert.equal(entry.title, 'Entry A')
    assert.equal(entry.purpose, 'Planned purpose A.')
    assert.deepEqual(entry.questions, ['Planned question A1', 'Planned question A2'])
  })

  test('the second entry continuation row resolves to the second brief', ({ assert }) => {
    for (const index of [3, 4]) {
      const { j, queries } = entryToRegenerate(stored, plan, contents, index)
      assert.equal(j, 1, `index ${index}`)
      assert.deepEqual(queries, ['Entry B subject', 'Question B1'], `index ${index}`)
    }
  })

  test('a brief row resolves to its own entry', ({ assert }) => {
    const { j, entry } = entryToRegenerate(stored, plan, contents, 3)
    assert.equal(j, 1)
    assert.equal(entry.title, 'Entry B')
    assert.equal(entry.purpose, 'Planned purpose B.')
  })

  test('continuation comes from the plan when it is planned', ({ assert }) => {
    assert.isTrue(entryToRegenerate(stored, plan, contents, 1).entry.continuation)
  })

  test('continuation falls back to whether a continuation page is stored', ({ assert }) => {
    assert.isTrue(entryToRegenerate(stored, plan, contents, 3).entry.continuation)
    const bare = { ...plan, pages: [] } as unknown as StoredPlan
    assert.isTrue(entryToRegenerate(stored, bare, contents, 1).entry.continuation)
    const none = [{ ...contents[0], continuation: undefined }, contents[1]] as EntryPage[]
    assert.isFalse(entryToRegenerate(stored, bare, none, 1).entry.continuation)
  })
})

test.group('olderLayout', () => {
  const rows = (...designIds: string[]) => designIds.map((designId) => ({ designId }))

  test('the current layout is not older', ({ assert }) => {
    assert.isFalse(olderLayout(rows('cover', 'brief', 'entry', 'sources')))
    assert.isFalse(olderLayout(rows('cover', 'brief', 'sources')))
  })

  test('an entry row without a brief before it is an older layout', ({ assert }) => {
    assert.isTrue(olderLayout(rows('cover', 'entry', 'sources')))
  })

  test('a detail row is an older layout', ({ assert }) => {
    assert.isTrue(olderLayout(rows('cover', 'brief', 'detail', 'sources')))
  })
})
