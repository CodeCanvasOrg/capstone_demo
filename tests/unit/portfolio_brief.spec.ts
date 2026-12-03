import { test } from '@japa/runner'
import { parseCanvas, LIMITS, type Frame, type Sheet } from '../../shared/canvas/model.ts'
import {
  BRIEF_GAP_CAP,
  HERO_CAP,
  briefFill,
  briefOverBudget,
  briefShortFields,
  briefTargets,
  briefSlotBudgets,
  composeBrief,
  fitBrief,
  natural,
  withoutResults,
  type SheetContext,
} from '../../shared/canvas/portfolio/compose_brief.ts'
import {
  frameIdFor,
  representatives,
  type SourceInfo,
} from '../../shared/canvas/portfolio/compose.ts'
import { SAMPLE_BRIEF } from '../../shared/canvas/portfolio/sample.ts'
import { BRIEF, CONTENT_W, FOOTER, MARGIN, PAGE, PT } from '../../shared/canvas/portfolio/tokens.ts'

const sources = new Map<string, SourceInfo>(
  ['sample-r01', 'sample-t01', 'sample-a01', 'sample-p01', 'sample-p08'].map((id, i) => [
    id,
    { fileName: `doc-${i}.pdf`, chunkIndex: i },
  ])
)
const ctx: SheetContext = {
  sheetId: 's1',
  index: 1,
  sources,
  reps: new Map([...sources].map(([id, info]) => [info.fileName, id])),
  footer: 'Selected work',
  page: 2,
  total: 3,
}
const compose = (input = SAMPLE_BRIEF) => composeBrief(input, ctx)
const find = (sheet: Sheet, slot: string) =>
  sheet.frames.find((f) => f.id === frameIdFor('s1', slot))
const top = (f: Frame) => f.geo.y / PT
const bottom = (f: Frame) => (f.geo.y + f.geo.h) / PT
const withPage = (change: (page: typeof SAMPLE_BRIEF.page) => void, extra = {}) => {
  const input = { ...structuredClone(SAMPLE_BRIEF), ...extra }
  change(input.page)
  return input
}

