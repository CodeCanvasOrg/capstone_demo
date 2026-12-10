import type { BrandKit } from '../../../shared/layout/brand.ts'
import {
  metaFields,
  splitLead,
  cardCols,
  type Block,
  type CalloutBlock,
  type CardsBlock,
  type ComparisonBlock,
  type StatRowBlock,
  type StepsBlock,
} from '../../../shared/canvas/portfolio/blocks.ts'
import {
  locatorOf,
  two,
  type CoverInput,
  type SourceInfo,
} from '../../../shared/canvas/portfolio/compose.ts'
import { FOOTNOTE_MARKS, TAG_LABEL } from '../../../shared/canvas/portfolio/compose_brief.ts'
import {
  continuationsOf,
  type BriefPage,
  type ContinuationPage,
  type EntryPage,
} from '../../../shared/canvas/portfolio/content.ts'
import {
  COLORS,
  ILLUSTRATION_LABEL,
  hexagonsSvg,
  STAT_TONE_COLOR,
  type StatTone,
} from '../../../shared/canvas/portfolio/tokens.ts'
import { esc } from '#services/exports/client_blocks'
import { fontFaces } from '#services/exports/layout_renderer'

/**
 * The web page of a canvas portfolio: the structured content the portfolio pipeline wrote (a cover,
 * each entry's brief and continuation pages, the sources), laid out as one responsive,
 * self-contained HTML file in the navy and gold design of the PDF. It is a pure function of that
 * content: nothing is read, fetched or cut. A web page has no page limit, so every heading,
 * paragraph, figure and source is shown.
 *
 * The file loads nothing: fonts and images are inlined, there is no script, and its own CSP blocks
 * remote requests. Every value written is escaped, or comes from a fixed vocabulary.
 */
export const PORTFOLIO_WEB_RENDERER_VERSION = 'portfolio-web-1'

/** A picture already embedded as a `data:image/...` URL. */
export type WebImage = { src: string; alt: string; generated?: boolean }

export type PortfolioWebEntry = {
  page: EntryPage
  /** The brief's figure is the first; the others may appear on the first continuation page. */
  images?: WebImage[]
  /** Pictures for the first continuation page when chosen separately; by default the brief's spare ones. */
  continuationImages?: WebImage[]
}

export type PortfolioWebInput = {
  cover: CoverInput
  entries: PortfolioWebEntry[]
  /** Every chunk an entry may cite, by id. */
  sources: ReadonlyMap<string, SourceInfo>
  /** The running title of the PDF's footer; the page footer repeats it. */
  footer?: string
}

export type PortfolioWebOptions = {
  /** Draft banner: the page is not approved for final export. */
  preview?: boolean
  /** A short line under the banner of a preview (for example, that the canvas was edited). */
  notice?: string
  /** The page `<title>`; the cover title by default. */
  title?: string
}

// ------------------------------------------------------------------- citations

/**
 * Numbers the cited documents the way the PDF does: one number per source document, in reading
 * order. The page is written front to back, so the first mention takes the next number.
 */
class References {
  private numbers = new Map<string, number>()
  private chunks = new Map<string, string[]>()
  private owner = new Map<string, number>()
  entry = 0
  private sources: ReadonlyMap<string, SourceInfo>
  constructor(sources: ReadonlyMap<string, SourceInfo>) {
    this.sources = sources
  }

  /** Superscript links for the documents the chunks belong to; `firstOnly` shows the first document only. */
  mark(chunks: readonly string[] = [], firstOnly = false) {
    const docs: string[] = []
    for (const id of chunks) {
      const info = this.sources.get(id)
      if (!info) continue
      const list = this.chunks.get(info.fileName) ?? []
      if (!list.includes(id)) list.push(id)
      this.chunks.set(info.fileName, list)
      if (!docs.includes(info.fileName)) docs.push(info.fileName)
    }
    const shown = docs.slice(0, firstOnly ? 1 : undefined).map((name) => {
      if (!this.numbers.has(name)) {
        this.numbers.set(name, this.numbers.size + 1)
        this.owner.set(name, this.entry)
      }
      const n = this.numbers.get(name)!
      return `<a href="#src-${n}" aria-label="Source ${n}">${n}</a>`
    })
    return shown.length ? `<sup class="ref">${shown.join(', ')}</sup>` : ''
  }

