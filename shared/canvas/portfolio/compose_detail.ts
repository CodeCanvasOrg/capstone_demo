import type { Sheet } from '../model.ts'
import type { SlotBudget } from '../copy_rules.ts'
import type { BudgetIssue, DetailPage } from './content.ts'
import { SheetBuilder, cite, footer, paragraph, two, type Node } from './compose.ts'
import type { SheetContext } from './compose_brief.ts'
import { charsPerLine, hasOverlongWord, lineCount, textWidth, trimToLines } from './measure.ts'
import {
  COLORS,
  CONTENT_W,
  DETAIL,
  DETAIL_LEAD_W,
  DETAIL_TYPE,
  FOOTER,
  HAIRLINE,
  MARGIN,
  detailStyle,
  pt,
  tone,
  type DetailTypeRole,
} from './tokens.ts'

/**
 * The detail page (design id `detail`), the 7/11 layout: number badge and eyebrow, heading and
 * gold rule, lead, then an optional table, an optional card grid and an optional callout.
 * Blocks stack from the top; a block that is missing closes up. When the blocks would reach the
 * footer the composer drops the callout, then trims table rows from the bottom, then drops the
 * second card row, so the page is always exactly one sheet and never overflows.
 */

type DetailTable = NonNullable<DetailPage['table']>
type DetailCard = NonNullable<DetailPage['cards']>[number]
type Sources = SheetContext['sources']

const lineOf = (role: DetailTypeRole) => DETAIL_TYPE[role].line
const BODY_BOTTOM = FOOTER.y - DETAIL.bottomGap

/** Footnote marks a text carries: one per cited source document (per chunk when sources are unknown). */
function marksOf(chunks: readonly string[], sources?: Sources) {
  if (!sources) return new Set(chunks).size
  const docs = new Set<string>()
  for (const id of chunks) {
    const info = sources.get(id)
    if (info) docs.add(info.fileName)
  }
  return docs.size
}

/** Digits standing in for the footnote marks at the end of a text, so they are measured with it. */
const markPad = (n: number) => '0'.repeat(n)

/** The citation nodes of a set of chunks: one per source document, in order of first mention. */
function citations(chunks: readonly string[], ctx: Pick<SheetContext, 'sources' | 'reps'>): Node[] {
  const docs = new Map<string, string>()
  for (const id of chunks) {
    const info = ctx.sources.get(id)
    if (info && !docs.has(info.fileName)) docs.set(info.fileName, ctx.reps.get(info.fileName) ?? id)
  }
  return [...docs.values()].map((id) => cite(id))
}

/** `value` cut to `max` lines of `width`, keeping room for `reserve` footnote marks. */
function fitText(
  value: string,
  width: number,
  role: DetailTypeRole,
  max: number,
  reserve = 0
): { text: string; cut: boolean } {
  const out = trimToLines(value + markPad(reserve), width, DETAIL_TYPE[role], max)
  if (!out.cut) return { text: value, cut: false }
  return { text: reserve ? out.text.replace(/0+\.?$/, '').trimEnd() : out.text, cut: true }
}

// ---------------------------------------------------------------------- table

/** The table with every row holding exactly one cell per column (padded or trimmed). */
export function normalizeTable(table: DetailTable): DetailTable {
  const columns = table.columns.slice(0, 4)
  return {
    columns,
    rows: table.rows.map((row) => ({
      ...row,
      cells: columns.map((_, c) => row.cells[c] ?? ''),
    })),
  }
}

const cellRole = (c: number): DetailTypeRole => (c === 0 ? 'cellFirst' : 'cell')

