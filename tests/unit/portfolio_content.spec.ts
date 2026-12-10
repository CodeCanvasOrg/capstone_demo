import { test } from '@japa/runner'
import {
  briefPageSchema,
  continuationPageSchema,
  coverOverBudget,
  continuationFill,
  continuationOverBudget,
  entryPageSchema,
  continuationsOf,
  MAX_CONTINUATION_PAGES,
  normaliseEntryPage,
  fitCover,
  fitContinuation,
  citedChunks,
  sanitizeContinuation,
  validateContinuation,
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

  test('a continuation is a block page: no picture, no figure block; a picture adds the figure', ({
    assert,
  }) => {
    const entry = SAMPLE.entries[0]
    const figure = { type: 'figure' as const, caption: 'The review screen as tested' }
    const continuation = {
      ...entry.page.continuations![0],
      blocks: [...entry.page.continuations![0].blocks.slice(0, 4), figure],
    }
    const withFigure = (continuationImages: { imageId: string; alt: string }[]) =>
      composePortfolio({
        ...SAMPLE,
        entries: [
          {
            ...entry,
            page: { ...entry.page, continuations: [continuation] },
            sampleFigure: false,
            continuationImages,
          },
        ],
      })
    const none = withFigure([])
    const one = withFigure([{ imageId: 'sample-picture', alt: 'A picture' }])
    assert.equal(portfolioKind(none.sheets[2]), 'entry')
    const imageFrames = (c: typeof none) => c.sheets[2].frames.filter((f) => f.kind === 'image')
    assert.lengthOf(imageFrames(none), 0)
    assert.lengthOf(imageFrames(one), 1)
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

  test('an entry page is a brief with its continuation pages, in order', ({ assert }) => {
    assert.deepEqual(entryPageSchema.parse(brief()).continuations, [])
    const two = { ...brief(), continuations: [SAMPLE_CONTINUATION, SAMPLE_CONTINUATION] }
    assert.equal(entryPageSchema.parse(two).continuations.length, 2)
    const tooMany = Array.from({ length: MAX_CONTINUATION_PAGES + 1 }, () => SAMPLE_CONTINUATION)
    assert.isFalse(entryPageSchema.safeParse({ ...brief(), continuations: tooMany }).success)
    assert.isFalse(entryPageSchema.safeParse({ ...brief(), continuations: 'x' }).success)
  })

  test('an entry stored with the single continuation page is read as a list of one', ({
    assert,
  }) => {
    const old = { ...brief(), continuation: SAMPLE_CONTINUATION }
    const parsed = entryPageSchema.parse(old)
    assert.equal(parsed.continuations.length, 1)
    assert.equal(parsed.continuations[0].blocks.length, SAMPLE_CONTINUATION.blocks.length)
    assert.notProperty(parsed, 'continuation')
    assert.deepEqual(entryPageSchema.parse({ ...brief(), continuation: null }).continuations, [])
    // Stored content that is not validated is normalised the same way.
    assert.deepEqual(continuationsOf(normaliseEntryPage(old)), [SAMPLE_CONTINUATION])
    assert.deepEqual(continuationsOf(normaliseEntryPage(brief())), [])
    const again = normaliseEntryPage({ ...brief(), continuations: [SAMPLE_CONTINUATION] })
    assert.equal(again.continuations?.length, 1)
    assert.notProperty(again, 'continuation')
  })

  test('the plan counts continuation pages, zero by default, and reads the old flag', ({
    assert,
  }) => {
    const planned = {
      title: 'A',
      category: 'B',
      purpose: 'P',
      questions: ['one?', 'two?'],
    }
    assert.equal(planEntrySchema.parse(planned).continuationPages, 0)
    assert.equal(planEntrySchema.parse({ ...planned, continuationPages: 3 }).continuationPages, 3)
    // More than the most there can be is held to the most, not refused.
    assert.equal(
      planEntrySchema.parse({ ...planned, continuationPages: 9 }).continuationPages,
      MAX_CONTINUATION_PAGES
    )
    assert.isFalse(planEntrySchema.safeParse({ ...planned, continuationPages: -1 }).success)
    // A plan stored with the boolean flag: true is one page, false none.
    assert.equal(planEntrySchema.parse({ ...planned, continuation: true }).continuationPages, 1)
    assert.equal(planEntrySchema.parse({ ...planned, continuation: false }).continuationPages, 0)
    assert.equal(
      planEntrySchema.parse({ ...planned, continuation: true, continuationPages: 2 })
        .continuationPages,
      2
    )
    assert.notProperty(planEntrySchema.parse({ ...planned, continuation: true }), 'continuation')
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
    assert.isFalse(bad((p) => ({ ...p, blocks: [] })))
    assert.isFalse(bad((p) => ({ ...p, blocks: Array(13).fill(p.blocks[0]) })))
    assert.isFalse(bad((p) => ({ ...p, blocks: [{ type: 'hero', title: 'Big' }] })))
    assert.isFalse(bad((p) => ({ ...p, title: 'x'.repeat(61) })))
    // Item counts and text limits are part of each block's schema.
    const statRow = (items: unknown[]) => ({ type: 'statRow', items })
    const stat = SAMPLE_CONTINUATION.blocks.find((b) => b.type === 'statRow')!
    const one = (stat as { items: unknown[] }).items[0]
    assert.isFalse(bad((p) => ({ ...p, blocks: [statRow([one])] })))
    assert.isTrue(bad((p) => ({ ...p, blocks: [statRow(Array(8).fill(one))] })))
    assert.isFalse(bad((p) => ({ ...p, blocks: [statRow(Array(9).fill(one))] })))
    assert.isTrue(bad((p) => ({ ...p, blocks: [statRow([one, one])] })))
    assert.isFalse(
      bad((p) => ({ ...p, blocks: [{ type: 'callout', text: 'x'.repeat(231), chunks: [] }] }))
    )
    assert.isFalse(
      bad((p) => ({
        ...p,
        blocks: [
          {
            type: 'steps',
            items: [
              { title: 'a', body: 'b' },
              { title: 'c', body: 'd' },
            ],
          },
        ],
      }))
    )
    assert.isTrue(bad((p) => ({ ...p, blocks: [{ type: 'callout', text: 'A short insight.' }] })))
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
  const combined =
    'Sessions: 4 of 5 completed the task, there were 5 moderated sessions and 0 live declarations. Staff retype fields; findings are formative.'
  const evidence = new Map(
    ['r01', 'r06', 't01', 't05', 'a01', 'a04', 'p01', 'p08'].map((id) => [`sample-${id}`, combined])
  )
  const brief = () => SAMPLE_BRIEF.page

  test('the sample is blocks of at least three types, none of them a hero', ({ assert }) => {
    const types = SAMPLE_CONTINUATION.blocks.map((b) => b.type)
    assert.isAtLeast(new Set(types).size, 3)
    assert.isFalse(types.includes('hero' as never))
    assert.equal(types[0], 'sectionHeader')
  })

  test('the sample fits its budgets and is valid against the evidence and the brief', ({
    assert,
  }) => {
    assert.deepEqual(continuationOverBudget(page()), [])
    assert.deepEqual(validateContinuation(page(), evidence, brief()), [])
  })

  test('over-long text is reported, then cut to fit', ({ assert }) => {
    const p = page()
    const columns = p.blocks.find((b) => b.type === 'twoColumn')!
    ;(columns as { columns: { text: string }[] }).columns[0].text =
      'A long sentence about context. '.repeat(20)
    assert.isAbove(continuationOverBudget(p).length, 0)
    const fitted = fitContinuation(p)
    assert.deepEqual(continuationOverBudget(fitted.page), [])
    assert.isAbove(fitted.notes.length, 0)
  })

  test('fill is the share of the page the blocks reach, 0 to 1', ({ assert }) => {
    const full = continuationFill(page())
    assert.isAtLeast(full.fill, 0.9)
    assert.isAtMost(full.fill, 1)
    assert.isAtLeast(full.natural, 0.9)
    assert.equal(continuationFill({ blocks: [] }).fill, 0)
    const thin = page()
    thin.blocks = thin.blocks.slice(0, 3)
    assert.isBelow(continuationFill(thin).natural, full.natural)
  })

  test('cited chunks are in reading order without repeats', ({ assert }) => {
    assert.deepEqual(citedChunks(page()), [
      'sample-t01',
      'sample-t05',
      'sample-a01',
      'sample-r06',
      'sample-r01',
      'sample-p01',
    ])
  })

  test('chunk ids the application never supplied are dropped', ({ assert }) => {
    const out = sanitizeContinuation(page(), new Set(['sample-t01']))
    assert.isTrue(out.dropped)
    assert.deepEqual(citedChunks(out.page), ['sample-t01'])
    assert.isFalse(sanitizeContinuation(page(), new Set(evidence.keys())).dropped)
  })

  test('validation asks for sources and supported figures', ({ assert }) => {
    const p = page()
    const stats = p.blocks[1] as { items: { value: string; chunks: string[] }[] }
    stats.items[0].value = '7 days'
    stats.items[1].chunks = []
    assert.deepEqual(
      validateContinuation(p, evidence, brief()).map((x) => `${x.code}:${x.field}`),
      ['unsupported_number:blocks[1].items[0]', 'uncited:blocks[1].items[1]']
    )
  })
})