  /** The cited documents under the entry that first cited them, in number order. */
  groups() {
    const out = new Map<number, { number: number; name: string; locator: string }[]>()
    for (const [name, number] of this.numbers) {
      const infos = (this.chunks.get(name) ?? []).map((id) => this.sources.get(id)!)
      const list = out.get(this.owner.get(name)!) ?? []
      list.push({ number, name: stripExtension(name), locator: locatorOf(infos).locator })
      out.set(this.owner.get(name)!, list)
    }
    return [...out.entries()]
      .sort(([a], [b]) => a - b)
      .map(([entry, refs]) => ({ entry, refs: refs.sort((a, b) => a.number - b.number) }))
  }

  get count() {
    return this.numbers.size
  }
}

const stripExtension = (name: string) => name.replace(/\.[A-Za-z0-9]{2,4}$/, '').replace(/_/g, ' ')

// --------------------------------------------------------------------- helpers

/** Paragraph text may carry hard line breaks from the writer; the web wraps by itself. */
const oneLine = (value: string) => value.replace(/\s*\n\s*/g, ' ').trim()

const image = (img: WebImage) =>
  img.src.startsWith('data:image/')
    ? `<img src="${esc(img.src)}" alt="${esc(img.alt)}" loading="lazy" />`
    : ''

/** Evidence tag: always visible text, never only a colour. */
const pill = (evidence: string, mark = '') =>
  `<span class="pill">${esc(TAG_LABEL[evidence] ?? String(evidence))}${mark ? ` <span aria-hidden="true">${esc(mark)}</span>` : ''}</span>`

const heading = (value: string | undefined, label?: string) =>
  value ? `${label ? `<p class="label-eyebrow">${esc(label)}</p>` : ''}<h4>${esc(value)}</h4>` : ''

// ---------------------------------------------------------------------- blocks

type Draw = { refs: References; images: WebImage[] }

function stats(b: StatRowBlock, d: Draw) {
  const n = Math.min(b.items.length, 4)
  return `<div class="stats" style="--n:${n}">${b.items
    .map((item) => {
      const tone = (item.tone as StatTone | undefined) ?? 'neutral'
      return `<div class="stat tone-${tone}"><p class="v">${esc(item.value)}${d.refs.mark(item.chunks, true)}</p><p class="c">${esc(item.label)}</p></div>`
    })
    .join('')}</div>`
}

function steps(b: StepsBlock, d: Draw) {
  return `${heading(b.title)}<ol class="steps">${b.items
    .map(
      (item, i) =>
        `<li><span class="n">${i + 1}</span><span class="t">${esc(item.title)}</span><span class="d">${esc(item.body)}${d.refs.mark(item.chunks)}</span></li>`
    )
    .join('')}</ol>`
}

function cards(b: CardsBlock, d: Draw) {
  return `${heading(b.title)}<div class="cards" style="--n:${cardCols(b.items.length)}">${b.items
    .map(
      (item) =>
        `<article class="card"><h5>${esc(item.title)}</h5><p>${esc(item.body)}${d.refs.mark(item.chunks)}</p></article>`
    )
    .join('')}</div>`
}