/** Column widths in points, proportional to what the columns hold; the first column stays narrow. */
export function columnWidths(table: DetailTable): number[] {
  const n = table.columns.length
  if (!n) return []
  const natural = table.columns.map((label, c) => {
    const cells = table.rows.map((r) => textWidth(r.cells[c] ?? '', DETAIL_TYPE[cellRole(c)]))
    const mean = cells.length ? cells.reduce((a, b) => a + b, 0) / cells.length : 0
    const w = Math.max(mean, textWidth(label, DETAIL_TYPE.tableHead))
    return Math.min(Math.max(w, 60), 300) ** 0.8
  })
  const min = Math.min(DETAIL.table.minColW, CONTENT_W / n)
  const sum = natural.reduce((a, b) => a + b, 0)
  let widths = natural.map((w) => (w / sum) * CONTENT_W)
  // Columns below the minimum take it; the rest give up the difference in proportion.
  const small = widths.map((w) => w < min)
  if (small.some(Boolean) && !small.every(Boolean)) {
    const fixed = small.filter(Boolean).length * min
    const restSum = widths.reduce((a, w, i) => (small[i] ? a : a + w), 0)
    widths = widths.map((w, i) => (small[i] ? min : (w / restSum) * (CONTENT_W - fixed)))
  }
  return widths
}

const cellWidth = (widths: number[], c: number) => widths[c] - DETAIL.table.padRight

type TableRowPlan = { cells: string[]; chunks: string[]; lines: number; h: number }

function planTable(table: DetailTable, sources?: Sources) {
  const t = normalizeTable(table)
  const widths = columnWidths(t)
  const last = t.columns.length - 1
  const rows: TableRowPlan[] = t.rows.map((row) => {
    const marks = marksOf(row.chunks, sources)
    let lines = 1
    const cells = row.cells.map((cell, c) => {
      const reserve = c === last ? marks : 0
      const text = fitText(
        cell,
        cellWidth(widths, c),
        cellRole(c),
        DETAIL.table.maxLines,
        reserve
      ).text
      lines = Math.max(
        lines,
        lineCount(text + markPad(reserve), cellWidth(widths, c), DETAIL_TYPE[cellRole(c)])
      )
      return text
    })
    return {
      cells,
      chunks: row.chunks,
      lines,
      h: DETAIL.table.rowPad * 2 + lines * lineOf('cell'),
    }
  })
  return { columns: t.columns, widths, rows }
}

const tableHeight = (rows: TableRowPlan[]) =>
  DETAIL.table.head.h + rows.reduce((a, r) => a + r.h, 0)

// ---------------------------------------------------------------------- cards

const cardW = () => (CONTENT_W - DETAIL.cards.gap * (DETAIL.cards.perRow - 1)) / DETAIL.cards.perRow
const cardInnerW = () => cardW() - DETAIL.cards.pad * 2

type CardPlan = { card: DetailCard; titleLines: number }

function planCardRows(cards: DetailCard[], sources?: Sources) {
  const rows: { cards: CardPlan[]; titleLines: number; h: number }[] = []
  for (let i = 0; i < cards.length; i += DETAIL.cards.perRow) {
    const plans = cards.slice(i, i + DETAIL.cards.perRow).map((card) => ({
      card,
      titleLines: Math.min(
        lineCount(card.title, cardInnerW(), DETAIL_TYPE.cardTitle),
        DETAIL.cards.titleLines
      ),
      bodyLines: Math.min(
        lineCount(
          card.body + markPad(marksOf(card.chunks, sources)),
          cardInnerW(),
          DETAIL_TYPE.cardBody
        ),
        DETAIL.cards.bodyLines
      ),
    }))
    const titleLines = Math.max(...plans.map((p) => p.titleLines))
    const bodyLines = Math.max(...plans.map((p) => p.bodyLines))
    rows.push({
      cards: plans,
      titleLines,
      h:
        DETAIL.cards.pad * 2 +
        titleLines * lineOf('cardTitle') +
        DETAIL.cards.titleBodyGap +
        bodyLines * lineOf('cardBody'),
    })
  }
  return rows
}

const cardsHeight = (rows: { h: number }[], hasTitle: boolean) =>
  (hasTitle ? DETAIL.cards.titleH + DETAIL.cards.titleGap : 0) +
  rows.reduce((a, r) => a + r.h, 0) +
  Math.max(rows.length - 1, 0) * DETAIL.cards.gap

// -------------------------------------------------------------------- callout

const calloutInnerW = () => CONTENT_W - DETAIL.callout.edge - DETAIL.callout.pad * 2

