import { test } from '@japa/runner'
import {
  briefPageSchema,
  planEntrySchema,
  type ContinuationPage,
  type PlanEntry,
} from '../../shared/canvas/portfolio/content.ts'
import {
  SOURCE_TALK,
  briefCitedChunks,
  sanitizeBrief,
  validateBrief,
} from '../../shared/canvas/portfolio/quality.ts'
import {
  BRIEF_FILL_TARGET,
  CONTINUATION_MIN_FILL,
  CONTINUATION_MIN_ROWS,
  decideContinuation,
  emptySlots,
  hasMoreMaterial,
  keepContinuation,
  needsExpand,
} from '../../app/services/canvas/portfolio/portfolio_writer.ts'
import type { SourceChunk } from '../../app/services/documents/chunk_metadata_service.ts'
import { boundContinuation } from '../../app/services/canvas/portfolio/portfolio_planner.ts'
import {
  CONTINUATION_MIN_WORDS,
  continuationAllowed,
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

  test('a figure in brief prose must appear in its cited chunks', ({ assert }) => {
    const page = brief()
    page.challenge.text = 'Officers retyped 3,000 invoices by hand.'
    assert.deepEqual(
      validateBrief(page, evidence).map((p) => `${p.code}:${p.field}:${p.detail}`),
      ['unsupported_number:challenge:3000']
    )
  })
})

test.group('continuation bound', () => {
  test('a continuation page needs enough source words', ({ assert }) => {
    assert.equal(CONTINUATION_MIN_WORDS, 900)
    assert.isFalse(continuationAllowed(CONTINUATION_MIN_WORDS - 1))
    assert.isTrue(continuationAllowed(CONTINUATION_MIN_WORDS))
    assert.isTrue(continuationAllowed(10_000))
  })

  test('a plan entry without a continuation flag means none', ({ assert }) => {
    const entry = {
      title: 'A',
      category: 'B',
      purpose: 'C',
      questions: ['q1?', 'q2?'],
    }
    assert.isFalse(planEntrySchema.parse(entry).continuation)
  })

  test("the flag is cleared when an entry's share of the sources is thin", ({ assert }) => {
    const entry = (continuation?: boolean): PlanEntry => ({
      title: 'A',
      category: 'B',
      purpose: 'C',
      questions: ['q1?', 'q2?'],
      keyTerms: [],
      wantsImages: false,
      continuation,
    })
    const min = CONTINUATION_MIN_WORDS
    // The words are shared between the entries: each gets its share.
    assert.deepEqual(
      boundContinuation([entry(true), entry(true), entry()], 3 * min - 1).map(
        (e) => e.continuation
      ),
      [false, false, false]
    )
    assert.deepEqual(
      boundContinuation([entry(true), entry(false), entry()], 3 * min).map((e) => e.continuation),
      [true, false, false]
    )
    assert.deepEqual(
      boundContinuation([entry(true)], 0).map((e) => e.continuation),
      [false]
    )
  })
})

test.group('expand trigger and continuation keep rule', () => {
  const rowsOf = (count: number, body: string): ContinuationPage =>
    ({
      title: 'T',
      category: 'C',
      intro: 'I',
      rows: Array.from({ length: count }, (_, i) => ({ label: `Row ${i}`, body, chunks: ['a'] })),
      claims: [],
      summary: 'S',
      reviewer_notes: ['Row 2 is thin.'],
    }) as ContinuationPage
  const long =
    'Planners compared twelve districts against the baseline each summer, using the same sensors in every district through the whole pilot and recording the readings at noon and at night.'

  test('a brief under 90% of the page is expanded once', ({ assert }) => {
    assert.equal(BRIEF_FILL_TARGET, 0.9)
    assert.isTrue(needsExpand(0.89))
    assert.isFalse(needsExpand(0.9))
    assert.isFalse(needsExpand(1))
  })

  test('an expand call needs extra material or sources holding twice the brief words', ({
    assert,
  }) => {
    const chunk = (id: string, words: number) =>
      ({ id, content: Array.from({ length: words }, () => 'word').join(' ') }) as SourceChunk
    const page = brief()
    assert.isFalse(hasMoreMaterial(page, [chunk('a', 3)], []))
    assert.isTrue(hasMoreMaterial(page, [chunk('a', 3)], [chunk('c', 3)]))
    assert.isTrue(hasMoreMaterial(page, [chunk('a', 1000)], []))
  })

  test('a continuation page needs 6 printed rows filling 75% of their lines', ({ assert }) => {
    assert.equal(CONTINUATION_MIN_ROWS, 6)
    assert.equal(CONTINUATION_MIN_FILL, 0.75)
    assert.isTrue(keepContinuation(rowsOf(6, long)))
    // Too few rows, however long: five rows cannot fill the page.
    assert.isFalse(keepContinuation(rowsOf(5, long)))
    assert.isFalse(keepContinuation(rowsOf(3, long)))
    // Enough rows, but short ones leave the page sparse.
    assert.isFalse(keepContinuation(rowsOf(6, 'Short.')))
    assert.isFalse(keepContinuation(undefined))
  })

  test('rows with an empty body do not count as printed', ({ assert }) => {
    const page = rowsOf(6, long)
    page.rows[0].body = ''
    page.rows[1].body = ''
    page.rows[2].body = ''
    assert.isFalse(keepContinuation(page))
  })

  test('a dropped continuation page moves its notes to the brief with a note', ({ assert }) => {
    const sparse = rowsOf(2, 'Short.')
    const { page } = decideContinuation(brief(), sparse)
    assert.isUndefined(page.continuation)
    assert.include(page.reviewer_notes, 'Row 2 is thin.')
    assert.include(
      page.reviewer_notes,
      'Continuation page dropped: not enough material to fill it.'
    )
    const kept = decideContinuation(brief(), rowsOf(6, long)).page
    assert.isDefined(kept.continuation)
    assert.notInclude(
      kept.reviewer_notes,
      'Continuation page dropped: not enough material to fill it.'
    )
  })

  test('empty optional slots are named for the expand call', ({ assert }) => {
    assert.deepEqual(emptySlots(brief()), ['results', 'steps', 'capabilities', 'roadmap', 'cta'])
  })
})
