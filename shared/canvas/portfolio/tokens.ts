import type { CanvasColor, FrameStyle } from '../model.ts'

/**
 * The navy and gold portfolio template's design tokens, from
 * `docs/design/portfolio-template/tokens.json` (the design's source of truth; a unit test
 * compares every slot box here with that file). Lengths are in points, as the design states
 * them, and become the canvas unit (tenths of a millimetre) in `pt()`. Browser-safe.
 */

export const TEMPLATE_ID = 'portfolio'
/** Bumped when the layout changes, so a canvas pinned to an older one never changes under it. */
export const TEMPLATE_VERSION = 1

/** Tenths of a millimetre per point. */
export const PT = 254 / 72

/** A length in points as the canvas unit. */
export const pt = (points: number) => Math.round(points * PT)

/** A4 in points. */
export const PAGE = { w: 595.2756, h: 841.8898 } as const

/** Colours of the design. The first seven are the brand kit's palette (`shared/layout/brand.ts`). */
export const COLORS = {
  navy: '#14213d',
  gold: '#f2a900',
  goldDark: '#8a6a10',
  paper: '#f6f4ee',
  white: '#ffffff',
  /** All text of the continuation page, the pill number on navy apart. */
  black: '#000000',
  muted: '#6b7280',
  /** Soft text on navy. */
  light: '#c9d0e0',
  inkSecondary: '#3a4560',
  line: '#e3e0d6',
  green: '#1f7a5a',
  red: '#b23a3a',
  hexOuter: '#be890e',
  hexMiddle: '#81641e',
  hexInner: '#594b29',
  hexFill: '#c88f0b',
} as const

/** Brand-palette references for the colours the kit carries, so a brand update restyles them. */
export const BRAND: Record<string, CanvasColor> = {
  navy: 'primary',
  gold: 'accent',
  goldDark: 'accentText',
  paper: 'surface',
  white: 'white',
  muted: 'muted',
}

/** A colour as the style value: the brand reference when there is one, otherwise plain hex. */
export const tone = (name: keyof typeof COLORS): CanvasColor => BRAND[name] ?? COLORS[name]

/** Sentiment of a stat: navy for a neutral figure, red for a problem, green for a positive outcome. */
export type StatTone = 'neutral' | 'negative' | 'positive'
export const STAT_TONE_COLOR: Record<StatTone, keyof typeof COLORS> = {
  neutral: 'navy',
  negative: 'red',
  positive: 'green',
}

// ----------------------------------------------------------------------- type

export type TypeSpec = {
  /** Size and line height in points. */
  size: number
  line: number
  weight: 400 | 600 | 700
  /** Letter spacing in points. */
  tracking?: number
  color: keyof typeof COLORS
  display?: boolean
  caps?: boolean
}

/** Every text treatment of the design, by role (`type_scale` and the slot fonts of tokens.json). */
export const TYPE = {
  eyebrow: { size: 8.5, line: 12, weight: 600, tracking: 1.53, color: 'gold', caps: true },
  coverTitle: {
    size: 38,
    line: 39.4,
    weight: 700,
    tracking: -1.25,
    color: 'white',
    display: true,
  },
  coverSubtitle: { size: 13, line: 18.75, weight: 400, color: 'light' },
  metaLabel: { size: 7.5, line: 12, weight: 700, tracking: 1.05, color: 'goldDark', caps: true },
  metaValue: { size: 10, line: 13.5, weight: 600, color: 'navy' },
  metaSecondary: { size: 9, line: 13.5, weight: 400, color: 'inkSecondary' },
  tagNumber: { size: 7.5, line: 12, weight: 600, color: 'white' },
  tagLabel: { size: 7.5, line: 12, weight: 600, tracking: 1.05, color: 'gold', caps: true },
  heading: {
    size: 24,
    line: 29,
    weight: 700,
    tracking: -0.75,
    color: 'navy',
    display: true,
  },
  intro: { size: 11, line: 16.5, weight: 400, color: 'navy' },
  rowLabel: { size: 10.3, line: 13.2, weight: 700, color: 'navy' },
  rowBody: { size: 8.8, line: 13.2, weight: 600, color: 'green' },
  footer: { size: 7, line: 10, weight: 400, color: 'muted' },
  sourceNumber: { size: 7.5, line: 7.5, weight: 700, color: 'goldDark' },
  sourceName: { size: 10, line: 13.5, weight: 700, color: 'navy' },
  sourceLocator: { size: 7.5, line: 12, weight: 400, color: 'goldDark' },
  sourceNote: { size: 9, line: 13.5, weight: 400, color: 'inkSecondary' },
  evidenceTitle: { size: 13, line: 18.75, weight: 700, color: 'navy' },
  evidenceHead: { size: 7.5, line: 13.2, weight: 600, color: 'goldDark' },
  evidenceCell: { size: 8.8, line: 13.2, weight: 400, color: 'navy' },
  evidenceKind: { size: 8.8, line: 13.2, weight: 400, color: 'green' },
  noteTitle: { size: 9, line: 13.5, weight: 700, color: 'navy' },
  noteBody: { size: 9, line: 13.5, weight: 400, color: 'navy' },
} as const satisfies Record<string, TypeSpec>
export type TypeRole = keyof typeof TYPE