function planCallout(callout: NonNullable<DetailPage['callout']>) {
  const body = trimToLines(
    callout.body,
    calloutInnerW(),
    DETAIL_TYPE.calloutBody,
    DETAIL.callout.bodyLines
  ).text
  const lines = Math.min(
    Math.max(lineCount(body, calloutInnerW(), DETAIL_TYPE.calloutBody), 1),
    DETAIL.callout.bodyLines
  )
  const h =
    DETAIL.callout.pad * 2 +
    lineOf('calloutTitle') +
    DETAIL.callout.titleGap +
    lines * lineOf('calloutBody')
  return { title: callout.title, body, h }
}

// --------------------------------------------------------------------- layout

const leadHeight = () => DETAIL.lead.lines * lineOf('lead')
const leadTop = () =>
  DETAIL.heading.y + lineOf('heading') + DETAIL.rule.gap + DETAIL.rule.h + DETAIL.lead.gap
const blocksTop = () => leadTop() + leadHeight() + DETAIL.blockGap

type Keep = { rows: number; cardRows: number; callout: boolean }

/**
 * What stays on the page: everything when it fits; otherwise the callout goes first, then table
 * rows from the bottom (down to the table's minimum), then the second card row. Past that, the
 * last resorts keep the page inside its sheet: the cards of a table-and-cards page, then the
 * table's remaining rows.
 */
function choose(page: DetailPage, sources?: Sources): Keep {
  const table = page.table ? planTable(page.table, sources) : undefined
  const cardRows = page.cards ? planCardRows(page.cards, sources) : []
  const callout = page.callout ? planCallout(page.callout) : undefined
  const hasCardsTitle = !!page.cardsTitle?.trim()
  const height = (k: Keep) => {
    const parts: number[] = []
    if (table && k.rows > 0) parts.push(tableHeight(table.rows.slice(0, k.rows)))
    if (cardRows.length && k.cardRows > 0)
      parts.push(cardsHeight(cardRows.slice(0, k.cardRows), hasCardsTitle))
    if (callout && k.callout) parts.push(callout.h)
    return (
      blocksTop() +
      parts.reduce((a, b) => a + b, 0) +
      Math.max(parts.length - 1, 0) * DETAIL.blockGap
    )
  }
  const keep: Keep = {
    rows: table?.rows.length ?? 0,
    cardRows: cardRows.length,
    callout: !!callout,
  }
  const fits = () => height(keep) <= BODY_BOTTOM
  if (fits()) return keep
  keep.callout = false
  const minRows = Math.min(DETAIL.table.minRows, keep.rows)
  while (!fits() && keep.rows > minRows) keep.rows--
  while (!fits() && keep.cardRows > 1) keep.cardRows--
  if (!fits() && keep.rows && keep.cardRows) keep.cardRows = 0
  while (!fits() && keep.rows > 1) keep.rows--
  if (!fits()) keep.rows = 0
  return keep
}

