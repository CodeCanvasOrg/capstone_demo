// Aggregates a benchmark state into summary.json, summary.md and per-source.csv.

const sum = (xs) => xs.reduce((n, x) => n + (Number(x) || 0), 0)
const stats = (values) => {
  const a = values.filter(Number.isFinite).sort((x, y) => x - y)
  if (!a.length) return null
  const q = (p) => a[Math.min(a.length - 1, Math.max(0, Math.ceil(a.length * p) - 1))]
  return {
    n: a.length,
    mean: sum(a) / a.length,
    median: a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2,
    p90: q(0.9),
    min: a[0],
    max: a.at(-1),
  }
}
const usageOf = (calls) => ({
  calls: calls.length,
  promptTokens: sum(calls.map((c) => c.promptTokens)),
  completionTokens: sum(calls.map((c) => c.completionTokens)),
  totalTokens: sum(calls.map((c) => c.totalTokens)),
  costUsd: sum(calls.map((c) => c.costUsd)),
  latencyMs: sum(calls.map((c) => c.latencyMs)),
})
const isGeneration = (c) => c.stage !== 'claim_judge'

export function summarize(state) {
  const rows = state.sources
  const ok = rows.filter((r) => r.status === 'completed')
  const calls = state.llmCalls ?? []
  const stages = [...new Set(calls.map((c) => c.stage))].sort()
  for (const r of rows) {
    const mine = calls.filter((c) => c.source === r.id)
    r.llm = {
      generation: usageOf(mine.filter(isGeneration)),
      judge: usageOf(mine.filter((c) => !isGeneration(c))),
    }
    r.llm.byStage = Object.fromEntries(
      [...new Set(mine.map((c) => c.stage))].map((s) => [
        s,
        usageOf(mine.filter((c) => c.stage === s)),
      ])
    )
    const pages = r.report?.pages ?? []
    const content = pages.filter((p) => !['cover', 'sources'].includes(p.kind))
    r.quality = {
      pages: r.pdf?.pages ?? null,
      contentPages: content.length,
      contentWords: sum(content.map((p) => p.words)),
      meanContentFill: content.length ? sum(content.map((p) => p.fill)) / content.length : null,
      minContentFill: content.length ? Math.min(...content.map((p) => p.fill)) : null,
    }
  }
  const phases = ['preparation', 'generation', 'save', 'render', 'total']
  const timingMs = Object.fromEntries(phases.map((p) => [p, stats(ok.map((r) => r.timingMs[p]))]))
  const genCalls = calls.filter(isGeneration)
  const judgeCounts = ['supported', 'partial', 'unsupported', 'unverifiable', 'missing'].reduce(
    (o, l) => ({ ...o, [l]: sum(ok.map((r) => r.judge?.counts?.[l])) }),
    {}
  )
  const checkable = judgeCounts.supported + judgeCounts.partial + judgeCounts.unsupported
  const audits = ok.map((r) => r.audit).filter(Boolean)
  const phaseSuccess = Object.fromEntries(
    ['preparation', 'generation', 'save', 'render'].map((p) => {
      const attempted = rows.filter((r) => r.phases[p])
      return [
        p,
        {
          attempted: attempted.length,
          succeeded: attempted.filter((r) => r.phases[p] === 'success').length,
        },
      ]
    })
  )
  return {
    revision: state.revision,
    branch: state.branch,
    startedAt: state.startedAt,
    completedAt: state.completedAt,
    models: state.models,
    judge: state.judge,
    sources: rows.length,
    completed: ok.length,
    successRate: rows.length ? ok.length / rows.length : null,
    phaseSuccess,
    failures: rows
      .filter((r) => r.status !== 'completed')
      .map((r) => ({ id: r.id, phase: r.failedPhase, error: r.error?.split('\n')[0] })),
    timingMs,
    llmLatencyMsPerSource: Object.fromEntries(
      stages
        .filter((s) => s !== 'claim_judge')
        .map((s) => [s, stats(ok.map((r) => r.llm.byStage[s]?.latencyMs ?? 0))])
    ),
    tokens: {
      generation: usageOf(genCalls),
      judge: usageOf(calls.filter((c) => !isGeneration(c))),
      byStage: Object.fromEntries(
        stages.map((s) => [s, usageOf(calls.filter((c) => c.stage === s))])
      ),
      perSource: {
        totalTokens: stats(ok.map((r) => r.llm.generation.totalTokens)),
        costUsd: stats(ok.map((r) => r.llm.generation.costUsd)),
        calls: stats(ok.map((r) => r.llm.generation.calls)),
      },
      correctiveCalls: genCalls.filter((c) => c.stage.endsWith('_corrective')).length,
    },
    accuracy: {
      judgeSampled: sum(ok.map((r) => r.judge?.sampled)),
      judgeCounts,
      precision: checkable ? judgeCounts.supported / checkable : null,
      lenientPrecision: checkable
        ? (judgeCounts.supported + judgeCounts.partial) / checkable
        : null,
      unsupportedRate: checkable ? judgeCounts.unsupported / checkable : null,
      perSourcePrecision: stats(ok.map((r) => r.judge?.precision)),
      numbers: sum(audits.map((a) => a.numbers)),
      numbersInCitedChunks: sum(audits.map((a) => a.numbersInCitedChunks)),
      numbersInSourceOnly: sum(audits.map((a) => a.numbersInSourceOnly)),
      numbersNotInSource: sum(audits.map((a) => a.numbersNotInSource)),
      hallucinatedNumberRate: sum(audits.map((a) => a.numbers))
        ? sum(audits.map((a) => a.numbersNotInSource)) / sum(audits.map((a) => a.numbers))
        : null,
      numberCitationPrecision: sum(audits.map((a) => a.citableNumbers))
        ? sum(audits.map((a) => a.citableNumbersInCitedChunks)) /
          sum(audits.map((a) => a.citableNumbers))
        : null,
      citationCoverage: sum(audits.map((a) => a.substantiveClaims))
        ? sum(audits.map((a) => a.citedClaims)) / sum(audits.map((a) => a.substantiveClaims))
        : null,
      invalidChunkIds: sum(audits.map((a) => a.invalidChunkIds.length)),
      validationProblems: sum(ok.map((r) => r.validationProblems?.length)),
    },
    quality: {
      pages: stats(ok.map((r) => r.quality.pages)),
      contentPages: stats(ok.map((r) => r.quality.contentPages)),
      contentWords: stats(ok.map((r) => r.quality.contentWords)),
      meanContentFill: stats(ok.map((r) => r.quality.meanContentFill)),
      minContentFill: stats(ok.map((r) => r.quality.minContentFill)),
      continuationRate: ok.length
        ? ok.filter((r) => r.continuationProduced).length / ok.length
        : null,
      pageCountMatchRate: ok.length
        ? ok.filter((r) => r.pageCountMatches).length / ok.length
        : null,
      placeholders: sum(ok.map((r) => r.report?.placeholders)),
      maxOverlap: Math.max(0, ...ok.map((r) => r.report?.maxOverlap ?? 0)),
      pdfBytes: stats(ok.map((r) => r.pdf?.bytes)),
    },
  }
}

