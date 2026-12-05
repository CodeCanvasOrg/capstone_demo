import type { FrameStyle, Sheet } from '../model.ts'
import {
  calloutLabel,
  calloutLayout,
  calloutRole,
  cardsLayout,
  columnsLayout,
  comparisonLayout,
  abstractLayout,
  ctaLayout,
  keyFigureLayout,
  metaLayout,
  metricLayout,
  newsLayout,
  figureLayout,
  headerLayout,
  layoutBlocks,
  listLayout,
  roadmapLayout,
  statLayout,
  stepsLayout,
  type Block,
  type BlockLayout,
  type CalloutBlock,
  type CardsBlock,
  type ComparisonBlock,
  type CtaBlock,
  type KeyFigureBlock,
  type MetricVsBaselineBlock,
  type NewsSummaryBlock,
  type PlainAbstractBlock,
  type ResearchMetaBlock,
  type FigureBlock,
  type BulletListBlock,
  type RoadmapBlock,
  type SectionHeaderBlock,
  type StatRowBlock,
  type StepsBlock,
  type TwoColumnBlock,
} from './blocks.ts'
import { TAG_LABEL, citations, type SheetContext } from './compose_brief.ts'
import {
  SheetBuilder,
  TYPE_LINE,
  footer,
  paragraph,
  two,
  type Node,
  type PortfolioImage,
} from './compose.ts'
import type { ContinuationPage } from './content.ts'
import { textWidth } from './measure.ts'
import {
  BLOCK_TYPE,
  CONT,
  CONTENT_W,
  HAIRLINE,
  HEADER,
  MARGIN,
  blockStyle,
  pt,
  style,
  tone,
  type BlockRole,
} from './tokens.ts'

/**
 * The continuation page (design id `entry`), composed from blocks: a compact header (entry number
 * pill, category, title, gold rule), then the writer's ordered blocks stacked to the foot of the
 * page, then the footer. All text is black; text on a navy fill is white. Deterministic.
 */

const BLACK = tone('black')
const line = (role: BlockRole) => BLOCK_TYPE[role].line

/** The page header, in the entry design's own slots. */
function header(b: SheetBuilder, number: string, label: string, title: string) {
  b.text(
    'entry.section_number',
    MARGIN,
    HEADER.tag.y,
    HEADER.tag.w,
    HEADER.tag.h,
    [paragraph(number)],
    {
      ...style('tagNumber'),
      fill: tone('navy'),
      radius: pt(HEADER.tag.radius),
      align: 'center',
      valign: 'middle',
    }
  )
  b.text(
    'entry.section_label',
    MARGIN + HEADER.tag.w + HEADER.tag.gap,
    HEADER.label.y,
    250,
    TYPE_LINE.metaLabel,
    [paragraph(label)],
    style('tagLabel', { color: BLACK })
  )
  b.text(
    'entry.title',
    MARGIN,
    HEADER.title.y,
    HEADER.title.w,
    HEADER.title.h,
    [paragraph(title)],
    style('heading', { color: BLACK })
  )
  b.rect('rule', MARGIN, HEADER.rule.y, HEADER.rule.w, HEADER.rule.h, { fill: tone('gold') })
}

type Ctx = SheetContext & { images?: PortfolioImage[] }

/** What a block's drawing needs: the builder, its place and number, and a citation helper. */
type Draw = {
  b: SheetBuilder
  n: number
  y: number
  extra: number
  ctx: Ctx
  cites: (chunks: readonly string[], firstOnly?: boolean) => Node[]
}

const slot = (d: Draw, name: string) => `entry.blocks.${d.n}.${name}`
const role = (d: Draw, name: string) => `blk${d.n}.${name}`
const dark = { citeColor: BLACK, citeSize: 7 } as const
const light: FrameStyle = { citeColor: tone('white'), citeSize: 7 }

function sectionTitle(d: Draw, y: number, value: string, name = 'title') {
  d.b.text(
    slot(d, name),
    MARGIN,
    y,
    CONTENT_W,
    line('label'),
    [paragraph(value)],
    blockStyle('label')
  )
}