export function composeDetail(page: DetailPage, ctx: SheetContext & { entryIndex: number }): Sheet {
  const b = new SheetBuilder(ctx.sheetId)
  const keep = choose(page, ctx.sources)

  // Badge and eyebrow share a baseline: the eyebrow's line is centred on the badge.
  const badge = DETAIL.badge
  b.text(
    'detail.number',
    MARGIN,
    DETAIL.top,
    badge.w,
    badge.h,
    [paragraph(two(ctx.entryIndex))],
    detailStyle('badge', {
      fill: tone('navy'),
      radius: pt(badge.radius),
      align: 'center',
      valign: 'middle',
    })
  )
  b.text(
    'detail.eyebrow',
    MARGIN + badge.w + badge.gap,
    DETAIL.top + (badge.h - lineOf('eyebrow')) / 2,
    CONTENT_W - badge.w - badge.gap,
    lineOf('eyebrow'),
    [paragraph(page.eyebrow)],
    detailStyle('eyebrow')
  )
  b.text(
    'detail.heading',
    MARGIN,
    DETAIL.heading.y,
    CONTENT_W,
    lineOf('heading'),
    [paragraph(page.heading)],
    detailStyle('heading')
  )
  const ruleY = DETAIL.heading.y + lineOf('heading') + DETAIL.rule.gap
  b.rect('detail-rule', MARGIN, ruleY, DETAIL.rule.w, DETAIL.rule.h, { fill: tone('gold') })
  b.text(
    'detail.lead',
    MARGIN,
    leadTop(),
    DETAIL_LEAD_W,
    leadHeight(),
    [paragraph(page.lead)],
    detailStyle('lead')
  )

  let y = blocksTop()
  let placed = false
  const startBlock = () => {
    if (placed) y += DETAIL.blockGap
    placed = true
  }

  if (page.table && keep.rows > 0) {
    startBlock()
    const t = planTable(page.table, ctx.sources)
    const xs = t.widths.map((_, c) => MARGIN + t.widths.slice(0, c).reduce((a, w) => a + w, 0))
    t.columns.forEach((label, c) =>
      b.text(
        `detail.table.headers.${c + 1}`,
        xs[c],
        y + DETAIL.table.head.padTop,
        cellWidth(t.widths, c),
        lineOf('tableHead'),
        [paragraph(label)],
        detailStyle('tableHead')
      )
    )
    b.rect(
      'detail-table-head-rule',
      MARGIN,
      y + DETAIL.table.head.h - DETAIL.table.ruleH,
      CONTENT_W,
      DETAIL.table.ruleH,
      { fill: tone('navy') }
    )
    y += DETAIL.table.head.h
    t.rows.slice(0, keep.rows).forEach((row, r) => {
      row.cells.forEach((cell, c) =>
        b.text(
          `detail.table.rows.${r + 1}.${c + 1}`,
          xs[c],
          y + DETAIL.table.rowPad,
          cellWidth(t.widths, c),
          row.lines * lineOf('cell'),
          [paragraph(cell, ...(c === t.columns.length - 1 ? citations(row.chunks, ctx) : []))],
          detailStyle(cellRole(c))
        )
      )
      y += row.h
      b.hairline(`detail-table-row-rule-${r + 1}`, MARGIN, y - HAIRLINE, CONTENT_W)
    })
  }

  if (page.cards && keep.cardRows > 0) {
    startBlock()
    if (page.cardsTitle?.trim()) {
      b.text(
        'detail.cards.title',
        MARGIN,
        y,
        CONTENT_W,
        DETAIL.cards.titleH,
        [paragraph(page.cardsTitle)],
        detailStyle('cardsTitle')
      )
      y += DETAIL.cards.titleH + DETAIL.cards.titleGap
    }
    const rows = planCardRows(page.cards, ctx.sources).slice(0, keep.cardRows)
    rows.forEach((row, r) => {
      row.cards.forEach((plan, k) => {
        const n = r * DETAIL.cards.perRow + k + 1
        const x = MARGIN + k * (cardW() + DETAIL.cards.gap)
        b.rect(`detail-cards-${n}-bg`, x, y, cardW(), row.h, {
          fill: 'white',
          radius: pt(DETAIL.cards.radius),
          border: { width: pt(HAIRLINE), color: COLORS.line, style: 'solid' },
        })
        b.text(
          `detail.cards.${n}.title`,
          x + DETAIL.cards.pad,
          y + DETAIL.cards.pad,
          cardInnerW(),
          row.titleLines * lineOf('cardTitle'),
          [paragraph(plan.card.title)],
          detailStyle('cardTitle')
        )
        b.text(
          `detail.cards.${n}.body`,
          x + DETAIL.cards.pad,
          y + DETAIL.cards.pad + row.titleLines * lineOf('cardTitle') + DETAIL.cards.titleBodyGap,
          cardInnerW(),
          row.h -
            DETAIL.cards.pad * 2 -
            row.titleLines * lineOf('cardTitle') -
            DETAIL.cards.titleBodyGap,
          [paragraph(plan.card.body, ...citations(plan.card.chunks, ctx))],
          detailStyle('cardBody')
        )
      })
      y += row.h + (r < rows.length - 1 ? DETAIL.cards.gap : 0)
    })
  }

  if (page.callout && keep.callout) {
    startBlock()
    const c = planCallout(page.callout)
    b.rect('detail-callout', MARGIN, y, CONTENT_W, c.h, { fill: tone('paper') })
    b.rect('detail-callout-edge', MARGIN, y, DETAIL.callout.edge, c.h, { fill: tone('gold') })
    const x = MARGIN + DETAIL.callout.edge + DETAIL.callout.pad
    b.text(
      'detail.callout.title',
      x,
      y + DETAIL.callout.pad,
      calloutInnerW(),
      lineOf('calloutTitle'),
      [paragraph(c.title)],
      detailStyle('calloutTitle')
    )
    b.text(
      'detail.callout.body',
      x,
      y + DETAIL.callout.pad + lineOf('calloutTitle') + DETAIL.callout.titleGap,
      calloutInnerW(),
      c.h - DETAIL.callout.pad * 2 - lineOf('calloutTitle') - DETAIL.callout.titleGap,
      [paragraph(c.body)],
      detailStyle('calloutBody')
    )
  }

  footer(b, 'detail', ctx.footer, ctx.page, ctx.total)
  return { id: ctx.sheetId, background: 'white', frames: b.frames }
}

