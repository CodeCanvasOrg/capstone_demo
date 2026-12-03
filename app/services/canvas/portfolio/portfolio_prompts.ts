import type { SourceChunk } from '#services/documents/chunk_metadata_service'
import { lengthRules, lengthTargets } from '../../../../shared/canvas/copy_rules.ts'
import { coverSlotBudgets } from '../../../../shared/canvas/portfolio/content.ts'
import { briefSlotBudgets } from '../../../../shared/canvas/portfolio/compose_brief.ts'
import { detailSlotBudgets } from '../../../../shared/canvas/portfolio/compose_detail.ts'
import { ENTRY } from '../../../../shared/canvas/portfolio/tokens.ts'
import type { Depth } from '../../../../shared/canvas/options.ts'

/**
 * All prompt text of the portfolio pipeline. The length lines are generated from the template's
 * slot budgets (tokens.json through `content.ts`), so a prompt can never promise more room than
 * the layout has. tests/unit/portfolio_prompts.spec.ts snapshots every prompt.
 */

/** Legacy row counts of the old entry page; the brief has no rows (kept for the old tests). */
export const ROWS_BY_DEPTH: Record<Depth, { min: number; max: number }> = {
  concise: { min: 4, max: 5 },
  standard: { min: 6, max: 7 },
  detailed: { min: ENTRY.maxRows, max: ENTRY.maxRows },
}

/** Entries when the author leaves the count to the planner. */
export const ENTRIES_BY_DEPTH: Record<Depth, { min: number; max: number }> = {
  concise: { min: 1, max: 3 },
  standard: { min: 2, max: 4 },
  detailed: { min: 3, max: 6 },
}

/**
 * Detail pages follow a brief only when the entry's retrieved sources can fill them. Words of
 * source text the entry needs before it may have 1 and 2 detail pages. A one-page brief carries
 * roughly 250 words of copy; a detail page about 150, drawn from fresh evidence, so an entry
 * needs about twice what it prints before a page is worth its space. Applied twice: the planner
 * estimates from the share of the plan's sources each entry gets, the writer from the entry's own
 * retrieval, and the lower of the two wins.
 */
export const DETAIL_PAGE_MIN_WORDS = [500, 1000] as const

/** Detail pages (0 to 2) a body of `words` source words can support. */
export const detailPageLimit = (words: number) =>
  DETAIL_PAGE_MIN_WORDS.filter((min) => words >= min).length

export const entryCount = (depth: Depth, entries: 'auto' | number) =>
  entries === 'auto' ? ENTRIES_BY_DEPTH[depth] : { min: entries, max: entries }

export const SHARED_RULES = `You write the text of a client-facing portfolio. The application lays each page out; you supply the words.

Evidence
- Use only the supplied sources. List the chunk ids that support a field in its "chunks", copied exactly, never created. The application turns them into numbered footnotes.
- The copy never mentions "the source", "the sources", "the case study", "the document", a chunk, an id, a number in brackets or a superscript. Write as the client's own account of the work.
- Never invent figures, names, dates, quotations or outcomes. A number must appear in a chunk you cite.
- Say what the sources show and no more. A planned or expected result is a design target or an estimate, never a measured finding.
- Where the sources do not support something, leave that field empty (or leave the item out) and add a reviewer note. Never write "not stated", "no information", "[insert text here]" or similar in the copy.

Voice
- Plain, specific, active sentences for a client reader. No marketing language, no superlatives, no exclamation marks.
- One spelling of the brand and product names, exactly as the sources and the brief write them.
- Write to the length given for each slot: text over its length is cut, text far under leaves a gap.`

export const plannerSystem = (options: { depth: Depth; entries: 'auto' | number }) => {
  const count = entryCount(options.depth, options.entries)
  return `You are an editor who structures a project portfolio from evidence. You plan the entries; you do not write them.

Output protocol. Call plan_portfolio once.
- title: the portfolio's title, three short lines when set large (about 15 to 20 characters a line, 60 characters at most).
- eyebrow: optional, at most 30 characters ("Selected project portfolio").
- thesis: what the portfolio shows, in one or two sentences.
- audience: who reads it and what they already know.
- entries: ${count.min === count.max ? `exactly ${count.min}` : `${count.min} to ${count.max}`}. Each is one project or body of work the sources describe: a heading of at most 40 characters, a category of at most 25 characters ("Service design"), its purpose, 2 to 5 questions the sources can answer, up to 6 key terms, wantsImages and detailPages.
- detailPages: 0, 1 or 2, the detail pages that follow the entry's one-page brief. Use 0 unless the sources hold clearly more than one page can carry: a multi-stage method, a comparison, or several distinct capabilities with evidence. Use 1 for one such topic and 2 only when two different topics each have their own evidence. Most entries need 0. The application lowers it when an entry's sources are thin.
- coverageGaps: topics the brief needs that the sources do not support.

Rules
- The cover, the sources appendix and the footer are added by the application.
- Each entry must be answerable from the supplied sources. Do not plan an entry the sources cannot fill; put it in coverageGaps.
- No two entries cover the same ground. Order them so the strongest work comes first.
- Set wantsImages only where a picture, screenshot or diagram from the sources would help the reader.`
}

const rulesFor = (targets: ReturnType<typeof lengthTargets>) =>
  `Length per slot. Write to these lengths so the text fits without cutting.\n${lengthRules(targets)}`

