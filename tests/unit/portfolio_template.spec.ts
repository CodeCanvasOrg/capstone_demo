import { test } from '@japa/runner'
import { readFile } from 'node:fs/promises'
import app from '@adonisjs/core/services/app'
import PortfolioRenderService from '#services/canvas/portfolio/portfolio_render_service'
import ContentService from '#services/documents/content_service'
import PublicationProjectionService from '#services/documents/publication_projection_service'
import { projectionDocument } from '#services/exports/canvas_renderer'
import {
  parseCanvas,
  walkNodes,
  type CanvasDocument,
  type Frame,
  type Sheet,
} from '../../shared/canvas/model.ts'
import { citationNumbers } from '../../shared/canvas/portfolio/citations.ts'
import {
  APPENDIX,
  SheetBuilder,
  appendixPageCount,
  cite,
  composePortfolio,
  composeSourcesAppendix,
  continuationChunks,
  frameIdFor,
  locatorOf,
  pagePlan,
  pageTotal,
  paragraph,
  representatives,
  sourcesGroups,
  titleLines,
  type EntryInput,
  type SourceInfo,
} from '../../shared/canvas/portfolio/compose.ts'
import { SAMPLE, SAMPLE_BRIEF, SAMPLE_CONTINUATION } from '../../shared/canvas/portfolio/sample.ts'
import {
  CONT,
  ENTRY,
  FOOTER,
  PAGE,
  PT,
  ROW_HEIGHTS_8,
  ROW_LINES_8,
  figureCells,
  pt,
  rowHeights,
  rowLines,
  style,
} from '../../shared/canvas/portfolio/tokens.ts'

type Tokens = {
  pages: {
    name: string
    slots: { name: string; box_pt: { x: number; y: number; w: number; h: number } }[]
  }[]
}
const tokens = async (): Promise<Tokens> =>
  JSON.parse(await readFile(app.makePath('docs/design/portfolio-template/tokens.json'), 'utf8'))

const textOf = (frame: Frame) => {
  const parts: string[] = []
  if (frame.kind === 'text')
    walkNodes(frame.doc, (n) => {
      if (n.type === 'text') parts.push(String((n as { text?: unknown }).text))
    })
  return parts.join('')
}
const frame = (canvas: CanvasDocument, sheet: number, slot: string) =>
  canvas.sheets[sheet].frames.find((f) => f.id === frameIdFor(canvas.sheets[sheet].id, slot))

const sample = () => composePortfolio(SAMPLE)
/** What a sheet is, from the slot names its frame ids carry (every design has a footer or a title). */
const kindOf = (sheet: Sheet) =>
  (['cover', 'brief', 'entry', 'sources'] as const).find((k) =>
    sheet.frames.some((f) => f.id.includes(`-${k}-`))
  )
const kinds = (canvas: CanvasDocument) => canvas.sheets.map(kindOf)
const shell = (sheets: Sheet[]): CanvasDocument => ({ ...sample(), sheets })

/** A sheet whose text cites `chunkIds`, one superscript each: stands in for a brief or continuation page. */
const citing = (id: string, chunkIds: string[]): Sheet => {
  const b = new SheetBuilder(id)
  b.text('body', 56, 100, 400, 14, [paragraph('Text', ...chunkIds.map(cite))], style('intro'))
  return { id, background: 'white', frames: b.frames }
}
const pageCiting = (chunks: string[], title = 'Entry') => ({
  ...SAMPLE_BRIEF.page,
  title,
  results: [],
  challenge: { text: 'Challenge.', chunks },
  solution: { text: 'Solution.', chunks: [] },
  steps: [],
  capabilities: [],
})