function drawHeader(d: Draw, block: SectionHeaderBlock) {
  const c = CONT.header
  const L = headerLayout(block, d.extra)
  d.b.rect(role(d, 'band'), MARGIN, d.y, CONTENT_W, L.band, {
    fill: tone('navy'),
    radius: pt(c.bandRadius),
  })
  let y = d.y + c.band + d.extra / 2
  if (block.label) {
    d.b.text(
      slot(d, 'label'),
      MARGIN + c.padX,
      y,
      CONTENT_W - c.padX * 2,
      line('bandLabel'),
      [paragraph(block.label)],
      blockStyle('bandLabel')
    )
    y += line('bandLabel') + c.labelGap
  }
  d.b.text(
    slot(d, 'title'),
    MARGIN + c.padX,
    y,
    CONTENT_W - c.padX * 2,
    line('bandTitle'),
    [paragraph(block.title)],
    blockStyle('bandTitle')
  )
  if (block.lead)
    d.b.text(
      slot(d, 'lead'),
      MARGIN,
      d.y + L.band + c.leadGap,
      CONTENT_W,
      L.leadLines * line('lead'),
      [paragraph(block.lead)],
      blockStyle('lead')
    )
}

function drawStats(d: Draw, block: StatRowBlock) {
  const c = CONT.statRow
  const L = statLayout(block, d.extra)
  block.items.forEach((item, i) => {
    const x = MARGIN + i * (L.w + c.gap)
    const at = (name: string) => slot(d, `items.${i + 1}.${name}`)
    d.b.rect(role(d, `card${i + 1}`), x, d.y, L.w, L.h, { fill: tone('paper') })
    d.b.rect(role(d, `bar${i + 1}`), x, d.y, L.w, c.bar, { fill: tone('gold') })
    const top = d.y + c.bar + c.pad + d.extra / 2
    d.b.text(
      at('value'),
      x + c.pad,
      top,
      L.inner,
      line('statValue'),
      [paragraph(item.value, ...d.cites(item.chunks, true))],
      blockStyle('statValue', dark)
    )
    const labelY = top + line('statValue') + c.valueGap
    d.b.text(
      at('label'),
      x + c.pad,
      labelY,
      L.inner,
      L.labelLines * line('statLabel'),
      [paragraph(item.label)],
      blockStyle('statLabel')
    )
    const tag = TAG_LABEL[item.evidence] ?? String(item.evidence)
    const pill = Math.ceil(textWidth(tag, BLOCK_TYPE.tag)) + 16
    d.b.text(
      at('tag'),
      x + c.pad,
      labelY + L.labelLines * line('statLabel') + c.tagGap,
      Math.min(pill, L.inner),
      c.tagH,
      [paragraph(tag)],
      blockStyle('tag', {
        radius: pt(c.tagH / 2),
        border: { width: pt(0.75), color: BLACK, style: 'solid' },
        align: 'center',
        valign: 'middle',
      })
    )
  })
}

function drawColumns(d: Draw, block: TwoColumnBlock) {
  const c = CONT.twoColumn
  const L = columnsLayout(block, d.extra)
  block.columns.forEach((col, i) => {
    const x = MARGIN + i * (L.w + c.gap)
    d.b.rect(role(d, `rule${i + 1}`), x, d.y, L.w, c.rule, { fill: tone('navy') })
    const labelY = d.y + c.rule + c.ruleGap
    d.b.text(
      slot(d, `columns.${i + 1}.label`),
      x,
      labelY,
      L.w,
      line('label'),
      [paragraph(col.label)],
      blockStyle('label')
    )
    d.b.text(
      slot(d, `columns.${i + 1}.text`),
      x,
      labelY + line('label') + c.labelGap,
      L.w,
      L.lines * line('body'),
      [paragraph(col.text, ...d.cites(col.chunks))],
      blockStyle('body', dark)
    )
  })
}

function drawSteps(d: Draw, block: StepsBlock) {
  const c = CONT.steps
  const L = stepsLayout(block, d.extra)
  if (block.title) sectionTitle(d, d.y, block.title)
  let y = d.y + L.head
  block.items.forEach((item, i) => {
    const h = L.heights[i]
    if (i < block.items.length - 1)
      d.b.rect(
        role(d, `rail${i + 1}`),
        MARGIN + c.circle / 2 - 0.75,
        y + c.circle,
        1.5,
        h + L.gap - c.circle,
        { fill: tone('gold') }
      )
    d.b.text(
      slot(d, `items.${i + 1}.number`),
      MARGIN,
      y,
      c.circle,
      c.circle,
      [paragraph(String(i + 1))],
      blockStyle('step', {
        fill: tone('navy'),
        radius: pt(c.circle / 2),
        align: 'center',
        valign: 'middle',
      })
    )
    const x = MARGIN + c.rail
    d.b.text(
      slot(d, `items.${i + 1}.title`),
      x,
      y + 3,
      L.w,
      line('itemTitle'),
      [paragraph(item.title)],
      blockStyle('itemTitle')
    )
    d.b.text(
      slot(d, `items.${i + 1}.body`),
      x,
      y + 3 + line('itemTitle') + c.titleGap,
      L.w,
      Math.max(h - 3 - line('itemTitle') - c.titleGap, line('small')),
      [paragraph(item.body, ...d.cites(item.chunks))],
      blockStyle('small', dark)
    )
    y += h + L.gap
  })
}

