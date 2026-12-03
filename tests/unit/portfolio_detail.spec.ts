import { test } from '@japa/runner'
import type { Assert } from '@japa/assert'
import { parseCanvas, type Frame, type Sheet } from '../../shared/canvas/model.ts'
import { representatives } from '../../shared/canvas/portfolio/compose.ts'
import {
  composeDetail,
  detailOverBudget,
  detailSlotBudgets,
  fitDetail,
} from '../../shared/canvas/portfolio/compose_detail.ts'
import type { DetailPage } from '../../shared/canvas/portfolio/content.ts'
import { SAMPLE, SAMPLE_DETAIL } from '../../shared/canvas/portfolio/sample.ts'
import { FOOTER, PAGE, pt } from '../../shared/canvas/portfolio/tokens.ts'

const reps = representatives(SAMPLE.entries, SAMPLE.sources)
const compose = (page: DetailPage): Sheet =>
  composeDetail(page, {
    sheetId: 's3',
    index: 3,
    sources: SAMPLE.sources,
    reps,
    footer: SAMPLE.footer,
    page: 4,
    total: 6,
    entryIndex: 1,
  })
const ids = (sheet: Sheet) => sheet.frames.map((f) => f.id)
const has = (sheet: Sheet, slot: string) => ids(sheet).includes(`s3-${slot.replaceAll('.', '-')}`)
const textOf = (f: Frame) => JSON.stringify(f.kind === 'text' ? f.doc : '')

const card = (n: number) => ({
  title: `Card number ${n}`,
  body: 'A short body that explains the point of this card in a sentence or two, and a little more to fill four lines of text here.',
  chunks: ['sample-t01'],
})
const base: DetailPage = {
  ...SAMPLE_DETAIL,
  table: undefined,
  cardsTitle: undefined,
  cards: undefined,
  callout: undefined,
}

/** Every frame sits on the page and above the footer, except the footer's own two. */
const assertInside = (assert: Assert, sheet: Sheet) => {
  const footerTop = pt(FOOTER.y)
  for (const f of sheet.frames) {
    assert.isAtLeast(f.geo.x, 0, f.id)
    assert.isAtLeast(f.geo.y, 0, f.id)
    assert.isAtMost(f.geo.x + f.geo.w, pt(PAGE.w), f.id)
    assert.isAtMost(f.geo.y + f.geo.h, pt(PAGE.h), f.id)
    if (!/-detail-(doctitle|pagecounter)$/.test(f.id))
      assert.isAtMost(f.geo.y + f.geo.h, footerTop, `${f.id} overlaps the footer`)
  }
}