/** Cover, two entries' briefs that cite documents, and the appendix built from them. */
function citedDocument(): CanvasDocument {
  const entries = [
    { page: pageCiting(['sample-r01', 'sample-r06', 'sample-p01'], 'First entry') },
    {
      page: pageCiting(['sample-r01', 'sample-t01', 'sample-t05', 'sample-a01'], 'Second entry'),
    },
  ]
  const reps = representatives(entries, SAMPLE.sources)
  const sheets = [
    composePortfolio(SAMPLE).sheets[0],
    citing('s1', ['sample-r01', 'sample-p01']),
    citing('s2', ['sample-r01', 'sample-t01', 'sample-a01']),
  ]
  const groups = sourcesGroups(entries, sheets, SAMPLE.sources, reps)
  const appendix = composeSourcesAppendix(groups, {
    firstSheet: 3,
    footer: SAMPLE.footer,
    firstPage: 4,
    total: 4,
  })
  return { ...sample(), sheets: [...sheets, ...appendix] }
}

test.group('portfolio template: tokens', () => {
  test('the point unit converts to tenths of a millimetre', ({ assert }) => {
    assert.approximately(PT, 3.5278, 0.0001)
    assert.equal(pt(595.2756), 2100)
    assert.equal(pt(841.8898), 2970)
  })

  test('every text slot of tokens.json has a frame at that slot’s position', async ({ assert }) => {
    const canvas = sample()
    // The brief, detail and sources pages replace the entry and sources of the old design.
    const sheetOf: Record<string, number> = { cover: 0 }
    const inset = (name: string) =>
      name.endsWith('.section_number')
        ? 0
        : name.includes('.headers.')
          ? 6
          : name.includes('.evidence.rows.')
            ? 9
            : 0
    let checked = 0
    const { pages: designs } = await tokens()
    for (const design of designs.filter((d) => d.name in sheetOf))
      for (const slot of design.slots) {
        if (/\.citation$/.test(slot.name) || slot.name.endsWith('.page_counter')) continue
        if (/references\.\d\.number$/.test(slot.name)) continue
        const found =
          slot.name === 'entry.figure'
            ? frame(canvas, sheetOf[design.name], 'figure')
            : frame(canvas, sheetOf[design.name], slot.name)
        assert.exists(found, slot.name)
        // One canvas unit is 0.28 pt; the label of a section and the pill sit a line apart by design.
        const tolerance = slot.name.endsWith('section_label') ? 1 : 0.3
        assert.approximately(found!.geo.x / PT, slot.box_pt.x, tolerance, `${slot.name} x`)
        assert.approximately(
          found!.geo.y / PT,
          slot.box_pt.y + inset(slot.name),
          1,
          `${slot.name} y`
        )
        checked++
      }
    assert.isAbove(checked, 5)
  })

  test('an eight-row entry uses the design’s own row budgets and heights', ({ assert }) => {
    assert.deepEqual(rowLines(8), [...ROW_LINES_8])
    assert.deepEqual(rowHeights(8), [...ROW_HEIGHTS_8])
    assert.equal(207 + ROW_HEIGHTS_8.reduce((a, b) => a + b, 0), 612.75)
    // Fewer rows have room for three lines each.
    assert.deepEqual(rowLines(5), [3, 3, 3, 3, 3])
    assert.isTrue(rowHeights(5).every((h) => h === 66))
  })

  test('figure cells fill the frame for one to four pictures without overlap', ({ assert }) => {
    for (const n of [1, 2, 3, 4]) {
      const cells = figureCells(n)
      assert.lengthOf(cells, n)
      for (const c of cells) {
        assert.isAtLeast(c.x, 0)
        assert.isAtMost(c.x + c.w, ENTRY.figure.w)
        assert.isAtMost(c.y + c.h, ENTRY.figure.h)
      }
      cells.forEach((a, i) =>
        cells.slice(i + 1).forEach((b) => {
          const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y
          assert.isTrue(apart, `cells ${i} overlap at ${n}`)
        })
      )
    }
    assert.deepEqual(figureCells(9), figureCells(4))
  })
})

