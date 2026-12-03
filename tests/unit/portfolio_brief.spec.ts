import { test } from '@japa/runner'
import { parseCanvas, LIMITS, type Frame, type Sheet } from '../../shared/canvas/model.ts'
import {
  briefOverBudget,
  briefSlotBudgets,
  composeBrief,
  fitBrief,
  withoutResults,
  type SheetContext,
} from '../../shared/canvas/portfolio/compose_brief.ts'
import {
  frameIdFor,
  representatives,
  type SourceInfo,
} from '../../shared/canvas/portfolio/compose.ts'
import { SAMPLE_BRIEF } from '../../shared/canvas/portfolio/sample.ts'
import { CONTENT_W, FOOTER, MARGIN, PAGE, PT } from '../../shared/canvas/portfolio/tokens.ts'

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