test.group('portfolio detail page', () => {
  test('the sample composes into a valid sheet with the final frame ids', ({ assert }) => {
    const sheet = compose(SAMPLE_DETAIL)
    assert.isTrue(
      parseCanvas({
        schemaVersion: 1,
        template: { id: 'portfolio', version: 1 },
        sheets: [sheet],
      }).ok
    )
    for (const slot of [
      'detail.number',
      'detail.eyebrow',
      'detail.heading',
      'detail.lead',
      'detail.table.headers.3',
      'detail.table.rows.3.3',
      'detail.cards.title',
      'detail.cards.3.body',
      'detail.callout.title',
      'detail.callout.body',
      'detail.doc_title',
    ])
      assert.isTrue(has(sheet, slot.replaceAll('_', '')), slot)
    assertInside(assert, sheet)
    const number = sheet.frames.find((f) => f.id === 's3-detail-number')!
    assert.include(textOf(number), '01')
    // The last cell of a row carries its citation.
    const cell = sheet.frames.find((f) => f.id === 's3-detail-table-rows-1-3')!
    assert.include(textOf(cell), 'sourceCitation')
  })

  test('a table-only page, a cards-only page and a six-card page lay out', ({ assert }) => {
    const tableOnly = compose({ ...base, table: SAMPLE_DETAIL.table })
    assert.isTrue(has(tableOnly, 'detail.table.rows.2.1'))
    assert.isFalse(has(tableOnly, 'detail.cards.1.title'))
    assertInside(assert, tableOnly)

    const cardsOnly = compose({
      ...base,
      cardsTitle: 'Why it fits',
      cards: SAMPLE_DETAIL.cards,
    })
    assert.isFalse(has(cardsOnly, 'detail.table.headers.1'))
    assert.isTrue(has(cardsOnly, 'detail.cards.3.body'))
    // Missing blocks close up: the cards title sits where the table would have started.
    const top = (s: Sheet, id: string) => s.frames.find((f) => f.id === id)!.geo.y
    assert.isBelow(
      top(cardsOnly, 's3-detail-cards-title'),
      top(compose(SAMPLE_DETAIL), 's3-detail-table-headers-1') + 1
    )
    assertInside(assert, cardsOnly)

    const six = compose({
      ...base,
      cardsTitle: 'Six reasons',
      cards: Array.from({ length: 6 }, (_, i) => card(i + 1)),
    })
    assert.isTrue(has(six, 'detail.cards.6.body'))
    assert.isAbove(top(six, 's3-detail-cards-4-title'), top(six, 's3-detail-cards-1-title'))
    assertInside(assert, six)
  })

  test('a row with too many or too few cells is padded or trimmed to the columns', ({ assert }) => {
    const sheet = compose({
      ...base,
      table: {
        columns: ['A', 'B'],
        rows: [
          { cells: ['one', 'two', 'three'], chunks: [] },
          { cells: ['only'], chunks: [] },
        ],
      },
    })
    assert.isFalse(has(sheet, 'detail.table.rows.1.3'))
    assert.isTrue(has(sheet, 'detail.table.rows.2.2'))
  })

  test('overflow drops the callout first, then table rows from the bottom', ({ assert }) => {
    const cards = Array.from({ length: 6 }, (_, i) => card(i + 1))
    const wide = (text: string, rows: number): DetailPage => ({
      ...SAMPLE_DETAIL,
      table: {
        columns: ['Stage', 'What happens', 'Runs on'],
        rows: Array.from({ length: rows }, (_, i) => ({
          cells: [`Stage ${i + 1}`, text, 'On site'],
          chunks: ['sample-p01'],
        })),
      },
      cardsTitle: 'Six reasons',
      cards,
    })
    const medium = 'A medium cell that wraps onto two lines of the wide column for sure ok.'
    // Two rows and six cards fit with the callout.
    assert.isTrue(has(compose(wide(medium, 2)), 'detail.callout.title'))
    // Five medium rows and six cards do not: the callout goes, every row and card stays.
    const noCallout = compose(wide(medium, 5))
    assert.isFalse(has(noCallout, 'detail.callout.title'))
    assert.isTrue(has(noCallout, 'detail.table.rows.5.1'))
    assert.isTrue(has(noCallout, 'detail.cards.6.body'))
    assertInside(assert, noCallout)
    // Long rows as well: the callout goes and rows are trimmed from the bottom.
    const long =
      'A long cell that runs over several lines of the column because it has so much to say. '.repeat(
        3
      )
    const trimmed = compose(wide(long, 5))
    assert.isFalse(has(trimmed, 'detail.callout.title'))
    assert.isFalse(has(trimmed, 'detail.table.rows.5.1'))
    assert.isTrue(has(trimmed, 'detail.table.rows.2.1'))
    assert.isTrue(has(trimmed, 'detail.cards.6.body'))
    assertInside(assert, trimmed)
  })

  test('the callout stays when everything fits', ({ assert }) => {
    assert.isTrue(has(compose(SAMPLE_DETAIL), 'detail.callout.body'))
  })

  test('budgets flag an over-long heading and fitDetail fixes it', ({ assert }) => {
    assert.deepEqual(detailOverBudget(SAMPLE_DETAIL), [])
    const long: DetailPage = {
      ...SAMPLE_DETAIL,
      heading: 'From scanned page to checked declaration and a very long way beyond',
    }
    const issues = detailOverBudget(long)
    assert.isTrue(issues.some((i) => i.field === 'heading' && i.lines > i.max))
    const fixed = fitDetail(long)
    assert.deepEqual(detailOverBudget(fixed.page), [])
    assert.isNotEmpty(fixed.cut)
    assert.isBelow(fixed.page.heading.length, long.heading.length)
    assert.deepEqual(fitDetail(SAMPLE_DETAIL).cut, [])
  })

  test('a cut that lands on a number keeps the real digits', ({ assert }) => {
    const body = `Each reviewer cleared 400. The queue was then split ${'across the team '.repeat(10)}`
    const page: DetailPage = {
      ...base,
      cardsTitle: 'Results',
      cards: [{ title: 'Throughput', body, chunks: ['sample-t01'] }],
    }
    const fixed = fitDetail(page)
    assert.isNotEmpty(fixed.cut)
    assert.equal(fixed.page.cards?.[0].body, 'Each reviewer cleared 400.')
  })

  test('slot budgets name the heading, lead and table cells', ({ assert }) => {
    const names = detailSlotBudgets().map((s) => s.name)
    for (const n of ['eyebrow', 'heading', 'lead', 'table.rows[].cells[]', 'cards[].body'])
      assert.include(names, n)
  })
})
