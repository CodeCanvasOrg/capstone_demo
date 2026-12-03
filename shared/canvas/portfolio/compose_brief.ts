import type { CanvasColor, FrameStyle, Sheet } from '../model.ts'
import type { SlotBudget } from '../copy_rules.ts'
import type { BriefPage, BudgetIssue } from './content.ts'
import { charsPerLine, lineCount, textWidth, trimToLines } from './measure.ts'
import {
  SheetBuilder,
  box,
  cite,
  footer,
  paragraph,
  two,
  type Node,
  type PortfolioImage,
  type Representatives,
  type SourceInfo,
} from './compose.ts'
import {
  BRIEF,
  BRIEF_TYPE,
  CONTENT_W,
  ILLUSTRATION_LABEL,
  MARGIN,
  PAGE,
  briefStyle,
  pt,
  style,
  tone,
  type BriefRole,
} from './tokens.ts'

/**
 * The brief page (design id `brief`): the one-page case study, the 6/11 mockup. A navy hero, a gold
 * stat band, challenge and solution, the step flow, capability cards, a roadmap strip, a CTA bar and
 * the footnotes. Bands stack from the top; a band with nothing to say is dropped and the rest move
 * up. The page is always one sheet: when the stack would reach the footnotes, the roadmap goes first,
 * then the capability cards, then the step bodies.
 */

export type BriefInput = {
  page: BriefPage
  images?: PortfolioImage[]
  /** Draws the design's sample thumbnails in the figure frame: for the template's own sample only. */
  sampleFigure?: boolean
}

/** What every composed sheet is given: its id and place in the document, the sources and the footer. */
export type SheetContext = {
  sheetId: string
  index: number
  sources: ReadonlyMap<string, SourceInfo>
  reps: Representatives
  footer: string
  page: number
  total: number
}

// ------------------------------------------------------------------ geometry

const line = (role: BriefRole) => BRIEF_TYPE[role].line
const lines = (role: BriefRole, n: number) => n * line(role)
const count = (text: string, width: number, role: BriefRole) =>
  lineCount(text, width, BRIEF_TYPE[role])

const evenColumns = (n: number, gap: number) => (CONTENT_W - gap * Math.max(n - 1, 0)) / (n || 1)
const resultW = (n: number) => evenColumns(n, BRIEF.band.gap)
const stepW = (n: number) => evenColumns(n, BRIEF.steps.gap)
const capW = (n: number) => evenColumns(n, BRIEF.caps.gap)
const colW = () => evenColumns(2, BRIEF.cols.gap)
const subheadW = (hasImage: boolean) => (hasImage ? BRIEF.subhead.wWithCard : CONTENT_W)
/** With a picture the hero is two columns: the headline shares the left column with the subhead. */
const headlineW = (hasImage: boolean) => (hasImage ? BRIEF.subhead.wWithCard : CONTENT_W)
const roadmapW = () => CONTENT_W - BRIEF.roadmap.padX * 2 - BRIEF.roadmap.labelW
const buttonW = (button: string) =>
  Math.min(
    BRIEF.cta.buttonMaxW,
    Math.ceil(textWidth(button, BRIEF_TYPE.ctaButton)) + BRIEF.cta.buttonPadX * 2
  )
const ctaTextW = (button: string) =>
  CONTENT_W - BRIEF.cta.padX * 2 - BRIEF.cta.gap - buttonW(button)

const TAG_LABEL: Record<string, string> = {
  measured: 'Measured',
  estimated: 'Estimated',
  client_reported: 'Client-reported',
  design_target: 'Design target',
}

/** Room for the superscripts at the end of a text, in the budget: one character per cited document. */
const marks = (chunks: readonly string[]) => '00'.repeat(Math.min(new Set(chunks).size, 2))

/** A result value prints one superscript only (its first document), so it reserves one character. */
const valueMarks = (chunks: readonly string[]) => (chunks.length ? '0' : '')

/** One citation node per source document, in order of first mention. */
function citations(
  chunks: readonly string[],
  sources: ReadonlyMap<string, SourceInfo>,
  reps: Representatives,
  firstOnly = false
): Node[] {
  const docs: string[] = []
  for (const id of chunks) {
    const info = sources.get(id)
    if (info && !docs.includes(info.fileName)) docs.push(info.fileName)
  }
  return docs.slice(0, firstOnly ? 1 : undefined).map((doc) => {
    const rep = reps.get(doc) ?? chunks.find((id) => sources.get(id)?.fileName === doc)!
    return cite(rep)
  })
}

const sup = (color: CanvasColor): FrameStyle => ({ citeColor: color, citeSize: 7 })

// ------------------------------------------------------------------- compose

type Drops = { roadmap: boolean; capabilities: boolean; stepBodies: boolean }