function drawCards(d: Draw, block: CardsBlock) {
  const c = CONT.cards
  const L = cardsLayout(block, d.extra)
  if (block.title) sectionTitle(d, d.y, block.title)
  let y = d.y + L.head
  for (let r = 0; r < L.rows; r++) {
    block.items.slice(r * L.cols, r * L.cols + L.cols).forEach((item, k) => {
      const i = r * L.cols + k
      const x = MARGIN + k * (L.w + c.gap)
      const h = L.rowH[r]
      d.b.rect(role(d, `card${i + 1}`), x, y, L.w, h, { fill: tone('paper'), radius: pt(c.radius) })
      const top = y + c.pad + d.extra / L.rows / 2
      d.b.text(
        slot(d, `items.${i + 1}.title`),
        x + c.pad,
        top,
        L.inner,
        line('itemTitle'),
        [paragraph(item.title)],
        blockStyle('itemTitle')
      )
      d.b.text(
        slot(d, `items.${i + 1}.body`),
        x + c.pad,
        top + line('itemTitle') + c.titleGap,
        L.inner,
        Math.max(h - c.pad * 2 - line('itemTitle') - c.titleGap, line('small')),
        [paragraph(item.body, ...d.cites(item.chunks))],
        blockStyle('small', dark)
      )
    })
    y += L.rowH[r] + c.gap
  }
}

