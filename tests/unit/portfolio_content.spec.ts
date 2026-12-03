import { test } from '@japa/runner'
import {
  briefPageSchema,
  continuationPageSchema,
  coverOverBudget,
  entryFill,
  entryOverBudget,
  entryPageSchema,
  fitCover,
  fitEntry,
  citedChunks,
  printedRows,
  rowBodyLines,
  sanitizeEntry,
  validateEntry,
  planEntrySchema,
  portfolioPlanSchema,
} from '../../shared/canvas/portfolio/content.ts'
import {
  briefSheetFill,
  isPortfolio,
  portfolioKind,
  portfolioProblems,
  portfolioReport,
} from '../../shared/canvas/portfolio/quality.ts'
import { composePortfolio } from '../../shared/canvas/portfolio/compose.ts'
import { lineCount } from '../../shared/canvas/portfolio/measure.ts'
import { ENTRY, rowLines } from '../../shared/canvas/portfolio/tokens.ts'
import { SAMPLE, SAMPLE_BRIEF, SAMPLE_CONTINUATION } from '../../shared/canvas/portfolio/sample.ts'
import {
  ENTRIES_BY_DEPTH,
  entryCount,
} from '../../app/services/canvas/portfolio/portfolio_prompts.ts'

test.group('portfolio content: schemas', () => {
  test('a plan names entries with one-line headings and a category, and at most eight', ({
    assert,
  }) => {
    const entryPlan = {
      title: 'A clearer path to support',
      category: 'Service design',
      purpose: 'Show the intake work.',
      questions: ['What changed?', 'How was it measured?'],
    }
    assert.isTrue(planEntrySchema.safeParse(entryPlan).success)
    assert.isFalse(planEntrySchema.safeParse({ ...entryPlan, questions: ['One?'] }).success)
    const plan = { title: 'T', thesis: 'x', audience: 'y', entries: [entryPlan] }
    assert.isTrue(portfolioPlanSchema.safeParse(plan).success)
    assert.isFalse(portfolioPlanSchema.safeParse({ ...plan, entries: [] }).success)
  })

  test('the number of entries follows the depth', ({ assert }) => {
    assert.deepEqual(entryCount('standard', 'auto'), ENTRIES_BY_DEPTH.standard)
    assert.deepEqual(entryCount('concise', 3), { min: 3, max: 3 })
  })
})

test.group('portfolio content: budgets and fitting', () => {
  test('the cover sample is within every budget', ({ assert }) => {
    assert.deepEqual(coverOverBudget({ ...SAMPLE.cover }), [])
  })

  test('the cover is fitted too', ({ assert }) => {
    const out = fitCover({
      eyebrow: 'Selected project portfolio that is far too long for one line of the cover',
      title: 'Designing the next chapter of public services',
      subtitle: 'Research, prototypes and practical outcomes. '.repeat(10),
    })
    assert.deepEqual(coverOverBudget(out.cover), [])
    assert.isAbove(out.notes.length, 0)
  })
})

test.group('portfolio quality', () => {
  test('the sample is cover, brief, continuation and a sources appendix, in that order', ({
    assert,
  }) => {
    const canvas = composePortfolio(SAMPLE)
    assert.isTrue(isPortfolio(canvas))
    assert.lengthOf(canvas.sheets, 4)
    assert.deepEqual(canvas.sheets.map(portfolioKind), ['cover', 'brief', 'entry', 'sources'])
    const report = portfolioReport(canvas)
    assert.lengthOf(report.pages, canvas.sheets.length)
    assert.deepEqual(portfolioProblems(report.pages[0]), [])
  })

  test('a brief reports its fill and is held to its citations; the other pages have no problems', ({
    assert,
  }) => {
    const canvas = composePortfolio(SAMPLE)
    const report = portfolioReport(canvas)
    const brief = report.pages[1]
    assert.equal(brief.portfolio, 'brief')
    assert.equal(brief.kind, 'content')
    assert.isAbove(brief.fill ?? 0, 0.5)
    assert.approximately(brief.fill ?? 0, briefSheetFill(canvas.sheets[1]).fill, 0.001)
    assert.isAbove(brief.citations, 0)
    assert.deepEqual(portfolioProblems(brief), [])
    assert.deepEqual(
      portfolioProblems(brief, { minFill: 2, minCitations: 0, minRows: 0 }).map((p) => p.code),
      ['fill']
    )
    assert.deepEqual(
      portfolioProblems({ ...brief, citations: 0 }).map((p) => p.code),
      ['citations']
    )
    assert.deepEqual(portfolioProblems(report.pages[2]), [])
    assert.deepEqual(portfolioProblems(report.pages[3]), [])
  })

  test('a wide continuation with no pictures is measured at the full width, so it fills less than the same page with one picture', ({
    assert,
  }) => {
    const entry = SAMPLE.entries[0]
    const wide = composePortfolio({
      ...SAMPLE,
      entries: [{ ...entry, sampleFigure: false, continuationImages: [] }],
    })
    const narrow = composePortfolio({
      ...SAMPLE,
      entries: [
        {
          ...entry,
          sampleFigure: false,
          continuationImages: [{ imageId: 'sample-picture', alt: 'A picture' }],
        },
      ],
    })
    assert.equal(portfolioKind(wide.sheets[2]), 'entry')
    const wideFill = portfolioReport(wide).pages[2].fill ?? 0
    const narrowFill = portfolioReport(narrow).pages[2].fill ?? 0
    assert.isAbove(wideFill, 0)
    assert.isBelow(wideFill, narrowFill)
  })
})