/**
 * Extra vertical room handed out after the natural layout, in points: more gap above each band below
 * the stat band, then more padding inside the cards and between a step number and its title, and
 * then (capped, see HERO_CAP) more navy under the hero. All zero is the natural layout.
 */
type Spread = {
  gap: number
  cardPad: number
  stepGap: number
  bandPad: number
  heroPad: number
}
const NATURAL: Spread = { gap: 0, cardPad: 0, stepGap: 0, bandPad: 0, heroPad: 0 }

/** The most extra gap, in points, any one gap between bands receives from leftover space. */
export const BRIEF_GAP_CAP = 18
/** The most extra padding, in points, a card side or the step number gap receives. */
const PAD_CAP = 8
/** The most extra height the gold stat band receives, split above and below its content. */
const BAND_CAP = 24
/** The most extra height the navy hero receives; any rest goes back to the gaps. */
export const HERO_CAP = 36

function draw(entry: BriefInput, ctx: SheetContext, drop: Drops, sp: Spread = NATURAL) {
  let gaps = 0
  let colsTop = 0
  const b = new SheetBuilder(ctx.sheetId)
  const { page } = entry
  const image = (entry.images ?? [])[0]
  const hasFigure = !!image || !!entry.sampleFigure
  const cites = (chunks: readonly string[], firstOnly = false) =>
    citations(chunks, ctx.sources, ctx.reps, firstOnly)

  // ---- hero
  // Very thin content: the hero grows and its content sits in the middle of the extra navy.
  const oy = sp.heroPad / 2
  const headW = headlineW(hasFigure)
  const headLines = Math.min(
    Math.max(count(page.headline, headW, 'headline'), 1),
    BRIEF.hero.headlineLines
  )
  const headBottom = BRIEF.hero.headlineY + oy + lines('headline', headLines)
  const subW = subheadW(hasFigure)
  const subLines = Math.min(Math.max(count(page.subhead, subW, 'subhead'), 1), BRIEF.subhead.lines)
  const subY = headBottom + BRIEF.hero.gap
  const subBottom = subY + lines('subhead', subLines)
  const heroH = hasFigure
    ? Math.max(BRIEF.hero.cardY + oy + BRIEF.card.h, subBottom) + BRIEF.hero.bottomPad + oy
    : subBottom + BRIEF.hero.bottomPad + oy
  b.rect('hero', 0, 0, PAGE.w, heroH, { fill: tone('navy') })
  b.text(
    'brief.eyebrow',
    MARGIN,
    BRIEF.hero.eyebrowY + oy,
    headW,
    12,
    [paragraph(`Case study · ${page.category}`)],
    style('eyebrow')
  )
  b.text(
    'brief.headline',
    MARGIN,
    BRIEF.hero.headlineY + oy,
    headW,
    lines('headline', headLines),
    [paragraph(page.headline)],
    briefStyle('headline')
  )
  b.text(
    'brief.subhead',
    MARGIN,
    subY,
    subW,
    lines('subhead', subLines),
    [paragraph(page.subhead)],
    briefStyle('subhead')
  )
  if (hasFigure) {
    const c = BRIEF.card
    const x = MARGIN + CONTENT_W - c.w
    const y = BRIEF.hero.cardY + oy
    b.rect('brief.figure', x, y, c.w, c.h, { fill: 'white', radius: pt(c.radius) })
    const generated = !!image?.generated && !entry.sampleFigure
    const foot = generated ? c.labelStrip : 0
    const inner = { x: x + c.pad, y: y + c.pad, w: c.w - c.pad * 2, h: c.h - c.pad * 2 - foot }
    if (entry.sampleFigure)
      b.art('thumbnails', 'thumbnails', box(inner.x, inner.y, inner.w, inner.h))
    else if (image) {
      b.image('brief.figure-1', inner.x, inner.y, inner.w, inner.h, image)
      // The picture sits on the white card: no frame line of its own.
      b.frames.at(-1)!.style = { fill: 'white' }
    }
    if (generated)
      b.text(
        'brief.figure-label',
        x + c.pad,
        y + c.h - c.pad - foot + (foot - line('footnote')) / 2 + 2,
        c.w - c.pad * 2,
        line('footnote'),
        [paragraph(ILLUSTRATION_LABEL)],
        style('footer', { align: 'right' })
      )
  }
  let y = heroH

  // ---- stat band
  const results = page.results.slice(0, 3)
  const tagMarks = resultMarks(page)
  if (results.length) {
    const band = BRIEF.band
    b.rect('brief.band', 0, y, PAGE.w, band.height + sp.bandPad, { fill: tone('gold') })
    const w = resultW(results.length)
    results.forEach((r, i) => {
      const x = MARGIN + i * (w + band.gap)
      const slot = `brief.results.${i + 1}`
      const valueY = y + band.padTop + sp.bandPad / 2
      b.text(
        `${slot}.value`,
        x,
        valueY,
        w,
        line('value'),
        [paragraph(r.value, ...cites(r.chunks, true))],
        briefStyle('value', sup(tone('navy')))
      )
      const labelY = valueY + line('value') + band.valueGap
      b.text(
        `${slot}.label`,
        x,
        labelY,
        w,
        lines('label', band.labelLines),
        [paragraph(r.label)],
        briefStyle('label')
      )
      const tag = (TAG_LABEL[r.evidence] ?? String(r.evidence)) + (tagMarks.get(i) ?? '')
      const pillW = Math.ceil(textWidth(tag, BRIEF_TYPE.tag)) + band.pill.pad * 2
      b.text(
        `${slot}.tag`,
        x,
        labelY + lines('label', band.labelLines) + band.pill.gap,
        Math.min(pillW, w),
        band.pill.h,
        [paragraph(tag)],
        briefStyle('tag', {
          radius: pt(band.pill.h / 2),
          border: { width: pt(0.75), color: tone('navy'), style: 'solid' },
          align: 'center',
          valign: 'middle',
        })
      )
    })
    y += band.height + sp.bandPad
  }

  // ---- challenge and solution
  gaps++
  y += BRIEF.cols.gapAbove + sp.gap
  colsTop = y
  const cw = colW()
  const bodyLines = Math.max(
    1,
    Math.min(
      BRIEF.cols.bodyLines,
      Math.max(count(page.challenge.text, cw, 'body'), count(page.solution.text, cw, 'body'))
    )
  )
  const columns = [
    ['challenge', 'The challenge', page.challenge],
    ['solution', 'The solution', page.solution],
  ] as const
  columns.forEach(([slot, label, part], i) => {
    const x = MARGIN + i * (cw + BRIEF.cols.gap)
    b.text(
      `brief.${slot}-label`,
      x,
      y,
      cw,
      line('section'),
      [paragraph(label)],
      briefStyle('section')
    )
    b.text(
      `brief.${slot}`,
      x,
      y + line('section') + BRIEF.cols.labelGap,
      cw,
      lines('body', bodyLines),
      [paragraph(part.text, ...cites(part.chunks))],
      briefStyle('body', sup(tone('goldDark')))
    )
  })
  y += line('section') + BRIEF.cols.labelGap + lines('body', bodyLines)

  // ---- steps
  const steps = page.steps.slice(0, 4)
  if (steps.length) {
    const s = BRIEF.steps
    gaps++
    y += s.gapAbove + sp.gap
    b.rect('brief.steps-rule', MARGIN, y, CONTENT_W, s.rule, { fill: tone('navy') })
    const w = stepW(steps.length)
    const stepLines = Math.max(
      1,
      ...steps.map((st) => Math.min(count(st.body, w, 'small'), s.bodyLines))
    )
    const top = y + s.rule + s.ruleGap
    const titleY = top + line('stepNumber') + sp.stepGap
    steps.forEach((st, i) => {
      const x = MARGIN + i * (w + s.gap)
      const slot = `brief.steps.${i + 1}`
      b.text(
        `${slot}.number`,
        x,
        top,
        w,
        line('stepNumber'),
        [paragraph(two(i + 1))],
        briefStyle('stepNumber')
      )
      b.text(
        `${slot}.title`,
        x,
        titleY,
        w,
        line('stepTitle'),
        [paragraph(st.title)],
        briefStyle('stepTitle')
      )
      if (!drop.stepBodies)
        b.text(
          `${slot}.body`,
          x,
          titleY + line('stepTitle') + 3,
          w,
          lines('small', stepLines),
          [paragraph(st.body, ...cites(st.chunks))],
          briefStyle('small', sup(tone('goldDark')))
        )
    })
    y = titleY + line('stepTitle') + (drop.stepBodies ? 0 : 3 + lines('small', stepLines))
  }

  // ---- capability cards
  const caps = drop.capabilities ? [] : page.capabilities.slice(0, 3)
  if (caps.length) {
    const c = BRIEF.caps
    gaps++
    y += c.gapAbove + sp.gap
    const w = capW(caps.length)
    const inner = w - c.pad * 2
    const capLines = Math.max(
      1,
      ...caps.map((cap) => Math.min(count(cap.body, inner, 'small'), c.bodyLines))
    )
    const pad = c.pad + sp.cardPad
    const h = pad + line('cardTitle') + c.titleGap + lines('small', capLines) + pad
    caps.forEach((cap, i) => {
      const x = MARGIN + i * (w + c.gap)
      const slot = `brief.capabilities.${i + 1}`
      b.rect(`${slot}.card`, x, y, w, h, { fill: tone('paper'), radius: pt(c.radius) })
      b.text(
        `${slot}.title`,
        x + c.pad,
        y + pad,
        inner,
        line('cardTitle'),
        [paragraph(cap.title)],
        briefStyle('cardTitle')
      )
      b.text(
        `${slot}.body`,
        x + c.pad,
        y + pad + line('cardTitle') + c.titleGap,
        inner,
        lines('small', capLines),
        [paragraph(cap.body, ...cites(cap.chunks))],
        briefStyle('small', sup(tone('goldDark')))
      )
    })
    y += h
  }

  // ---- roadmap strip
  const roadmap = drop.roadmap ? '' : (page.roadmap ?? '').trim()
  if (roadmap) {
    const r = BRIEF.roadmap
    gaps++
    y += r.gapAbove + sp.gap
    b.rect('brief.roadmap-box', MARGIN, y, CONTENT_W, r.h, {
      fill: 'white',
      radius: pt(r.radius),
      border: { width: pt(r.border), color: tone('muted'), style: 'dashed' },
    })
    b.text(
      'brief.roadmap-label',
      MARGIN + r.padX,
      y + (r.h - line('section')) / 2,
      r.labelW,
      line('section'),
      [paragraph('Roadmap')],
      briefStyle('section')
    )
    b.text(
      'brief.roadmap',
      MARGIN + r.padX + r.labelW,
      y + (r.h - line('small')) / 2,
      roadmapW(),
      line('small'),
      [paragraph(roadmap)],
      briefStyle('small')
    )
    y += r.h
  }

  // ---- CTA bar
  const cta = page.cta
  if (cta && (cta.text.trim() || cta.button.trim())) {
    const c = BRIEF.cta
    gaps++
    y += c.gapAbove + sp.gap
    b.rect('brief.cta-bar', MARGIN, y, CONTENT_W, c.h, {
      fill: tone('navy'),
      radius: pt(c.radius),
    })
    const bw = buttonW(cta.button)
    b.text(
      'brief.cta.text',
      MARGIN + c.padX,
      y + (c.h - line('ctaText')) / 2,
      ctaTextW(cta.button),
      line('ctaText'),
      [paragraph(cta.text)],
      briefStyle('ctaText')
    )
    if (cta.button.trim())
      b.text(
        'brief.cta.button',
        MARGIN + CONTENT_W - c.padX - bw,
        y + (c.h - c.buttonH) / 2,
        bw,
        c.buttonH,
        [paragraph(cta.button)],
        briefStyle('ctaButton', {
          fill: tone('gold'),
          radius: pt(c.buttonH / 2),
          align: 'center',
          valign: 'middle',
        })
      )
    y += c.h
  }

  // ---- footnotes
  const notes = footnoteNodes(page)
  if (notes.length) {
    const f = BRIEF.foot
    b.hairline('brief.foot-rule', MARGIN, f.ruleY, CONTENT_W)
    b.text(
      'brief.footnotes',
      MARGIN,
      f.textY,
      CONTENT_W,
      lines('footnote', f.lines),
      [paragraph(...notes)],
      briefStyle('footnote', { strongColor: tone('navy') })
    )
  }
  footer(b, 'brief', ctx.footer, ctx.page, ctx.total)
  return {
    b,
    bottom: y,
    gaps,
    colsTop,
    hasCaps: caps.length > 0,
    hasSteps: steps.length > 0,
    hasBand: results.length > 0,
  }
}