test.group('portfolio brief page', () => {
  test('the sample composes into a valid sheet with the design’s slots', ({ assert }) => {
    const sheet = compose()
    assert.isAtMost(sheet.frames.length, LIMITS.framesPerSheet)
    const parsed = parseCanvas({ schemaVersion: 1, sheets: [sheet] })
    assert.isTrue(parsed.ok)
    for (const slot of [
      'brief.eyebrow',
      'brief.headline',
      'brief.subhead',
      'brief.results.1.value',
      'brief.results.3.tag',
      'brief.challenge',
      'brief.solution',
      'brief.steps.4.title',
      'brief.capabilities.3.body',
      'brief.roadmap',
      'brief.cta.text',
      'brief.cta.button',
      'brief.footnotes',
      'brief.doc_title',
    ])
      assert.exists(find(sheet, slot), slot)
    assert.deepEqual(briefOverBudget(SAMPLE_BRIEF.page, true), [])
  })

  test('every frame is inside the page and above the footer', ({ assert }) => {
    for (const input of [
      SAMPLE_BRIEF,
      withPage(() => {}, { sampleFigure: false }),
      withPage((p) => (p.results = [])),
    ])
      for (const f of compose(input).frames) {
        assert.isAtLeast(f.geo.x, 0)
        assert.isAtLeast(f.geo.y, 0)
        assert.isAtMost((f.geo.x + f.geo.w) / PT, PAGE.w + 0.5, f.id)
        assert.isAtMost(bottom(f), PAGE.h + 0.5, f.id)
        if (!/doctitle|pagecounter/.test(f.id)) assert.isAtMost(bottom(f), FOOTER.y, f.id)
      }
  })

  test('no results drops the gold band and the columns move up', ({ assert }) => {
    const full = compose()
    const bare = compose(withPage((p) => (p.results = [])))
    assert.exists(find(full, 'brief.band'))
    assert.isUndefined(find(bare, 'brief.band'))
    assert.isUndefined(find(bare, 'brief.results.1.value'))
    assert.isBelow(top(find(bare, 'brief.challenge')!), top(find(full, 'brief.challenge')!))
  })

  test('without a picture the headline and subhead take the full width', ({ assert }) => {
    const withFigure = compose()
    const wide = compose(withPage(() => {}, { sampleFigure: false, images: [] }))
    assert.isUndefined(find(wide, 'brief.figure'))
    assert.exists(find(withFigure, 'brief.figure'))
    assert.approximately(find(wide, 'brief.subhead')!.geo.w / PT, CONTENT_W, 1)
    assert.isBelow(find(withFigure, 'brief.subhead')!.geo.w, find(wide, 'brief.subhead')!.geo.w)
    assert.approximately(find(wide, 'brief.headline')!.geo.x / PT, MARGIN, 0.5)
  })

  test('an AI illustration keeps its label inside the card', ({ assert }) => {
    const sheet = compose(
      withPage(() => {}, {
        sampleFigure: false,
        images: [{ imageId: '00000000-0000-4000-8000-000000000001', alt: 'x', generated: true }],
      })
    )
    const label = find(sheet, 'brief.figure-label')!
    const card = find(sheet, 'brief.figure')!
    assert.isAtMost(bottom(label), bottom(card))
  })

  test('empty roadmap and CTA are dropped and the page stays one sheet', ({ assert }) => {
    const sheet = compose(
      withPage((p) => {
        p.roadmap = undefined
        p.cta = undefined
      })
    )
    assert.isUndefined(find(sheet, 'brief.roadmap'))
    assert.isUndefined(find(sheet, 'brief.cta.text'))
  })

  test('a result’s citation uses the document-wide representative', ({ assert }) => {
    const reps = representatives([], sources)
    assert.isDefined(reps)
    const value = find(compose(), 'brief.results.1.value')!
    assert.include(JSON.stringify((value as { doc: unknown }).doc), 'sourceCitation')
  })

  test('slot budgets are listed for the prompt', ({ assert }) => {
    const names = briefSlotBudgets().map((s) => s.name)
    assert.includeMembers(names, ['headline', 'subhead', 'challenge.text', 'roadmap'])
  })
})