test.group('portfolio content: brief and continuation contract', () => {
  const brief = () => structuredClone(SAMPLE_BRIEF.page)
  const result = () => structuredClone(SAMPLE_BRIEF.page.results[0])

  test('the sample brief and continuation page parse', ({ assert }) => {
    assert.isTrue(briefPageSchema.safeParse(SAMPLE_BRIEF.page).success)
    assert.isTrue(continuationPageSchema.safeParse(SAMPLE_CONTINUATION).success)
    assert.equal(SAMPLE_BRIEF.page.results.length, 3)
    assert.equal(SAMPLE_BRIEF.page.steps.length, 4)
  })

  test('evidence tags accept the aliases models use', ({ assert }) => {
    const parsed = briefPageSchema.parse({
      ...brief(),
      results: [
        { ...result(), evidence: 'target' },
        { ...result(), evidence: 'reported' },
      ],
    })
    assert.deepEqual(
      parsed.results.map((r) => r.evidence),
      ['design_target', 'client_reported']
    )
  })

  test('an entry page is a brief with at most one continuation page', ({ assert }) => {
    assert.isUndefined(entryPageSchema.parse(brief()).continuation)
    const withOne = { ...brief(), continuation: SAMPLE_CONTINUATION }
    assert.equal(entryPageSchema.parse(withOne).continuation?.rows.length, 6)
    assert.isFalse(
      entryPageSchema.safeParse({ ...brief(), continuation: [SAMPLE_CONTINUATION] }).success
    )
  })

  test('the plan flags a continuation page, false by default', ({ assert }) => {
    const planned = {
      title: 'A',
      category: 'B',
      purpose: 'P',
      questions: ['one?', 'two?'],
    }
    assert.isFalse(planEntrySchema.parse(planned).continuation)
    assert.isTrue(planEntrySchema.parse({ ...planned, continuation: true }).continuation)
    assert.isFalse(planEntrySchema.safeParse({ ...planned, continuation: 2 }).success)
  })

  test('bad briefs are rejected', ({ assert }) => {
    const bad = (change: (page: ReturnType<typeof brief>) => unknown) =>
      briefPageSchema.safeParse(change(brief())).success
    assert.isFalse(bad((p) => ({ ...p, results: [result(), result(), result(), result()] })))
    assert.isFalse(bad((p) => ({ ...p, headline: 'x'.repeat(71) })))
    assert.isFalse(bad((p) => ({ ...p, results: [{ ...result(), evidence: 7 }] })))
  })

  test('bad continuation pages are rejected', ({ assert }) => {
    const bad = (change: (page: typeof SAMPLE_CONTINUATION) => unknown) =>
      continuationPageSchema.safeParse(change(structuredClone(SAMPLE_CONTINUATION))).success
    assert.isFalse(bad((p) => ({ ...p, rows: [] })))
    assert.isFalse(bad((p) => ({ ...p, rows: Array(9).fill(p.rows[0]) })))
    assert.isFalse(bad((p) => ({ ...p, intro: 'x'.repeat(501) })))
    assert.isFalse(bad((p) => ({ ...p, claims: Array(4).fill(p.claims[0]) })))
    assert.isTrue(bad((p) => ({ ...p, rows: [{ label: 'Context', body: 'Text' }] })))
  })

  test('a model count off by one or two is normalised, not refused', ({ assert }) => {
    const step = SAMPLE_BRIEF.page.steps[0]
    const capability = SAMPLE_BRIEF.page.capabilities[0]
    const parseBrief = (page: unknown) => briefPageSchema.safeParse(page)
    const two = parseBrief({ ...brief(), steps: [step, step] })
    assert.isTrue(two.success)
    assert.deepEqual(two.data?.steps, [])
    const five = parseBrief({ ...brief(), steps: Array(5).fill(step) })
    assert.isTrue(five.success)
    assert.lengthOf(five.data!.steps, 4)
    const one = parseBrief({ ...brief(), capabilities: [capability] })
    assert.isTrue(one.success)
    assert.deepEqual(one.data?.capabilities, [])
  })

  test('a result with no evidence tag is estimated', ({ assert }) => {
    const withoutEvidence = { ...result(), evidence: undefined }
    const parsed = briefPageSchema.parse({ ...brief(), results: [withoutEvidence] })
    assert.equal(parsed.results[0].evidence, 'estimated')
  })
})

