import type { SourceChunk } from '#services/documents/chunk_metadata_service'
import { lengthRules, lengthTargets } from '../../../../shared/canvas/copy_rules.ts'
import {
  continuationSlotBudgets,
  coverSlotBudgets,
} from '../../../../shared/canvas/portfolio/content.ts'
import {
  BRIEF_SEQUENCE,
  CONT_SPACE,
  CONT_SPACE_WITH_LEAD,
  MAX_PER_TYPE,
} from '../../../../shared/canvas/portfolio/blocks.ts'
import { CONT } from '../../../../shared/canvas/portfolio/tokens.ts'
import {
  briefSlotBudgets,
  briefTargets,
  type BriefTarget,
} from '../../../../shared/canvas/portfolio/compose_brief.ts'
import type { Depth } from '../../../../shared/canvas/options.ts'
import {
  CONTINUATION_MIN_WORDS,
  continuationAllowed,
} from '../../../../shared/canvas/portfolio/continuation_plan.ts'
import { MAX_CONTINUATION_PAGES } from '../../../../shared/canvas/portfolio/content.ts'

/**
 * All prompt text of the portfolio pipeline. The length lines are generated from the template's
 * slot budgets (tokens.json through `content.ts`), so a prompt can never promise more room than
 * the layout has. tests/unit/portfolio_prompts.spec.ts snapshots every prompt.
 */

/** Entries when the author leaves the count to the planner. */
export const ENTRIES_BY_DEPTH: Record<Depth, { min: number; max: number }> = {
  concise: { min: 1, max: 3 },
  standard: { min: 2, max: 4 },
  detailed: { min: 3, max: 6 },
}