const printedNotes = (page: BriefPage) => page.footnotes.filter((f) => f.text.trim())

/**
 * Caveat footnotes use symbols (*, \u2020, \u2021), never numbers, because the superscript numbers on
 * a brief are document-wide source citations. The footnotes are an ordered list: each result whose
 * evidence tag is not `measured` takes the next footnote, and its symbol is printed after the tag.
 * Footnotes left over (more footnotes than such results) print as plain caveats without a symbol.
 */
export const FOOTNOTE_MARKS = ['*', '\u2020', '\u2021'] as const

/** The marker of each footnote (by position), or '' for one no result points at. */
function footnoteMarks(page: BriefPage): string[] {
  const notes = printedNotes(page)
  const tagged = page.results.slice(0, 3).filter((r) => r.evidence !== 'measured').length
  return notes.map((_, i) => (i < tagged ? FOOTNOTE_MARKS[i] : ''))
}

/** Marker for the tag of result `i`, by its place among the results that carry a caveat. */
function resultMarks(page: BriefPage): Map<number, string> {
  const noteMarks = footnoteMarks(page)
  const out = new Map<number, string>()
  let next = 0
  page.results.slice(0, 3).forEach((r, i) => {
    if (r.evidence === 'measured') return
    if (noteMarks[next]) out.set(i, noteMarks[next])
    next++
  })
  return out
}

