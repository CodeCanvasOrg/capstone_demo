# Portfolio generation benchmark

```
npm run bench:portfolio -- [--limit N] [--only id1,id2] [--no-judge] [--judge-model M] [--out DIR]
```

Writes to `output/benchmark/<UTC timestamp>/` (gitignored). `scripts/benchmark/corpus.json` freezes the ten
source PDFs (paths, bytes, SHA-256); every input is rehashed before upload and a mismatch fails that source.

## Protocol

The harness (`scripts/benchmark/run.mjs`) boots Adonis, creates an isolated workspace, and for each PDF in turn:
uploads and processes it through the production ingestion path (extract, chunk, embed), runs
`CanvasPipeline.generate` (planner, cover, brief, continuation, correctives, composition), saves through
`CanvasOperator`, renders through `PortfolioRenderService` + the Chromium PDF service, rasterises pages with
`pdftoppm`, then audits the output. Options: portfolio template, one entry, standard depth, images off, one
trial per source. Storage is `drive.fake`; the database and models are the configured real ones. No app code
is changed by the benchmark.

## Outputs

| File                          | Content                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------- |
| `results.json`                | raw record: protocol, models, environment, every source row, every LLM call                       |
| `summary.json` / `summary.md` | aggregates (tables ready for a report)                                                            |
| `per-source.csv`              | one row per PDF                                                                                   |
| `<source>/`                   | `generated.json`, `prepared-chunks.json`, `output.html`, `output.pdf`, `page-N.png`, `audit.json` |

## Metrics

**Timing.** Monotonic wall clock per phase: preparation, generation, save, render, total. Aggregates over
completed sources: mean, median, nearest-rank p90, min, max. LLM latency per stage is the sum of OpenRouter
request durations for that stage within a source.

**Tokens and cost.** `globalThis.fetch` is wrapped for OpenRouter chat completions; the only change to the
request is `usage: {include: true}` so OpenRouter returns prompt/completion tokens and USD cost. Each call is
attributed to the current source and to a stage from the forced tool name (`plan_portfolio` → planner,
`write_case_study_brief` → writer_brief, `write_case_study_continuation` → writer_continuation, others as
`tool:<name>`); a request that already contains assistant/tool turns is labelled `<stage>_corrective`. Judge
calls are reported separately and excluded from generation cost. Embedding tokens are not captured.

**Accuracy and grounding** (`scripts/benchmark/audit.mjs`). A _claim_ is any client-facing text field of a
content page (reviewer notes, summaries and illustration prompts excluded) with ≥ 6 words or a number; its
citations are the nearest `chunks` array in its own object.

- _Claim precision_ — an LLM judge (default `anthropic/claude-sonnet-5.5`, a different model from the
  Haiku writer, temperature 0) labels up to 20 claims per source (all numeric claims first, then document
  order), each shown **only with the chunks it cites** (uncited claims with the full source):
  supported / partial / unsupported / unverifiable. Precision = supported ÷ (supported + partial +
  unsupported); lenient precision counts partial as supported.
- _Hallucinated-number rate_ — numbers in client copy that appear nowhere in the source text (after
  normalising `1,000` → `1000`, `90 %` → `90%`).
- _Number citation precision_ — numbers found in the claim's own cited chunks, excluding framing fields
  (headline, subhead, CTA, footnotes) that are not expected to carry citations.
- _Citation coverage_ — share of substantive non-framing claims that cite at least one valid chunk;
  _invalid chunk ids_ counts cited ids that are not chunks of the source.
- _Validator problems_ — `validate<design>` functions exported by `shared/canvas/portfolio/quality.ts`.

**Output quality.** From `portfolioReport`: pages, page kinds, words and fill per page, overlaps,
placeholders; whether a continuation page was produced; PDF page count equals canvas sheet count; PDF bytes
and fonts.

**Reliability.** Per-phase success counts, failures with phase and first error line, corrective call count.
A provider credit/auth failure stops the run.

## Limits

One run per source (no variance estimate); a small convenience sample of company case studies, not scanned
or adversarial PDFs; images disabled; single-user local harness; the judge is an LLM, not human
adjudication; source support does not establish that the company's own claims are true.
