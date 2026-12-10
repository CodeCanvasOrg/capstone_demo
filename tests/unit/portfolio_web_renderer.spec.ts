import { test } from '@japa/runner'
import {
  PORTFOLIO_WEB_RENDERER_VERSION,
  renderPortfolioWebHtml,
  type PortfolioWebInput,
} from '#services/exports/portfolio_web_renderer'
import { coverFromCanvas, editedExceptCover } from '#services/exports/portfolio_web_content'
import { runningFooter } from '#services/canvas/portfolio/portfolio_regenerate'
import {
  SAMPLE,
  SAMPLE_CONTINUATION,
  SAMPLE_SOURCES,
} from '../../shared/canvas/portfolio/sample.ts'
import { composePortfolio } from '../../shared/canvas/portfolio/compose.ts'
import { walkNodes, type CanvasDocument } from '../../shared/canvas/model.ts'
import { STAT_TONE_COLOR, COLORS } from '../../shared/canvas/portfolio/tokens.ts'
import type { ContinuationPage } from '../../shared/canvas/portfolio/content.ts'
import { getBrandKit } from '../../shared/layout/brand.ts'

/** Adds a word to the first text frame of a sheet, in place. */
function retext(sheet: CanvasDocument['sheets'][number]) {
  const frame = sheet.frames.find((f) => f.kind === 'text') as { doc: unknown[] }
  walkNodes(frame.doc, (node) => {
    const text = node as { type: string; text?: string }
    if (text.type === 'text') text.text = `${text.text} (edited)`
  })
}

const brand = getBrandKit('portfolio')!
const entry = { page: SAMPLE.entries[0].page }
const picture = {
  src: `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')}`,
  alt: 'A <real> picture',
}

const page = (title: string, extra: Partial<ContinuationPage> = {}): ContinuationPage => ({
  ...SAMPLE_CONTINUATION,
  title,
  ...extra,
})

const withContinuations = (continuations: ContinuationPage[], images = false) => ({
  ...entry,
  page: { ...entry.page, continuations },
  ...(images ? { images: [{ ...picture, generated: true }, picture] } : { images: [] }),
})

const input = (entries: PortfolioWebInput['entries']): PortfolioWebInput => ({
  cover: SAMPLE.cover,
  entries,
  sources: SAMPLE_SOURCES,
  footer: SAMPLE.footer,
})

const three = [
  page('Page two', { lead: 'Lead of page two.' }),
  page('Page three', { lead: 'Lead of page three.' }),
  page('Page four', { lead: undefined }),
]