const f = (x, d = 0) => (x == null || Number.isNaN(x) ? '—' : Number(x).toFixed(d))
const pct = (x) => (x == null ? '—' : `${(x * 100).toFixed(1)}%`)
const sec = (ms) => f(ms / 1000, 1)

export function markdown(state, s) {
  const L = []
  L.push(`# Portfolio benchmark`, '')
  L.push(
    `Revision \`${s.revision}\` (${s.branch}) · ${s.completed}/${s.sources} completed (${pct(s.successRate)}) · ${s.startedAt} → ${s.completedAt ?? 'unfinished'}`,
    ''
  )
  L.push(
    `Models: planner \`${s.models?.planner}\`, writer \`${s.models?.writer}\`, embeddings \`${s.models?.embedding}\`, judge \`${s.judge?.model ?? 'disabled'}\``,
    ''
  )
  L.push(
    '## Timing (seconds, completed sources)',
    '',
    '| Phase | Mean | Median | P90 | Min | Max |',
    '|---|---:|---:|---:|---:|---:|'
  )
  for (const [k, v] of Object.entries(s.timingMs))
    L.push(
      `| ${k} | ${sec(v?.mean)} | ${sec(v?.median)} | ${sec(v?.p90)} | ${sec(v?.min)} | ${sec(v?.max)} |`
    )
  L.push(
    '',
    '### LLM latency per source by stage (seconds)',
    '',
    '| Stage | Mean | Median | Max |',
    '|---|---:|---:|---:|'
  )
  for (const [k, v] of Object.entries(s.llmLatencyMsPerSource))
    L.push(`| ${k} | ${sec(v?.mean)} | ${sec(v?.median)} | ${sec(v?.max)} |`)
  L.push(
    '',
    '## Tokens and cost',
    '',
    '| Stage | Calls | Prompt | Completion | Total | Cost USD |',
    '|---|---:|---:|---:|---:|---:|'
  )
  for (const [k, v] of Object.entries(s.tokens.byStage))
    L.push(
      `| ${k} | ${v.calls} | ${v.promptTokens} | ${v.completionTokens} | ${v.totalTokens} | ${f(v.costUsd, 4)} |`
    )
  const g = s.tokens.generation
  L.push(
    `| **generation total** | ${g.calls} | ${g.promptTokens} | ${g.completionTokens} | ${g.totalTokens} | ${f(g.costUsd, 4)} |`
  )
  L.push(
    '',
    `Per document: ${f(s.tokens.perSource.totalTokens?.mean)} tokens mean (median ${f(s.tokens.perSource.totalTokens?.median)}), $${f(s.tokens.perSource.costUsd?.mean, 4)} mean, ${f(s.tokens.perSource.calls?.mean, 1)} LLM calls mean; ${s.tokens.correctiveCalls} corrective calls in total.`,
    ''
  )
  const a = s.accuracy
  L.push('## Accuracy and grounding', '', '| Metric | Value |', '|---|---:|')
  L.push(`| Claims judged | ${a.judgeSampled} |`)
  L.push(
    `| Supported / partial / unsupported / unverifiable | ${a.judgeCounts.supported} / ${a.judgeCounts.partial} / ${a.judgeCounts.unsupported} / ${a.judgeCounts.unverifiable} |`
  )
  L.push(`| Claim precision (supported ÷ checkable) | ${pct(a.precision)} |`)
  L.push(`| Lenient precision (supported + partial) | ${pct(a.lenientPrecision)} |`)
  L.push(`| Unsupported rate | ${pct(a.unsupportedRate)} |`)
  L.push(`| Numbers in client copy | ${a.numbers} |`)
  L.push(
    `| Numbers found in their own cited chunks (excl. headline/CTA/footnotes) | ${pct(a.numberCitationPrecision)} |`
  )
  L.push(
    `| Numbers not in the source at all (hallucinated-number rate) | ${pct(a.hallucinatedNumberRate)} (${a.numbersNotInSource}) |`
  )
  L.push(`| Citation coverage of substantive claims | ${pct(a.citationCoverage)} |`)
  L.push(`| Invalid chunk ids | ${a.invalidChunkIds} |`)
  L.push(`| Validator problems | ${a.validationProblems} |`)
  const q = s.quality
  L.push('', '## Output quality', '', '| Metric | Mean | Min | Max |', '|---|---:|---:|---:|')
  L.push(`| PDF pages | ${f(q.pages?.mean, 1)} | ${f(q.pages?.min)} | ${f(q.pages?.max)} |`)
  L.push(
    `| Content pages (brief + continuation) | ${f(q.contentPages?.mean, 1)} | ${f(q.contentPages?.min)} | ${f(q.contentPages?.max)} |`
  )
  L.push(
    `| Words on content pages | ${f(q.contentWords?.mean)} | ${f(q.contentWords?.min)} | ${f(q.contentWords?.max)} |`
  )
  L.push(
    `| Mean page fill | ${pct(q.meanContentFill?.mean)} | ${pct(q.meanContentFill?.min)} | ${pct(q.meanContentFill?.max)} |`
  )
  L.push(
    '',
    `Continuation page produced: ${pct(q.continuationRate)} · PDF page count matches canvas: ${pct(q.pageCountMatchRate)} · placeholders: ${q.placeholders} · max overlap: ${q.maxOverlap}`,
    ''
  )
  L.push(
    '## Per source',
    '',
    '| Source | Status | Total s | Gen s | Pages | Fill | Tokens | Cost USD | Precision | Numbers ok |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|'
  )
  for (const r of state.sources)
    L.push(
      `| ${r.id} | ${r.status} | ${sec(r.timingMs.total)} | ${sec(r.timingMs.generation)} | ${r.pdf?.pages ?? '—'} | ${pct(r.quality?.meanContentFill)} | ${r.llm?.generation.totalTokens ?? '—'} | ${f(r.llm?.generation.costUsd, 4)} | ${pct(r.judge?.precision)} | ${r.audit ? `${r.audit.citableNumbersInCitedChunks}/${r.audit.citableNumbers}` : '—'} |`
    )
  if (s.failures.length) {
    L.push('', '## Failures', '')
    for (const x of s.failures) L.push(`- **${x.id}** (${x.phase}): ${x.error}`)
  }
  L.push('', '## Limits', '', ...state.protocol.limits.map((x) => `- ${x}`), '')
  return L.join('\n')
}

