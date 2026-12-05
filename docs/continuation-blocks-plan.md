# Block-composed continuation page

Branch `feature/continuation-blocks` (off `dev`). Replaces the row-based continuation page (design `entry`)
of `docs/case-study-brief-v2-plan.md`.

## Why

"The second page should not be the same style as the first page, the LLM can have creativity into it, but
also can use the format from page 7 of this pdf ... and make sure the whole page is filled." Correction:
the section reference is **page 8** ("One portfolio, four content types", `docs/design/feedback-page8-content-types.png`);
page 7 (`feedback-page7-hi-07.png`) stays the visual vocabulary (navy band, stat row with evidence tags,
cards on a light fill, dashed roadmap strip, navy CTA bar).

## What changed

- `shared/canvas/portfolio/blocks.ts`: the block library (schemas, budgets, measured heights, layout, fill,
  fit, validation). `compose_blocks.ts` draws it; `compose.ts` re-exports `composeContinuation`.
- `ContinuationPage = { title, category, contentType?, blocks[], summary, reviewer_notes }`. No intro, rows or claims.
- Header: entry pill, category, title, gold rule. Then blocks from `CONT.top` (136 pt) to `CONT.bottom` (795 pt), then the footer.
- Frame ids keep the `entry` design: `entry.title`, `entry.section_label`, `entry.blocks.N.*`, so `portfolioKind` is unchanged.

## Content types (page 8)

The writer first classifies the entry in `contentType`: `case_study | product | research | news`, then picks
blocks from that type's sections the brief did not cover. The brief is always the case-study layout (hero,
stats, challenge, solution, steps, capabilities, roadmap, CTA), so for a case study the continuation adds a
verbatim client quote, evaluation, lessons, research and constraints. Other types must use at least one
block of their own sections (`TYPE_SECTIONS`, code `missing_type_section`).

| Type       | Sections (blocks)                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------------- |
| case_study | quote, comparison, callout, bulletList, twoColumn, cards, statRow                                        |
| product    | audience (who it is for), features (grid of 3 to 6), howItWorks (timeline), availability, figure         |
| research   | researchMeta (authors, venue, year), plainAbstract, keyFigure, metricVsBaseline, whatThisEnables, figure |
| news       | newsSummary (date + 2 or 3 sentences), figure                                                            |

Library (22 types): sectionHeader, statRow, twoColumn, steps, cards, callout, comparison, bulletList, figure,
roadmap, cta, plus the page-8 sections above. `audience`/`features` share the card layout, `howItWorks` the
timeline, `quote` the callout, `whatThisEnables` the list, `availability` the dashed strip. The writer chooses
order and arrangement; nothing is a fixed form.

## Not the brief again (validation, `validateBlocks`)

- never opens with roadmap or cta, nor with statRow then twoColumn; never follows the brief's order
  (statRow, twoColumn, steps, cards, roadmap, cta): longest common subsequence under 4 (`same_sequence_as_brief`);
  `correctOrder` repairs an order by up to three block moves (cta stays last), else the page is not kept;
- at least 4 blocks of at least 3 types; per-type caps (`MAX_PER_TYPE`); cta only last;
- no block may restate a brief statement (word overlap of 0.6 or more, `repeats_brief`); the prompt is given
  everything the brief prints (headline, subhead, challenge, solution, step and capability text, results, roadmap, CTA);
- evidence: every fact block cites chunks, its figures appear in them, a `quote` is word for word in a cited
  chunk, `researchMeta` authors/venue/year must appear in the cited text. Failing blocks are dropped after the repair rounds.

## Fill

`layoutBlocks` stacks blocks, then spreads leftover height: extra gap between blocks (cap `CONT.gapCap` = 18 pt each),
then each block's own padding or item spacing (`maxStretch`). Blocks over the page's height are dropped,
lowest priority first (`DROP_ORDER`: cta, availability/roadmap, figure, lists, ... statRow, sectionHeader).
`continuationFill` returns `natural` (before distribution) and `fill` (after).

Writer: produce, repair (validation), condense when over budget or too tall (`heightCorrective`), deterministic
`fitContinuation`, then **one expand call** if `natural < 0.9` (`expandContinuationCorrective`, chunks only, never inventing),
then keep only if blocks >= 4, the order does not read as the brief, and `fill >= 0.9` (`CONT.fillTarget`).
Otherwise the page is dropped and its notes move to the brief. A sparse page is never printed.
`CONTINUATION_MIN_WORDS` (900) is unchanged: it decides whether to try; the keep rule decides what prints.
`quality.ts`: block pages are measured by geometry (`entrySheetFill`), held to `minBlockFill` 0.9 and at least 4 blocks; classic row pages of older canvases are still read.

## Figure blocks

The writer only offers `figure` when `WriteContext.figures > 0`. The pipeline picks pictures after writing, so it
passes 0 today; a figure block is always dropped (not drawn) when no real picture exists, and never an AI illustration.

## Colour

All text `#000000`; white on navy fills (bands, navy callout, key figure, CTA).

## Renders

`docs/design/continuation-blocks/`: `sample-evaluation.png` (statRow, comparison, callout, columns, list),
`process.png` (timeline, navy callout, 2x2 cards), `thin.png` (distribution), `research.png`, `product.png`.
Produced with `node ace portfolio:template:render --content <json> --out <dir>`.

## Open items

- Pipeline does not yet pass picture counts to the writer (no figure blocks in generated pages).
- Postman mock answers `skip` for the continuation call.
- Brief CTA truncation seen in benchmarks ("...questions in your."): the brief fit (`fitBrief`/`trimToLines`) cuts at the last word when no sentence fits; not touched here.