test.group('portfolio template: composer', () => {
  test('the sample is a valid canvas: cover, brief, continuation, sources, with the template marker', ({
    assert,
  }) => {
    const canvas = sample()
    const parsed = parseCanvas(canvas)
    assert.isTrue(parsed.ok, JSON.stringify(parsed.ok ? [] : parsed.problems))
    assert.lengthOf(canvas.sheets, 4)
    assert.deepEqual(canvas.template, { id: 'portfolio', version: 1 })
    assert.deepEqual(
      canvas.sheets.map((s) => s.background),
      ['surface', 'white', 'white', 'white']
    )
    assert.deepEqual(kinds(canvas), ['cover', 'brief', 'entry', 'sources'])
    // Frame ids are slot names: a frame can be traced to the design.
    assert.exists(frame(canvas, 3, 'sources.title'))
    assert.match(frame(canvas, 3, 'sources.title')!.id, /^s3-sources-title$/)
  })

  test('the cover has the navy block, the hexagons and three composed title lines', ({
    assert,
  }) => {
    const cover = sample().sheets[0]
    const navy = cover.frames.find((f) => f.id === 's0-navy')!
    assert.equal(navy.kind, 'shape')
    assert.approximately(navy.geo.h / PT, 666, 0.2)
    assert.exists(cover.frames.find((f) => f.kind === 'art' && f.art === 'hexagons'))
    assert.equal(textOf(frame(sample(), 0, 'cover.eyebrow')!), 'Selected project portfolio')
    const lines = titleLines('Designing the next chapter of public services')
    assert.lengthOf(lines, 3)
    assert.deepEqual(titleLines('a\nb'), ['a', 'b'])
  })

  test('a cover fact without a value is dropped and the others keep their places', ({ assert }) => {
    const meta = SAMPLE.cover.meta.map((m, i) =>
      i === 1 ? { ...m, value: '', secondary: 'x' } : m
    )
    const canvas = composePortfolio({ ...SAMPLE, cover: { ...SAMPLE.cover, meta } })
    assert.isUndefined(frame(canvas, 0, 'cover.meta.2.label'))
    assert.isUndefined(frame(canvas, 0, 'cover.meta.2.secondary'))
    const before = frame(sample(), 0, 'cover.meta.3.value')!
    assert.deepEqual(frame(canvas, 0, 'cover.meta.3.value')!.geo, before.geo)
  })

  test('the second line of a two-line cover value pushes its secondary line down', ({ assert }) => {
    const canvas = sample()
    const one = frame(canvas, 0, 'cover.meta.2.secondary')!
    const two = frame(canvas, 0, 'cover.meta.1.secondary')!
    assert.approximately((two.geo.y - one.geo.y) / PT, 13.5, 0.3)
  })

  test('a document is cover, then each entry’s brief and optional continuation page, then one sources appendix', ({
    assert,
  }) => {
    const two = (continuation: boolean): EntryInput => ({
      ...SAMPLE.entries[0],
      page: {
        ...SAMPLE.entries[0].page,
        continuations: continuation ? [SAMPLE_CONTINUATION] : [],
      },
    })
    const canvas = composePortfolio({ ...SAMPLE, entries: [two(true), two(false), two(true)] })
    assert.deepEqual(kinds(canvas), [
      'cover',
      'brief',
      'entry',
      'brief',
      'brief',
      'entry',
      'sources',
    ])
    // Sources are only ever at the end, and sheet ids are unique and in order.
    assert.lengthOf(
      kinds(canvas).filter((k) => k === 'sources'),
      1
    )
    assert.deepEqual(
      canvas.sheets.map((s) => s.id),
      canvas.sheets.map((_, i) => `s${i}`)
    )
    assert.isTrue(parseCanvas(canvas).ok)
  })

  test('the page plan counts a brief and its continuation page per entry, and the appendix', ({
    assert,
  }) => {
    assert.deepEqual(pagePlan(SAMPLE.entries, SAMPLE.sources), {
      entries: [{ brief: 1, continuation: 1 }],
      appendix: 1,
    })
    assert.equal(pageTotal(pagePlan(SAMPLE.entries, SAMPLE.sources)), 4)
    const none = {
      ...SAMPLE.entries[0],
      page: { ...SAMPLE.entries[0].page, continuations: [] },
    }
    assert.deepEqual(pagePlan([none, none], SAMPLE.sources).entries, [
      { brief: 1, continuation: 0 },
      { brief: 1, continuation: 0 },
    ])
    assert.equal(pageTotal(pagePlan([none, none], SAMPLE.sources)), 4)
    // The plan agrees with the document.
    assert.lengthOf(
      composePortfolio({ ...SAMPLE, entries: [none, none] }).sheets,
      pageTotal(pagePlan([none, none], SAMPLE.sources))
    )
  })

  test('the export adds no generic sources sheet to a portfolio: the appendix is its own', async ({
    assert,
  }) => {
    const html = await new PortfolioRenderService().html(citedDocument())
    assert.notInclude(html, '<section class="cv-sources"')
    assert.equal(html.split('class="cv-sheet').length - 1, 4)
  })

  test('the page counter counts every page, the cover included, and ends on the appendix', ({
    assert,
  }) => {
    const canvas = sample()
    assert.equal(textOf(frame(canvas, 1, 'brief.page_counter')!), '2 / 4')
    assert.equal(textOf(frame(canvas, 2, 'entry.page_counter')!), '3 / 4')
    assert.equal(textOf(frame(canvas, 3, 'sources.page_counter')!), '4 / 4')
  })

  test('the appendix numbers equal the numbers of the superscripts in the sheets before it', ({
    assert,
  }) => {
    for (const input of [SAMPLE, { ...SAMPLE, entries: [SAMPLE.entries[0], SAMPLE.entries[0]] }]) {
      const canvas = composePortfolio(input)
      const numbers = citationNumbers(canvas.sheets.slice(0, -1))
      const printed = canvas.sheets
        .filter((s) => kindOf(s) === 'sources')
        .flatMap((s) =>
          s.frames.filter((f) => f.id.endsWith('-number')).map((f) => Number(textOf(f)))
        )
      // Every cited document once, in number order, and nothing else.
      assert.deepEqual(
        printed,
        [...new Set(numbers.values())].sort((a, b) => a - b)
      )
      // Citing the appendix itself changes no number.
      assert.deepEqual(citationNumbers(canvas), numbers)
    }
  })

  test('the numbers the composer prints equal the numbers the export gives the superscripts', ({
    assert,
  }) => {
    const canvas = citedDocument()
    const content = new ContentService().normalize(projectionDocument(canvas), { repair: true })
    const { client } = new PublicationProjectionService().project(content)
    const refs: number[] = []
    const walk = (nodes: { type: string; number?: number; content?: unknown[] }[]) => {
      for (const n of nodes) {
        if (n.type === 'reference' && n.number) refs.push(n.number)
        if (Array.isArray(n.content)) walk(n.content as never)
      }
    }
    walk(client.body as never)
    // Reading order, sheet by sheet: entry 1 cites 1 and 2; entry 2 cites 1 again, then 3 and 4.
    assert.deepEqual(refs, [1, 2, 1, 3, 4])
    const printed = canvas.sheets
      .at(-1)!
      .frames.filter((f) => f.id.endsWith('-number'))
      .map((f) => Number(textOf(f)))
    assert.deepEqual(printed, [1, 2, 3, 4])
  })

  test('the appendix lists each cited document once, in number order, under its entry', ({
    assert,
  }) => {
    const canvas = citedDocument()
    const appendix = canvas.sheets.at(-1)!
    const at = (slot: string) =>
      textOf(appendix.frames.find((f) => f.id === frameIdFor(appendix.id, slot))!)
    // Entry 1 cites documents 1 and 2; entry 2 cites 2 again (listed once, under entry 1) and 3, 4.
    assert.equal(at('sources.groups.1.title'), '01 · First entry')
    assert.equal(at('sources.groups.2.title'), '02 · Second entry')
    assert.equal(at('sources.references.1.document'), 'Discovery research summary')
    assert.equal(at('sources.references.1.locator'), 'Pages 3–7 · chunks R01–R06')
    assert.equal(at('sources.references.1.note'), 'Cited on pages 2 and 3')
    assert.equal(at('sources.references.2.document'), 'Service intake prototype')
    assert.equal(at('sources.references.3.document'), 'Moderated usability study')
    assert.equal(at('sources.references.3.locator'), 'Pages 4–6 · sessions T01–T05')
    assert.equal(at('sources.references.4.document'), 'Pilot and accessibility plan')
    assert.equal(
      appendix.frames.filter(
        (f) => f.id.includes('-sources-references-') && f.id.endsWith('-number')
      ).length,
      4
    )
    // The header: badge, caps eyebrow, heading, lead.
    assert.equal(at('sources.section_number'), 'S')
    assert.equal(at('sources.section_label'), 'SOURCES')
    assert.equal(at('sources.title'), 'Sources and evidence')
    assert.equal(at('sources.page_counter'), '4 / 4')
  })

  test('a long appendix continues on more pages with the same header and footer', ({ assert }) => {
    const infos = new Map(SAMPLE.sources)
    const count = 40
    for (let i = 0; i < count; i++)
      infos.set(`extra-${i}`, { fileName: `Extra document ${i}`, chunkIndex: i, pageNumber: i + 1 })
    const sheets = [
      citing(
        's0',
        Array.from({ length: count }, (_, i) => `extra-${i}`)
      ),
    ]
    const entries = [{ page: pageCiting(Array.from({ length: count }, (_, i) => `extra-${i}`)) }]
    const reps = representatives(entries, infos)
    const groups = sourcesGroups(entries, sheets, infos, reps)
    assert.lengthOf(groups[0].refs, count)
    const pages = composeSourcesAppendix(groups, {
      firstSheet: 1,
      footer: 'F',
      firstPage: 2,
      total: 99,
    })
    assert.isAbove(pages.length, 1)
    assert.equal(pages.length, appendixPageCount(groups))
    const total = pages.reduce(
      (n, p) =>
        n + p.frames.filter((f) => f.id.endsWith('-number') && f.id.includes('references')).length,
      0
    )
    assert.equal(total, count)
    // Capacity comes from the geometry: nothing runs past the footer, and a page holds more than four rows.
    const rowsOn = (p: (typeof pages)[number]) =>
      p.frames.filter((f) => f.id.includes('-references-') && f.id.endsWith('-number')).length
    assert.isAbove(rowsOn(pages[0]), 4)
    for (const page of pages) {
      for (const f of page.frames)
        if (!f.id.includes('doctitle') && !f.id.includes('pagecounter'))
          assert.isAtMost((f.geo.y + f.geo.h) / PT, APPENDIX.bottom + 1, f.id)
      assert.equal(textOf(frame(shell([page]), 0, 'sources.title')!), 'Sources and evidence')
      assert.exists(frame(shell([page]), 0, 'sources.page_counter'))
    }
    assert.include(textOf(frame(shell([pages[1]]), 0, 'sources.groups.1.title')!), '(continued)')
    assert.deepEqual(
      pages.map((p) => textOf(frame(shell([p]), 0, 'sources.page_counter')!)),
      pages.map((_, i) => `${2 + i} / 99`)
    )
  })

  test('an appendix with nothing cited is still one sheet', ({ assert }) => {
    const pages = composeSourcesAppendix([], { firstSheet: 1, footer: 'F', firstPage: 2, total: 2 })
    assert.lengthOf(pages, 1)
    assert.equal(appendixPageCount([]), 1)
  })

  test('a locator is built from the cited chunks only, with page and chunk ranges', ({
    assert,
  }) => {
    const infos: SourceInfo[] = [
      { fileName: 'a.pdf', pageNumber: 4, chunkIndex: 3 },
      { fileName: 'a.pdf', pageNumber: 9, chunkIndex: 11 },
    ]
    assert.deepEqual(locatorOf(infos), {
      locator: 'Pages 4–9 · chunks 4–12',
      short: 'pp. 4–9 / 4–12',
    })
    assert.equal(locatorOf([infos[0]]).locator, 'Page 4 · chunks 4')
    assert.equal(locatorOf([{ fileName: 'b.txt', chunkIndex: 0 }]).locator, 'Chunks 1')
  })
})