/** A role as a canvas frame style: exact size, line height and tracking. */
export function style(role: TypeRole, extra: FrameStyle = {}): FrameStyle {
  const t: TypeSpec = TYPE[role]
  return {
    size: t.size,
    lineHeight: Math.round((t.line / t.size) * 1000) / 10,
    weight: t.weight,
    family: t.display ? 'display' : 'brand',
    color: tone(t.color),
    ...(t.tracking ? { tracking: Math.round((t.tracking / t.size) * 1000) } : {}),
    ...(t.caps ? { caps: true } : {}),
    ...extra,
  }
}

// ------------------------------------------------------------------- geometry

export const MARGIN = 51
export const CONTENT_W = 493.5

export const COVER = {
  left: 56.67,
  navyHeight: 666,
  eyebrow: { y: 259.99, w: 330 },
  title: { y: 277.99, w: 349.99, lines: 3 },
  subtitle: { y: 415, w: 390, lines: 3 },
  rule: { x: 57, y: 488.25, w: 84.75, h: 3.75 },
  meta: { y: 738.2, w: 154.99, gap: 15.08, valueGap: 3 },
} as const

export const HEADER = {
  tag: { y: 57, w: 20.25, h: 13.5, gap: 8.14, radius: 3.5 },
  label: { y: 57.75 },
  title: { y: 75.49, w: CONTENT_W, h: 29 },
  rule: { y: 114, w: 79.5, h: 3 },
  intro: { y: 127.99, w: 430, lines: 4 },
} as const

/** The label an AI-generated picture carries on the page and in the image library. */
export const ILLUSTRATION_LABEL = 'AI-generated illustration'

export const ENTRY = {
  bodyTop: 207,
  figure: { x: MARGIN, y: 207, w: 221.25, h: 309.75, radius: 3.5, hairline: 0.75 },
  gap: 12,
  rowsX: 284.25,
  rowsW: 260.25,
  /** Space above the label of a row, and the label's line height. */
  rowPad: 6,
  maxRows: 8,
  minRows: 3,
  /** The last point a continuation row may reach: the footer is at FOOTER.y, with 24 pt above it. */
  bottom: 795,
  /** Most extra height one continuation row receives, so the rows reach `bottom` without gaps. */
  rowSpreadMax: 40,
} as const

/** Body lines of each row of an eight-row entry, and the heights the design gives those rows. */
export const ROW_LINES_8 = [2, 2, 3, 1, 2, 2, 1, 2] as const
export const ROW_HEIGHTS_8 = [52.5, 51.75, 66, 39, 52.5, 51.75, 39.75, 52.5] as const
/** Body lines of a row when the entry has fewer than eight rows: there is room for three. */
export const ROW_LINES_FEW = 3

export const FOOTER = { y: 819, h: 10, w: CONTENT_W }