/** The footnotes as one paragraph: a bold symbol, then the text, in order. */
function footnoteNodes(page: BriefPage): Node[] {
  const notes = printedNotes(page)
  const noteMarks = footnoteMarks(page)
  return notes.flatMap((f, i): Node[] => [
    ...(noteMarks[i]
      ? [{ type: 'text', text: noteMarks[i], marks: [{ type: 'bold' }] } as Node]
      : []),
    {
      type: 'text',
      text: `${noteMarks[i] ? ' ' : ''}${f.text.trim()}${i < notes.length - 1 ? '  ' : ''}`,
    },
  ])
}

const footnoteText = (page: BriefPage) => {
  const noteMarks = footnoteMarks(page)
  return printedNotes(page)
    .map((f, i) => `${noteMarks[i] ? `${noteMarks[i]} ` : ''}${f.text.trim()}`)
    .join('  ')
}

/**
 * The brief without the results at `drop` (by index). Footnotes are matched to results by position,
 * so the footnote of each dropped non-measured result (among the first three results) goes too, if
 * it exists; the footnotes of the remaining results keep their symbols.
 */
export function withoutResults(page: BriefPage, drop: ReadonlySet<number>): BriefPage {
  const next: BriefPage = structuredClone(page)
  const notes = printedNotes(next)
  const dropNotes = new Set<object>()
  let tagged = 0
  next.results.slice(0, 3).forEach((r, i) => {
    if (r.evidence === 'measured') return
    if (drop.has(i) && notes[tagged]) dropNotes.add(notes[tagged])
    tagged++
  })
  next.footnotes = next.footnotes.filter((f) => !dropNotes.has(f))
  next.results = next.results.filter((_, i) => !drop.has(i))
  return next
}

