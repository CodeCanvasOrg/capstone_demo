# Case study: one-page brief, optional detail pages, sources at the end

Status: phase 3 integrated, 3 Dec 2026. Integration branch: `feature/case-study-brief` (from `dev`).
Design reference: `Portfolio-Generator-Feedback.pdf` (design review), pages labelled **6/11** (the
"brief" mockup) and **7/11** (the "detail" page). Screens are described below so nobody needs the PDF.

## Goal

The generated case study (template set `portfolio`, `shared/canvas/portfolio/`) changes from
`cover, (entry, sources+) x N` to:

```
cover                         (unchanged)
for each entry:
  brief                       (new: replaces `entry`, the 6/11 mockup, exactly one page)
  detail x 0..2               (new: optional, the 7/11 layout, only when the sources support more)
sources x 1..n                (one appendix at the END of the document, all entries together)
```

1. **Brief page** looks like the 6/11 mockup.
2. **Sources** are one appendix at the end of the document, not a page after every entry.
3. **AI illustrations** depict what the entry is about (the workflow, the objects, the setting),
   not an abstract pattern.
4. **Detail pages** (7/11 layout) follow a brief only when the sources hold enough material; the
   model decides, the planner bounds it.
5. The **cover** stays exactly as it is.

## 1. Brief page (design id `brief`), the 6/11 mockup

A4, top to bottom, all colours from `tokens.ts` (navy `#14213d`, gold `#f2a900`, paper `#f6f4ee`):

| Band                                    | Content                                                                                                                                                                                                                                                    | Slot ids                                                           |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Navy hero, full bleed, ~0-300 pt        | gold eyebrow "CASE STUDY · {category}" (caps, tracked); headline, white, display type, 2 lines max (~60 chars); subhead, light, 3 lines max (~160 chars); illustration on the right in a white rounded card (~190 x 150 pt)                                | `brief.eyebrow`, `brief.headline`, `brief.subhead`, `brief.figure` |
| Gold stat band, full bleed, ~300-460 pt | 1 to 3 results: big value ("Up to 90%") with a footnote superscript, a label under it (2 lines max), and an outlined pill with the evidence tag (ESTIMATED, CLIENT-REPORTED, MEASURED, DESIGN TARGET). No results: band dropped, everything below moves up | `brief.results.{n}.value/label/tag`                                |
| Two columns                             | "THE CHALLENGE" and "THE SOLUTION" (gold-dark caps label, body text, 5 lines each, max 3 sentences)                                                                                                                                                        | `brief.challenge`, `brief.solution`                                |
| Step flow                               | navy 2 pt rule on top; 3 or 4 columns: gold number "01", bold step title (1 line), small body (3 lines)                                                                                                                                                    | `brief.steps.{n}.title/body`                                       |
| Capability cards                        | 2 or 3 paper-coloured rounded cards: bold title, small body (3 lines)                                                                                                                                                                                      | `brief.capabilities.{n}.title/body`                                |
| Roadmap strip                           | dashed rounded outline: "ROADMAP" caps label + one line. Dropped when empty                                                                                                                                                                                | `brief.roadmap`                                                    |
| CTA bar                                 | navy rounded bar: white question (1 line) + gold pill button text. Dropped when empty                                                                                                                                                                      | `brief.cta.text`, `brief.cta.button`                               |
| Footnotes                               | hairline, then 7 pt muted footnote text (numbered, 2 lines max)                                                                                                                                                                                            | `brief.footnotes`                                                  |
| Footer                                  | the existing footer (running title, page n / N)                                                                                                                                                                                                            | as today                                                           |

Footnote markers: the superscript numbers on a brief are document-wide source citations, so the
caveat footnotes never use numbers. `footnotes` is an ordered list; each result whose evidence tag is
not `measured` takes the next footnote, in result order, and prints the symbol `*`, `†`, `‡` after its
tag (`ESTIMATED*`); the footnote line starts with the same symbol in bold. A footnote beyond the
number of such results prints as a plain caveat without a symbol. The writer prompt asks for the
footnotes in that order.

