import { test } from '@japa/runner'
import type CanvasGenerationPage from '#models/canvas_generation_page'
import { entryToRegenerate } from '../../app/services/canvas/portfolio/portfolio_regenerate.ts'
import type { StoredPlan } from '../../app/services/canvas/portfolio/portfolio_pipeline.ts'
import type { DetailPage, EntryPage } from '../../shared/canvas/portfolio/content.ts'

/** Stored rows: a cover, entry A (brief and one detail), entry B (brief and two details). */
const stored = [
  { pageIndex: 0, designId: 'cover', purpose: 'Cover.', queries: [] },
  {
    pageIndex: 1,
    designId: 'brief',
    purpose: 'Purpose A.',
    queries: ['Entry A subject', 'Question A1', 'Question A2'],
  },
  { pageIndex: 2, designId: 'detail', purpose: 'Detail of A.', queries: [] },
  {
    pageIndex: 3,
    designId: 'brief',
    purpose: 'Purpose B.',
    queries: ['Entry B subject', 'Question B1'],
  },
  { pageIndex: 4, designId: 'detail', purpose: 'Detail of B.', queries: [] },
  { pageIndex: 5, designId: 'detail', purpose: 'Second detail of B.', queries: [] },
] as unknown as CanvasGenerationPage[]

const detail = (heading: string) => ({ heading }) as unknown as DetailPage
const contents = [
  {
    title: 'Entry A',
    category: 'Service design',
    summary: 'A summary.',
    details: [detail('A detail')],
  },
  {
    title: 'Entry B',
    category: 'Research',
    summary: 'B summary.',
    details: [detail('B first'), detail('B second')],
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
      detailPages: 1,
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
  test('a detail row resolves to its brief entry and that brief row queries', ({ assert }) => {
    const { j, queries, entry } = entryToRegenerate(stored, plan, contents, 2)
    assert.equal(j, 0)
    assert.deepEqual(queries, ['Entry A subject', 'Question A1', 'Question A2'])
    assert.equal(entry.title, 'Entry A')
    assert.equal(entry.purpose, 'Planned purpose A.')
    assert.deepEqual(entry.questions, ['Planned question A1', 'Planned question A2'])
  })

  test('the second entry detail rows resolve to the second brief', ({ assert }) => {
    for (const index of [3, 4, 5]) {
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

  test('detailPages comes from the plan when it is planned', ({ assert }) => {
    assert.equal(entryToRegenerate(stored, plan, contents, 1).entry.detailPages, 1)
  })

  test('detailPages falls back to the stored detail count when the plan has none', ({ assert }) => {
    assert.equal(entryToRegenerate(stored, plan, contents, 3).entry.detailPages, 2)
    const bare = { ...plan, pages: [] } as unknown as StoredPlan
    assert.equal(entryToRegenerate(stored, bare, contents, 1).entry.detailPages, 1)
  })
})