test.group('Portfolio web renderer', () => {
  test('the cover is a hero with its facts, and every entry has a brief and a navigation link', async ({
    assert,
  }) => {
    const html = await renderPortfolioWebHtml(input([withContinuations([])]), brand)
    assert.include(html, '<h1>Designing the next chapter of public services</h1>')
    assert.include(html, 'Selected project portfolio')
    assert.include(html, 'Alex Morgan')
    assert.include(html, 'href="#entry-1"')
    assert.include(html, 'Automating customs documentation with local AI')
    assert.include(html, 'The challenge')
    assert.include(html, 'Review and export')
    assert.include(html, 'Talk to our team')
    assert.include(html, `content="${PORTFOLIO_WEB_RENDERER_VERSION}"`)
    assert.include(html, 'name="viewport"')
  })

  test('an entry without continuation pages has a brief only', async ({ assert }) => {
    const html = await renderPortfolioWebHtml(input([withContinuations([])]), brand)
    assert.notInclude(html, 'class="cont"')
    assert.include(html, 'id="entry-1-brief"')
  })

  test('every continuation page of an entry shows its headline, lead, stats, callout and table', async ({
    assert,
  }) => {
    const html = await renderPortfolioWebHtml(input([withContinuations(three)]), brand)
    assert.lengthOf(html.match(/<article class="cont"/g) ?? [], 3)
    for (const title of ['Page two', 'Page three', 'Page four'])
      assert.include(html, `>${title}</h3>`)
    assert.include(html, 'Lead of page two.')
    assert.include(html, 'Lead of page three.')
    // A page without its own lead takes the lead of its first section header.
    assert.include(html, 'The prototype was tried with the people who prepare declarations')
    assert.lengthOf(html.match(/class="stats"/g) ?? [], 3)
    assert.include(html, '4 of 5')
    assert.include(html, 'participants completed the task unaided')
    assert.lengthOf(html.match(/<aside class="callout"/g) ?? [], 3)
    assert.include(html, 'Key insight')
    assert.include(html, 'Every participant checked the extracted fields')
    assert.lengthOf(html.match(/<table>/g) ?? [], 3)
    assert.include(html, 'Manual process')
    assert.include(html, 'Reviewer confirms each field first')
    assert.include(html, 'What the research found')
    assert.include(html, 'Validate accessibility with service users')
    // Never cut: all four lessons print.
    for (const lesson of SAMPLE_CONTINUATION.blocks.filter((b) => b.type === 'bulletList'))
      for (const item of lesson.type === 'bulletList' ? lesson.items : [])
        assert.include(html, item)
  })

  test('stat figures carry a tone class and the design colours', async ({ assert }) => {
    const html = await renderPortfolioWebHtml(input([withContinuations([page('P')])]), brand)
    assert.include(html, 'class="stat tone-positive"')
    assert.include(html, 'class="stat tone-neutral"')
    assert.include(html, 'class="stat tone-negative"')
    assert.include(html, `.tone-negative .v{color:${COLORS[STAT_TONE_COLOR.negative]}}`)
    assert.include(html, `.tone-positive .v{color:${COLORS[STAT_TONE_COLOR.positive]}}`)
    assert.include(html, 'repeat(2,minmax(0,1fr))')
  })

  test('a citation on a big figure sits in its caption, never in the figure', async ({
    assert,
  }) => {
    const blocks = [
      {
        type: 'statRow' as const,
        items: [
          {
            value: '173',
            label: 'files processed',
            evidence: 'measured' as const,
            chunks: ['sample-r01'],
          },
          {
            value: '4 of 5',
            label: 'completed unaided',
            evidence: 'measured' as const,
            chunks: [],
          },
        ],
      },
      {
        type: 'keyFigure' as const,
        value: '97%',
        label: 'fewer errors',
        evidence: 'estimated' as const,
        chunks: ['sample-r01'],
      },
    ]
    const html = await renderPortfolioWebHtml(
      input([withContinuations([page('P', { lead: 'L', blocks })])]),
      brand
    )
    const sup = 'sup class="ref"'
    const stats = [...html.matchAll(/<p class="v">([\s\S]*?)<\/p><p class="c">([\s\S]*?)<\/p>/g)]
    assert.isAtLeast(stats.length, 2)
    for (const [, value] of stats) assert.notInclude(value, sup)
    assert.include(stats[0][2], sup)
    assert.notInclude(stats[1][2], sup)
    const kv = html.match(/<p class="kv">([\s\S]*?)<\/p><div><p class="kl">([\s\S]*?)<\/p>/)!
    assert.notInclude(kv[1], sup)
    assert.include(kv[2], sup)
  })

  test('a stat grid uses the same column count as the PDF', async ({ assert }) => {
    const row = (n: number) => ({
      type: 'statRow' as const,
      items: Array.from({ length: n }, (_, i) => ({
        value: `${i + 1}`,
        label: `Figure ${i + 1}`,
        tone: 'neutral' as const,
        evidence: 'measured' as const,
        chunks: [],
      })),
    })
    const cols = async (n: number) => {
      const html = await renderPortfolioWebHtml(
        input([withContinuations([page('P', { lead: 'L', blocks: [row(n)] })])]),
        brand
      )
      return html.match(/class="stats" style="--n:(\d+)"/)?.[1]
    }
    assert.equal(await cols(6), '3')
    assert.equal(await cols(8), '4')
    assert.equal(await cols(3), '3')
  })

  test('steps are a numbered table, cards and columns stack, every other block keeps its text', async ({
    assert,
  }) => {
    const blocks = [
      {
        type: 'steps' as const,
        title: 'Top changes',
        items: [1, 2, 3, 4, 5].map((n) => ({ title: `Step ${n}`, body: `Body ${n}`, chunks: [] })),
      },
      {
        type: 'cards' as const,
        title: 'Cards',
        items: ['A', 'B', 'C'].map((n) => ({
          title: `Card ${n}`,
          body: `Card body ${n}`,
          chunks: [],
        })),
      },
      {
        type: 'quote' as const,
        tone: 'yellow' as const,
        kind: 'quote' as const,
        text: 'Said it',
        attribution: 'A client',
        chunks: [],
      },
      {
        type: 'keyFigure' as const,
        value: '97%',
        label: 'fewer errors',
        evidence: 'estimated' as const,
        chunks: [],
      },
      { type: 'cta' as const, text: 'Call us', button: 'Go' },
    ]
    const html = await renderPortfolioWebHtml(
      input([withContinuations([page('P', { lead: 'L', blocks })])]),
      brand
    )
    assert.lengthOf(html.match(/<ol class="steps">/g) ?? [], 1)
    for (let n = 1; n <= 5; n++) assert.include(html, `<span class="t">Step ${n}</span>`)
    assert.include(html, 'Card body C')
    assert.include(html, 'In their words')
    assert.include(html, '“Said it”')
    assert.include(html, '— A client')
    assert.include(html, 'Estimated')
    assert.include(html, 'Call us')
    assert.match(
      html,
      /max-width:40rem\)\{[\s\S]*\.cards,[^{]*\{grid-template-columns:minmax\(0,1fr\)\}/
    )
  })

  test('there is no script, no remote reference and an own CSP', async ({ assert }) => {
    const html = await renderPortfolioWebHtml(input([withContinuations(three, true)]), brand, {
      preview: true,
    })
    assert.notMatch(html, /<script/i)
    assert.notMatch(html, /\son[a-z]+=/i)
    assert.notMatch(html, /(src|href)="https?:/i)
    assert.include(html, "default-src 'none'")
    assert.include(html, 'PREVIEW · NOT APPROVED FOR FINAL EXPORT')
  })

  test('the draft banner is for previews only', async ({ assert }) => {
    const final = await renderPortfolioWebHtml(input([withContinuations([])]), brand)
    assert.notInclude(final, 'PREVIEW')
    const draft = await renderPortfolioWebHtml(input([withContinuations([])]), brand, {
      preview: true,
    })
    assert.include(draft, 'PREVIEW · NOT APPROVED FOR FINAL EXPORT')
  })

  test('text from the model is escaped', async ({ assert }) => {
    const hostile = '<img src=x onerror=alert(1)> & "quoted"'
    const page2 = page('P', {
      title: hostile,
      lead: hostile,
      category: hostile,
      blocks: [
        {
          type: 'callout',
          tone: 'yellow',
          kind: 'insight',
          label: hostile,
          text: hostile,
          chunks: [],
        },
        { type: 'bulletList', title: hostile, items: [hostile, hostile, hostile], chunks: [] },
      ],
    })
    const withHostileBrief = {
      ...withContinuations([page2]),
      page: { ...entry.page, headline: hostile, continuations: [page2] },
    }
    const html = await renderPortfolioWebHtml(
      { ...input([withHostileBrief]), cover: { ...SAMPLE.cover, title: hostile, meta: [] } },
      brand
    )
    assert.notInclude(html, '<img src=x')
    assert.include(html, '&lt;img src=x onerror=alert(1)&gt; &amp; &quot;quoted&quot;')
  })

  test('citations are superscript links to a sources section that lists each document once', async ({
    assert,
  }) => {
    const html = await renderPortfolioWebHtml(input([withContinuations(three)]), brand)
    const links = [...html.matchAll(/<sup class="ref"><a href="#src-(\d+)"/g)].map((m) => m[1])
    assert.isAbove(links.length, 4)
    const sources = html.slice(html.indexOf('id="sources"'))
    for (const n of new Set(links)) assert.include(sources, `id="src-${n}"`)
    assert.lengthOf(sources.match(/<li id="src-/g) ?? [], 4)
    assert.include(sources, 'Moderated usability study')
    assert.include(sources, 'Pages 4–6 · sessions T01–T05')
    assert.include(sources, '01 · Automating customs documentation')
    assert.include(html, 'href="#sources"')
    // The first cited document takes number 1, in reading order, as on the PDF.
    assert.equal(links[0], '3')
    assert.include(links, '1')
  })

  test('a portfolio without citations has no sources section', async ({ assert }) => {
    const bare = {
      ...entry,
      images: [],
      page: {
        ...entry.page,
        results: [],
        challenge: { text: 'c', chunks: [] },
        solution: { text: 's', chunks: [] },
        steps: [],
        capabilities: [],
        continuations: [],
      },
    }
    const html = await renderPortfolioWebHtml(input([bare]), brand)
    assert.notInclude(html, 'id="sources"')
    assert.notInclude(html, 'class="ref"')
  })

  test('pictures show where the PDF has them: the brief figure, and the first continuation page only', async ({
    assert,
  }) => {
    const figured = page('P', {
      lead: 'L',
      blocks: [
        { type: 'figure', caption: 'The prototype in use' },
        ...SAMPLE_CONTINUATION.blocks.slice(1, 2),
      ],
    })
    const none = page('Q', {
      lead: 'L',
      blocks: [{ type: 'figure', caption: 'Not shown' }, ...SAMPLE_CONTINUATION.blocks.slice(1, 2)],
    })
    const html = await renderPortfolioWebHtml(
      input([withContinuations([figured, none], true)]),
      brand
    )
    assert.include(html, 'AI-generated illustration')
    assert.include(html, 'alt="A &lt;real&gt; picture"')
    assert.include(html, '<figcaption>The prototype in use</figcaption>')
    assert.notInclude(html, 'Not shown')
    assert.lengthOf(html.match(/<img /g) ?? [], 2)
  })

  test('an image that is not embedded is never requested', async ({ assert }) => {
    const remote = { src: 'https://example.com/a.png', alt: 'remote' }
    const html = await renderPortfolioWebHtml(
      input([{ ...withContinuations([]), images: [remote] }]),
      brand
    )
    assert.notInclude(html, 'example.com')
  })

  test('several entries each get a section and a navigation link', async ({ assert }) => {
    const second = {
      ...withContinuations([page('Only page')]),
      page: { ...entry.page, title: 'Second entry', continuations: [page('Only page')] },
    }
    const html = await renderPortfolioWebHtml(input([withContinuations(three), second]), brand)
    assert.include(html, 'href="#entry-2"')
    assert.include(html, 'id="entry-2"')
    assert.lengthOf(html.match(/<article class="cont"/g) ?? [], 4)
  })

  test('the cover is read from the saved canvas, so an edit shows', async ({ assert }) => {
    const canvas = composePortfolio(SAMPLE)
    const cover = coverFromCanvas(canvas, { title: 'Stored', subtitle: 'Stored subtitle' })
    assert.equal(cover.title.replaceAll('\n', ' '), SAMPLE.cover.title.replaceAll('\n', ' '))
    assert.lengthOf(cover.meta, 3)
    assert.equal(cover.meta[1].value, 'Alex Morgan')
    const empty = coverFromCanvas({ ...canvas, sheets: [] }, { title: 'Stored', subtitle: 'S' })
    assert.equal(empty.title, 'Stored')
    assert.deepEqual(empty.meta, [])
  })

  test('a canvas edited only on the cover is not edited beyond it; a body change is', async ({
    assert,
  }) => {
    const generated = composePortfolio(SAMPLE)
    assert.isFalse(editedExceptCover(generated, structuredClone(generated)))

    const cover = structuredClone(generated)
    retext(cover.sheets[0])
    assert.notDeepEqual(cover, generated)
    assert.isFalse(editedExceptCover(cover, generated))

    const body = structuredClone(generated)
    retext(body.sheets[1])
    assert.isTrue(editedExceptCover(body, generated))
  })

  test('a cover-only edit keeps the structured page and the running footer the PDF prints', ({
    assert,
  }) => {
    const generated = composePortfolio(SAMPLE)
    assert.equal(runningFooter(generated), SAMPLE.footer)
    const cover = structuredClone(generated)
    retext(cover.sheets[0])
    assert.isFalse(editedExceptCover(cover, generated))
    assert.equal(runningFooter(cover), SAMPLE.footer)
  })

  test('the footer shows the title once without a running footer, and both with one', async ({
    assert,
  }) => {
    const title = SAMPLE.cover.title.replaceAll('\n', ' ')
    const foot = (html: string) =>
      html.match(/<footer class="foot">([\s\S]*?)<\/footer>/)?.[1] ?? ''
    const bare = {
      cover: SAMPLE.cover,
      entries: [withContinuations([])],
      sources: SAMPLE_SOURCES,
    }
    const without = await renderPortfolioWebHtml(bare, brand)
    assert.equal(foot(without).split(title).length - 1, 1)
    assert.notInclude(foot(without), SAMPLE.footer)

    const withFooter = await renderPortfolioWebHtml(input([withContinuations([])]), brand)
    assert.include(foot(withFooter), `<span>${SAMPLE.footer}</span>`)
    assert.include(foot(withFooter), `<span>${title}</span>`)

    const same = await renderPortfolioWebHtml({ ...bare, footer: title }, brand)
    assert.equal(foot(same).split(title).length - 1, 1)
  })
})