function callout(b: CalloutBlock, d: Draw) {
  const quote = b.kind === 'quote'
  const label = b.label || (quote ? 'In their words' : 'Key insight')
  const text = quote && !/^["“]/.test(b.text) ? `“${b.text}”` : b.text
  return `<aside class="callout${quote ? ' quote' : ''}"><p class="cl">${esc(label)}</p><p class="ct">${esc(text)}${d.refs.mark(b.chunks)}</p>${
    b.attribution ? `<p class="attr">— ${esc(b.attribution)}</p>` : ''
  }</aside>`
}

function comparison(b: ComparisonBlock, d: Draw) {
  const last = b.rows.length - 1
  return `${heading(b.title)}<div class="tbl" role="region" aria-label="${esc(b.title ?? 'Comparison')}" tabindex="0"><table><thead><tr>${b.columns
    .map((c) => `<th scope="col">${esc(c)}</th>`)
    .join('')}</tr></thead><tbody>${b.rows
    .map(
      (row, r) =>
        `<tr>${row.cells
          .map((cell, k) =>
            k
              ? `<td>${esc(cell)}${r === last && k === row.cells.length - 1 ? d.refs.mark(b.chunks) : ''}</td>`
              : `<th scope="row">${esc(cell)}</th>`
          )
          .join('')}</tr>`
    )
    .join('')}</tbody></table></div>`
}

/** One block in the light style of the continuation page. Blocks the PDF would drop for want of a picture are skipped. */
function renderBlock(block: Block, d: Draw): string {
  switch (block.type) {
    case 'sectionHeader':
      return `<div class="sh">${heading(block.title, block.label)}${
        block.lead ? `<p class="lead2">${esc(block.lead)}</p>` : ''
      }</div>`
    case 'statRow':
      return stats(block, d)
    case 'twoColumn':
      return `<div class="cols2">${block.columns
        .map(
          (col) =>
            `<div class="col"><h5>${esc(col.label)}</h5><p>${esc(col.text)}${d.refs.mark(col.chunks)}</p></div>`
        )
        .join('')}</div>`
    case 'steps':
    case 'howItWorks':
      return steps(
        {
          ...block,
          title: block.title || (block.type === 'howItWorks' ? 'How it works' : undefined),
        },
        d
      )
    case 'cards':
    case 'audience':
    case 'features':
      return cards(block, d)
    case 'callout':
    case 'quote':
      return callout(block, d)
    case 'comparison':
      return comparison(block, d)
    case 'bulletList':
    case 'whatThisEnables':
      return `${heading(block.title || (block.type === 'whatThisEnables' ? 'What this enables' : undefined))}<ul class="dots">${block.items
        .map(
          (item, i) =>
            `<li>${esc(item)}${i === block.items.length - 1 ? d.refs.mark(block.chunks) : ''}</li>`
        )
        .join('')}</ul>`
    case 'figure': {
      const pictures = d.images.map(image).filter(Boolean).slice(0, 2)
      return pictures.length
        ? `<figure class="fig n${pictures.length}"><div class="pics">${pictures.join('')}</div><figcaption>${esc(block.caption)}</figcaption></figure>`
        : ''
    }
    case 'roadmap':
    case 'availability':
      return `<div class="road"><p class="rl">${esc(block.label ?? (block.type === 'availability' ? 'Availability' : 'Next steps'))}</p><p>${esc(block.text)}</p></div>`
    case 'cta':
      return `<div class="cta"><p>${esc(block.text)}</p><span class="btn">${esc(block.button)}</span></div>`
    case 'plainAbstract':
      return `<div class="abstract"><p class="cl">${esc(block.label ?? 'In plain language')}</p><p>${esc(block.text)}${d.refs.mark(block.chunks)}</p></div>`
    case 'researchMeta': {
      const fields = metaFields(block)
      return `<dl class="meta">${fields
        .map(
          (f, i) =>
            `<div><dt>${esc(f.label)}</dt><dd>${esc(String(f.value))}${i === fields.length - 1 ? d.refs.mark(block.chunks) : ''}</dd></div>`
        )
        .join('')}</dl>`
    }
    case 'keyFigure':
      return `<div class="keyfig"><p class="kv">${esc(block.value)}${d.refs.mark(block.chunks, true)}</p><div><p class="kl">${esc(block.label)}</p>${pill(block.evidence)}</div></div>`
    case 'metricVsBaseline':
      return `<div class="metric"><p class="cl">${esc(block.metric)}</p><div class="pair"><div><p class="v">${esc(block.value)}${d.refs.mark(block.chunks, true)}</p><p class="c">This work</p></div><div><p class="v">${esc(block.baseline)}</p><p class="c">${esc(block.baselineLabel ?? 'Baseline')}</p></div></div>${pill(block.evidence)}</div>`
    case 'newsSummary':
      return `<div class="news">${block.date ? `<p class="cl">${esc(block.date)}</p>` : ''}<p>${esc(block.sentences.join(' '))}${d.refs.mark(block.chunks)}</p></div>`
  }
}

// ----------------------------------------------------------------------- pages

/** The pictures of an entry's first continuation page: real ones, never the brief's own figure. */
const spareImages = (entry: PortfolioWebEntry) =>
  (entry.continuationImages ?? (entry.images ?? []).slice(1)).filter((i) => !i.generated)

function continuation(
  page: ContinuationPage,
  index: number,
  pictures: WebImage[],
  refs: References,
  id: string
) {
  const { lead, blocks } = splitLead(page)
  return `<div class="wrap"><article class="cont" id="${id}" aria-labelledby="${id}-h"><header class="ph"><p class="tag"><span class="chip">${two(index)}</span><span class="eyebrow">${esc(page.category)}</span></p><h3 id="${id}-h">${esc(page.title)}</h3><span class="rule" aria-hidden="true"></span>${
    lead ? `<p class="lead">${esc(lead)}</p>` : ''
  }</header><div class="blocks">${blocks
    .map((b) => renderBlock(b, { refs, images: pictures }))
    .filter(Boolean)
    .map((html) => `<div class="blk">${html}</div>`)
    .join('')}</div></article></div>`
}

/** Symbols tie a caveat to the result whose evidence is not measured, as on the PDF brief. */
function resultMarks(page: BriefPage) {
  const notes = page.footnotes.filter((f) => f.text.trim())
  const marks = new Map<number, string>()
  let next = 0
  page.results.forEach((r, i) => {
    if (r.evidence === 'measured') return
    if (next < notes.length && FOOTNOTE_MARKS[next]) marks.set(i, FOOTNOTE_MARKS[next])
    next++
  })
  return { notes, marks }
}

function brief(entry: PortfolioWebEntry, index: number, refs: References, id: string): string {
  const page = entry.page
  const figure = entry.images?.find((i) => i.src.startsWith('data:image/'))
  const { notes, marks } = resultMarks(page)
  const noted = notes.map((f, i) => {
    const mark = [...marks.values()][i]
    return `<p>${mark ? `<b>${esc(mark)}</b> ` : ''}${esc(f.text.trim())}</p>`
  })
  const results = page.results.length
    ? `<div class="band"><div class="wrap"><div class="results" style="--n:${Math.min(page.results.length, 4)}">${page.results
        .map(
          (r, i) =>
            `<div class="result"><p class="rv">${esc(r.value)}${refs.mark(r.chunks, true)}</p><p class="rlabel">${esc(r.label)}</p>${pill(r.evidence, marks.get(i))}</div>`
        )
        .join('')}</div></div></div>`
    : ''
  const part = (label: string, p: { text: string; chunks: string[] }) =>
    `<div class="col"><h4 class="sec">${label}</h4><p>${esc(p.text)}${refs.mark(p.chunks)}</p></div>`
  const challenge = part('The challenge', page.challenge)
  const solution = part('The solution', page.solution)
  const stepsHtml = page.steps.length
    ? `<ol class="bsteps">${page.steps
        .map(
          (s, i) =>
            `<li><span class="sn">${two(i + 1)}</span><h5>${esc(s.title)}</h5><p>${esc(s.body)}${refs.mark(s.chunks)}</p></li>`
        )
        .join('')}</ol>`
    : ''
  const caps = page.capabilities.length
    ? `<div class="cards" style="--n:${Math.min(page.capabilities.length, 3)}">${page.capabilities
        .map(
          (c) =>
            `<article class="card"><h5>${esc(c.title)}</h5><p>${esc(c.body)}${refs.mark(c.chunks)}</p></article>`
        )
        .join('')}</div>`
    : ''
  return `<div class="brief" id="${id}"><div class="bhero"><div class="wrap hero-grid${figure ? ' with-fig' : ''}"><div class="htext"><p class="tag"><span class="chip on-dark">${two(index)}</span><span class="eyebrow">Case study · ${esc(page.category)}</span></p><h2>${esc(page.headline)}</h2><p class="sub">${esc(page.subhead)}</p></div>${
    figure
      ? `<figure class="figcard">${image(figure)}${figure.generated ? `<figcaption>${esc(ILLUSTRATION_LABEL)}</figcaption>` : ''}</figure>`
      : ''
  }</div></div>${results}<div class="wrap"><div class="cols2 brief-cols">${challenge}${solution}</div>${stepsHtml}${caps}${
    page.roadmap?.trim()
      ? `<div class="road"><p class="rl">Roadmap</p><p>${esc(page.roadmap.trim())}</p></div>`
      : ''
  }${
    page.cta && (page.cta.text.trim() || page.cta.button.trim())
      ? `<div class="cta"><p>${esc(page.cta.text)}</p>${page.cta.button.trim() ? `<span class="btn">${esc(page.cta.button)}</span>` : ''}</div>`
      : ''
  }${noted.length ? `<div class="notes">${noted.join('')}</div>` : ''}</div></div>`
}

const css = (brand: BrandKit) => {
  const p = brand.palette
  const family = (weight: number) => brand.fonts.find((f) => f.weight === weight)?.family
  const display = brand.fonts.find((f) => f.family.endsWith('Display'))?.family
  const sans = family(400) ?? brand.fonts[0]?.family ?? 'Arial'
  const tones = (Object.entries(STAT_TONE_COLOR) as [StatTone, keyof typeof COLORS][])
    .map(
      ([tone, color]) =>
        `.tone-${tone} .v{color:${tone === 'neutral' ? 'var(--navy)' : COLORS[color]}}`
    )
    .join('\n')
  return `
:root{--navy:${p.primary};--gold:${p.accent};--gold-dark:${p.accentText};--paper:${p.surface};--muted:${p.muted};--bg:${p.background};--ink:${COLORS.black};--ink2:${COLORS.inkSecondary};--soft:${COLORS.light};--line:${COLORS.line};--pad:clamp(1.25rem,5vw,3.5rem)}
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0;font-family:"${sans}",system-ui,Arial,sans-serif;font-size:1rem;line-height:1.55;color:var(--ink);background:var(--bg);-webkit-font-smoothing:antialiased}
h1,h2,h3,h4,h5,p,ol,ul,dl,dd,figure{margin:0}
ul,ol{padding:0;list-style:none}
img{max-width:100%;height:auto;display:block}
a{color:inherit}
:focus-visible{outline:3px solid var(--gold);outline-offset:3px}
.wrap{max-width:68rem;margin:0 auto;padding-inline:var(--pad)}
.display,h1,h2,h3,.v,.rv,.kv{font-family:"${display ?? sans}","${sans}",system-ui,Arial,sans-serif}
.preview{position:sticky;top:0;z-index:20;margin:0;padding:.4rem var(--pad);background:#b42318;color:#fff;font-size:.75rem;font-weight:700;letter-spacing:.06em;text-align:center}
.notice{margin:0;padding:.5rem var(--pad);background:var(--paper);color:var(--ink2);font-size:.8125rem;text-align:center}

/* navigation */
.top{position:sticky;top:0;z-index:10;background:var(--navy);color:#fff}
.preview+.top{top:1.9rem}
.top .wrap{display:flex;align-items:center;gap:1.5rem;min-height:3.25rem}
.top .brand{font-weight:700;text-decoration:none;white-space:nowrap}
.top ul{display:flex;gap:1.25rem;margin-left:auto;overflow-x:auto;scrollbar-width:none;font-size:.8125rem;font-weight:600}
.top li a{display:flex;gap:.45rem;align-items:center;padding:.4rem 0;text-decoration:none;white-space:nowrap;color:var(--soft);border-bottom:2px solid transparent}
.top li a:hover{color:#fff;border-color:var(--gold)}
.top li b{color:var(--gold);font-weight:700}
.sec-anchor,.entry,.hero,#sources{scroll-margin-top:3.5rem}

/* cover */
.hero{position:relative;overflow:hidden;background:var(--navy);color:#fff;padding-block:clamp(4rem,10vw,8rem) clamp(3rem,7vw,5rem)}
.hero .art{position:absolute;right:-6%;top:-10%;width:min(52rem,90%);opacity:.5;pointer-events:none}
.hero .art svg{width:100%;height:auto;display:block}
.hero .wrap{position:relative}
.hero h1{margin-top:1.25rem;max-width:14ch;font-size:clamp(2.5rem,6vw + .5rem,5rem);font-weight:700;line-height:1.03;letter-spacing:-.03em;overflow-wrap:anywhere}
.hero .subtitle{margin-top:1.5rem;max-width:36rem;font-size:clamp(1.0625rem,.6vw + 1rem,1.25rem);line-height:1.45;color:var(--soft)}
.hero .rule{display:block;width:5.25rem;height:.25rem;margin-top:2rem;background:var(--gold)}
.eyebrow{font-size:.75rem;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:var(--gold)}
.facts{background:var(--paper)}
.facts dl{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:1.5rem 2rem;padding-block:2rem}
.facts dt{font-size:.6875rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--gold-dark)}
.facts dd{margin-top:.25rem;font-weight:600;color:var(--navy)}
.facts dd small{display:block;margin-top:.15rem;font-size:.875rem;font-weight:400;color:var(--ink2)}

/* entry brief */
.entry{padding-bottom:clamp(2rem,5vw,4rem)}
.bhero{background:var(--navy);color:#fff;padding-block:clamp(2.5rem,6vw,4.5rem)}
.hero-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:2rem 3rem;align-items:center}
.hero-grid.with-fig{grid-template-columns:minmax(0,3fr) minmax(0,2fr)}
.bhero h2{margin-top:1rem;font-size:clamp(1.75rem,2.6vw + 1rem,3rem);font-weight:700;line-height:1.1;letter-spacing:-.025em;overflow-wrap:anywhere}
.bhero .sub{margin-top:1rem;max-width:40rem;color:var(--soft)}
.figcard{padding:.75rem;background:#fff;border-radius:.5rem;color:var(--muted)}
.figcard img{width:100%;border-radius:.25rem}
.figcard figcaption{margin-top:.5rem;font-size:.75rem;text-align:right}
.tag{display:flex;align-items:center;gap:.7rem}
.chip{display:inline-flex;align-items:center;justify-content:center;min-width:2rem;padding:.15rem .6rem;border-radius:.4rem;background:var(--navy);color:#fff;font-size:.75rem;font-weight:600;line-height:1.5}
.chip.on-dark{background:rgb(255 255 255/.14)}
.band{background:var(--gold);color:var(--navy)}
.results{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:1.5rem 2.5rem;padding-block:1.75rem}
.rv{font-size:clamp(1.75rem,2vw + 1rem,2.5rem);font-weight:700;line-height:1.1;letter-spacing:-.025em;overflow-wrap:anywhere}
.rlabel{margin-top:.25rem;font-weight:600}
.pill{display:inline-block;margin-top:.6rem;padding:.1rem .65rem;border:1px solid currentColor;border-radius:999px;font-size:.6875rem;font-weight:700;letter-spacing:.07em;text-transform:uppercase;line-height:1.6}
.brief .wrap>*:first-child{margin-top:clamp(2rem,4vw,3rem)}
.cols2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.5rem 2.5rem}
.col h4.sec,.col h5{padding-top:.9rem;border-top:3px solid var(--navy);font-size:.75rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--navy)}
.brief .col h4.sec{color:var(--gold-dark)}
.col p{margin-top:.6rem}
.brief{color:var(--navy)}
.bsteps{display:grid;grid-template-columns:repeat(var(--n,4),minmax(0,1fr));gap:1.5rem 2rem;margin-top:clamp(2rem,4vw,3rem);padding-top:1.25rem;border-top:3px solid var(--navy)}
.bsteps{--n:4}
.sn{font-family:"${display ?? sans}",system-ui,sans-serif;font-size:1.25rem;font-weight:700;color:var(--gold)}
.bsteps h5{margin-top:.35rem;font-size:1rem}
.bsteps p{margin-top:.3rem;font-size:.9375rem;color:var(--ink2)}
.notes{margin-top:2rem;font-size:.8125rem;color:var(--muted)}
.notes p+p{margin-top:.25rem}
sup.ref{font-size:.65em;line-height:0;margin-left:2px;font-weight:700}
sup.ref a{color:var(--gold-dark);text-decoration:none}
sup.ref a:hover{text-decoration:underline}
.band sup.ref a,.hero sup.ref a,.stat sup.ref a,.rv sup.ref a{color:inherit}

/* shared cards, callouts, strips */
.cards{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:1rem;margin-top:1rem}
.brief .cards{margin-top:clamp(2rem,4vw,3rem)}
.card{padding:1.25rem;background:var(--paper);border-radius:.5rem}
.card h5{font-size:1rem;color:var(--navy)}
.card p{margin-top:.4rem;font-size:.9375rem}
.road{display:flex;gap:1.5rem;align-items:baseline;margin-top:clamp(2rem,4vw,3rem);padding:1rem 1.25rem;background:#fff;border:1px dashed var(--muted);border-radius:.5rem}
.rl,.cl{font-size:.75rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--navy);white-space:nowrap}
.cta{display:flex;flex-wrap:wrap;gap:1rem 2rem;align-items:center;justify-content:space-between;margin-top:clamp(2rem,4vw,3rem);padding:1.25rem 1.5rem;background:var(--navy);color:#fff;border-radius:.5rem}
.cta p{font-weight:700}
.btn{display:inline-block;padding:.5rem 1.25rem;border-radius:999px;background:var(--gold);color:var(--ink);font-size:.875rem;font-weight:700}

/* continuation pages */
.cont{margin-top:clamp(3rem,6vw,5rem);padding-top:clamp(2rem,4vw,3rem);border-top:1px solid var(--line)}
.cont .eyebrow{color:var(--gold)}
.cont .tag .eyebrow{color:var(--gold)}
.cont h3{margin-top:1.1rem;font-size:clamp(1.75rem,2.4vw + 1rem,2.5rem);font-weight:700;line-height:1.12;letter-spacing:-.03em;color:var(--navy);overflow-wrap:anywhere}
.cont .rule{display:block;width:5rem;height:.1875rem;margin-top:1.1rem;background:var(--gold)}
.cont .lead{margin-top:1.25rem;max-width:46rem;font-size:1.125rem;line-height:1.5}
.blocks{display:flex;flex-direction:column;gap:clamp(1.75rem,3vw,2.5rem);margin-top:clamp(2rem,4vw,2.75rem)}
.blocks h4{font-size:1.25rem;font-weight:700;letter-spacing:-.01em;line-height:1.25;color:var(--navy)}
.blk>h4+*,.blk>.label-eyebrow+h4{margin-top:1rem}
.blk>.label-eyebrow+h4{margin-top:0}
.blk>.road,.blk>.cta,.blk>.cards{margin-top:0}
.blk>.cards{margin-top:1rem}
.label-eyebrow{margin-bottom:.35rem;font-size:.6875rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--gold-dark)}
.sh .lead2{margin-top:.5rem;max-width:46rem}
.stats{display:grid;grid-template-columns:repeat(var(--n,4),minmax(0,1fr));gap:1.75rem 1.5rem}
.stat{padding-top:1rem;border-top:2px solid var(--navy)}
.stat .v{font-size:clamp(1.75rem,2vw + 1rem,2.5rem);font-weight:700;line-height:1.1;letter-spacing:-.03em;overflow-wrap:anywhere}
.stat .c{margin-top:.35rem;font-size:.875rem;line-height:1.4;color:var(--muted)}
${tones}
.callout{padding:1.25rem 1.5rem;background:var(--paper);border-left:.3125rem solid var(--gold);border-radius:.25rem}
.callout .ct{margin-top:.5rem;font-size:1.0625rem;line-height:1.5}
.callout.quote .ct{font-weight:600}
.callout .attr{margin-top:.5rem;font-size:.875rem;font-weight:600}
.steps{margin-top:0}
.steps li{display:grid;grid-template-columns:2.25rem minmax(0,14rem) minmax(0,1fr);gap:.25rem 1.25rem;padding:.9rem 0;border-bottom:1px solid var(--line)}
.steps li:first-child{border-top:1px solid var(--line)}
.steps .n{font-weight:700;color:var(--navy)}
.steps .t{font-weight:700;color:var(--navy)}
.steps .d{font-size:.9375rem}
.tbl{overflow-x:auto}
.tbl table{width:100%;border-collapse:collapse;font-size:.9375rem}
.tbl th,.tbl td{padding:.7rem .9rem;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}
.tbl thead th{background:var(--paper);font-size:.6875rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--navy)}
.tbl tbody th{font-weight:700;color:var(--navy)}
.dots li{position:relative;padding-left:1.25rem;margin-bottom:.5rem}
.dots li::before{content:"";position:absolute;left:0;top:.6em;width:.4rem;height:.4rem;background:var(--gold)}
.fig .pics{display:grid;grid-template-columns:repeat(var(--k,1),minmax(0,1fr));gap:1rem}
.fig.n2 .pics{--k:2}
.fig img{width:100%;border-radius:.25rem}
.fig figcaption{margin-top:.5rem;font-size:.875rem}
.abstract{padding-top:.9rem;border-top:3px solid var(--navy)}
.abstract p+p{margin-top:.6rem}
.meta{display:flex;flex-wrap:wrap;gap:1rem 2.5rem;padding:1.25rem 1.5rem;background:var(--paper);border-radius:.5rem}
.meta dt{font-size:.6875rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--navy)}
.keyfig{display:flex;flex-wrap:wrap;gap:1rem 2rem;align-items:center;padding:1.25rem 1.5rem;background:var(--paper);border-left:.3125rem solid var(--gold)}
.kv{font-size:clamp(2rem,3vw + 1rem,2.75rem);font-weight:700;letter-spacing:-.03em;color:var(--navy)}
.kl{font-weight:600}
.metric{padding:1.25rem 1.5rem;background:var(--paper);border-radius:.5rem}
.metric .pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem;margin-top:.75rem}
.metric .v{font-size:1.75rem;font-weight:700;color:var(--navy)}
.metric .c{font-size:.875rem;color:var(--muted)}
.news{padding-left:1.25rem;border-left:.25rem solid var(--gold)}
.news .cl{margin-bottom:.4rem}

/* sources */
.sources{padding-block:clamp(3rem,6vw,5rem);background:var(--paper)}
.sources h2{font-size:clamp(1.5rem,1.6vw + 1rem,2rem);font-weight:700;letter-spacing:-.02em;color:var(--navy)}
.sources .lead{margin-top:.5rem;color:var(--ink2)}
.sources h3{margin-top:2rem;font-size:.75rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--gold-dark)}
.sources ol{margin-top:.75rem}
.sources li{display:grid;grid-template-columns:2rem minmax(0,1fr);gap:.1rem 1rem;padding:.6rem 0;border-bottom:1px solid var(--line);scroll-margin-top:5rem}
.sources li:target{background:color-mix(in srgb,var(--gold) 22%,transparent)}
.sources .num{font-weight:700;color:var(--gold-dark)}
.sources .name{font-weight:700;color:var(--navy);overflow-wrap:anywhere}
.sources .loc{grid-column:2;font-size:.8125rem;color:var(--gold-dark)}

.foot{padding-block:1.5rem;background:var(--navy);color:var(--soft);font-size:.8125rem}
.foot .wrap{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.5rem 1rem}

@media (max-width:60rem){
.hero-grid.with-fig{grid-template-columns:minmax(0,1fr)}
.cards{grid-template-columns:repeat(min(var(--n,3),2),minmax(0,1fr))}
.bsteps{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:40rem){
.top ul{display:none}
.stats{grid-template-columns:repeat(2,minmax(0,1fr))}
.results,.facts dl,.cols2,.cards,.metric .pair{grid-template-columns:minmax(0,1fr)}
.bsteps{grid-template-columns:minmax(0,1fr)}
.fig.n2 .pics{grid-template-columns:minmax(0,1fr)}
.steps li{grid-template-columns:1.75rem minmax(0,1fr)}
.steps .d{grid-column:2}
.road{flex-direction:column;gap:.35rem}
.hero .art{opacity:.3}
}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@media print{
.top,.preview,.notice{display:none}
body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.cont,.callout,.stat,.card,.steps li{break-inside:avoid}
}
`
}

// ------------------------------------------------------------------------ page

/** The whole portfolio as one web page. */
export async function renderPortfolioWebHtml(
  input: PortfolioWebInput,
  brand: BrandKit,
  { preview = false, notice, title }: PortfolioWebOptions = {}
) {
  const refs = new References(input.sources)
  const name = oneLine(title || input.cover.title) || brand.name
  const nav: { id: string; number: string; label: string }[] = []

  const entries = input.entries
    .map((entry, k) => {
      refs.entry = k
      const id = `entry-${k + 1}`
      nav.push({ id, number: two(k + 1), label: entry.page.title })
      const pictures = spareImages(entry)
      const pages = continuationsOf(entry.page)
        .map((page, n) =>
          continuation(page, k + 1, n === 0 ? pictures : [], refs, `${id}-p${n + 2}`)
        )
        .join('')
      return `<section class="entry" id="${id}" aria-label="${esc(entry.page.title)}">${brief(entry, k + 1, refs, `${id}-brief`)}${pages}</section>`
    })
    .join('\n')

  const groups = refs.groups()
  const sources = refs.count
    ? `<section class="sources" id="sources"><div class="wrap"><h2>Sources and evidence</h2><p class="lead">Superscript numbers in the text refer to the documents below.</p>${groups
        .map(
          (g) =>
            `<h3>${two(g.entry + 1)} · ${esc(input.entries[g.entry].page.title)}</h3><ol>${g.refs
              .map(
                (r) =>
                  `<li id="src-${r.number}" value="${r.number}"><span class="num">${r.number}</span><span class="name">${esc(r.name)}</span>${r.locator ? `<span class="loc">${esc(r.locator)}</span>` : ''}</li>`
              )
              .join('')}</ol>`
        )
        .join('')}</div></section>`
    : ''
  if (sources) nav.push({ id: 'sources', number: 'S', label: 'Sources' })

  const cover = input.cover
  const facts = cover.meta.filter((m) => m.value.trim())
  const hero = `<header class="hero" id="top"><div class="art" aria-hidden="true">${hexagonsSvg()}</div><div class="wrap">${
    cover.eyebrow ? `<p class="eyebrow">${esc(cover.eyebrow)}</p>` : ''
  }<h1>${esc(oneLine(cover.title))}</h1><p class="subtitle">${esc(oneLine(cover.subtitle))}</p><span class="rule" aria-hidden="true"></span></div></header>${
    facts.length
      ? `<div class="facts"><div class="wrap"><dl style="--n:${Math.min(facts.length, 3)}">${facts
          .map(
            (m) =>
              `<div><dt>${esc(m.label)}</dt><dd>${esc(oneLine(m.value))}${m.secondary?.trim() ? `<small>${esc(oneLine(m.secondary))}</small>` : ''}</dd></div>`
          )
          .join('')}</dl></div></div>`
      : ''
  }`

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none';img-src data:;style-src 'unsafe-inline';font-src data:;base-uri 'none';form-action 'none'" />
<meta name="generator" content="${PORTFOLIO_WEB_RENDERER_VERSION}" />
<title>${esc(name)}</title>
<style>${await fontFaces(brand)}${css(brand)}</style>
</head>
<body data-brand="${esc(brand.id)}@${brand.version}">
${preview ? '<p class="preview">PREVIEW · NOT APPROVED FOR FINAL EXPORT</p>' : ''}${preview && notice ? `<p class="notice">${esc(notice)}</p>` : ''}
<nav class="top" aria-label="Entries"><div class="wrap"><a class="brand" href="#top">${esc(name)}</a>${
    nav.length
      ? `<ul>${nav.map((n) => `<li><a href="#${n.id}"><b>${esc(n.number)}</b>${esc(n.label)}</a></li>`).join('')}</ul>`
      : ''
  }</div></nav>
<main>
${hero}
${entries}
${sources}
</main>
<footer class="foot"><div class="wrap">${
    input.footer && input.footer !== name ? `<span>${esc(input.footer)}</span>` : ''
  }<span>${esc(name)}</span></div></footer>
</body>
</html>`
}