/** The brief at its natural (minimum-gap) layout, after the overflow drops. */
export function natural(entry: BriefInput, ctx: SheetContext) {
  // Over-tall content gives way in a fixed order: roadmap, capability cards, step bodies.
  const order: Drops[] = [
    { roadmap: false, capabilities: false, stepBodies: false },
    { roadmap: true, capabilities: false, stepBodies: false },
    { roadmap: true, capabilities: true, stepBodies: false },
    { roadmap: true, capabilities: true, stepBodies: true },
  ]
  let drop = order[0]
  let built = draw(entry, ctx, drop)
  for (const next of order.slice(1)) {
    if (built.bottom <= BRIEF.limit) break
    drop = next
    built = draw(entry, ctx, drop)
  }
  return { built, drop }
}

/**
 * How to hand out the slack between the natural bottom and the limit: equal extra gaps (each capped),
 * then card and step padding (capped), then the gold band's height (capped), then extra navy under
 * the hero (capped at HERO_CAP). Whatever is still left goes back to the gaps, equally, so the stack
 * always ends at the limit, never leaving a block of white above the footnotes, and a thin brief
 * does not stretch its navy hero without limit.
 */
function spreadFor(slack: number, built: ReturnType<typeof draw>): Spread {
  if (slack < 1) return NATURAL
  const gap = Math.min(BRIEF_GAP_CAP, slack / Math.max(built.gaps, 1))
  let rest = slack - gap * built.gaps
  const room = (built.hasCaps ? PAD_CAP * 2 * 1 : 0) + (built.hasSteps ? PAD_CAP : 0)
  const f = room > 0 ? Math.min(1, rest / room) : 0
  rest -= f * room
  const bandPad = built.hasBand ? Math.min(BAND_CAP, rest) : 0
  rest -= bandPad
  const heroPad = Math.min(HERO_CAP, Math.max(rest, 0))
  rest -= heroPad
  if (rest > 0 && built.gaps > 0) {
    return {
      gap: gap + rest / built.gaps,
      cardPad: f * PAD_CAP,
      stepGap: f * PAD_CAP,
      bandPad,
      heroPad,
    }
  }
  return {
    gap,
    cardPad: f * PAD_CAP,
    stepGap: f * PAD_CAP,
    bandPad,
    heroPad: heroPad + Math.max(rest, 0),
  }
}

export function composeBrief(entry: BriefInput, ctx: SheetContext): Sheet {
  const { built: base, drop } = natural(entry, ctx)
  const slack = BRIEF.limit - base.bottom
  const built = slack >= 1 ? draw(entry, ctx, drop, spreadFor(slack, base)) : base
  return { id: ctx.sheetId, background: 'white', frames: built.b.frames }
}

// -------------------------------------------------------------------- budgets

const FILL_CTX: SheetContext = {
  sheetId: 'fill',
  index: 0,
  sources: new Map(),
  reps: new Map(),
  footer: '',
  page: 1,
  total: 1,
}

/**
 * How full the brief is, 0 to 1: the share of the space between the top of the challenge and
 * solution band and the footnote rule that the stacked content uses at the natural (minimum-gap)
 * layout, after the overflow drops. Deterministic: it uses the same line counts as the layout.
 */
export function briefFill(page: BriefPage, hasImage: boolean): number {
  const { built } = natural({ page, sampleFigure: hasImage }, FILL_CTX)
  const space = BRIEF.foot.ruleY - built.colsTop
  const used = built.bottom - built.colsTop
  return Math.min(Math.max(used / space, 0), 1)
}