test.group('portfolio content: continuation page', () => {
  const page = () => structuredClone(SAMPLE_CONTINUATION)
  const evidence = new Map([
    ['sample-r01', 'A brokerage handled paperwork by hand.'],
    ['sample-r06', 'Interviews found repeated retyping.'],
    ['sample-t01', 'Four of 5 participants finished.'],
    ['sample-t05', 'Findings are formative.'],
    ['sample-a01', 'A pilot is planned.'],
    ['sample-a04', 'Accessibility checks are planned.'],
  ])

  test('the sample has six labelled rows and one constraint', ({ assert }) => {
    assert.deepEqual(
      SAMPLE_CONTINUATION.rows.map((r) => r.label),
      ['Context', 'Research', 'Approach', 'Evaluation', 'Evidence', 'Next steps']
    )
    assert.lengthOf(
      SAMPLE_CONTINUATION.rows.filter((r) => r.constraint),
      1
    )
  })

  test('rows with no text are not printed, and the sample fits its budgets', ({ assert }) => {
    const p = page()
    p.rows.push({ label: 'Empty', body: '', chunks: [] })
    assert.lengthOf(printedRows(p.rows), 6)
    assert.deepEqual(entryOverBudget(page()), [])
  })

  test('over-long rows are reported, then cut to fit', ({ assert }) => {
    const p = page()
    p.rows[0].body = 'A long sentence about context. '.repeat(30)
    assert.isAbove(entryOverBudget(p).length, 0)
    const fitted = fitEntry(p)
    assert.deepEqual(entryOverBudget(fitted.page), [])
    assert.isAbove(fitted.notes.length, 0)
  })

  test('fill is the share of the row budget used, 0 to 1', ({ assert }) => {
    const full = entryFill(page())
    assert.isAbove(full, 0)
    assert.isAtMost(full, 1)
    assert.equal(entryFill({ rows: [] }), 0)
    const thin = page()
    thin.rows = thin.rows.map((r) => ({ ...r, body: 'Short.', constraint: undefined }))
    assert.isBelow(entryFill(thin), full)
  })

  test('footnote marks take room: two sources can push a row past its lines', ({ assert }) => {
    const budget = rowLines(3)[0]
    const words = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta']
    let body = ''
    for (let n = 1; n < 400; n++) {
      const text = Array.from({ length: n }, (_, i) => words[i % words.length]).join(' ')
      const bare = lineCount(text, ENTRY.rowsW, 'rowBody')
      const twoSources = lineCount(text + '0000', ENTRY.rowsW, 'rowBody')
      if (bare === budget && twoSources === budget + 1) {
        body = text
        break
      }
    }
    assert.isNotEmpty(body)
    const row = { ...page().rows[0], label: 'Context', constraint: undefined, body }
    assert.equal(rowBodyLines({ ...row, chunks: [] }), budget)
    assert.equal(rowBodyLines({ ...row, chunks: ['sample-r01', 'sample-t01'] }), budget + 1)
  })

  test('fitEntry keeps real trailing zeros when it cuts a row', ({ assert }) => {
    const p = page()
    p.rows[0] = {
      ...p.rows[0],
      constraint: undefined,
      body: 'Each reviewer cleared 400. ' + 'More context about the study design. '.repeat(40),
    }
    const fitted = fitEntry(p)
    assert.isTrue(fitted.page.rows[0].body.startsWith('Each reviewer cleared 400.'))
  })

  test('fitEntry keeps room for the marks when it cuts mid-sentence or cuts a constraint', ({
    assert,
  }) => {
    const words = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor '
    const rows = Array.from({ length: 8 }, (_, i) => ({
      label: `Row ${i + 1}`,
      body: words.repeat(12),
      constraint: i % 2 ? words.repeat(3) : undefined,
      chunks: [`d${i}-c0`, `d${i + 1}-c1`],
    }))
    const fitted = fitEntry({ ...page(), rows }).page
    assert.lengthOf(fitted.rows, 8)
    for (const [i, budget] of rowLines(8).entries())
      assert.isAtMost(rowBodyLines(fitted.rows[i]), budget, `row ${i + 1}`)
  })

  test('cited chunks are in reading order without repeats', ({ assert }) => {
    assert.deepEqual(citedChunks(page()), [
      'sample-r01',
      'sample-r06',
      'sample-t01',
      'sample-t05',
      'sample-a01',
      'sample-a04',
    ])
  })

  test('chunk ids the application never supplied are dropped', ({ assert }) => {
    const out = sanitizeEntry(page(), new Set(['sample-r01']))
    assert.isTrue(out.dropped)
    assert.deepEqual(citedChunks(out.page), ['sample-r01'])
    assert.isFalse(sanitizeEntry(page(), new Set(evidence.keys())).dropped)
  })

  test('validation asks for sources, supported figures and at least six rows', ({ assert }) => {
    const p = page()
    p.rows[0].body = 'It took 7 days.'
    p.rows[1].chunks = []
    assert.deepEqual(
      validateEntry(p, evidence).map((x) => `${x.code}:${x.field}`),
      // The sample's Approach row (3) cites nothing, too.
      ['unsupported_number:rows[0]', 'uncited:rows[1]', 'uncited:rows[2]']
    )
    p.rows = p.rows.slice(0, 5)
    assert.include(
      validateEntry(p, evidence).map((x) => x.code),
      'too_few_rows'
    )
  })
})