export const SOURCES = {
  top: 207,
  rowPitch: 63.75,
  rowPad: 9,
  numberW: 24,
  textX: 81,
  textW: 463.5,
  perPage: 4,
  evidence: {
    gapAfterRefs: 31,
    titleToHead: 27.75,
    head: { h: 25.57, padTop: 6 },
    row: { h: 31.95, padTop: 9 },
    cols: [
      { x: 51, w: 181.93 },
      { x: 232.93, w: 151.02 },
      { x: 383.95, w: 160.55 },
    ],
    cellPadRight: 9,
    maxRows: 3,
  },
  callout: { gapAfterTable: 17.84, pad: 12, edge: 3, titleGap: 3 },
} as const

/** Mid-grey hairline of rows and tables. */
export const HAIRLINE = 0.75

// ------------------------------------------------------------------------ rows

/** Line budget of each of `count` rows. */
export function rowLines(count: number): number[] {
  return count === ENTRY.maxRows
    ? [...ROW_LINES_8]
    : Array.from({ length: count }, () => ROW_LINES_FEW)
}

/** Height of a row with a line budget: the design's own heights for eight rows. */
export function rowHeights(count: number): number[] {
  if (count === ENTRY.maxRows) return [...ROW_HEIGHTS_8]
  return rowLines(count).map((lines) => Math.round((26.4 + 13.2 * lines) * 4) / 4)
}

/** Figure cells (points, inside the figure frame) for one to four pictures. */
export function figureCells(count: number): { x: number; y: number; w: number; h: number }[] {
  const { w, h } = ENTRY.figure
  const pad = 3
  const gapX = 5
  const gapY = 3
  const half = (w - pad * 2 - gapX) / 2
  const cell = (x: number, y: number, cw: number, ch: number) => ({ x, y, w: cw, h: ch })
  const rowH = (h - pad * 2 - gapY) / 2
  switch (Math.min(Math.max(count, 1), 4)) {
    case 1:
      return [cell(pad, pad, w - pad * 2, h - pad * 2)]
    case 2:
      return [cell(pad, pad, w - pad * 2, rowH), cell(pad, pad + rowH + gapY, w - pad * 2, rowH)]
    case 3:
      return [
        cell(pad, pad, w - pad * 2, rowH),
        cell(pad, pad + rowH + gapY, half, rowH),
        cell(pad + half + gapX, pad + rowH + gapY, half, rowH),
      ]
    default:
      return [
        cell(pad, pad, half, rowH),
        cell(pad + half + gapX, pad, half, rowH),
        cell(pad, pad + rowH + gapY, half, rowH),
        cell(pad + half + gapX, pad + rowH + gapY, half, rowH),
      ]
  }
}

// -------------------------------------------------------------------- hexagons

/** The cover's nested hexagons, exactly the design's SVG (viewBox is the A4 page in points). */
export const HEXAGONS = {
  viewBox: `0 0 ${PAGE.w.toFixed(3)} ${PAGE.h.toFixed(4)}`,
  strokeWidth: 1.6866,
  paths: [
    {
      color: COLORS.hexOuter,
      d: 'M467.443 -36.561 633.694 59.816 633.694 252.571 467.443 348.948 301.192 252.571 301.192 59.816Z',
    },
    {
      color: COLORS.hexMiddle,
      d: 'M467.443 11.627 592.734 83.910 592.734 228.476 467.443 300.759 342.153 228.476 342.153 83.910Z',
    },
    {
      color: COLORS.hexInner,
      d: 'M467.443 59.816 550.569 108.005 550.569 204.382 467.443 252.571 384.318 204.382 384.318 108.005Z',
    },
  ],
  fill: {
    color: COLORS.hexFill,
    d: 'M467.443 108.005 509.608 132.099 509.608 180.288 467.443 204.382 425.278 180.288 425.278 132.099Z',
  },
} as const