test.group('portfolio brief budgets', () => {
  const long = 'Automating customs documentation with local AI for brokerages '.repeat(3)

  test('an over-long headline is flagged', ({ assert }) => {
    const page = withPage((p) => (p.headline = long)).page
    assert.isTrue(briefOverBudget(page, true).some((i) => i.field === 'headline'))
  })

  test('a brief step body reserves room for the marks of two sources', ({ assert }) => {
    const words = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta']
    const stepOver = (text: string, chunks: string[]) =>
      briefOverBudget(
        withPage((p) => {
          p.steps[0].body = text
          p.steps[0].chunks = chunks
        }).page,
        true
      ).some((i) => i.field === 'steps[0].body')
    let found = false
    for (let n = 1; n < 200 && !found; n++) {
      const text = Array.from({ length: n }, (_, i) => words[i % words.length]).join(' ')
      if (!stepOver(text, []) && stepOver(text, ['sample-r01', 'sample-t01'])) found = true
    }
    assert.isTrue(found)
  })

  test('fitBrief brings an over-long page within budget', ({ assert }) => {
    const sentence = 'The pipeline reads every document on site and fills the declaration. '
    const page = withPage((p) => {
      p.headline = long
      p.subhead = sentence.repeat(8)
      p.challenge.text = sentence.repeat(8)
      p.solution.text = sentence.repeat(8)
      p.roadmap = sentence.repeat(3)
      p.steps[0].body = sentence.repeat(4)
      p.capabilities[0].body = sentence.repeat(4)
      p.results[0].label = sentence
      p.cta = { text: sentence, button: 'A very long button caption indeed' }
      p.footnotes = [{ text: sentence.repeat(4) }, { text: sentence.repeat(4) }]
    }).page
    assert.isAbove(briefOverBudget(page, true).length, 0)
    const fitted = fitBrief(page, true)
    assert.deepEqual(briefOverBudget(fitted.page, true), [])
    assert.isAbove(fitted.cut.length, 0)
    // The original is untouched.
    assert.isAbove(briefOverBudget(page, true).length, 0)
  })

  test('fitBrief keeps room for two marks when it cuts mid-sentence', ({ assert }) => {
    // No sentence ends inside the text, so every cut is at a word and must still leave the marks' room.
    const words = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor '
    const page = withPage((p) => {
      for (const s of p.steps) {
        s.body = words.repeat(4)
        s.chunks = ['sample-r01', 'sample-t01']
      }
      for (const c of p.capabilities) {
        c.body = words.repeat(4)
        c.chunks = ['sample-r01', 'sample-t01']
      }
    }).page
    assert.deepEqual(briefOverBudget(fitBrief(page, true).page, true), [])
  })

  test('fitBrief leaves a page that fits unchanged', ({ assert }) => {
    const fitted = fitBrief(SAMPLE_BRIEF.page, true)
    assert.deepEqual(fitted.cut, [])
    assert.deepEqual(fitted.page, SAMPLE_BRIEF.page)
  })

  test('fitBrief removes a result whose value is too long instead of cutting it', ({ assert }) => {
    const page = withPage((p) => {
      p.results[1].value = '12,500 documents processed each and every working day across the region'
      p.results[1].evidence = 'estimated'
      p.footnotes = [{ text: 'First caveat.' }, { text: 'Second caveat.' }]
    }).page
    const fitted = fitBrief(page, true)
    assert.lengthOf(fitted.page.results, 2)
    assert.deepEqual(fitted.page.results[0], page.results[0])
    assert.deepEqual(fitted.page.results[1], page.results[2])
    assert.include(fitted.cut, 'Result 2 was removed: its value is too long for the stat band.')
    assert.notInclude(JSON.stringify(fitted.page.results), '12,500 documents.')
    assert.deepEqual(briefOverBudget(fitted.page, true), [])
  })

  test('withoutResults drops the footnote of a removed estimated result and keeps the others', ({
    assert,
  }) => {
    const page = withPage((p) => {
      p.results[0].evidence = 'estimated'
      p.results[1].evidence = 'estimated'
      p.results[2].evidence = 'measured'
      p.footnotes = [{ text: 'First caveat.' }, { text: 'Second caveat.' }]
    }).page
    const out = withoutResults(page, new Set([0]))
    assert.deepEqual(out.results, page.results.slice(1))
    assert.deepEqual(out.footnotes, [{ text: 'Second caveat.' }])
    assert.deepEqual(page.footnotes, [{ text: 'First caveat.' }, { text: 'Second caveat.' }])
  })

  test('a removed result leaves the second caveat on the second result under the first symbol', ({
    assert,
  }) => {
    const text = (f: Frame | undefined) =>
      JSON.stringify((f as { doc?: unknown } | undefined)?.doc ?? '')
    const input = withPage((p) => {
      p.results[0].evidence = 'estimated'
      p.results[1].evidence = 'estimated'
      p.results[2].evidence = 'measured'
      p.footnotes = [{ text: 'First caveat.' }, { text: 'Second caveat.' }]
    })
    input.page = withoutResults(input.page, new Set([0]))
    const sheet = compose(input)
    assert.match(text(find(sheet, 'brief.results.1.tag')), /Estimated\*/i)
    const notes = text(find(sheet, 'brief.footnotes'))
    assert.include(notes, 'Second caveat.')
    assert.notInclude(notes, 'First caveat.')
    assert.include(notes, '"*"')
  })

  test('caveat footnotes use symbols tied to the non-measured result tags, never numbers', ({
    assert,
  }) => {
    const text = (f: Frame | undefined) =>
      JSON.stringify((f as { doc?: unknown } | undefined)?.doc ?? '')
    const input = withPage((p) => {
      p.results[0].evidence = 'measured'
      p.results[1].evidence = 'estimated'
      p.results[2].evidence = 'client_reported'
      p.footnotes = [{ text: 'How the estimate was made.' }, { text: 'Said by the client.' }]
    })
    const sheet = compose(input)
    assert.notInclude(text(find(sheet, 'brief.results.1.tag')), '*')
    assert.match(text(find(sheet, 'brief.results.2.tag')), /Estimated\*/i)
    assert.match(text(find(sheet, 'brief.results.3.tag')), /Client-reported\u2020/i)
    const notes = text(find(sheet, 'brief.footnotes'))
    assert.include(notes, '"*"')
    assert.include(notes, '"\u2020"')
    assert.notMatch(notes, /"text":"[12]"/)
  })
})