/** The least lines a field should reach to fill its slot: 80% of its budget, rounded up. */
const target = (max: number) => Math.ceil(max * 0.8)

export type BriefTarget = {
  field: string
  /** Fewest lines the field should print on a full page. */
  minLines: number
  /** Its line budget. */
  max: number
  /** How many items of a list field should reach `minLines`, of how many there should be. */
  items?: { atLeast: number; of: number }
}

/**
 * What a full page looks like, per field: a page meeting every target has `briefFill` of at least
 * 0.9. Derived from the geometry (80% of each slot's line budget, rounded up), not hand-set.
 */
export function briefTargets(): BriefTarget[] {
  return [
    { field: 'challenge.text', minLines: target(BRIEF.cols.bodyLines), max: BRIEF.cols.bodyLines },
    { field: 'solution.text', minLines: target(BRIEF.cols.bodyLines), max: BRIEF.cols.bodyLines },
    {
      field: 'steps[].body',
      minLines: target(BRIEF.steps.bodyLines),
      max: BRIEF.steps.bodyLines,
      items: { atLeast: 4, of: 4 },
    },
    {
      field: 'capabilities[].body',
      minLines: target(BRIEF.caps.bodyLines),
      max: BRIEF.caps.bodyLines,
      items: { atLeast: 3, of: 3 },
    },
    {
      field: 'results[].label',
      minLines: target(BRIEF.band.labelLines),
      max: BRIEF.band.labelLines,
      items: { atLeast: 2, of: 3 },
    },
    { field: 'roadmap', minLines: 1, max: 1, items: { atLeast: 1, of: 1 } },
    { field: 'subhead', minLines: target(BRIEF.subhead.lines) - 1, max: BRIEF.subhead.lines },
  ]
}

/**
 * The fields well under their line budget, measured at the real widths, for the writer's "expand"
 * corrective. `lines` is what the field prints now; `max` its budget. A list that is missing items
 * the page should have (results, steps, capabilities, roadmap) appears once under its plural name
 * with `lines` the item count and `max` the count to aim for (roadmap: 0 of 1).
 */
export function briefShortFields(
  page: BriefPage,
  hasImage: boolean
): { field: string; lines: number; max: number }[] {
  const out: { field: string; lines: number; max: number }[] = []
  const t = Object.fromEntries(briefTargets().map((x) => [x.field, x]))
  const check = (field: string, text: string, width: number, role: BriefRole, key: string) => {
    const n = count(text, width, role)
    if (n < t[key].minLines) out.push({ field, lines: n, max: t[key].max })
  }
  check('subhead', page.subhead, subheadW(hasImage), 'subhead', 'subhead')
  const results = page.results.slice(0, 3)
  const rw = resultW(results.length)
  const labels = results.map((r) => count(r.label, rw, 'label'))
  const reached = labels.filter((n) => n >= t['results[].label'].minLines).length
  if (reached < t['results[].label'].items!.atLeast)
    labels.forEach((_, i) => {
      if (labels[i] < t['results[].label'].minLines)
        out.push({ field: `results[${i}].label`, lines: labels[i], max: t['results[].label'].max })
    })
  if (results.length < 3) out.push({ field: 'results', lines: results.length, max: 3 })
  check('challenge.text', page.challenge.text, colW(), 'body', 'challenge.text')
  check('solution.text', page.solution.text, colW(), 'body', 'solution.text')
  const sw = stepW(page.steps.length)
  page.steps.forEach((s, i) => check(`steps[${i}].body`, s.body, sw, 'small', 'steps[].body'))
  if (page.steps.length < 4) out.push({ field: 'steps', lines: page.steps.length, max: 4 })
  const inner = capW(page.capabilities.length) - BRIEF.caps.pad * 2
  page.capabilities.forEach((c, i) =>
    check(`capabilities[${i}].body`, c.body, inner, 'small', 'capabilities[].body')
  )
  if (page.capabilities.length < 3)
    out.push({ field: 'capabilities', lines: page.capabilities.length, max: 3 })
  const roadmap = (page.roadmap ?? '').trim()
  if (!roadmap) out.push({ field: 'roadmap', lines: 0, max: 1 })
  else if (textWidth(roadmap, BRIEF_TYPE.small) < roadmapW() * 0.6)
    out.push({ field: 'roadmap', lines: 1, max: 1 })
  return out
}