/** The hexagons as inline SVG, for the editor and the export. No script, no external reference. */
export function hexagonsSvg() {
  const stroke = HEXAGONS.paths.map((p) => `<path stroke="${p.color}" d="${p.d}"/>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${HEXAGONS.viewBox}" aria-hidden="true"><g fill="none" stroke-width="${HEXAGONS.strokeWidth}">${stroke}</g><path fill="${HEXAGONS.fill.color}" d="${HEXAGONS.fill.d}"/></svg>`
}

// ------------------------------------------------------------------- evidence

/** The reading note under the evidence table, when the writer gave none. */
export const DEFAULT_NOTE = {
  title: 'Reading the evidence',
  body: 'Superscript numbers in the entry match the documents listed above. Locators give the pages and chunks each statement rests on. Anything marked as an objective or estimate is not a measured result.',
} as const

// ------------------------------------------------------------ sample thumbnails

/**
 * The design's sample figure: four project-document thumbnails drawn in SVG, in the
 * figure frame's own 221.25 x 309.75 pt box. Only the template's sample uses it; a generated
 * entry shows the document's real pictures.
 */
export function thumbnailsSvg() {
  const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '') =>
    `<rect x="${+x.toFixed(2)}" y="${+y.toFixed(2)}" width="${w}" height="${h}" fill="${fill}"${extra}/>`
  const widths = [86, 82, 78, 74, 70]
  const lines = (x: number, y: number, count: number) =>
    Array.from({ length: count }, (_, i) => {
      const heading = i % 7 === 0
      return rect(
        x,
        y + i * 4.8,
        widths[i % 5],
        heading ? 1.8 : 1,
        COLORS.inkSecondary,
        ` opacity="${heading ? 0.8 : 0.4}"`
      )
    }).join('')
  const doc = (x: number, y: number, chart: boolean) => {
    const page = `<rect x="${x}" y="${y}" width="105" height="150" fill="${COLORS.white}" stroke="${COLORS.line}" stroke-width=".5"/>`
    const gold = rect(x + 9, y + 12, 86, 1, COLORS.gold)
    const bars =
      rect(x + 9, y + 18, 78, 2.3, COLORS.navy) + rect(x + 9, y + 23, 62, 2.3, COLORS.navy)
    if (!chart) return page + gold + bars + lines(x + 9, y + 35, 20)
    const plot =
      rect(x + 12, y + 26, 78, 42, COLORS.paper, ' rx="2"') +
      [
        [22, 48, 14],
        [37, 39, 23],
        [52, 44, 18],
        [67, 30, 32],
      ]
        .map(([bx, by, bh]) => rect(x + bx, y + by, 8, bh, COLORS.gold))
        .join('')
    return page + gold + plot + bars + lines(x + 9, y + 82, 13)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 221.25 309.75" role="img" aria-label="Four sample project document thumbnails">${doc(3, 3, false)}${doc(113, 3, false)}${doc(3, 156, true)}${doc(113, 156, false)}</svg>`
}

/** Millimetres per point, for sizing figure cells against picture pixels. */
export const ENTRY_FIGURE = { mmPerPt: 25.4 / 72 } as const

// ------------------------------------------------------------------- brief page

/**
 * The brief page (design id `brief`, the 6/11 mockup): navy hero, gold stat band, two columns,
 * step flow, capability cards, roadmap strip, CTA bar and footnotes. Points; bands stack from the
 * top with these gaps and a dropped band closes up.
 */
/**
 * The gaps above each band are the natural ones: with every slot at its maximum the stack ends at
 * `limit`, so a full brief needs no spreading and a thinner one gets the leftover as extra gap.
 */
export const BRIEF = {
  hero: {
    height: 220,
    bottomPad: 18,
    eyebrowY: 50,
    headlineY: 66,
    headlineLines: 2,
    gap: 10,
    cardY: 58,
  },
  subhead: { lines: 3, wWithCard: 296, gap: 14 },
  card: { w: 190, h: 142, radius: 6, pad: 8, labelStrip: 12 },
  band: {
    height: 120,
    padTop: 22,
    valueGap: 3,
    labelLines: 2,
    gap: 20,
    pill: { h: 15, pad: 8, gap: 6 },
  },
  cols: { gap: 28, labelGap: 5, bodyLines: 5, gapAbove: 30 },
  steps: { gapAbove: 30, rule: 2, ruleGap: 9, gap: 18, titleLines: 1, bodyLines: 3 },
  caps: { gapAbove: 26, gap: 12, pad: 9, radius: 5, titleGap: 3, bodyLines: 3 },
  roadmap: { gapAbove: 22, h: 24, radius: 5, padX: 10, labelW: 56, border: 0.75 },
  cta: {
    gapAbove: 22,
    h: 36,
    radius: 5,
    padX: 14,
    buttonH: 20,
    buttonPadX: 12,
    buttonMaxW: 168,
    gap: 12,
  },
  foot: { ruleY: 770, textY: 776, lines: 2 },
  /** The last y the stack may reach before the footnote rule; beyond it bands are dropped. */
  limit: 762,
} as const

/** The picture area inside the brief's hero card, in points (a generated picture also gives up the label strip). */
export const HERO_FRAME_PT = {
  w: BRIEF.card.w - BRIEF.card.pad * 2,
  h: BRIEF.card.h - BRIEF.card.pad * 2,
  labelStrip: BRIEF.card.labelStrip,
} as const

/** Text roles of the brief page. Kept beside the geometry so the shared TYPE table stays as is. */
export const BRIEF_TYPE = {
  headline: { size: 24, line: 26.5, weight: 700, tracking: -0.7, color: 'white', display: true },
  subhead: { size: 10, line: 15, weight: 400, color: 'light' },
  value: { size: 28, line: 32, weight: 700, tracking: -0.7, color: 'navy', display: true },
  label: { size: 9.5, line: 13, weight: 600, color: 'navy' },
  tag: { size: 6.8, line: 10, weight: 700, tracking: 0.75, color: 'navy', caps: true },
  section: { size: 8, line: 12, weight: 700, tracking: 1.15, color: 'goldDark', caps: true },
  body: { size: 9.2, line: 13.2, weight: 400, color: 'navy' },
  stepNumber: { size: 15, line: 18, weight: 700, color: 'gold', display: true },
  stepTitle: { size: 10, line: 14, weight: 700, color: 'navy' },
  small: { size: 8.3, line: 11.6, weight: 400, color: 'inkSecondary' },
  cardTitle: { size: 9.5, line: 13, weight: 700, color: 'navy' },
  keyValue: { size: 30, line: 34, weight: 700, tracking: -0.8, color: 'white', display: true },
  keyLabel: { size: 11, line: 15, weight: 600, color: 'white' },
  tagWhite: { size: 6.8, line: 10, weight: 700, tracking: 0.75, color: 'white', caps: true },
  ctaText: { size: 11, line: 15, weight: 700, color: 'white' },
  ctaButton: { size: 8.8, line: 12, weight: 700, color: 'navy' },
  footnote: { size: 7, line: 10, weight: 400, color: 'muted' },
} as const satisfies Record<string, TypeSpec>
export type BriefRole = keyof typeof BRIEF_TYPE

/** A brief role as a canvas frame style, the way `style` does it for the shared roles. */
export function briefStyle(role: BriefRole, extra: FrameStyle = {}): FrameStyle {
  const t: TypeSpec = BRIEF_TYPE[role]
  return {
    size: t.size,
    lineHeight: Math.round((t.line / t.size) * 1000) / 10,
    weight: t.weight,
    family: t.display ? 'display' : 'brand',
    color: tone(t.color),
    ...(t.tracking ? { tracking: Math.round((t.tracking / t.size) * 1000) } : {}),
    ...(t.caps ? { caps: true } : {}),
    ...extra,
  }
}

// --------------------------------------------------------------- continuation blocks

/**
 * The continuation page's block system (design id `entry`): a compact header, then an ordered list
 * of typed blocks chosen by the writer from a fixed library. Points. Body text is black; headings and
 * figures are navy; text on a navy fill is white. Blocks stack from `top`; leftover space goes into the gaps (capped) and then
 * into each block's own padding, so the stack ends at `bottom`.
 */
export const CONT = {
  /** Top of the blocks under a one-line title with no lead; `pageTop` adds a second title line and the lead. */
  top: 141,
  /** The last point the stack may reach: the footer is at FOOTER.y, with 24 pt above it. */
  bottom: 795,
  gap: 16,
  /** Most extra points one gap between blocks receives from leftover space. */
  gapCap: 18,
  /** Blocks a kept page has at least, of at least `minTypes` kinds. */
  minBlocks: 4,
  minTypes: 3,
  maxBlocks: 9,
  /** A kept page fills at least this share of the space between `top` and `bottom`. */
  fillTarget: 0.9,
  statRow: { gap: 14, rowGap: 14, rule: 1.5, padTop: 7, labelLines: 3, valueGap: 2, perRow: 4 },
  twoColumn: { gap: 24, rule: 2, ruleGap: 7, labelGap: 5, bodyLines: 7 },
  steps: { numberW: 28, titleW: 168, padY: 8, bodyLines: 3, titleLines: 2 },
  cards: { gap: 12, pad: 9, radius: 5, titleGap: 3, bodyLines: 5 },
  callout: { padX: 16, padY: 14, bar: 3, radius: 3, labelGap: 6, textLines: 5, attrGap: 6 },
  comparison: { headH: 22, rowPad: 7, cellPad: 6, cellLines: 3, firstCol: [0.4, 0.28] as const },
  list: { bullet: 4, indent: 14, gap: 5, itemLines: 2 },
  figure: { h: 150, gap: 12, captionGap: 5, captionLines: 2 },
  roadmap: { padX: 10, padY: 8, radius: 5, labelW: 70, lines: 2, border: 0.75 },
  cta: { h: 36, radius: 5, padX: 14, buttonH: 20, buttonPadX: 12, buttonMaxW: 168, gap: 12 },
  abstract: { lines: 6 },
  meta: { pad: 10, radius: 5, labelGap: 3, lines: 2 },
  keyFigure: { pad: 16, bar: 3, radius: 3, gap: 18, labelLines: 3, tagGap: 8, tagH: 15 },
  metric: { pad: 14, radius: 6, gap: 6, tagGap: 7, tagH: 15 },
  news: { bar: 3, indent: 12, lines: 5, labelGap: 5 },
  /** A section heading: plain bold text, an optional small eyebrow above and a lead below. */
  header: { labelGap: 2, leadGap: 4, leadLines: 2 },
} as const

/**
 * The continuation page's own header: number chip and eyebrow, a headline of up to two lines, the
 * gold rule and an optional lead paragraph. The blocks start under it (`pageTop`).
 */
export const PAGE_HEAD = {
  title: { y: 76, line: 30, maxLines: 2 },
  ruleGap: 10,
  rule: { w: 79.5, h: 3 },
  leadGap: 14,
  leadLines: 4,
  /** Space between the header and the first block. */
  after: 22,
} as const

/** Text roles of the continuation blocks. Colours are black, or white for text on navy. */
export const BLOCK_TYPE = {
  pageTitle: { size: 26, line: 30, weight: 700, tracking: -0.8, color: 'navy', display: true },
  heading: { size: 13.5, line: 18, weight: 700, tracking: -0.2, color: 'navy', display: true },
  eyebrow: { size: 7.5, line: 11, weight: 700, tracking: 1.1, color: 'goldDark', caps: true },
  pageLead: { size: 11, line: 16.5, weight: 400, color: 'black' },
  lead: { size: 9.5, line: 14, weight: 400, color: 'black' },
  label: { size: 8, line: 12, weight: 700, tracking: 1.15, color: 'navy', caps: true },
  statValue: { size: 22, line: 26, weight: 700, tracking: -0.5, color: 'navy', display: true },
  statLabel: { size: 8.3, line: 11.5, weight: 400, color: 'muted' },
  tag: { size: 6.8, line: 10, weight: 700, tracking: 0.75, color: 'black', caps: true },
  body: { size: 9.2, line: 13.2, weight: 400, color: 'black' },
  itemTitle: { size: 9.5, line: 13.5, weight: 700, color: 'navy' },
  small: { size: 8.6, line: 12, weight: 400, color: 'black' },
  stepNumber: { size: 9, line: 13.5, weight: 700, color: 'navy' },
  calloutLabel: { size: 7.5, line: 11, weight: 700, tracking: 1.3, color: 'navy', caps: true },
  calloutText: { size: 10, line: 15, weight: 400, color: 'black' },
  quote: { size: 11, line: 16.5, weight: 600, color: 'black' },
  attribution: { size: 8.3, line: 12, weight: 600, color: 'black' },
  tableHead: { size: 7.5, line: 11, weight: 700, tracking: 0.9, color: 'navy', caps: true },
  tableCell: { size: 8.8, line: 12.5, weight: 400, color: 'black' },
  tableFirst: { size: 8.8, line: 12.5, weight: 700, color: 'navy' },
  caption: { size: 8.3, line: 11.6, weight: 400, color: 'black' },
  keyValue: { size: 30, line: 34, weight: 700, tracking: -0.8, color: 'navy', display: true },
  keyLabel: { size: 10, line: 15, weight: 600, color: 'black' },
  tagWhite: { size: 6.8, line: 10, weight: 700, tracking: 0.75, color: 'white', caps: true },
  ctaText: { size: 11, line: 15, weight: 700, color: 'white' },
  ctaButton: { size: 8.8, line: 12, weight: 700, color: 'black' },
} as const satisfies Record<string, TypeSpec>
export type BlockRole = keyof typeof BLOCK_TYPE

/** A block role as a canvas frame style. */
export function blockStyle(role: BlockRole, extra: FrameStyle = {}): FrameStyle {
  const t: TypeSpec = BLOCK_TYPE[role]
  return {
    size: t.size,
    lineHeight: Math.round((t.line / t.size) * 1000) / 10,
    weight: t.weight,
    family: t.display ? 'display' : 'brand',
    color: tone(t.color),
    ...(t.tracking ? { tracking: Math.round((t.tracking / t.size) * 1000) } : {}),
    ...(t.caps ? { caps: true } : {}),
    ...extra,
  }
}

// -------------------------------------------------------------------- APPENDIX

/**
 * The sources appendix header: badge "S", eyebrow, heading, gold rule and one lead line. These
 * are the values the removed v1 detail page gave it, kept so the appendix looks the same.
 */
export const APPENDIX_TYPE = {
  badge: { size: 9, line: 12, weight: 700, tracking: 0.5, color: 'white' },
  eyebrow: { size: 9, line: 12, weight: 700, tracking: 1.8, color: 'gold', caps: true },
  heading: { size: 26, line: 31, weight: 700, tracking: -0.8, color: 'navy', display: true },
  lead: { size: 12, line: 18, weight: 400, color: 'inkSecondary' },
} as const satisfies Record<string, TypeSpec>
export type AppendixTypeRole = keyof typeof APPENDIX_TYPE

/** An appendix header role as a canvas frame style. */
export function appendixStyle(role: AppendixTypeRole, extra: FrameStyle = {}): FrameStyle {
  const t: TypeSpec = APPENDIX_TYPE[role]
  return {
    size: t.size,
    lineHeight: Math.round((t.line / t.size) * 1000) / 10,
    weight: t.weight,
    family: 'display' in t && t.display ? 'display' : 'brand',
    color: tone(t.color),
    ...('tracking' in t && t.tracking
      ? { tracking: Math.round((t.tracking / t.size) * 1000) }
      : {}),
    ...('caps' in t && t.caps ? { caps: true } : {}),
    ...extra,
  }
}

export const APPENDIX = {
  top: 57,
  badge: { w: 24, h: 17, radius: 4, gap: 9 },
  heading: { y: 84 },
  rule: { gap: 8, w: 110, h: 4 },
  lead: { gap: 17, w: 370 },
  /** Space above the first group, under the lead. */
  blockGap: 24,
} as const
