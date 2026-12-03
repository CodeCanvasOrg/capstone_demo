import { test } from '@japa/runner'
import {
  briefPageSchema,
  planEntrySchema,
  type PlanEntry,
} from '../../shared/canvas/portfolio/content.ts'
import {
  SOURCE_TALK,
  briefCitedChunks,
  sanitizeBrief,
  validateBrief,
  validateDetail,
} from '../../shared/canvas/portfolio/quality.ts'
import { SAMPLE_DETAIL } from '../../shared/canvas/portfolio/sample.ts'
import { boundDetailPages } from '../../app/services/canvas/portfolio/portfolio_planner.ts'
import {
  DETAIL_PAGE_MIN_WORDS,
  detailPageLimit,
} from '../../app/services/canvas/portfolio/portfolio_prompts.ts'

const evidence = new Map([
  ['a', 'Processing time fell from 12 minutes to 90 seconds in the pilot.'],
  ['b', 'The team handled 1,200 declarations a week.'],
])

const brief = () => {
  return briefPageSchema.parse({
    title: 'Customs automation',
    category: 'Trade and customs',
    headline: 'Customs paperwork in seconds',
    subhead: 'How documents were read automatically.',
    results: [
      { value: '90 seconds', label: 'Per declaration', evidence: 'measured', chunks: ['a'] },
    ],
    challenge: { text: 'Officers retyped invoices by hand.', chunks: ['b'] },
    solution: { text: 'Fields are extracted automatically.', chunks: ['a'] },
    steps: [
      { title: 'Capture the documents', body: 'Scan.', chunks: ['a'] },
      { title: 'Extract the fields', body: 'Read.', chunks: ['a'] },
      { title: 'Check the result', body: 'Review.', chunks: ['a'] },
    ],
    illustration: {
      subject: 'Customs desk',
      scene: 'An officer scans invoices.',
      objects: ['scanner'],
    },
    summary: 'Faster declarations.',
  })
}

test.group('brief copy quality', () => {
  test('a clean brief has no problems', ({ assert }) => {
    assert.deepEqual(validateBrief(brief(), evidence), [])
  })

  test('source talk is rejected in any client-facing field', ({ assert }) => {
    for (const phrase of [
      'The source says officers retyped invoices.',
      'The case study does not describe the cost.',
      'See chunk 4 for details.',
      'Officers retyped invoices [1].',
      'The budget is not stated.',
      'There is no information on cost.',
    ]) {
      assert.isTrue(SOURCE_TALK.test(phrase), phrase)
      const page = brief()
      page.challenge.text = phrase
      assert.include(
        validateBrief(page, evidence).map((p) => `${p.code}:${p.field}`),
        'source_talk:challenge'
      )
    }
    assert.isFalse(SOURCE_TALK.test('Officers scan the documents and check the fields.'))
  })

  test('a result needs a figure that its cited chunks contain', ({ assert }) => {
    const page = brief()
    page.results = [
      { value: 'Up to 95%', label: 'Faster', evidence: 'estimated', chunks: ['a'] },
      { value: 'Much faster', label: 'No figure', evidence: 'estimated', chunks: ['a'] },
      { value: '1,200', label: 'Uncited', evidence: 'measured', chunks: [] },
      { value: '1,200', label: 'Declarations', evidence: 'measured', chunks: ['b'] },
    ]
    assert.deepEqual(
      validateBrief(page, evidence).map((p) => `${p.code}:${p.field}`),
      ['result_unsupported:results[0]', 'result_no_figure:results[1]', 'result_uncited:results[2]']
    )
  })

  test('challenge and solution must cite a chunk when there are sources', ({ assert }) => {
    const page = brief()
    page.challenge.chunks = []
    page.solution.chunks = []
    assert.deepEqual(
      validateBrief(page, evidence).map((p) => p.field),
      ['challenge', 'solution']
    )
    assert.deepEqual(validateBrief(page, new Map()), [])
  })

  test('step titles must differ', ({ assert }) => {
    const page = brief()
    page.steps[2].title = 'capture the documents.'
    assert.deepEqual(
      validateBrief(page, evidence).map((p) => `${p.code}:${p.field}`),
      ['duplicate_step:steps[2].title']
    )
  })

  test('an unrecognised evidence word becomes estimated, never measured', ({ assert }) => {
    const parse = (tag: string) =>
      briefPageSchema.parse({
        ...brief(),
        results: [{ value: '1', label: 'x', evidence: tag, chunks: [] }],
      }).results[0].evidence
    assert.equal(parse('pretty sure'), 'estimated')
    assert.equal(parse('Measured'), 'measured')
    assert.equal(parse('target'), 'design_target')
    assert.equal(parse('reported'), 'client_reported')
  })

  test('chunk ids the application did not supply are dropped', ({ assert }) => {
    const { page, dropped } = sanitizeBrief(brief(), new Set(['a']))
    assert.isTrue(dropped)
    assert.deepEqual(briefCitedChunks(page), ['a'])
  })

  test('a detail page is checked for source talk and uncited rows', ({ assert }) => {
    const detail = structuredClone(SAMPLE_DETAIL)
    detail.lead = 'The source describes three stages.'
    assert.include(
      validateDetail(detail, evidence).map((p) => p.code),
      'source_talk'
    )
  })

  test('a figure in brief prose or a detail row must appear in its cited chunks', ({ assert }) => {
    const page = brief()
    page.challenge.text = 'Officers retyped 3,000 invoices by hand.'
    assert.deepEqual(
      validateBrief(page, evidence).map((p) => `${p.code}:${p.field}:${p.detail}`),
      ['unsupported_number:challenge:3000']
    )
    const detail = structuredClone(SAMPLE_DETAIL)
    detail.table!.rows[0] = { cells: ['Stage', 'Took 7 days'], chunks: ['a'] }
    assert.deepEqual(
      validateDetail(detail, evidence)
        .filter((p) => p.code === 'unsupported_number')
        .map((p) => `${p.code}:${p.field}:${p.detail}`),
      ['unsupported_number:table.rows[0]:7']
    )
  })
})