export const briefSystem = () => `${SHARED_RULES}

Output protocol. Call write_case_study_brief once with this entry only. It is a one-page brief for a prospective client.
- title and category repeat the plan's, tightened if needed. headline: at most 60 characters, what was achieved or built. subhead: at most 160 characters, for whom and how.
- results: 0 to 3 headline figures. Each has a value (a short figure such as "Up to 90%" or "3 weeks"), a label of what it measures, an evidence tag and the chunk ids that contain the figure. Include a result only when its figure appears in a chunk you cite; never round up or combine figures. evidence is measured (counted or timed in the sources), estimated, client_reported, or design_target (an objective not yet measured); when unsure choose estimated. A caveat behind a figure goes into footnotes, never into the label.
- footnotes: 0 to 3, one short sentence each, for the caveats behind the evidence tags (how a figure was estimated, what it was compared with), in the order of the results whose tag is not measured: the first footnote explains the first such result, the second the next. The application prints the symbol. Never chunk references or numbers.
- challenge and solution: at most 3 sentences each; challenge says what was wrong and for whom, solution says what was built or done. Each lists the chunks that support it.
- steps: 3 or 4 in the order things happen, each with a verb-led title ("Capture the documents") and a short body. Titles differ. Leave steps empty if the sources do not describe a sequence.
- capabilities: 2 or 3 distinct things the solution can do, each with a title, a body and its chunks. Leave empty if the sources do not support them.
- roadmap: one line, only for planned work the sources mention; otherwise empty.
- cta: a question addressed to a prospective client ("Facing the same bottleneck in your own operation?") with a short button text such as "Talk to our team". No contact details, names, addresses or links.
- illustration: describes the picture of this entry's actual workflow and setting, drawn from the challenge, solution and steps. subject: what is shown. scene: who or what is doing what, and where. objects: 3 to 6 concrete things that must appear. Keep it generic: no brand names, no real people, no readable text, logos or data.
- summary: one line stating what this entry established; later entries are told it so they do not repeat you.
- reviewer_notes: private notes for the reviewer (gaps, doubts, uncited fields); never part of the page.

${rulesFor(lengthTargets(briefSlotBudgets()))}`

export const detailSystem = () => `${SHARED_RULES}

Output protocol. Call write_case_study_detail once for one detail page that follows the entry's brief. The reader has already read the brief (it is given to you): add depth, never repeat it.
- If the sources do not hold enough new evidence for this topic, return skip: true and no page.
- Otherwise return the page in "page": eyebrow (a section label such as "How it works"), heading (one line), lead (two or three sentences of context).
- Then a table (2 to 4 columns, 2 to 5 rows, first column names the row, each row lists its chunks), a card grid (3 or 6 cards with a title, a body and chunks), or both, and optionally a callout (a title and a short body for the one point to remember). Use a table for a comparison or a staged method, cards for distinct capabilities. Leave out what the sources do not support.
- The same rules as the brief hold: figures only from cited chunks, never the words "source", "case study" or "document" as a reference to the evidence, no ids or brackets in the text, gaps go into reviewer_notes.

${rulesFor(lengthTargets(detailSlotBudgets()))}`

export const coverSystem = () => `${SHARED_RULES}

Output protocol. Call write_portfolio_cover once.
- title: the portfolio's title as it is set large, three composed lines (about 15 to 20 characters each); eyebrow: optional, at most 30 characters.
- subtitle: one or two sentences saying what the collection shows and who it is for, from the entry summaries. No new facts, no figures.
- reviewer_notes: private notes only.

${rulesFor(lengthTargets(coverSlotBudgets()))}`

/** Fed back when a page is over its slots: the fields are named with their lines and limits. */
export const condenseCorrective = (
  issues: { field: string; lines: number; max: number }[],
  subject = 'entry'
) =>
  `These fields are over their space: ${issues
    .map(
      (i) =>
        `${i.field} takes ${i.lines === 99 ? 'more than the width' : `${i.lines} lines`} (limit ${i.max})`
    )
    .join(
      '; '
    )}. Return the whole ${subject} again with those fields shortened by merging sentences and removing restatement. Keep every figure and every chunk id that still applies.`

const PROBLEM_TEXT: Record<string, string> = {
  source_talk: 'talks about the sources or contains a bracket; write the claim itself',
  result_no_figure: 'has no figure in its value',
  result_unsupported: 'has a figure its cited chunks do not contain',
  result_uncited: 'cites no chunk',
  uncited: 'cites no chunk',
  unsupported_number: 'has a figure its cited chunks do not contain',
  duplicate_step: 'repeats an earlier title',
  duplicate_capability: 'repeats an earlier title',
}

export const problemCorrective = (
  problems: { code: string; field: string; detail?: string }[],
  subject = 'entry'
) =>
  `The previous ${subject} broke these rules: ${problems
    .slice(0, 8)
    .map((p) => `${p.field} (${PROBLEM_TEXT[p.code] ?? p.code}${p.detail ? `: ${p.detail}` : ''})`)
    .join(
      '; '
    )}. Return the whole ${subject} again with every problem fixed. A result keeps only a figure that appears in a chunk it cites, and every cited field lists the supplied chunk ids that support it; if the sources do not support a result, remove it and add a reviewer note.`

/** The retrieved chunks as the model reads them: one labelled block per chunk. */
export const sourcesText = (chunks: SourceChunk[]) =>
  chunks
    .map(
      (chunk) =>
        `[Source chunk ID: ${chunk.id}; File: ${chunk.fileName}; Chunk: ${chunk.chunkIndex + 1}${chunk.pageNumber ? `; Page: ${chunk.pageNumber}` : ''}${chunk.section ? `; Section: ${chunk.section}` : ''}]\n${chunk.content}`
    )
    .join('\n\n')
