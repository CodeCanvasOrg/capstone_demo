import { randomUUID } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import env from '#start/env'
import Document from '#models/document'
import CanvasService from '#services/canvas/canvas_service'
import config from '#config/open_router'
import EmbeddingService from '#services/documents/embedding_service'
import OpenRouterService from '#services/open_router_service'
import type {
  CoverPage,
  BriefPage,
  ContinuationPage,
  PortfolioPlan,
} from '../../shared/canvas/portfolio/content.ts'
import { MAX_CONTINUATION_PAGES } from '../../shared/canvas/portfolio/content.ts'
import { account, source } from './workspaces.ts'
import { mockContinuationBlocks } from './continuation_blocks.ts'

type Account = Awaited<ReturnType<typeof account>>

export const EVIDENCE =
  'Surface temperatures fell by 83% across 12 monitored districts, which is 2.4x the baseline reduction. Planners review the results every summer against a baseline.'

/** Chunks that say different things: near-identical chunks are merged by retrieval. */
const DISTINCT = [
  EVIDENCE,
  'Permeable paving lets rain soak into the ground instead of running off into drains. Surface temperatures fell by 83% across 12 monitored districts, which is 2.4x the baseline reduction. ',
  'Wind corridors carry cool evening air through dense districts and lower night temperatures. Surface temperatures fell by 83% across 12 monitored districts, which is 2.4x the baseline reduction. ',
  'Street trees need soil volume and irrigation for decades before the canopy matures. Surface temperatures fell by 83% across 12 monitored districts, which is 2.4x the baseline reduction. ',
]

/** Repeats a sentence up to the length of the standard evidence block. */
const padded = (text: string) => text.repeat(Math.ceil((EVIDENCE.length * 6) / text.length))

/** An account whose document has `count` prepared sources, is open in the canvas editor and can be generated. */
export async function generatable(count = 4) {
  env.set('CANVAS_EDITOR', 'pilot')
  env.set('CANVAS_GENERATION', 'on')
  const a = await account()
  const sources = []
  for (let i = 0; i < count; i++) {
    const s = await source(a)
    await db
      .from('chunks')
      .where({ id: s.chunkId })
      .update({ content: `${padded(DISTINCT[i] ?? EVIDENCE)} Source ${i}.` })
    sources.push(s)
  }
  await new CanvasService().enable(a.context, a.document.id, randomUUID())
  const doc = await Document.findOrFail(a.document.id)
  return { a, sources, baseVersionId: doc.currentVersionId!, pins: sources.map((s) => s.pin) }
}

export function flagsOff() {
  env.set('CANVAS_EDITOR', undefined as never)
  env.set('CANVAS_GENERATION', undefined as never)
}

export type { Account }

/** Like `generatable`, with each source its own named document (the sources pages list documents by file name). */
export async function portfolioGeneratable(count = 4) {
  const g = await generatable(count)
  for (const [i, s] of g.sources.entries())
    await db
      .from('files')
      .where({ id: s.file.id })
      .update({ filename: `Research summary ${i + 1}.pdf` })
  return g
}

/** A body that fits `lines` lines of a row (about 56 characters a line) and uses numbers the test chunks contain. */
const BODIES = [
  'Surface temperatures fell by 83% across 12 monitored districts in the pilot years. Planners reviewed the results every summer against the baseline.',
  'Planners review the results every summer against a baseline, district by district, and compare each year with the one before it for the whole city.',
  'Heat reached its peak where tree cover was thinnest, across 12 of the districts. The warmest streets were also the ones with the least shade at noon.',
  'Map the districts and plant first, then pave with permeable surfaces where the ground floods, and measure again at the end of each summer season.',
  'Permeable paving and street trees cut surface temperatures by 83% in the pilot. The planners kept the cooling measures that worked in each district.',
  'Planners compared 12 districts against the baseline reduction of 2.4x each summer, using the same sensors in every district through the whole pilot.',
  'Results are from the pilot only, and the planners will confirm them over a longer period and across more of the districts in the city.',
  'Extend the programme to the districts that were not monitored in the first summer, and review the results every summer against the baseline.',
]

export type PortfolioModelOptions = {
  entries?: number
  /** First answer for an entry has a row far over its space; the condense call fixes it. */
  overflow?: boolean
  /** Never fix the over-long row: the deterministic cut must. */
  stubborn?: boolean
  /** A different first row, so a rewrite changes the page. */
  alternate?: boolean
  /** Throw for the entry writer. */
  fail?: boolean
  gaps?: string[]
  /**
   * Plan continuation pages for every entry (`continuationPages`, or the most there can be) and
   * answer each call with a full page. The planner still clears them when the test sources are
   * under CONTINUATION_MIN_WORDS (500), and the writer holds the number to what an entry's
   * retrieved chunks can fill, so this matters only for sources that are long enough.
   */
  continuation?: boolean
  /** Continuation pages planned per entry when `continuation` is set (default: the most allowed). */
  continuationPages?: number
  /** The planner waits for this before answering. */
  gate?: Promise<void>
}