// -------------------------------------------------------------------- budgets

/** Every field of a detail page that is over its slot's line budget. */
export function detailOverBudget(page: DetailPage): BudgetIssue[] {
  const issues: BudgetIssue[] = []
  const add = (field: string, lines: number, max: number) => {
    if (lines > max) issues.push({ field, lines, max })
  }
  add('heading', lineCount(page.heading, CONTENT_W, DETAIL_TYPE.heading), DETAIL.heading.lines)
  add('eyebrow', lineCount(page.eyebrow, 300, DETAIL_TYPE.eyebrow), 1)
  add('lead', lineCount(page.lead, DETAIL_LEAD_W, DETAIL_TYPE.lead), DETAIL.lead.lines)
  if (page.table) {
    const t = normalizeTable(page.table)
    const widths = columnWidths(t)
    t.columns.forEach((label, c) =>
      add(`table.columns[${c}]`, lineCount(label, cellWidth(widths, c), DETAIL_TYPE.tableHead), 1)
    )
    const last = t.columns.length - 1
    t.rows.forEach((row, r) =>
      row.cells.forEach((cell, c) => {
        const field = `table.rows[${r}].cells[${c}]`
        const text = c === last ? cell + markPad(marksOf(row.chunks)) : cell
        const spec = DETAIL_TYPE[cellRole(c)]
        add(field, lineCount(text, cellWidth(widths, c), spec), DETAIL.table.maxLines)
        if (hasOverlongWord(cell, cellWidth(widths, c), spec))
          issues.push({ field, lines: 99, max: DETAIL.table.maxLines })
      })
    )
  }
  if (page.cardsTitle)
    add('cardsTitle', lineCount(page.cardsTitle, CONTENT_W, DETAIL_TYPE.cardsTitle), 1)
  page.cards?.forEach((card, i) => {
    add(
      `cards[${i}].title`,
      lineCount(card.title, cardInnerW(), DETAIL_TYPE.cardTitle),
      DETAIL.cards.titleLines
    )
    add(
      `cards[${i}].body`,
      lineCount(card.body + markPad(marksOf(card.chunks)), cardInnerW(), DETAIL_TYPE.cardBody),
      DETAIL.cards.bodyLines
    )
  })
  if (page.callout) {
    add(
      'callout.title',
      lineCount(page.callout.title, calloutInnerW(), DETAIL_TYPE.calloutTitle),
      1
    )
    add(
      'callout.body',
      lineCount(page.callout.body, calloutInnerW(), DETAIL_TYPE.calloutBody),
      DETAIL.callout.bodyLines
    )
  }
  return issues
}