/** Fields of the brief that are well under their slot, with their lines now and their target. */
/** Minimum lines per field the brief should reach to fill its page, by field name. */
/** Every field of the brief that is over its slot's line budget, measured at the real widths. */
export function briefOverBudget(page: BriefPage, hasImage: boolean): BudgetIssue[] {
  const issues: BudgetIssue[] = []
  const add = (field: string, text: string, width: number, role: BriefRole, max: number) => {
    const n = count(text, width, role)
    if (n > max) issues.push({ field, lines: n, max })
  }
  // The eyebrow is drawn with the eyebrow style, not the section role, so it is measured that way.
  const eyebrowLines = lineCount(`Case study · ${page.category}`, headlineW(hasImage), 'eyebrow')
  if (eyebrowLines > 1) issues.push({ field: 'category', lines: eyebrowLines, max: 1 })
  add('headline', page.headline, headlineW(hasImage), 'headline', BRIEF.hero.headlineLines)
  add('subhead', page.subhead, subheadW(hasImage), 'subhead', BRIEF.subhead.lines)
  const results = page.results.slice(0, 3)
  const rw = resultW(results.length)
  results.forEach((r, i) => {
    add(`results[${i}].value`, r.value + valueMarks(r.chunks), rw, 'value', 1)
    add(`results[${i}].label`, r.label, rw, 'label', BRIEF.band.labelLines)
  })
  const cw = colW()
  const body = (field: string, part: { text: string; chunks: string[] }) =>
    add(field, part.text + marks(part.chunks), cw, 'body', BRIEF.cols.bodyLines)
  body('challenge.text', page.challenge)
  body('solution.text', page.solution)
  const sw = stepW(page.steps.length)
  page.steps.forEach((s, i) => {
    add(`steps[${i}].title`, s.title, sw, 'stepTitle', BRIEF.steps.titleLines)
    add(`steps[${i}].body`, s.body + marks(s.chunks), sw, 'small', BRIEF.steps.bodyLines)
  })
  const inner = capW(page.capabilities.length) - BRIEF.caps.pad * 2
  page.capabilities.forEach((c, i) => {
    add(`capabilities[${i}].title`, c.title, inner, 'cardTitle', 1)
    add(`capabilities[${i}].body`, c.body + marks(c.chunks), inner, 'small', BRIEF.caps.bodyLines)
  })
  if (page.roadmap) add('roadmap', page.roadmap, roadmapW(), 'small', 1)
  if (page.cta) {
    add('cta.text', page.cta.text, ctaTextW(page.cta.button), 'ctaText', 1)
    const buttonRoom = BRIEF.cta.buttonMaxW - BRIEF.cta.buttonPadX * 2
    if (textWidth(page.cta.button, BRIEF_TYPE.ctaButton) > buttonRoom)
      issues.push({ field: 'cta.button', lines: 2, max: 1 })
  }
  add('footnotes', footnoteText(page), CONTENT_W, 'footnote', BRIEF.foot.lines)
  return issues
}

/** The brief's slots as budgets for the prompt's "length per slot" lines. */
export function briefSlotBudgets(): SlotBudget[] {
  // Max lines and chars only; `briefTargets()` carries the minimums for a full page.
  const cpl = (w: number, role: BriefRole) => charsPerLine(w, BRIEF_TYPE[role])
  return [
    { name: 'category', maxChars: 28 },
    {
      name: 'headline',
      maxLines: BRIEF.hero.headlineLines,
      charsPerLine: cpl(headlineW(true), 'headline'),
    },
    // Written for the narrower line of a hero with a picture; without one it only gets more room.
    {
      name: 'subhead',
      maxLines: BRIEF.subhead.lines,
      charsPerLine: cpl(BRIEF.subhead.wWithCard, 'subhead'),
    },
    { name: 'results[].value', maxChars: 12 },
    {
      name: 'results[].label',
      maxLines: BRIEF.band.labelLines,
      charsPerLine: cpl(resultW(3), 'label'),
    },
    {
      name: 'challenge.text',
      maxLines: BRIEF.cols.bodyLines,
      charsPerLine: cpl(colW(), 'body') - 2,
    },
    {
      name: 'solution.text',
      maxLines: BRIEF.cols.bodyLines,
      charsPerLine: cpl(colW(), 'body') - 2,
    },
    { name: 'steps[].title', maxLines: 1, charsPerLine: cpl(stepW(4), 'stepTitle') },
    {
      name: 'steps[].body',
      maxLines: BRIEF.steps.bodyLines,
      charsPerLine: cpl(stepW(4), 'small') - 2,
    },
    {
      name: 'capabilities[].title',
      maxLines: 1,
      charsPerLine: cpl(capW(3) - BRIEF.caps.pad * 2, 'cardTitle'),
    },
    {
      name: 'capabilities[].body',
      maxLines: BRIEF.caps.bodyLines,
      charsPerLine: cpl(capW(3) - BRIEF.caps.pad * 2, 'small') - 2,
    },
    { name: 'roadmap', maxLines: 1, charsPerLine: cpl(roadmapW(), 'small') },
    { name: 'cta.text', maxLines: 1, charsPerLine: cpl(ctaTextW('Talk to our team'), 'ctaText') },
    { name: 'cta.button', maxChars: 20 },
    {
      name: 'footnotes (all together)',
      maxLines: BRIEF.foot.lines,
      charsPerLine: cpl(CONTENT_W, 'footnote'),
    },
  ]
}