test.group('portfolio template: continuation page', () => {
  const continuation = () => sample().sheets[2]
  const imagesOf = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ imageId: `img-${i + 1}`, alt: `Picture ${i + 1}` }))
  /** The sample entry with a continuation page and these pictures (the first is the brief's). */
  const withImages = (n: number): EntryInput => ({
    ...SAMPLE.entries[0],
    sampleFigure: false,
    images: imagesOf(n),
  })

  test('text is black, navy (headings, figures), muted, accent or a tone colour; white on navy', ({
    assert,
  }) => {
    const allowed = ['#000000', 'primary', 'muted', 'accent', 'accentText', '#b23a3a', '#1f7a5a']
    for (const canvas of [sample(), composePortfolio({ ...SAMPLE, entries: [withImages(3)] })]) {
      const sheet = canvas.sheets[2]
      const navy = sheet.frames.filter(
        (f) => f.kind === 'shape' && (f.style as { fill?: string }).fill === 'primary'
      )
      const onNavy = (f: (typeof sheet.frames)[number]) =>
        navy.some(
          (n) =>
            f.geo.x >= n.geo.x - 1 &&
            f.geo.y >= n.geo.y - 1 &&
            f.geo.x + f.geo.w <= n.geo.x + n.geo.w + 1 &&
            f.geo.y + f.geo.h <= n.geo.y + n.geo.h + 2
        )
      const texts = sheet.frames.filter((f) => f.kind === 'text')
      assert.isAbove(texts.length, 10)
      assert.isAbove(navy.length, 0)
      for (const f of texts) {
        const st = f.style as {
          color?: string
          strongColor?: string
          citeColor?: string
          fill?: string
        }
        if (f.id.endsWith('-entry-sectionnumber')) {
          assert.equal(st.color, 'white')
          assert.equal(st.fill, 'primary')
        } else if (onNavy(f)) assert.equal(st.color, 'white', f.id)
        else {
          assert.include(allowed, st.color as string, f.id)
          if (st.strongColor) assert.include(allowed, st.strongColor, f.id)
          if (st.citeColor) assert.equal(st.citeColor, '#000000', f.id)
        }
      }
    }
  })

  const withBlocks = (extra: Record<string, unknown>, blocks: unknown[]) =>
    composePortfolio({
      ...SAMPLE,
      entries: [
        {
          ...SAMPLE.entries[0],
          page: {
            ...SAMPLE.entries[0].page,
            continuations: [{ ...SAMPLE_CONTINUATION, ...extra, blocks } as never],
          },
        },
      ],
    })

  test('stat figures take their colour from the tone and wrap to a second row after four', ({
    assert,
  }) => {
    const item = (tone?: string) => ({
      value: '9',
      label: 'a caption',
      ...(tone ? { tone } : {}),
      evidence: 'measured',
      chunks: [],
    })
    const canvas = withBlocks({}, [
      { type: 'statRow', items: [item(), item('negative'), item('positive'), item(), item()] },
    ])
    const color = (n: number) =>
      (frame(canvas, 2, `entry.blocks.1.items.${n}.value`)!.style as { color: string }).color
    assert.equal(color(1), 'primary')
    assert.equal(color(2), '#b23a3a')
    assert.equal(color(3), '#1f7a5a')
    // Five stats are set three across, two rows.
    const y = (n: number) => frame(canvas, 2, `entry.blocks.1.items.${n}.value`)!.geo.y
    assert.equal(y(1), y(3))
    assert.isAbove(y(4), y(3))
    const eight = withBlocks({}, [
      { type: 'statRow', items: Array.from({ length: 8 }, () => item()) },
    ])
    const ey = (n: number) => frame(eight, 2, `entry.blocks.1.items.${n}.value`)!.geo.y
    assert.equal(ey(1), ey(4))
    assert.isAbove(ey(5), ey(4))
  })

  test('a stat citation sits on its caption, never on the figure', ({ assert }) => {
    const canvas = withBlocks({}, [
      {
        type: 'statRow',
        items: [
          { value: '173', label: 'a caption', evidence: 'measured', chunks: ['sample-r01'] },
          { value: '4 of 5', label: 'a caption', evidence: 'measured', chunks: [] },
        ],
      },
    ])
    const cites = (f: Frame | undefined) => {
      let n = 0
      if (f?.kind === 'text')
        walkNodes(f.doc, (node) => {
          if (node.type === 'sourceCitation') n++
        })
      return n
    }
    assert.equal(cites(frame(canvas, 2, 'entry.blocks.1.items.1.value')), 0)
    assert.equal(cites(frame(canvas, 2, 'entry.blocks.1.items.1.label')), 1)
    assert.equal(cites(frame(canvas, 2, 'entry.blocks.1.items.2.label')), 0)
  })

  test('the callout is a light box with a gold edge, never a navy fill', ({ assert }) => {
    const callout = {
      type: 'callout',
      tone: 'navy',
      kind: 'insight',
      label: 'An analogy',
      text: 'x',
      chunks: [],
    }
    const canvas = withBlocks({}, [callout, SAMPLE_CONTINUATION.blocks[1]])
    const box = canvas.sheets[2].frames.find((f) => f.id.endsWith('blk1-box'))!
    assert.equal((box.style as { fill: string }).fill, 'surface')
    const edge = canvas.sheets[2].frames.find((f) => f.id.endsWith('blk1-edge'))!
    assert.equal((edge.style as { fill: string }).fill, 'accent')
    assert.equal(textOf(frame(canvas, 2, 'entry.blocks.1.label')!), 'An analogy')
  })

  test('the page lead is the page lead field, else the first section header lead', ({ assert }) => {
    const own = withBlocks({ lead: 'Own lead.' }, SAMPLE_CONTINUATION.blocks)
    assert.equal(textOf(frame(own, 2, 'entry.lead')!), 'Own lead.')
    const hoisted = sample()
    assert.equal(
      textOf(frame(hoisted, 2, 'entry.lead')!),
      (SAMPLE_CONTINUATION.blocks[0] as { lead: string }).lead
    )
    assert.notExists(frame(hoisted, 2, 'entry.blocks.1.lead'))
    const none = withBlocks({}, SAMPLE_CONTINUATION.blocks.slice(1))
    assert.notExists(frame(none, 2, 'entry.lead'))
  })

  test('the continuation keeps the entry header slots and numbers its blocks', ({ assert }) => {
    const canvas = sample()
    for (const slot of ['entry.title', 'entry.section_label', 'entry.blocks.1.title'])
      assert.exists(frame(canvas, 2, slot), slot)
    assert.notExists(frame(canvas, 2, 'entry.intro'))
    assert.equal(textOf(frame(canvas, 2, 'entry.section_number')!), '01')
    assert.equal(textOf(frame(canvas, 2, 'entry.section_label')!), SAMPLE_CONTINUATION.category)
  })

  /** The lowest edge of the block area, in points. */
  const bottomOf = (canvas: CanvasDocument) =>
    Math.max(
      ...canvas.sheets[2].frames
        .filter((f) => f.geo.y >= pt(CONT.top - 1) && f.geo.y < pt(FOOTER.y - 1))
        .map((f) => (f.geo.y + f.geo.h) / PT)
    )

  test('the blocks of the sample reach the foot of the page, within a point of CONT.bottom', ({
    assert,
  }) => {
    assert.approximately(bottomOf(sample()), CONT.bottom, 1.5)
  })

  test('a page of nine blocks never runs past CONT.bottom', ({ assert }) => {
    const blocks = Array.from({ length: 9 }, (_, i) => SAMPLE_CONTINUATION.blocks[i % 7])
    const canvas = composePortfolio({
      ...SAMPLE,
      entries: [
        {
          ...SAMPLE.entries[0],
          page: {
            ...SAMPLE.entries[0].page,
            continuations: [{ ...SAMPLE_CONTINUATION, blocks }],
          },
        },
      ],
    })
    assert.isAtMost(bottomOf(canvas), CONT.bottom + 1.5)
  })

  test('no continuation frame is a figure label', ({ assert }) => {
    const canvas = composePortfolio({ ...SAMPLE, entries: [withImages(2)] })
    for (const f of canvas.sheets[2].frames) assert.isFalse(f.id.endsWith('figure-label'), f.id)
  })

  test('frames sit inside the page and nothing but the footer is over the footer', ({ assert }) => {
    for (const canvas of [sample(), composePortfolio({ ...SAMPLE, entries: [withImages(4)] })]) {
      for (const f of canvas.sheets[2].frames) {
        if (f.kind === 'art') continue
        assert.isAtLeast(f.geo.x, 0, f.id)
        assert.isAtLeast(f.geo.y, 0, f.id)
        assert.isAtMost(f.geo.x + f.geo.w, pt(PAGE.w) + 1, f.id)
        assert.isAtMost(f.geo.y + f.geo.h, pt(PAGE.h) + 1, f.id)
        if (!/-entry-(doctitle|pagecounter)$/.test(f.id))
          assert.isAtMost(f.geo.y + f.geo.h, pt(FOOTER.y) + 1, `${f.id} reaches the footer`)
      }
    }
  })

  const figurePage = () => ({
    ...SAMPLE_CONTINUATION,
    blocks: [
      ...SAMPLE_CONTINUATION.blocks.slice(0, 4),
      { type: 'figure' as const, caption: 'The review screen as tested' },
    ],
  })
  const withFigure = (entry: Partial<EntryInput>) =>
    composePortfolio({
      ...SAMPLE,
      entries: [
        {
          ...SAMPLE.entries[0],
          page: { ...SAMPLE.entries[0].page, continuations: [figurePage()] },
          sampleFigure: false,
          ...entry,
        },
      ],
    })

  test('a figure block draws the real pictures and is dropped without any', ({ assert }) => {
    const imageFrames = (c: CanvasDocument) => c.sheets[2].frames.filter((f) => f.kind === 'image')
    assert.lengthOf(imageFrames(withFigure({ images: imagesOf(1) })), 0)
    for (const n of [1, 2]) assert.lengthOf(imageFrames(withFigure({ images: imagesOf(n + 1) })), n)
    // More than two pictures: two are drawn.
    assert.lengthOf(imageFrames(withFigure({ images: imagesOf(5) })), 2)
  })

  test('the continuation figure takes real pictures only, never the brief’s and never an illustration', ({
    assert,
  }) => {
    const entry: Partial<EntryInput> = {
      images: [
        { imageId: 'brief-pic', alt: 'On the brief' },
        { imageId: 'ai', alt: 'Generated', generated: true },
        { imageId: 'real', alt: 'Real' },
      ],
    }
    const ids = (c: CanvasDocument) =>
      c.sheets[2].frames.flatMap((f) => (f.kind === 'image' ? [f.imageId] : []))
    assert.deepEqual(ids(withFigure(entry)), ['real'])
    assert.deepEqual(
      ids(withFigure({ ...entry, continuationImages: [{ imageId: 'x', alt: 'X' }] })),
      ['x']
    )
  })

  test('a document with continuations goes cover, brief, continuation, sources and parses', ({
    assert,
  }) => {
    const canvas = composePortfolio({ ...SAMPLE, entries: [SAMPLE.entries[0], SAMPLE.entries[0]] })
    assert.deepEqual(kinds(canvas), ['cover', 'brief', 'entry', 'brief', 'entry', 'sources'])
    assert.isTrue(parseCanvas(canvas).ok)
    assert.equal(textOf(frame(canvas, 4, 'entry.section_number')!), '02')
  })

  test('appendix numbers equal the superscripts across brief and continuation', ({ assert }) => {
    const canvas = sample()
    const body = canvas.sheets.slice(0, -1)
    const numbers = citationNumbers(body)
    const onContinuation = citationNumbers([continuation()])
    assert.isAbove(onContinuation.size, 0)
    // A document cited only on the continuation page is still numbered and listed.
    const printed = canvas.sheets
      .at(-1)!
      .frames.filter((f) => f.id.endsWith('-number'))
      .map((f) => Number(textOf(f)))
    assert.deepEqual(
      printed,
      [...new Set(numbers.values())].sort((a, b) => a - b)
    )
    for (const id of onContinuation.keys()) assert.isTrue(numbers.has(id))
    // The superscripts the continuation prints use the document-wide numbers.
    const reps = representatives(SAMPLE.entries, SAMPLE.sources)
    const continuationDocs = new Set(
      continuationChunks(SAMPLE_CONTINUATION).map((c) => SAMPLE.sources.get(c)!.fileName)
    )
    for (const doc of continuationDocs) assert.isTrue(numbers.has(reps.get(doc)!))
  })
})