function drawCallout(d: Draw, block: CalloutBlock) {
  const c = CONT.callout
  const L = calloutLayout(block, d.extra)
  const navy = block.tone === 'navy'
  d.b.rect(role(d, 'box'), MARGIN, d.y, CONTENT_W, L.h, {
    fill: tone(navy ? 'navy' : 'gold'),
    radius: pt(c.radius),
  })
  let y = d.y + c.pad + d.extra / 2
  d.b.text(
    slot(d, 'label'),
    MARGIN + c.pad,
    y,
    L.w,
    line('bandLabel'),
    [paragraph(calloutLabel(block))],
    blockStyle('bandLabel', navy ? {} : { color: BLACK })
  )
  y += line('bandLabel') + c.labelGap
  const quoted =
    block.kind === 'quote' && !/^["“]/.test(block.text) ? `“${block.text}”` : block.text
  d.b.text(
    slot(d, 'text'),
    MARGIN + c.pad,
    y,
    L.w,
    L.lines * BLOCK_TYPE.quote.line,
    [paragraph(quoted, ...d.cites(block.chunks))],
    blockStyle(calloutRole(block), navy ? light : dark)
  )
  if (block.attribution)
    d.b.text(
      slot(d, 'attribution'),
      MARGIN + c.pad,
      y + L.lines * BLOCK_TYPE.quote.line + c.attrGap,
      L.w,
      line('attribution'),
      [paragraph(`— ${block.attribution}`)],
      blockStyle(navy ? 'attributionNavy' : 'attribution')
    )
}

function drawComparison(d: Draw, block: ComparisonBlock) {
  const c = CONT.comparison
  const L = comparisonLayout(block, d.extra)
  if (block.title) sectionTitle(d, d.y, block.title)
  const headY = d.y + L.head
  d.b.rect(role(d, 'head'), MARGIN, headY, CONTENT_W, c.headH, { fill: tone('paper') })
  let x = MARGIN
  block.columns.forEach((col, k) => {
    d.b.text(
      slot(d, `head.${k + 1}`),
      x + c.cellPad,
      headY + (c.headH - line('tableHead')) / 2,
      L.widths[k] - c.cellPad * 2,
      line('tableHead'),
      [paragraph(col)],
      blockStyle('tableHead')
    )
    x += L.widths[k]
  })
  let y = headY + c.headH
  block.rows.forEach((row, r) => {
    const h = L.rowH[r]
    let cx = MARGIN
    row.cells.forEach((cell, k) => {
      const last = r === block.rows.length - 1 && k === row.cells.length - 1
      d.b.text(
        slot(d, `rows.${r + 1}.cells.${k + 1}`),
        cx + c.cellPad,
        y + (h - L.rowLines[r] * line('tableCell')) / 2,
        L.widths[k] - c.cellPad * 2,
        L.rowLines[r] * line('tableCell'),
        [paragraph(cell, ...(last ? d.cites(block.chunks) : []))],
        blockStyle(k ? 'tableCell' : 'tableFirst', dark)
      )
      cx += L.widths[k]
    })
    d.b.hairline(role(d, `sep${r + 1}`), MARGIN, y + h - HAIRLINE, CONTENT_W)
    y += h
  })
}

function drawList(d: Draw, block: BulletListBlock) {
  const c = CONT.list
  const L = listLayout(block, d.extra)
  if (block.title) sectionTitle(d, d.y, block.title)
  let y = d.y + L.head
  block.items.forEach((item, i) => {
    const h = L.lines[i] * line('body')
    d.b.rect(
      role(d, `dot${i + 1}`),
      MARGIN,
      y + (line('body') - c.bullet) / 2,
      c.bullet,
      c.bullet,
      {
        fill: tone('gold'),
      }
    )
    d.b.text(
      slot(d, `items.${i + 1}`),
      MARGIN + c.indent,
      y,
      L.w,
      h,
      [paragraph(item, ...(i === block.items.length - 1 ? d.cites(block.chunks) : []))],
      blockStyle('body', dark)
    )
    y += h + L.gap
  })
}

function drawFigure(d: Draw, block: FigureBlock) {
  const c = CONT.figure
  const L = figureLayout(block, d.extra)
  const images = (d.ctx.images ?? []).slice(0, 2)
  const w = (CONTENT_W - c.gap * (images.length - 1)) / (images.length || 1)
  images.forEach((image, i) =>
    d.b.image(`blk${d.n}.image${i + 1}`, MARGIN + i * (w + c.gap), d.y, w, L.imageH, image)
  )
  d.b.text(
    slot(d, 'caption'),
    MARGIN,
    d.y + L.imageH + c.captionGap,
    CONTENT_W,
    L.captionLines * line('caption'),
    [paragraph(block.caption)],
    blockStyle('caption')
  )
}

function drawRoadmap(d: Draw, block: RoadmapBlock) {
  const c = CONT.roadmap
  const L = roadmapLayout(block, d.extra)
  d.b.rect(role(d, 'box'), MARGIN, d.y, CONTENT_W, L.h, {
    fill: 'white',
    radius: pt(c.radius),
    border: { width: pt(c.border), color: tone('muted'), style: 'dashed' },
  })
  d.b.text(
    slot(d, 'label'),
    MARGIN + c.padX,
    d.y + (L.h - line('label')) / 2,
    c.labelW,
    line('label'),
    [paragraph(block.label ?? 'Next steps')],
    blockStyle('label')
  )
  d.b.text(
    slot(d, 'text'),
    MARGIN + c.padX + c.labelW,
    d.y + (L.h - L.lines * line('small')) / 2,
    L.w,
    L.lines * line('small'),
    [paragraph(block.text)],
    blockStyle('small')
  )
}

function drawCta(d: Draw, block: CtaBlock) {
  const c = CONT.cta
  const L = ctaLayout(block, d.extra)
  d.b.rect(role(d, 'bar'), MARGIN, d.y, CONTENT_W, L.h, {
    fill: tone('navy'),
    radius: pt(c.radius),
  })
  d.b.text(
    slot(d, 'text'),
    MARGIN + c.padX,
    d.y + (L.h - line('ctaText')) / 2,
    L.textW,
    line('ctaText'),
    [paragraph(block.text)],
    blockStyle('ctaText')
  )
  d.b.text(
    slot(d, 'button'),
    MARGIN + CONTENT_W - c.padX - L.button,
    d.y + (L.h - c.buttonH) / 2,
    L.button,
    c.buttonH,
    [paragraph(block.button)],
    blockStyle('ctaButton', {
      fill: tone('gold'),
      radius: pt(c.buttonH / 2),
      align: 'center',
      valign: 'middle',
    })
  )
}

function drawAbstract(d: Draw, block: PlainAbstractBlock) {
  const c = CONT.twoColumn
  const L = abstractLayout(block, d.extra)
  d.b.rect(role(d, 'rule'), MARGIN, d.y, CONTENT_W, c.rule, { fill: tone('navy') })
  const labelY = d.y + c.rule + c.ruleGap
  d.b.text(
    slot(d, 'label'),
    MARGIN,
    labelY,
    CONTENT_W,
    line('label'),
    [paragraph(block.label ?? 'In plain language')],
    blockStyle('label')
  )
  d.b.text(
    slot(d, 'text'),
    MARGIN,
    labelY + line('label') + c.labelGap,
    CONTENT_W,
    L.lines * line('body'),
    [paragraph(block.text, ...d.cites(block.chunks))],
    blockStyle('body', dark)
  )
}

function drawMeta(d: Draw, block: ResearchMetaBlock) {
  const c = CONT.meta
  const L = metaLayout(block, d.extra)
  d.b.rect(role(d, 'box'), MARGIN, d.y, CONTENT_W, L.h, {
    fill: tone('paper'),
    radius: pt(c.radius),
  })
  let x = MARGIN + c.pad
  const top = d.y + c.pad + d.extra / 2
  L.fields.forEach((f, i) => {
    d.b.text(
      slot(d, `${f.key}.label`),
      x,
      top,
      f.w - 8,
      line('label'),
      [paragraph(f.label)],
      blockStyle('label')
    )
    d.b.text(
      slot(d, f.key),
      x,
      top + line('label') + c.labelGap,
      f.w - 8,
      L.lines * line('body'),
      [paragraph(String(f.value), ...(i === L.fields.length - 1 ? d.cites(block.chunks) : []))],
      blockStyle('body', dark)
    )
    x += f.w
  })
}

function tagPill(
  d: Draw,
  name: string,
  x: number,
  y: number,
  maxW: number,
  evidence: string,
  white: boolean,
  h: number
) {
  const tag = TAG_LABEL[evidence] ?? String(evidence)
  const roleName = white ? 'tagWhite' : 'tag'
  const pill = Math.ceil(textWidth(tag, BLOCK_TYPE[roleName])) + 16
  d.b.text(
    slot(d, name),
    x,
    y,
    Math.min(pill, maxW),
    h,
    [paragraph(tag)],
    blockStyle(roleName, {
      radius: pt(h / 2),
      border: { width: pt(0.75), color: white ? tone('white') : BLACK, style: 'solid' },
      align: 'center',
      valign: 'middle',
    })
  )
}

function drawKeyFigure(d: Draw, block: KeyFigureBlock) {
  const c = CONT.keyFigure
  const L = keyFigureLayout(block, d.extra)
  d.b.rect(role(d, 'box'), MARGIN, d.y, CONTENT_W, L.h, {
    fill: tone('navy'),
    radius: pt(c.radius),
  })
  const top = d.y + c.pad + d.extra / 2
  d.b.text(
    slot(d, 'value'),
    MARGIN + c.pad,
    top,
    L.valueW + 4,
    line('keyValue'),
    [paragraph(block.value, ...d.cites(block.chunks, true))],
    blockStyle('keyValue', light)
  )
  const x = MARGIN + c.pad + L.valueW + c.gap
  d.b.text(
    slot(d, 'label'),
    x,
    top,
    L.labelW,
    L.labelLines * line('keyLabel'),
    [paragraph(block.label)],
    blockStyle('keyLabel')
  )
  tagPill(
    d,
    'tag',
    x,
    top + L.labelLines * line('keyLabel') + c.tagGap,
    L.labelW,
    block.evidence,
    true,
    c.tagH
  )
}

function drawMetric(d: Draw, block: MetricVsBaselineBlock) {
  const c = CONT.metric
  const L = metricLayout(block, d.extra)
  d.b.rect(role(d, 'box'), MARGIN, d.y, CONTENT_W, L.h, {
    fill: tone('paper'),
    radius: pt(c.radius),
  })
  const top = d.y + c.pad + d.extra / 2
  d.b.text(
    slot(d, 'metric'),
    MARGIN + c.pad,
    top,
    CONTENT_W - c.pad * 2,
    line('label'),
    [paragraph(block.metric)],
    blockStyle('label')
  )
  const valueY = top + line('label') + c.gap
  const cols = [
    { name: 'value', text: block.value, caption: 'This work', cites: true },
    {
      name: 'baseline',
      text: block.baseline,
      caption: block.baselineLabel ?? 'Baseline',
      cites: false,
    },
  ]
  cols.forEach((col, i) => {
    const x = MARGIN + c.pad + i * L.half
    d.b.text(
      slot(d, col.name),
      x,
      valueY,
      L.half - 8,
      line('statValue'),
      [paragraph(col.text, ...(col.cites ? d.cites(block.chunks, true) : []))],
      blockStyle('statValue', dark)
    )
    d.b.text(
      slot(d, `${col.name}-caption`),
      x,
      valueY + line('statValue') + 2,
      L.half - 8,
      line('caption'),
      [paragraph(col.caption)],
      blockStyle('caption')
    )
  })
  tagPill(
    d,
    'tag',
    MARGIN + c.pad,
    valueY + line('statValue') + 2 + line('caption') + c.tagGap,
    L.half,
    block.evidence,
    false,
    c.tagH
  )
}

function drawNews(d: Draw, block: NewsSummaryBlock) {
  const c = CONT.news
  const L = newsLayout(block, d.extra)
  d.b.rect(role(d, 'bar'), MARGIN, d.y, c.bar, L.h, { fill: tone('gold') })
  let y = d.y
  if (block.date) {
    d.b.text(
      slot(d, 'date'),
      MARGIN + c.indent,
      y,
      L.w,
      line('label'),
      [paragraph(block.date)],
      blockStyle('label')
    )
    y += line('label') + c.labelGap
  }
  d.b.text(
    slot(d, 'text'),
    MARGIN + c.indent,
    y,
    L.w,
    L.lines * line('lead'),
    [paragraph(block.sentences.join(' '), ...d.cites(block.chunks))],
    blockStyle('lead', dark)
  )
}

function drawBlock(d: Draw, block: Block) {
  switch (block.type) {
    case 'sectionHeader':
      return drawHeader(d, block)
    case 'statRow':
      return drawStats(d, block)
    case 'twoColumn':
      return drawColumns(d, block)
    case 'steps':
    case 'howItWorks':
      return drawSteps(d, block)
    case 'cards':
    case 'audience':
    case 'features':
      return drawCards(d, block)
    case 'callout':
    case 'quote':
      return drawCallout(d, block)
    case 'comparison':
      return drawComparison(d, block)
    case 'bulletList':
    case 'whatThisEnables':
      return drawList(d, block)
    case 'figure':
      return drawFigure(d, block)
    case 'roadmap':
    case 'availability':
      return drawRoadmap(d, block)
    case 'cta':
      return drawCta(d, block)
    case 'plainAbstract':
      return drawAbstract(d, block)
    case 'researchMeta':
      return drawMeta(d, block)
    case 'keyFigure':
      return drawKeyFigure(d, block)
    case 'metricVsBaseline':
      return drawMetric(d, block)
    case 'newsSummary':
      return drawNews(d, block)
  }
}

/** The layout of a page's blocks with the pictures it has: what `composeContinuation` draws. */
export const layoutFor = (
  page: Pick<ContinuationPage, 'blocks'>,
  images: readonly PortfolioImage[] = []
): BlockLayout => layoutBlocks(page.blocks, images.length)

/**
 * The continuation page of an entry: header, the blocks stacked to the foot of the page, footer.
 * Blocks the page has no room for are dropped (lowest priority first) rather than overflowing.
 */
export function composeContinuation(
  page: ContinuationPage,
  ctx: SheetContext & { images?: PortfolioImage[]; sampleFigure?: boolean }
): Sheet {
  const b = new SheetBuilder(ctx.sheetId)
  const images = (ctx.sampleFigure ? [] : (ctx.images ?? []))
    .filter((i) => !i.generated)
    .slice(0, 2)
  header(b, two(ctx.index), page.category, page.title)
  const laid = layoutFor(page, images)
  laid.placed.forEach(({ block, y, extra }, i) =>
    drawBlock(
      {
        b,
        n: i + 1,
        y,
        extra,
        ctx: { ...ctx, images },
        cites: (chunks, firstOnly) => citations(chunks, ctx.sources, ctx.reps, firstOnly),
      },
      block
    )
  )
  footer(b, 'entry', ctx.footer, ctx.page, ctx.total, BLACK)
  return { id: ctx.sheetId, background: 'white', frames: b.frames }
}
