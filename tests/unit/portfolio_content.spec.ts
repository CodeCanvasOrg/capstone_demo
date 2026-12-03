import { test } from '@japa/runner'
import {
  briefPageSchema,
  coverOverBudget,
  detailPageSchema,
  entryPageSchema,
  fitCover,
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
import { SAMPLE, SAMPLE_BRIEF, SAMPLE_DETAIL } from '../../shared/canvas/portfolio/sample.ts'
import { ENTRY } from '../../shared/canvas/portfolio/tokens.ts'
import {
  ENTRIES_BY_DEPTH,
  ROWS_BY_DEPTH,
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

  test('the number of entries and rows follow the depth', ({ assert }) => {
    assert.deepEqual(entryCount('standard', 'auto'), ENTRIES_BY_DEPTH.standard)
    assert.deepEqual(entryCount('concise', 3), { min: 3, max: 3 })
    assert.deepEqual(ROWS_BY_DEPTH.detailed, { min: 8, max: 8 })
    assert.isTrue(
      Object.values(ROWS_BY_DEPTH).every((r) => r.min >= ENTRY.minRows && r.max <= ENTRY.maxRows)
    )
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
  test('the sample is cover, brief, detail and a sources appendix, in that order', ({ assert }) => {
    const canvas = composePortfolio(SAMPLE)
    assert.isTrue(isPortfolio(canvas))
    assert.deepEqual(canvas.sheets.map(portfolioKind), ['cover', 'brief', 'detail', 'sources'])
    const report = portfolioReport(canvas)
    assert.lengthOf(report.pages, canvas.sheets.length)
    assert.deepEqual(portfolioProblems(report.pages[0]), [])
  })

  test('a brief reports its fill and is held to its citations; a detail page has no problems', ({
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
    assert.equal(report.pages[2].portfolio, 'detail')
    assert.deepEqual(portfolioProblems(report.pages[2]), [])
    assert.deepEqual(portfolioProblems(report.pages[3]), [])
  })
})

test.group('portfolio content: brief and detail contract', () => {
  const brief = () => structuredClone(SAMPLE_BRIEF.page)
  const result = () => structuredClone(SAMPLE_BRIEF.page.results[0])

  test('the sample brief and detail page parse', ({ assert }) => {
    assert.isTrue(briefPageSchema.safeParse(SAMPLE_BRIEF.page).success)
    assert.isTrue(detailPageSchema.safeParse(SAMPLE_DETAIL).success)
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

  test('an entry page is a brief with 0 to 2 detail pages', ({ assert }) => {
    assert.deepEqual(entryPageSchema.parse(brief()).details, [])
    const two = { ...brief(), details: [SAMPLE_DETAIL, SAMPLE_DETAIL] }
    assert.isTrue(entryPageSchema.safeParse(two).success)
  })

  test('the plan estimates detail pages, 0 by default', ({ assert }) => {
    const planned = {
      title: 'A',
      category: 'B',
      purpose: 'P',
      questions: ['one?', 'two?'],
    }
    assert.equal(planEntrySchema.parse(planned).detailPages, 0)
    assert.equal(planEntrySchema.parse({ ...planned, detailPages: 2 }).detailPages, 2)
    assert.isFalse(planEntrySchema.safeParse({ ...planned, detailPages: 3 }).success)
  })

  test('bad briefs are rejected', ({ assert }) => {
    const bad = (change: (page: ReturnType<typeof brief>) => unknown) =>
      briefPageSchema.safeParse(change(brief())).success
    assert.isFalse(bad((p) => ({ ...p, results: [result(), result(), result(), result()] })))
    assert.isFalse(bad((p) => ({ ...p, headline: 'x'.repeat(71) })))
    assert.isFalse(bad((p) => ({ ...p, results: [{ ...result(), evidence: 7 }] })))
  })

  test('bad detail pages are rejected', ({ assert }) => {
    const bad = (change: (page: typeof SAMPLE_DETAIL) => unknown) =>
      detailPageSchema.safeParse(change(structuredClone(SAMPLE_DETAIL))).success
    assert.isFalse(bad((p) => ({ ...p, table: { ...p.table!, rows: p.table!.rows.slice(0, 1) } })))
    assert.isFalse(bad((p) => ({ ...p, table: { ...p.table!, columns: ['only'] } })))
  })

  test('a model count off by one or two is normalised, not refused', ({ assert }) => {
    const step = SAMPLE_BRIEF.page.steps[0]
    const capability = SAMPLE_BRIEF.page.capabilities[0]
    const card = SAMPLE_DETAIL.cards![0]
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
    const four = detailPageSchema.parse({
      ...structuredClone(SAMPLE_DETAIL),
      cards: Array(4).fill(card),
    })
    assert.lengthOf(four.cards!, 3)
    const twoCards = detailPageSchema.parse({
      ...structuredClone(SAMPLE_DETAIL),
      cards: [card, card],
    })
    assert.isUndefined(twoCards.cards)
  })

  test('a result with no evidence tag is estimated', ({ assert }) => {
    const withoutEvidence = { ...result(), evidence: undefined }
    const parsed = briefPageSchema.parse({ ...brief(), results: [withoutEvidence] })
    assert.equal(parsed.results[0].evidence, 'estimated')
  })

  test('three detail pages are rejected', ({ assert }) => {
    const three = { ...brief(), details: [SAMPLE_DETAIL, SAMPLE_DETAIL, SAMPLE_DETAIL] }
    assert.isFalse(entryPageSchema.safeParse(three).success)
  })
})
