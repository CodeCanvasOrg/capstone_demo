import { test } from '@japa/runner'
import type { Block } from '../../shared/canvas/portfolio/blocks.ts'
import {
  briefPageSchema,
  continuationFill,
  planEntrySchema,
  type ContinuationPage,
  type PlanEntry,
} from '../../shared/canvas/portfolio/content.ts'
import {
  SOURCE_TALK,
  briefCitedChunks,
  sanitizeBrief,
  validateBrief,
  entrySheetFill,
} from '../../shared/canvas/portfolio/quality.ts'
import { composeContinuation, layoutFor } from '../../shared/canvas/portfolio/compose_blocks.ts'
import {
  BRIEF_FILL_TARGET,
  CONTINUATION_MIN_FILL,
  CONTINUATION_MIN_BLOCKS,
  decideContinuations,
  emptySlots,
  hasMoreMaterial,
  keepContinuation,
  needsExpand,
} from '../../app/services/canvas/portfolio/portfolio_writer.ts'
import type { SourceChunk } from '../../app/services/documents/chunk_metadata_service.ts'
import {
  boundContinuation,
  entryLimit,
} from '../../app/services/canvas/portfolio/portfolio_planner.ts'
import {
  CONTINUATION_MIN_WORDS,
  continuationAllowed,
} from '../../app/services/canvas/portfolio/portfolio_prompts.ts'
import { DEPTH_CONTINUATION_CAP } from '../../shared/canvas/portfolio/continuation_plan.ts'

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
    assert.equal(CONTINUATION_MIN_WORDS, 500)
    assert.isFalse(continuationAllowed(CONTINUATION_MIN_WORDS - 1))
    assert.isTrue(continuationAllowed(CONTINUATION_MIN_WORDS))
    assert.isTrue(continuationAllowed(10_000))
  })

  test('a plan entry without continuationPages means none', ({ assert }) => {
    const entry = {
      title: 'A',
      category: 'B',
      purpose: 'C',
      questions: ['q1?', 'q2?'],
    }
    assert.equal(planEntrySchema.parse(entry).continuationPages, 0)
  })

  test("the pages are cleared when an entry's share of the sources is thin", ({ assert }) => {
    const entry = (continuationPages?: number): PlanEntry => ({
      title: 'A',
      category: 'B',
      purpose: 'C',
      questions: ['q1?', 'q2?'],
      keyTerms: [],
      wantsImages: false,
      continuationPages,
    })
    const min = CONTINUATION_MIN_WORDS
    const pages = (list: PlanEntry[], words: number, depth?: 'concise' | 'standard' | 'detailed') =>
      boundContinuation(list, words, depth).map((e) => e.continuationPages)
    // The words are shared between the entries: each gets its share.
    assert.deepEqual(pages([entry(2), entry(2), entry()], 3 * min - 1), [0, 0, 0])
    assert.deepEqual(pages([entry(2), entry(0), entry()], 3 * min), [2, 0, 0])
    assert.deepEqual(pages([entry(1)], 0), [0])
    // Held to the depth's cap.
    assert.deepEqual(pages([entry(4)], 10 * min, 'concise'), [DEPTH_CONTINUATION_CAP.concise])
    assert.deepEqual(pages([entry(4)], 10 * min, 'detailed'), [4])
  })
})