/** The detail page's slots as budgets for the prompt's "length per slot" lines. */
export function detailSlotBudgets(): SlotBudget[] {
  // A table cell's width depends on its table; a column of a three-column table is the typical case.
  const cellW = CONTENT_W / 3 - DETAIL.table.padRight
  return [
    { name: 'eyebrow', maxChars: 30 },
    {
      name: 'heading',
      maxLines: DETAIL.heading.lines,
      charsPerLine: charsPerLine(CONTENT_W, DETAIL_TYPE.heading),
    },
    {
      name: 'lead',
      maxLines: DETAIL.lead.lines,
      charsPerLine: charsPerLine(DETAIL_LEAD_W, DETAIL_TYPE.lead),
    },
    { name: 'table.columns[]', maxChars: 24 },
    {
      name: 'table.rows[].cells[]',
      maxLines: DETAIL.table.maxLines,
      charsPerLine: charsPerLine(cellW, DETAIL_TYPE.cell) - 2,
    },
    { name: 'cardsTitle', maxChars: 48 },
    { name: 'cards[].title', maxChars: 40 },
    {
      name: 'cards[].body',
      maxLines: DETAIL.cards.bodyLines,
      charsPerLine: charsPerLine(cardInnerW(), DETAIL_TYPE.cardBody) - 2,
    },
    { name: 'callout.title', maxChars: 40 },
    {
      name: 'callout.body',
      maxLines: DETAIL.callout.bodyLines,
      charsPerLine: charsPerLine(calloutInnerW(), DETAIL_TYPE.calloutBody),
    },
  ]
}

// ------------------------------------------------------------------------ fit

/**
 * A detail page made to fit its budgets without the model: over-long text is cut at a sentence
 * or word, and table rows get exactly one cell per column. Returns the page and what was cut.
 */
export function fitDetail(page: DetailPage): { page: DetailPage; cut: string[] } {
  const cut: string[] = []
  const next: DetailPage = structuredClone(page)
  const fit = (
    field: string,
    value: string,
    width: number,
    role: DetailTypeRole,
    max: number,
    reserve = 0
  ) => {
    const out = fitText(value, width, role, max, reserve)
    if (out.cut) cut.push(`${field} was shortened to fit its space.`)
    return out.text
  }
  next.heading = fit('Heading', next.heading, CONTENT_W, 'heading', DETAIL.heading.lines)
  next.eyebrow = fit('Eyebrow', next.eyebrow, 300, 'eyebrow', 1)
  next.lead = fit('Lead', next.lead, DETAIL_LEAD_W, 'lead', DETAIL.lead.lines)
  if (next.table) {
    const t = normalizeTable(next.table)
    const widths = columnWidths(t)
    const last = t.columns.length - 1
    t.columns = t.columns.map((label, c) =>
      fit(`Column ${c + 1}`, label, cellWidth(widths, c), 'tableHead', 1)
    )
    t.rows = t.rows.map((row, r) => ({
      ...row,
      cells: row.cells.map((cell, c) =>
        fit(
          `Table row ${r + 1}, column ${c + 1}`,
          cell,
          cellWidth(widths, c),
          cellRole(c),
          DETAIL.table.maxLines,
          c === last ? marksOf(row.chunks) : 0
        )
      ),
    }))
    next.table = t
  }
  if (next.cardsTitle)
    next.cardsTitle = fit('Cards title', next.cardsTitle, CONTENT_W, 'cardsTitle', 1)
  if (next.cards)
    next.cards = next.cards.map((card, i) => ({
      ...card,
      title: fit(
        `Card ${i + 1} title`,
        card.title,
        cardInnerW(),
        'cardTitle',
        DETAIL.cards.titleLines
      ),
      body: fit(
        `Card ${i + 1} body`,
        card.body,
        cardInnerW(),
        'cardBody',
        DETAIL.cards.bodyLines,
        marksOf(card.chunks)
      ),
    }))
  if (next.callout)
    next.callout = {
      title: fit('Callout title', next.callout.title, calloutInnerW(), 'calloutTitle', 1),
      body: fit(
        'Callout body',
        next.callout.body,
        calloutInnerW(),
        'calloutBody',
        DETAIL.callout.bodyLines
      ),
    }
  return { page: next, cut }
}

// TODO(phase 2, detail-layout): stub with the final signature; the layout agent implements the cut.
export const fitDetail = (page: DetailPage): { page: DetailPage; cut: string[] } => ({
  page,
  cut: [],
})