Rules: empty bands are dropped and the rest moves up (never a hole); the page is always exactly one
sheet; text over budget is trimmed by the existing condense loop, never spilled. Superscripts use
the existing `sourceCitation` node so numbering stays document-wide. The AI-illustration label
stays (small, inside the card foot) when the picture is generated.

## 2. Detail page (design id `detail`), the 7/11 layout

Same footer. Top to bottom:

- navy number badge ("01", the entry's number) + gold caps eyebrow (the section label, e.g. "HOW IT WORKS");
- large heading (1 line, ~40 chars) and a gold rule (~110 x 4 pt);
- lead paragraph (3 lines, ~200 chars);
- optional **table**: 2 to 4 columns, caps header row with a 1.5 pt navy rule under it, 2 to 5 rows
  separated by hairlines, first column bold; cells 4 lines max;
- optional **subheading** + **card grid**: 3 or 6 white cards with a hairline border and radius,
  bold title + body (4 lines);
- optional **callout**: paper fill, 4 pt gold left bar, caps title + body (3 lines).

A detail page carries a table, a card grid, or both, plus an optional callout, sized to fit one sheet
(the composer drops the callout first, then trims rows, never overflows).

## 3. Content contract (`shared/canvas/portfolio/content.ts`)

The model returns content; the composer lays it out. New zod schemas (names are the contract):

```ts
evidenceTag: 'measured' | 'estimated' | 'client_reported' | 'design_target'   // reuse EVIDENCE_KINDS

briefPageSchema = {
  title: text(60)            // entry heading, used by the page strip / regenerate
  category: text(40)         // "Trade and customs", used in the eyebrow
  headline: text(70)         // hero headline
  subhead: text(200)
  results: [{ value: text(16), label: text(70), evidence: evidenceTag, chunks: ids }] max 3
  challenge: { text: text(420), chunks: ids }
  solution:  { text: text(420), chunks: ids }
  steps: [{ title: text(30), body: text(110), chunks: ids }] 0 or 3..4
  capabilities: [{ title: text(40), body: text(130), chunks: ids }] 0 or 2..3
  roadmap: optional(160)
  cta: { text: text(70), button: text(24) } | undefined
  footnotes: [{ text: text(200) }] max 3     // caveats behind evidence tags, NOT chunk references
  illustration: { subject: text(200), scene: text(400), objects: text[] max 6 }  // see section 5
  summary: text(300)
  reviewer_notes: text[] max 8
}

detailPageSchema = {
  eyebrow: text(30)          // "How it works"
  heading: text(48)
  lead: text(260)
  table?: { columns: text(24)[] 2..4, rows: { cells: text(160)[], chunks: ids }[] 2..5 }
  cardsTitle?: text(48)
  cards?: { title: text(40), body: text(180), chunks: ids }[] 3 or 6
  callout?: { title: text(40), body: text(260) }
  reviewer_notes: text[] max 8
}

EntryPage (what the pipeline stores per entry) = BriefPage & { details: DetailPage[] (0..2) }
```

`EntryPage`'s old `rows`, `claims`, `sourceNotes`, `evidenceNote`, `sourcesIntro` go away from the
new path. Old saved canvases are self-contained and keep opening; nothing is migrated.
`planEntrySchema` gains `detailPages: 0 | 1 | 2` (the planner's estimate of how many detail pages
the sources can fill; the writer may return fewer, never more).

Phase 1 adds these schemas, the types, a sample (`sample.ts`) with the 6/11 customs entry and one
7/11-style detail page, and **stub** functions with final signatures so phase 2 can work in parallel:

```ts
// shared/canvas/portfolio/compose_brief.ts
export function composeBrief(entry: BriefInput, ctx: SheetContext): Sheet
export function briefOverBudget(page: BriefPage, hasImage: boolean): BudgetIssue[]
export function briefSlotBudgets(): SlotBudget[]
// shared/canvas/portfolio/compose_detail.ts
export function composeDetail(page: DetailPage, ctx: SheetContext & { entryIndex: number }): Sheet
export function detailOverBudget(page: DetailPage): BudgetIssue[]
export function detailSlotBudgets(): SlotBudget[]
```

`SheetContext` = `{ sheetId, index, sources, reps, footer, page, total }` as `composeEntry` uses today.

## 4. Sources at the end

- `composePortfolio` emits: cover, then per entry its brief + details, then the **sources appendix**.
- The appendix lists every cited document once, numbered by the existing document-wide
  `citationNumbers`, grouped under each entry's number and title ("01 Automating customs
  documentation": refs 1, 2). Header like the detail page (badge "S" or the next section number,
  eyebrow "SOURCES", heading "Sources and evidence"), reference rows (number, document, locator,
  note), continuation pages with the same header when it overflows. No per-entry sources pages.