test.group('expand trigger and continuation keep rule', () => {
  const long =
    'Planners compared twelve districts against the baseline each summer, using the same sensors in every district through the whole pilot and recording the readings at noon and at night.'
  /** A page of `count` blocks of different types, each with text of the given length. */
  const blocksOf = (count: number, body: string): ContinuationPage => {
    const all: Block[] = [
      { type: 'sectionHeader', title: 'What the pilot showed', lead: body.slice(0, 170) },
      {
        type: 'comparison',
        columns: ['Item', 'Before', 'After'],
        rows: [
          { cells: ['Heat', body.slice(0, 60), body.slice(0, 60)] },
          { cells: ['Air', body.slice(0, 60), body.slice(0, 60)] },
          { cells: ['Ground', body.slice(0, 60), body.slice(0, 60)] },
          { cells: ['Water', body.slice(0, 60), body.slice(0, 60)] },
        ],
        chunks: ['a'],
      },
      { type: 'callout', tone: 'yellow', kind: 'insight', text: body.slice(0, 230), chunks: ['a'] },
      {
        type: 'twoColumn',
        columns: [
          { label: 'Found', text: body.slice(0, 330), chunks: ['a'] },
          { label: 'Limited', text: body.slice(0, 330), chunks: ['a'] },
        ],
      },
      {
        type: 'bulletList',
        items: [body, body, body, body, body, body].map((t) => t.slice(0, 130)),
        chunks: ['a'],
      },
      {
        type: 'steps',
        items: [1, 2, 3, 4, 5].map((n) => ({
          title: `Step ${n}`,
          body: body.slice(0, 170),
          chunks: ['a'],
        })),
      },
      { type: 'roadmap', text: body.slice(0, 210) },
    ]
    return {
      title: 'T',
      category: 'C',
      blocks: all.slice(0, count),
      summary: 'S',
      reviewer_notes: ['Block 2 is thin.'],
    }
  }
  const padded = long.repeat(3)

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

  test('a continuation page needs four blocks that fill 90% of the page', ({ assert }) => {
    assert.equal(CONTINUATION_MIN_BLOCKS, 4)
    assert.equal(CONTINUATION_MIN_FILL, 0.9)
    assert.isTrue(keepContinuation(blocksOf(6, padded)))
    // Too few blocks, however long: three cannot fill the page.
    assert.isFalse(keepContinuation(blocksOf(3, padded)))
    assert.isFalse(keepContinuation(blocksOf(2, padded)))
    assert.isFalse(keepContinuation(undefined))
  })

  test('short blocks leave the page sparse, so it is not kept', ({ assert }) => {
    const sparse = blocksOf(5, 'Short text here.')
    assert.isBelow(continuationFill(sparse).fill, CONTINUATION_MIN_FILL)
    assert.isFalse(keepContinuation(sparse))
  })

  test('a page that reads as the brief is not kept, however full', ({ assert }) => {
    const page = blocksOf(7, padded)
    const types = (p: ContinuationPage) => p.blocks.map((b) => b.type)
    assert.isFalse(types(page).includes('cta'))
    const hero = (p: ContinuationPage): ContinuationPage => ({
      ...p,
      blocks: [
        p.blocks.find((b) => b.type === 'roadmap')!,
        ...p.blocks.filter((b) => b.type !== 'roadmap'),
      ],
    })
    assert.isFalse(keepContinuation(hero(page)))
  })

  test('a dropped continuation page moves its notes to the brief with a note', ({ assert }) => {
    const sparse = blocksOf(2, 'Short.')
    const { page, kept } = decideContinuations(brief(), [{ page: sparse }])
    assert.deepEqual(page.continuations, [])
    assert.equal(kept, 0)
    assert.include(page.reviewer_notes, 'Block 2 is thin.')
    assert.include(
      page.reviewer_notes,
      'Continuation page 1 dropped: not enough material to fill it.'
    )
    const full = decideContinuations(brief(), [{ page: blocksOf(6, padded) }])
    assert.equal(full.page.continuations?.length, 1)
    assert.isFalse(full.page.reviewer_notes.some((n) => /dropped/.test(n)))
  })

  test('empty optional slots are named for the expand call', ({ assert }) => {
    assert.deepEqual(emptySlots(brief()), ['results', 'steps', 'capabilities', 'roadmap', 'cta'])
  })
})

test.group('entry sheet fill of a continuation', () => {
  test('a plain abstract rule does not push the blocks down and under-report the fill', ({
    assert,
  }) => {
    const para =
      'The study compared assisted and manual processing across five moderated sessions with declarants and found fewer errors and faster completion overall in every group tested.'
    const page: ContinuationPage = {
      title: 'How the design was tested, and what the sessions taught the team',
      category: 'Research',
      lead: 'A lead paragraph that says what this page adds to the brief.',
      summary: 'Testing results.',
      reviewer_notes: [],
      blocks: [
        { type: 'sectionHeader', title: 'Evaluation' },
        {
          type: 'statRow',
          items: [
            {
              value: '4 of 5',
              label: 'participants completed the task unaided',
              evidence: 'measured',
              chunks: [],
            },
            { value: '5', label: 'moderated sessions', evidence: 'measured', chunks: [] },
            { value: '0', label: 'live declarations', evidence: 'measured', chunks: [] },
          ],
        },
        { type: 'plainAbstract', text: para, chunks: [] },
        { type: 'sectionHeader', title: 'What the team changed' },
        { type: 'plainAbstract', text: para, chunks: [] },
      ],
    }
    const sheet = composeContinuation(page, {
      sheetId: 's3',
      index: 1,
      sources: new Map(),
      reps: new Map(),
      footer: 'x',
      page: 3,
      total: 5,
    })
    const { fill } = entrySheetFill(sheet)
    assert.closeTo(fill, layoutFor(page).fill, 0.05)
  })
})

test.group('entry limit', () => {
  /** `count` chunks of `words` words each from `file`. */
  const chunks = (file: string, count: number, words: number) =>
    Array.from({ length: count }, () => ({
      fileName: file,
      content: Array.from({ length: words }, () => 'word').join(' '),
    })) as never as SourceChunk[]

  test('one report is one entry until it can fill a brief and a continuation page twice', ({
    assert,
  }) => {
    // The case that split one 878-word report into two half-empty briefs.
    assert.equal(entryLimit(chunks('report.pdf', 8, 110)), 1)
    assert.equal(entryLimit(chunks('report.pdf', 10, 130)), 2)
    assert.equal(entryLimit(chunks('report.pdf', 10, 500)), 7)
  })

  test('separate files may each be an entry, if each has enough words for a brief', ({
    assert,
  }) => {
    assert.equal(entryLimit([...chunks('a.pdf', 2, 200), ...chunks('b.pdf', 2, 200)]), 2)
    assert.equal(entryLimit([...chunks('a.pdf', 1, 100), ...chunks('b.pdf', 1, 100)]), 1)
    assert.equal(entryLimit([]), 1)
  })
})