export function csv(state) {
  const cols = [
    'id',
    'status',
    'preparation_ms',
    'generation_ms',
    'save_ms',
    'render_ms',
    'total_ms',
    'pages',
    'content_words',
    'mean_fill',
    'continuation',
    'llm_calls',
    'prompt_tokens',
    'completion_tokens',
    'total_tokens',
    'cost_usd',
    'judge_sampled',
    'supported',
    'partial',
    'unsupported',
    'unverifiable',
    'precision',
    'numbers',
    'numbers_in_cited',
    'numbers_not_in_source',
    'citation_coverage',
    'validation_problems',
    'error',
  ]
  const esc = (v) =>
    v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v)
  const lines = state.sources.map((r) =>
    [
      r.id,
      r.status,
      ...['preparation', 'generation', 'save', 'render', 'total'].map((k) =>
        r.timingMs[k] != null ? Math.round(r.timingMs[k]) : ''
      ),
      r.pdf?.pages,
      r.quality?.contentWords,
      r.quality?.meanContentFill?.toFixed(3),
      r.continuationProduced,
      r.llm?.generation.calls,
      r.llm?.generation.promptTokens,
      r.llm?.generation.completionTokens,
      r.llm?.generation.totalTokens,
      r.llm?.generation.costUsd?.toFixed(6),
      r.judge?.sampled,
      r.judge?.counts?.supported,
      r.judge?.counts?.partial,
      r.judge?.counts?.unsupported,
      r.judge?.counts?.unverifiable,
      r.judge?.precision?.toFixed(3),
      r.audit?.numbers,
      r.audit?.numbersInCitedChunks,
      r.audit?.numbersNotInSource,
      r.audit?.citationCoverage?.toFixed(3),
      r.validationProblems?.length,
      r.error?.split('\n')[0],
    ]
      .map(esc)
      .join(',')
  )
  return [cols.join(','), ...lines].join('\n') + '\n'
}