export type PortfolioCall = {
  kind: 'plan' | 'entry' | 'continuation' | 'cover'
  corrections: string[]
  model: string
}

/** Stand-ins for the portfolio planner and writers. Restored by the returned function. */
export function installPortfolioModel(options: PortfolioModelOptions = {}) {
  const proto = OpenRouterService.prototype
  const original = {
    plan: proto.planPortfolio,
    entry: proto.writeCaseStudyBrief,
    detail: proto.writeCaseStudyContinuation,
    cover: proto.writePortfolioCover,
    embed: EmbeddingService.prototype.embedQuery,
  }
  const calls: PortfolioCall[] = []
  EmbeddingService.prototype.embedQuery = async () =>
    Array.from({ length: config.embeddingDimensions }, (_, i) => (i === 0 ? 1 : 0))
  proto.planPortfolio = async (input) => {
    await options.gate
    calls.push({ kind: 'plan', corrections: input.corrections ?? [], model: input.model })
    const count = options.entries ?? 2
    return {
      title: 'Cooling the city through design',
      eyebrow: 'Urban heat portfolio',
      thesis: 'Combined heat programmes outperform single measures.',
      audience: 'Municipal planners',
      entries: Array.from({ length: count }, (_, i) => ({
        title: `Cooling district ${i + 1}`,
        category: 'Urban heat',
        purpose: `Show what worked in district ${i + 1}.`,
        questions: [
          `What changed in district ${i + 1}?`,
          `How was it measured in district ${i + 1}?`,
        ],
        keyTerms: [],
        wantsImages: false,
        continuationPages: options.continuation
          ? (options.continuationPages ?? MAX_CONTINUATION_PAGES)
          : 0,
      })),
      coverageGaps: options.gaps ?? [],
    } satisfies PortfolioPlan
  }
  proto.writeCaseStudyBrief = async (input) => {
    calls.push({ kind: 'entry', corrections: input.corrections ?? [], model: input.model })
    if (options.fail) throw Object.assign(new Error('boom'), { status: 500 })
    const payload = JSON.parse(input.user)
    const ids = [...String(payload.sources).matchAll(/Source chunk ID: ([^;]+);/g)].map((m) => m[1])
    const evidence = ids.slice(0, 1)
    const condensed = (input.corrections ?? []).some((c) => /over their space/.test(c))
    const challenge = options.alternate ? 'Planners review the results every summer.' : BODIES[2]
    return {
      title: payload.entry.title,
      category: payload.entry.category,
      headline: 'Cooling twelve districts with trees and paving',
      subhead: 'How planners cooled a set of districts and measured the result against a baseline.',
      results: [
        { value: '83%', label: 'Surface temperature fall', evidence: 'measured', chunks: evidence },
      ],
      challenge: {
        text:
          options.overflow && (!condensed || options.stubborn)
            ? `${BODIES[0]} ${BODIES[1]} ${BODIES[2]} ${BODIES[4]} ${BODIES[5]} ${BODIES[3]}`
            : challenge,
        chunks: evidence,
      },
      solution: { text: BODIES[4], chunks: evidence },
      steps: [
        {
          title: 'Map the districts',
          body: 'Find where tree cover is thinnest.',
          chunks: evidence,
        },
        { title: 'Plant and pave', body: 'Add trees and permeable paving.', chunks: evidence },
        {
          title: 'Measure again',
          body: 'Compare each summer with the baseline.',
          chunks: evidence,
        },
      ],
      capabilities: [],
      footnotes: [],
      illustration: {
        subject: 'Street trees and permeable paving in a city district',
        scene: 'Planners map a district while trees are planted along a paved street.',
        objects: ['street trees', 'paving', 'city map'],
      },
      summary: `Entry ${payload.entry.number} showed measured cooling.`,
      reviewer_notes: [],
    } as BriefPage
  }
  proto.writeCaseStudyContinuation = async (input) => {
    calls.push({ kind: 'continuation', corrections: input.corrections ?? [], model: input.model })
    if (!options.continuation) return null
    const payload = JSON.parse(input.user)
    const ids = [...String(payload.sources).matchAll(/Source chunk ID: ([^;]+);/g)].map((m) => m[1])
    const chunks = ids.slice(0, 1)
    return {
      ...mockContinuationBlocks(chunks, payload.entry.title, payload.entry.category),
      summary: `Entry ${payload.entry.number} continued.`,
    } as ContinuationPage
  }
  proto.writePortfolioCover = async (input) => {
    calls.push({ kind: 'cover', corrections: input.corrections ?? [], model: input.model })
    return {
      eyebrow: 'Urban heat portfolio',
      title: 'Cooling the city through design',
      subtitle: 'Measured results from districts that were cooled with trees and paving.',
      reviewer_notes: [],
    } as CoverPage
  }
  return {
    calls,
    restore() {
      proto.planPortfolio = original.plan
      proto.writeCaseStudyBrief = original.entry
      proto.writeCaseStudyContinuation = original.detail
      proto.writePortfolioCover = original.cover
      EmbeddingService.prototype.embedQuery = original.embed
    },
  }
}