test.group('portfolio brief fill', () => {
  const thin = () =>
    withPage((p) => {
      p.results = p.results.slice(0, 2)
      p.challenge.text = 'Staff re-typed data from customs documents by hand. It was slow.'
      p.solution.text = 'A local pipeline reads each document and pre-fills the declaration.'
      p.steps = [
        { title: 'Upload', body: 'Staff drop scans into a queue.', chunks: [] },
        { title: 'Extract', body: 'OCR reads the fields.', chunks: [] },
        { title: 'Review', body: 'A reviewer confirms.', chunks: [] },
      ]
      p.capabilities = []
      p.roadmap = undefined
    })
  const STEP_BODIES = [
    'Staff drop scanned or photographed documents into one shared queue.',
    'Computer vision finds the document type and every region in it.',
    'OCR and a local language model read the fields into a structure.',
    'A reviewer confirms the fields and exports the final declaration.',
  ]
  const CAP_BODIES = [
    'Documents and extracted fields never leave the client network at all.',
    'Access is role-based and every single extraction is logged for later audit.',
    'The models are sized for the hardware the brokerage already owns today.',
  ]
  /** A brief that meets every target of `briefTargets()`, written by hand. */
  const atTargets = () =>
    withPage((p) => {
      p.challenge.text =
        'Brokerage staff re-typed data from invoices, packing lists and identity documents by hand. Declarations were slow and error-prone, and the files were too sensitive for any cloud tool.'
      p.solution.text =
        "A local pipeline reads each document with computer vision and OCR, extracts the fields with a language model on the client's own servers, and hands a reviewer a pre-filled declaration."
      p.steps.forEach((s, k) => (s.body = STEP_BODIES[k]))
      p.capabilities.forEach((c, k) => (c.body = CAP_BODIES[k]))
    })

  /** Top and bottom (pt) of each band below the hero, in page order, as drawn. */
  const bands = (sheet: Sheet) => {
    const ext = (ids: string[], tops: string[] = ids) => {
      const fs = ids.map((i) => find(sheet, i)).filter((f): f is Frame => !!f)
      const ts = tops.map((i) => find(sheet, i)).filter((f): f is Frame => !!f)
      if (!fs.length) return undefined
      return { top: Math.min(...ts.map(top)), bottom: Math.max(...fs.map(bottom)) }
    }
    const n = (prefix: string, suffix: string) =>
      [1, 2, 3, 4].map((i) => `brief.${prefix}.${i}.${suffix}`)
    return {
      stat: ext(['brief.band']),
      cols: ext(['brief.challenge', 'brief.solution'], ['brief.challenge-label']),
      steps: ext(['brief.steps-rule', ...n('steps', 'body')], ['brief.steps-rule']),
      caps: ext(n('capabilities', 'card')),
      roadmap: ext(['brief.roadmap-box']),
      cta: ext(['brief.cta-bar']),
    }
  }
  const gaps = (sheet: Sheet) => {
    const b = bands(sheet)
    const present = [b.cols, b.steps, b.caps, b.roadmap, b.cta].filter(
      (x): x is { top: number; bottom: number } => !!x
    )
    const g = [b.stat ? present[0].top - b.stat.bottom : 0]
    present.slice(1).forEach((x, i) => g.push(x.top - present[i].bottom))
    return g
  }
  const naturalGaps = [
    BRIEF.cols.gapAbove,
    BRIEF.steps.gapAbove,
    BRIEF.caps.gapAbove,
    BRIEF.roadmap.gapAbove,
    BRIEF.cta.gapAbove,
  ]

  test('the sample is nearly full', ({ assert }) => {
    assert.isAtLeast(briefFill(SAMPLE_BRIEF.page, true), 0.9)
    assert.isAtMost(briefFill(SAMPLE_BRIEF.page, true), 1)
    assert.deepEqual(
      briefShortFields(SAMPLE_BRIEF.page, true).filter((f) => /^(chall|sol|steps)/.test(f.field)),
      []
    )
  })

  test('a brief at the targets fills at least 90%', ({ assert }) => {
    const input = atTargets()
    assert.deepEqual(briefOverBudget(input.page, true), [])
    assert.deepEqual(briefShortFields(input.page, true), [])
    assert.isAtLeast(briefFill(input.page, true), 0.9)
    assert.isTrue(briefTargets().every((t) => t.minLines <= t.max))
  })

  test('a thin brief has a low fill and lists its short fields', ({ assert }) => {
    const input = thin()
    assert.isBelow(briefFill(input.page, true), 0.6)
    const fields = briefShortFields(input.page, true).map((f) => f.field)
    assert.includeMembers(fields, [
      'challenge.text',
      'solution.text',
      'steps[0].body',
      'capabilities',
      'roadmap',
      'results',
    ])
    for (const f of briefShortFields(input.page, true)) assert.isBelow(f.lines, f.max + 1)
  })

  test('a thin brief spreads its space: hero capped, equal gaps, ends at the footnote rule', ({
    assert,
  }) => {
    const input = thin()
    const sheet = compose(input)
    const plain = { frames: natural(input, ctx).built.b.frames } as Sheet
    const heroOf = (s: Sheet) => s.frames.find((f) => f.id === frameIdFor('s1', 'hero'))!
    assert.isAtMost(heroOf(sheet).geo.h / PT, heroOf(plain).geo.h / PT + HERO_CAP + 0.5)
    // Each gap grows by the same amount: compare it with the same gap in the natural layout.
    const g = gaps(sheet)
    const extra = g.map((v, i) => v - gaps(plain)[i])
    extra.forEach((e) => assert.approximately(e, extra[0], 0.5))
    assert.isAtLeast(extra[0], -0.5)
    const last = bands(sheet).cta!
    assert.isAtMost(last.bottom, BRIEF.limit + 0.5)
    assert.isAtLeast(last.bottom, BRIEF.limit - 0.5)
  })

  test('a brief with no capabilities or roadmap still ends near the footnotes', ({ assert }) => {
    const sheet = compose(
      withPage((p) => {
        p.capabilities = []
        p.roadmap = undefined
      })
    )
    assert.isAtLeast(bands(sheet).cta!.bottom, BRIEF.foot.ruleY - BRIEF_GAP_CAP)
  })

  test('a full brief gets no extra gaps', ({ assert }) => {
    const g = gaps(compose())
    g.forEach((v, i) => assert.approximately(v, naturalGaps[i], 1))
  })

  test('nothing overlaps or crosses the footnotes or footer', ({ assert }) => {
    for (const input of [SAMPLE_BRIEF, thin(), atTargets()]) {
      const sheet = compose(input)
      const b = bands(sheet)
      const order = [b.stat, b.cols, b.steps, b.caps, b.roadmap, b.cta].filter(
        (x): x is { top: number; bottom: number } => !!x
      )
      order.slice(1).forEach((x, i) => assert.isAtLeast(x.top, order[i].bottom))
      assert.isAtMost(order.at(-1)!.bottom, BRIEF.foot.ruleY)
      for (const f of sheet.frames)
        if (/^s1-brief-(footnotes|foot-rule)/.test(f.id))
          assert.isAtLeast(top(f), BRIEF.foot.ruleY - 0.5)
        else if (!/doctitle|pagecounter|footer/.test(f.id))
          assert.isAtMost(bottom(f), BRIEF.foot.ruleY)
    }
  })
})
