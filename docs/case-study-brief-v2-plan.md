# Case study brief v2: classic entry pages after the brief, and a full brief

Status: in progress, 3 Dec 2026. Branch: `feature/case-study-brief-v2` (from `dev` at 8d11d19).
Follows `docs/case-study-brief-plan.md` (v1, PR #65).

## What the user asked

1. The **project brief** (first page of each entry) keeps the new 6/11 design (`brief`).
2. The pages **after** the brief use the **old entry design**: the row-based `entry` page as it was
   before v1 (tag pill + section number, gold section label, title, gold rule, intro, figure frame,
   labelled rows with red constraints and gold superscripts, footer). Source of truth for that page:
   commit `08ff780` (`git show 08ff780:shared/canvas/portfolio/compose.ts`, `composeEntry`, `header`,
   `rowCitations`; `tokens.ts` `ENTRY`, `HEADER`, `rowLines`, `rowHeights`; `content.ts` row schemas,
   `entryOverBudget`, `fitEntry`, `entrySlotBudgets`; `portfolio_prompts.ts` `entrySystem`). The v1
   `detail` (7/11) page is removed.
3. **The brief must be full.** One full brief page is better than several sparse pages. No visible
   hole above the footnotes; continuation pages appear only when there is enough material to fill one.

Unchanged from v1: the cover, the sources appendix at the end of the document, evidence tags and caveat
symbols, figure checks, illustration prompting for the brief.

## Document order

```
cover
for each entry:
  brief                          (6/11, always exactly one, always full)
  entry ("continued") x 0..1     (old row design, only when its rows fill the page; see Fill rules)
sources x 1..n                   (appendix at the end, as in v1)
```

At most **one** continuation page per entry (was two detail pages). Page strip labels: `Cover`,
`Entry 1`, `Entry 1 · continued`, `Sources`.

## Continuation page (design id `entry`)

The old layout, unchanged in look. Differences in content only:

- header: same tag pill with the entry number, the entry's category as the section label, the entry
  title, and an intro that says what this page adds (not a repeat of the brief subhead);
- rows: 6 to 8 rows with labels the brief does not already carry. The brief already shows Challenge,
  Solution and the steps, so continuation rows use: Context, Research, Approach (detail beyond the
  steps), Evaluation, Evidence, Constraints, Lessons, Next steps — in that order where they apply;
- figure: only real source/uploaded pictures not already used on the brief (never a second AI
  illustration); no picture → the wide layout, as the old page did;
- footnote superscripts use the document-wide numbering, listed in the appendix;
- **all text is black (`#000000`)**, per the user: title, section label, intro, row labels, row
  bodies (no green), constraints (still bold, but black, not red), footer and superscript numbers.
  Non-text accents (gold rule, hairlines, figure frame) keep their colours. The only exception is text
  printed on a dark fill (the navy tag pill number), which stays white so it is legible.

Content type `ContinuationPage` (in `content.ts`): the old `LegacyEntryPage` row shape (`title`,
`category`, `intro`, `rows[]` {label, body, constraint?, chunks}, `claims[]`, `summary`,
`reviewer_notes`), minus `sourceNotes`/`evidenceNote`/`sourcesIntro` (no per-entry sources page any
more). `EntryPage = BriefPage & { continuation?: ContinuationPage }`.

## Fill rules

**Brief fill.** `briefFill(page, hasImage): number` (0..1) measures how much of the space between the
top of the challenge/solution band and the footnote rule the content uses. Targets:

- the writer aims every field at its maximum length (prompt says "fill each slot; a short slot leaves
  a hole") and the brief prompt asks for 3 results, 4 steps and 3 capabilities whenever the sources
  support them, plus the roadmap and CTA;
- after writing: if `briefFill < 0.9` and the sources have more material, one **expand** corrective
  asks the model to lengthen the named short fields (challenge, solution, step bodies, capability
  bodies) from the supplied chunks, never inventing; the result goes through the normal
  validate → condense → fit loop;
- the layout then **distributes leftover vertical space** between the bands (equal extra gaps, capped
  at ~18 pt per gap) so a slightly short brief still ends at the footnote rule instead of leaving a
  block of white at the bottom. If content is so thin that gaps would exceed the cap, the remaining
  slack goes under the hero card / stat band, never a hole above the footnotes;
- material that does not fit the brief is the continuation page's input, not a reason to shrink the brief.

**Continuation threshold.** A continuation page is written only when the planner's `detailPages`
(renamed `continuation: boolean`) is true and the entry's retrieved source words exceed
`CONTINUATION_MIN_WORDS` (start at 900, a documented constant). After writing, it is kept only when it
has at least 6 printed rows (fewer cannot fill the page even with spread rows) and its row fill (`entryFill`, restored from 08ff780) ≥ 0.75; otherwise it
is dropped and its reviewer notes move to the brief. Never print a sparse page.

## Work split (one Sonnet agent each, own worktree off `feature/case-study-brief-v2`)

Rules for every agent: never use `git stash`; run unit tests, typecheck and lint only — **no
functional or browser specs** (the test DB is shared; they run serially at integration).

| Phase | Agent                     | Owns                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | contract                  | `content.ts`: restore row schemas from 08ff780 as `continuationPageSchema`/`ContinuationPage`, `EntryPage` with `continuation?`, plan `continuation: boolean` (replaces `detailPages`), restored `entryOverBudget`/`fitEntry`/`entrySlotBudgets`/`entryFill` for the continuation page, a sample continuation page in `sample.ts`; stub `briefFill` in `compose_brief.ts`; keep the repo compiling (delete `compose_detail.ts` and the detail schemas, adapting callers minimally) |
| 2     | continuation-layout       | `compose.ts` (restore `composeEntry`/`header`/`rowCitations` from 08ff780 as the continuation page, `composePortfolio`/`pagePlan`/appendix with brief + optional continuation), `tokens.ts` (restore `HEADER`, remove `DETAIL*`), seeder/gallery (`cover`, `brief`, `entry`, `sources`), page labels, regenerate design ids, `quality.ts` `portfolioKind`, Postman contract enum, template check, unit tests                                                                       |
| 2     | brief-fill                | `compose_brief.ts`: `briefFill`, vertical distribution of leftover space, budgets unchanged in meaning; brief unit tests and renders (sample, thin content, full content)                                                                                                                                                                                                                                                                                                          |
| 2     | writer                    | `portfolio_prompts.ts` (brief "fill each slot" rules, expand corrective, continuation prompt from the old `entrySystem` told what the brief already says), `portfolio_writer.ts` (brief expand step on `briefFill`, continuation write/keep/drop rules), `portfolio_planner.ts` (`continuation` flag + word threshold), `open_router_service.ts` tool `write_case_study_continuation` replacing `write_case_study_detail`, Postman mocks, prompt/quality unit tests                |
| 3     | main session              | merge phase 2                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 4     | review (Opus)             | checklist `docs/case-study-brief-v2-checklist.md`                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 5     | fix (Haiku, one per item) | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 6     | ship (Opus)               | serial functional + browser specs, merge into `dev`, push (PR #65 updates)                                                                                                                                                                                                                                                                                                                                                                                                         |