export { CONTINUATION_MIN_WORDS, continuationAllowed }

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
- entries: ${count.min === count.max ? `exactly ${count.min}` : `${count.min} to ${count.max}`}. Each is one project or body of work the sources describe; never split one project into several entries (its architecture, evaluation, features or lessons go in that entry's continuation pages): a heading of at most 40 characters, a category of at most 25 characters ("Service design"), its purpose, 2 to 5 questions the sources can answer, up to 6 key terms, wantsImages and continuationPages.
- continuationPages: a whole number from 0 to ${MAX_CONTINUATION_PAGES}, how many continuation pages follow the entry's brief. A continuation page carries what the brief has no room for (evaluation, audience, features, how it works, lessons, research detail), and each page needs about ${CONTINUATION_MIN_WORDS} words of source material of its own. Ask for as many pages as the sources can fill: ${MAX_CONTINUATION_PAGES} for a rich body of work, 1 or 2 for a modest one, 0 only when the sources are a short note with nothing beyond the brief's headline, results, challenge, solution, steps and capabilities; most case studies need at least 1. The application lowers the number to what an entry's sources can fill, and drops a written page that cannot fill the page.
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

Fill each slot. The brief is one printed page and it must be full: a short slot leaves a hole on the page, and one full page is better than several sparse ones.
- Write every field close to its maximum length (see the lengths below), with a concrete detail from the sources in each: a name, a number, a place, a method, a time.
- Give 3 results, 4 steps and 3 capabilities whenever the sources support them, plus the roadmap (only planned work the sources mention) and the call to action.
- Prefer specific detail from the sources over generic phrasing ("Officers retyped 40 invoices a day" over "Manual work was slow").
- Filling a slot never allows inventing: where the sources do not support a field or an item, leave it empty and add a reviewer note.

${rulesFor(lengthTargets(briefSlotBudgets()))}${minimumLines()}`

/** The minimum lines each brief field should reach, next to the maximum lines of the length rules. */
export function minimumLines(targets: readonly BriefTarget[] = briefTargets()) {
  const lines = targets.map((t) => {
    const count = t.items ? ` (${t.items.atLeast} of ${t.items.of} items)` : ''
    return `- ${t.field}: at least ${t.minLines} of ${t.max} ${t.max === 1 ? 'line' : 'lines'}${count}`
  })
  return lines.length
    ? `\n\nMinimum length per slot. A field under its minimum leaves a hole in the page.\n${lines.join('\n')}`
    : ''
}

/**
 * The block library as the model reads it: what each block is for, its shape, and its limits. The
 * writer chooses the page's layout from these; the application checks and draws it.
 */
export const BLOCK_LIBRARY = `Block library. Choose an ordered list of blocks; each has a "type" and the fields shown. "chunks" lists the supplied chunk ids that support the block's facts.
- sectionHeader {title, label?, lead?}: a small navy band with the section's title, and one or two lines under it saying what this page adds. Never a page hero.
- statRow {items: 2 to 8 of {value, label, evidence, tone?, chunks}}: figures with an evidence tag (measured, estimated, client_reported or design_target) and an optional tone (neutral, positive or negative). Use a figure only when a chunk you cite contains it, and not one the brief already shows.
- twoColumn {columns: exactly 2 of {label, text, chunks}}: two labelled passages side by side, for example what was found and what limited the work.
- steps {title?, items: 3 to 5 of {title, body, chunks}}: a vertical numbered timeline. Use it for a process or phases the brief's steps do not cover, never to restate them.
- cards {title?, items: 2 to 4 of {title, body, chunks}}: short cards on a light fill (a 2 by 2 grid with four).
- callout {tone: yellow or navy, kind: insight or quote, text, attribution?, chunks}: one key insight or a pull quote. A quote must be a sentence that appears word for word in a chunk you cite.
- comparison {title?, columns: 2 or 3 headings, rows: 2 to 4 of {cells: one per column}, chunks}: a before and after or option table; the first column names the row.
- bulletList {title?, items: 3 to 6, chunks}: lessons, criteria or findings, one line or two each.
- figure {caption}: a real picture from the sources. Only when the application says pictures are available.
- roadmap {label?, text}: one or two lines of planned work the sources mention.
- cta {text, button}: a closing call to action; last block only.
Sections of the other content types (same shapes as the blocks they resemble):
- audience {title?, items: 2 to 4 of {title, body, chunks}}: who it is for. features {title?, items: 3 to 6 of {title, body, chunks}}: key features as a grid. howItWorks {title?, items: 3 to 5 of {title, body, chunks}}: how it works, a numbered timeline. availability {label?, text}: where and when it can be had. All as cards, cards and steps.
- quote {tone, text, attribution?, chunks}: a client quote, only when a chunk holds that sentence word for word; never made up, never paraphrased.
- plainAbstract {label?, text, chunks}: a research result in plain language, 2 to 4 sentences. researchMeta {authors?, venue?, year?, chunks}: copied exactly from the sources, and left out when they do not print them. keyFigure {value, label, evidence, chunks}: the one number of the work. metricVsBaseline {metric, value, baseline, baselineLabel?, evidence, chunks}: the headline metric against its baseline. whatThisEnables {title?, items: 2 to 6, chunks}: what the result makes possible.
- newsSummary {date?, sentences: 2 or 3, chunks}: the date and a three-sentence summary of a company news item.`

/** What each content type's page shows, per page 8 of the design feedback, and what the brief already covered. */
const CONTENT_SECTIONS = `the brief is always laid out as a case study (hero, stat row, challenge, solution, steps, capabilities, roadmap, call to action), so it already covers those. For a case_study add what it lacks: a client quote if a chunk has one verbatim (quote), evaluation (comparison, statRow), lessons (callout, bulletList), research and constraints (twoColumn, cards). For a product use audience (who it is for), features (key features), howItWorks, availability and a figure if pictures exist; for research use researchMeta (authors and venue, only if printed), plainAbstract, keyFigure, metricVsBaseline and whatThisEnables, and a figure for the key figure if a picture exists; for news use newsSummary (date and three sentences) and a figure if a picture exists, with at least one block of the type's own sections. You choose the order and the arrangement`

/** Where a continuation page stands among the entry's pages, as the prompt tells the model. */
export type PagePosition = { number: number; of: number }

/** The layout each continuation page leans towards, so the pages of one entry do not look alike. */
export const PAGE_LAYOUT_HINTS = [
  'a numbered list of steps (steps) for a process, phases or how it works, with two-column or cards for the rest',
  'two-column or cards for what was found and what limited it, with a comparison or a bullet list of lessons',
  'cards for features, audiences or options, with a comparison table and a callout',
  'a bullet list of findings or lessons with two-column passages, and steps only where a sequence is described',
] as const

/** The layout line of page `number` (1-based), cycling when an entry has more pages than hints. */
export const layoutHint = (number: number) =>
  PAGE_LAYOUT_HINTS[(Math.max(number, 1) - 1) % PAGE_LAYOUT_HINTS.length]

export const continuationSystem = (figures = 0, position?: PagePosition) => `${SHARED_RULES}

Output protocol. Call write_case_study_continuation once for one continuation page that follows the entry's brief${position && position.of > 1 ? ` (this is page ${position.number} of ${position.of} continuation pages of the entry; the user message says what the earlier pages say and gives only the chunks for this page)` : ''}. The reader has already read the brief (it is given to you as "brief"): do not repeat it. Add depth it does not carry, never its headline, challenge, solution, steps, capabilities, results, roadmap or call to action in other words, and never a figure it already shows. Do not repeat the earlier continuation pages in "earlierPages" either.
- If the sources do not hold enough new evidence for a full page, return skip: true and no page.
- Otherwise return the page in "page". First classify the entry in "contentType" from the sources: case_study (client work), product (the company's own product), research (a study or paper) or news (a company announcement or partnership). Then choose the blocks from the sections of that type that the brief has NOT already covered: ${CONTENT_SECTIONS}. title and category repeat the plan's, tightened if needed. "blocks" is the page's layout: an ordered list of blocks you choose from the library below. You decide the layout within the page design below.
- summary: one line stating what this page established; the entries and pages written after it are told it so they do not repeat you.
- reviewer_notes: private notes for the reviewer (gaps, doubts, uncited blocks); never part of the page.

${BLOCK_LIBRARY}

Page design. Every continuation page has the same bones and a different body.
- Open with a sectionHeader: its title is the page's headline (what this page adds, at most 60 characters) and its lead is a short paragraph of one or two sentences that says it.
- Then, when the chunks hold figures, a statRow (the page's "by the numbers") with 2 to 8 stats (four per row; use 3, 4, 6 or 8 so rows are even). Each stat has a value, a label, an evidence tag and the chunks that contain the figure, and may have a tone: "neutral" (the default), "positive" (a gain, a saving, an improvement) or "negative" (a cost, a loss, a risk, a shortfall); leave the tone out when unsure. Stats come only from the chunks you cite; never invent, round or combine a figure. When the chunks for this page hold no numbers, skip the statRow rather than inventing one.
- Then one callout (an insight or a pull quote from the chunks).
- Then a numbered list (steps) or two-column or cards blocks for the body, and a comparison or bulletList where the chunks support them.
- ${position ? `This page leans towards ${layoutHint(position.number)}. ` : ''}Vary the body from page to page and from entry to entry; earlier entries and pages are listed so you can avoid their layouts.

Design the page, do not fill a template. This page must not look like the brief, which is a hero, stats, challenge and solution, four steps, three cards, a roadmap strip and a call to action in that order.
- Use 5 to 8 blocks of at least ${CONT.minTypes} different types. Do not open with statRow followed by twoColumn, never open with roadmap or cta, and never follow the brief's order (${BRIEF_SEQUENCE.join(', ')}). A type may repeat only as the limits allow (${Object.entries(
  MAX_PER_TYPE
)
  .map(([t, n]) => `${t} ${n}`)
  .join(', ')}).
- Choose the blocks from what the sources are strongest in. Evaluation, testing or measurement: a comparison table with a statRow of the evidence. A process or phases: steps as a timeline. Lessons or findings: a callout with a bulletList. Research and constraints: twoColumn with cards. Options or trade-offs: a comparison.
- Short copy. No inline citations, no bracketed numbers; superscripts come from "chunks". A number must appear in a chunk the block cites.${figures ? `\n- ${figures} real ${figures === 1 ? 'picture is' : 'pictures are'} available: you may add one figure block.` : '\n- No pictures are available: do not use a figure block.'}

The page must be full. It is one printed page of ${Math.round(CONT_SPACE_WITH_LEAD)} points below a one-line title and a two-line lead (${Math.round(CONT_SPACE)} points under a title with no lead); the blocks stack to its foot and the application only closes small gaps (up to ${CONT.gapCap} points). A page that fills less than ${Math.round(CONT.fillTarget * 100)}% is thrown away (merged into the page before it when it fits there), and one that is too tall loses its last blocks.
- Aim at the maximum of every slot (lengths below) and use five or more blocks; a short block leaves a hole.
- Everything comes from the supplied chunks: where the sources do not support a block, leave it out and add a reviewer note. Filling the page never allows inventing.

${rulesFor(lengthTargets(continuationSlotBudgets()))}`

/** Fed back once when the block page leaves part of the page empty. */
export const expandContinuationCorrective = (fill: number, blocks: string[]) =>
  `The continuation page fills only ${Math.round(fill * 100)}% of the page (the target is ${Math.round(CONT.fillTarget * 100)}%). Its blocks are: ${blocks.join(', ')}. Return the whole page again with more material: lengthen the short texts to their slot maximum with a concrete detail from the supplied chunks, add items where a block allows more, and add one more block of a type not yet used where the chunks support it. Use only the supplied chunks, never invent anything, keep every figure and chunk id that still applies, list the chunks of any new text, and do not repeat anything the brief says.`

/** Fed back when the stacked blocks are taller than the page. */
export const heightCorrective = (points: number, blocks: string[]) =>
  `The continuation page is ${points} points taller than the page; its last blocks would be cut. Its blocks are: ${blocks.join(', ')}. Return the whole page again shorter: shorten the longest texts, take items out of the biggest blocks, or remove the least important block (a cta, roadmap or bulletList first). Keep every figure and chunk id that still applies.`

export const coverSystem = () => `${SHARED_RULES}

Output protocol. Call write_portfolio_cover once.
- title: the portfolio's title as it is set large, three composed lines (about 15 to 20 characters each); eyebrow: optional, at most 30 characters.
- subtitle: one or two sentences saying what the collection shows and who it is for, from the entry summaries. No new facts, no figures.
- reviewer_notes: private notes only.

${rulesFor(lengthTargets(coverSlotBudgets()))}`

/** Fed back once when the brief leaves the page short: the short fields, with lines now and target. */
export const expandCorrective = (
  fields: { field: string; lines: number; target: number }[],
  empty: string[] = []
) =>
  `The brief leaves part of the page empty. These fields are short: ${fields
    .map(
      (f) => `${f.field} has ${f.lines} ${f.lines === 1 ? 'line' : 'lines'} (target ${f.target})`
    )
    .join(
      '; '
    )}.${empty.length ? ` These optional slots are empty: ${empty.join(', ')}.` : ''} Return the whole brief again with the short fields lengthened to their target, using a concrete detail from the supplied chunks, and fill the empty slots where the chunks support them. Use only the supplied chunks, never invent anything, keep every figure and every chunk id that still applies, and list the chunks of any new text.`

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
  too_few_blocks: 'has too few blocks',
  too_few_types: 'uses too few different block types',
  type_repeated: 'uses a block type more often than allowed',
  starts_like_brief: 'opens the way the brief does',
  same_sequence_as_brief: "follows the brief's order of bands",
  repeats_brief: 'says again what the brief already says',
  figure_without_image: 'is a figure but no picture is available',
  cta_not_last: 'is a call to action that is not the last block',
  comparison_shape: 'has rows with a different number of cells than columns',
  quote_not_in_source: 'quotes text that is not word for word in a cited chunk',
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