- `pagePlan` returns the new shape; the page strip labels `Cover`, `Entry 1`, `Entry 1 · detail`,
  `Sources`; regenerate recomposes the appendix whenever any entry changes.
- The template gallery, seeder and thumbnails show `cover`, `brief`, `detail`, `sources`.

## 5. Relevant illustrations

Today `illustrationPrompt` sends title/intro/category and forbids almost everything, so pictures
come out abstract. New approach:

- The writer fills `illustration` (section 3): `subject` (what is shown, concretely),
  `scene` (who/what is doing what, where: "a customs officer feeds invoices onto a conveyor that
  passes a camera, a padlock and a monitor showing extracted fields"), `objects` (the 3-6 things
  that must appear). Prompt rule: depict the entry's actual workflow from the challenge/solution/steps,
  no invented products or brands.
- `illustrationPrompt` builds from `illustration` + headline + steps: a flat editorial vector scene
  like the 6/11 hero (one stylised generic person allowed, no faces with likeness, objects and
  screens with icon-level abstract UI), navy/gold/off-white palette, landscape ~4:3 for the hero
  card, still no readable text, logos, real data or charts presented as evidence.
- The source-picture scorer (`portfolio_image_planner.ts`) scores against the illustration subject,
  objects, headline and solution, not only the plan's terms.

## 6. Work split (one Sonnet agent each, own worktree off `feature/case-study-brief`)

| Phase | Agent                      | Owns (files)                                                                                                                                                                                                        |
| ----- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | contract                   | `content.ts` schemas/types, `sample.ts`, stub `compose_brief.ts` / `compose_detail.ts`, unit tests for the schemas                                                                                                  |
| 2     | brief-layout               | `compose_brief.ts`, new tokens in `tokens.ts` (append-only `BRIEF` block), brief tests                                                                                                                              |
| 2     | detail-layout              | `compose_detail.ts`, new tokens in `tokens.ts` (append-only `DETAIL` block), detail tests                                                                                                                           |
| 2     | assembly-sources           | `compose.ts` (composePortfolio, pagePlan, sources appendix), `portfolio_regenerate.ts`, `portfolio_pipeline.ts` assembly, seeder, `template_gallery.tsx`, `generation.ts` labels, export trailing-sources check     |
| 2     | writer-prompts             | `portfolio_prompts.ts`, `portfolio_writer.ts`, `portfolio_planner.ts`, `quality.ts`, `open_router_service.ts` tool schemas, prompt snapshots                                                                        |
| 2     | images                     | `image_generation_service.ts`, `portfolio_image_planner.ts`, their tests                                                                                                                                            |
| 3     | main session               | merge the phase 2 branches into `feature/case-study-brief`                                                                                                                                                          |
| 4     | review (Opus)              | checks everything (typecheck, lint, tests, a rendered sample PDF against 6/11 and 7/11, the plan) and writes `docs/case-study-brief-checklist.md`: one numbered error per line, with file, symptom and expected fix |
| 5     | fix (Haiku, one per error) | each fixes exactly one checklist item in its own worktree; the main session merges them                                                                                                                             |
| 6     | ship (Opus)                | merges `feature/case-study-brief` into `dev`, pushes, opens the PR                                                                                                                                                  |

Worktree setup: `git worktree add -b feature/csb-<agent> ../capstone_demo-wt/csb-<agent> feature/case-study-brief`,
then `ln -s /home/john/projects/capstone_demo/node_modules node_modules` and copy `.env` from the main checkout.