// ------------------------------------------------------------------------ fit

/**
 * A brief made to fit its budgets without the model: over-long text is cut at a sentence or word,
 * and footnotes are dropped from the end when they cannot share two lines. `cut` names what changed.
 */
export function fitBrief(page: BriefPage, hasImage: boolean): { page: BriefPage; cut: string[] } {
  const cut: string[] = []
  let next: BriefPage = structuredClone(page)
  const fit = (
    label: string,
    value: string,
    width: number,
    role: BriefRole,
    max: number,
    reserve = ''
  ) => {
    const out = trimToLines(value + reserve, width, BRIEF_TYPE[role], max)
    if (!out.cut) return value
    cut.push(`${label} was shortened to fit its space.`)
    return reserve && out.text.endsWith(reserve) ? out.text.slice(0, -reserve.length) : out.text
  }
  // Trimmed as the eyebrow is drawn; a trailing period the cut adds is not part of the category.
  const eyebrow = trimToLines(`Case study · ${next.category}`, headlineW(hasImage), 'eyebrow', 1)
  if (eyebrow.cut) {
    cut.push('The category was shortened to fit its space.')
    next.category = eyebrow.text.slice('Case study · '.length).replace(/\.$/, '')
  }
  next.headline = fit(
    'Headline',
    next.headline,
    headlineW(hasImage),
    'headline',
    BRIEF.hero.headlineLines
  )
  next.subhead = fit('Subhead', next.subhead, subheadW(hasImage), 'subhead', BRIEF.subhead.lines)
  next.results = next.results.slice(0, 3)
  // A value that does not fit on one line is removed with its footnote, never cut into a false figure.
  const rw0 = resultW(next.results.length)
  const tooLong = new Set<number>()
  next.results.forEach((r, i) => {
    if (count(r.value + valueMarks(r.chunks), rw0, 'value') > 1) tooLong.add(i)
  })
  if (tooLong.size) {
    for (const i of tooLong)
      cut.push(`Result ${i + 1} was removed: its value is too long for the stat band.`)
    next = withoutResults(next, tooLong)
  }
  const rw = resultW(next.results.length)
  next.results.forEach((r, i) => {
    r.value = fit(`Result ${i + 1} value`, r.value, rw, 'value', 1, valueMarks(r.chunks))
    r.label = fit(`Result ${i + 1} label`, r.label, rw, 'label', BRIEF.band.labelLines)
  })
  const cw = colW()
  const ch = next.challenge
  const so = next.solution
  ch.text = fit('Challenge', ch.text, cw, 'body', BRIEF.cols.bodyLines, marks(ch.chunks))
  so.text = fit('Solution', so.text, cw, 'body', BRIEF.cols.bodyLines, marks(so.chunks))
  const sw = stepW(next.steps.length)
  next.steps.forEach((s, i) => {
    s.title = fit(`Step ${i + 1} title`, s.title, sw, 'stepTitle', 1)
    s.body = fit(`Step ${i + 1} body`, s.body, sw, 'small', BRIEF.steps.bodyLines, marks(s.chunks))
  })
  const inner = capW(next.capabilities.length) - BRIEF.caps.pad * 2
  next.capabilities.forEach((c, i) => {
    c.title = fit(`Capability ${i + 1} title`, c.title, inner, 'cardTitle', 1)
    c.body = fit(
      `Capability ${i + 1} body`,
      c.body,
      inner,
      'small',
      BRIEF.caps.bodyLines,
      marks(c.chunks)
    )
  })
  if (next.roadmap) next.roadmap = fit('Roadmap', next.roadmap, roadmapW(), 'small', 1)
  if (next.cta) {
    const room = BRIEF.cta.buttonMaxW - BRIEF.cta.buttonPadX * 2
    const button = trimToLines(next.cta.button, room, BRIEF_TYPE.ctaButton, 1)
    if (button.cut) cut.push('The button text was shortened to fit its space.')
    next.cta = {
      button: button.text,
      text: fit('Call to action', next.cta.text, ctaTextW(button.text), 'ctaText', 1),
    }
  }
  next.footnotes = printedNotes(next)
  const over = () => count(footnoteText(next), CONTENT_W, 'footnote') > BRIEF.foot.lines
  while (next.footnotes.length > 1 && over()) {
    next.footnotes.pop()
    cut.push('A footnote was dropped to fit its space.')
  }
  if (next.footnotes.length === 1 && over()) {
    const only = next.footnotes[0]
    const prefix = '1 '
    const trimmed = trimToLines(
      prefix + only.text,
      CONTENT_W,
      BRIEF_TYPE.footnote,
      BRIEF.foot.lines
    )
    only.text = trimmed.text.slice(prefix.length)
    cut.push('The footnote was shortened to fit its space.')
  }
  return { page: next, cut }
}