test.group('detail page bound', () => {
  test('detail pages are limited by source words', ({ assert }) => {
    const [one, two] = DETAIL_PAGE_MIN_WORDS
    assert.equal(detailPageLimit(one - 1), 0)
    assert.equal(detailPageLimit(one), 1)
    assert.equal(detailPageLimit(two - 1), 1)
    assert.equal(detailPageLimit(two), 2)
    assert.equal(detailPageLimit(10_000), 2)
  })

  test('a plan entry without detailPages means none, and more than two is refused', ({
    assert,
  }) => {
    const entry = {
      title: 'A',
      category: 'B',
      purpose: 'C',
      questions: ['q1?', 'q2?'],
    }
    assert.equal(planEntrySchema.parse(entry).detailPages, 0)
    assert.isFalse(planEntrySchema.safeParse({ ...entry, detailPages: 3 }).success)
  })

  test("the plan is clamped to what an entry's share of the sources supports", ({ assert }) => {
    const entry = (detailPages?: number): PlanEntry => ({
      title: 'A',
      category: 'B',
      purpose: 'C',
      questions: ['q1?', 'q2?'],
      keyTerms: [],
      wantsImages: false,
      detailPages,
    })
    const [one, two] = DETAIL_PAGE_MIN_WORDS
    // Two entries share the words: each gets half.
    assert.deepEqual(
      boundDetailPages([entry(2), entry(1), entry()], 3 * one - 1).map((e) => e.detailPages),
      [0, 0, 0]
    )
    assert.deepEqual(
      boundDetailPages([entry(2), entry(1), entry()], 3 * one).map((e) => e.detailPages),
      [1, 1, 0]
    )
    assert.deepEqual(
      boundDetailPages([entry(2), entry(2)], 2 * two).map((e) => e.detailPages),
      [2, 2]
    )
    assert.deepEqual(
      boundDetailPages([entry(2)], 0).map((e) => e.detailPages),
      [0]
    )
  })
})
