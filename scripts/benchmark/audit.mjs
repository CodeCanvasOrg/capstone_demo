// Grounding audit for one generated portfolio.
//
// A "claim" is any client-facing text field in a page's content (brief / continuation blocks)
// that cites chunks through the nearest `chunks` array of its own object. Reviewer-only
// fields (summary, reviewer_notes, illustration prompts) are not claims.

const SKIP_KEYS = new Set([
  'chunks',
  'chunkIds',
  'citedChunkIds',
  'illustration',
  'image',
  'images',
  'summary',
  'reviewer_notes',
  'reviewerNotes',
  'evidence',
  'kind',
  'type',
  'layout',
  'id',
])
// Framing fields are not expected to carry their own citations (headline, CTA, footnote caveats).
const FRAMING = /^(headline|subhead|title|category|cta|footnotes|sectionHeader|header)\b/

const NUMBER = /(?<![\w.])\d+(?:[.,]\d+)*(?:\s?%|\s?x\b|\+)?/g

/** Normalise "1,000" → "1000", "90 %" → "90%" so source and output compare equal. */
const norm = (n) =>
  n
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/\s+/g, '')
    .toLowerCase()

function numbersIn(text) {
  return [...text.matchAll(NUMBER)].map((m) => norm(m[0]))
}

/** Walk content; yield { path, text, chunks } for every string field, with the nearest chunks. */
function* fields(value, path = '', inherited = []) {
  if (typeof value === 'string') {
    if (value.trim()) yield { path, text: value.trim(), chunks: inherited }
    return
  }
  if (Array.isArray(value)) {
    for (const [i, v] of value.entries()) yield* fields(v, `${path}[${i}]`, inherited)
    return
  }
  if (value && typeof value === 'object') {
    const own =
      Array.isArray(value.chunks) && value.chunks.length ? value.chunks.map(String) : inherited
    for (const [k, v] of Object.entries(value)) {
      if (SKIP_KEYS.has(k)) continue
      yield* fields(v, path ? `${path}.${k}` : k, own)
    }
  }
}

/** Pages that carry client copy with citations (not cover / sources appendix). */
const contentPage = (p) => !['cover', 'sources'].includes(p.design)

export function audit(generated, chunks) {
  const byId = new Map(chunks.map((c) => [String(c.id), String(c.content ?? '')]))
  const sourceNumbers = new Set(chunks.flatMap((c) => numbersIn(String(c.content ?? ''))))
  const claims = []
  for (const page of (generated.pages ?? []).filter(contentPage)) {
    for (const f of fields(page.content)) {
      const words = f.text.split(/\s+/).length
      const nums = numbersIn(f.text)
      // Short labels (titles, button text, step titles) are not claims unless they carry a number.
      if (words < 6 && !nums.length) continue
      const cited = f.chunks.filter((id) => byId.has(id))
      const citedText = cited.map((id) => byId.get(id)).join('\n')
      const citedNumbers = new Set(numbersIn(citedText))
      claims.push({
        page: page.design,
        path: f.path,
        text: f.text,
        words,
        chunkIds: f.chunks,
        invalidChunkIds: f.chunks.filter((id) => !byId.has(id)),
        cited: cited.length > 0,
        framing: FRAMING.test(f.path),
        numbers: nums.map((n) => ({
          value: n,
          inCitedChunks: citedNumbers.has(n),
          inSource: sourceNumbers.has(n),
        })),
      })
    }
  }
  const numbers = claims.flatMap((c) => c.numbers)
  const citable = claims.filter((c) => !c.framing).flatMap((c) => c.numbers)
  const substantive = claims.filter((c) => c.words >= 6 && !c.framing)
  return {
    claims,
    totals: {
      claims: claims.length,
      substantiveClaims: substantive.length,
      citedClaims: substantive.filter((c) => c.cited).length,
      citationCoverage: substantive.length
        ? substantive.filter((c) => c.cited).length / substantive.length
        : null,
      invalidChunkIds: [...new Set(claims.flatMap((c) => c.invalidChunkIds))],
      numbers: numbers.length,
      numbersInCitedChunks: numbers.filter((n) => n.inCitedChunks).length,
      numbersInSourceOnly: numbers.filter((n) => !n.inCitedChunks && n.inSource).length,
      numbersNotInSource: numbers.filter((n) => !n.inSource).length,
      // A number that appears nowhere in the source PDF is the hallucinated-number signal.
      hallucinatedNumberRate: numbers.length
        ? numbers.filter((n) => !n.inSource).length / numbers.length
        : null,
      citableNumbers: citable.length,
      citableNumbersInCitedChunks: citable.filter((n) => n.inCitedChunks).length,
      numberCitationPrecision: citable.length
        ? citable.filter((n) => n.inCitedChunks).length / citable.length
        : null,
    },
    chunkText: byId,
  }
}

const LABELS = ['supported', 'partial', 'unsupported', 'unverifiable']

/**
 * LLM judge: each sampled claim is shown with ONLY the chunks it cites (uncited claims with the
 * whole source, flagged), and labelled supported / partial / unsupported / unverifiable.
 * Deterministic sample: every claim with a number first, then the rest in document order, up to `max`.
 */
export async function judge(result, { fetchImpl, baseUrl, apiKey, model, max = 20, record }) {
  const withNumbers = result.claims.filter((c) => c.numbers.length)
  const rest = result.claims.filter((c) => !c.numbers.length && c.words >= 6)
  const sample = [...withNumbers, ...rest].slice(0, max)
  if (!sample.length) return { model, sampled: 0, labels: [], counts: {}, precision: null }
  const allSource = [...result.chunkText.values()].join('\n\n').slice(0, 24000)
  const items = sample.map((c, i) => ({
    i,
    claim: c.text,
    evidence: c.cited
      ? c.chunkIds
          .map((id) => result.chunkText.get(id))
          .filter(Boolean)
          .join('\n---\n')
      : `(UNCITED; full source follows)\n${allSource}`,
  }))
  const system =
    'You audit marketing case-study copy against source evidence. For every item, decide whether the evidence supports the claim. ' +
    'supported = every fact, number, unit and scope in the claim is stated in the evidence. partial = the gist is supported but a detail (number, unit, scope, qualifier like estimated vs measured) is missing, stronger or different. ' +
    'unsupported = the evidence contradicts it or it adds facts not in the evidence. unverifiable = the claim is generic framing with no checkable fact. ' +
    'Return JSON {"items":[{"i":0,"label":"supported","reason":"..."}]} covering every item.'
  const started = performance.now()
  const response = await fetchImpl(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'authorization': `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 6000,
      response_format: { type: 'json_object' },
      usage: { include: true },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: JSON.stringify({ items }) },
      ],
    }),
  })
  const latencyMs = performance.now() - started
  if (!response.ok)
    return {
      model,
      error: `judge HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`,
    }
  const body = await response.json()
  record?.({
    stage: 'claim_judge',
    model,
    latencyMs,
    promptTokens: body.usage?.prompt_tokens ?? null,
    completionTokens: body.usage?.completion_tokens ?? null,
    totalTokens: body.usage?.total_tokens ?? null,
    costUsd: body.usage?.cost ?? null,
  })
  let parsed = []
  try {
    const raw = body.choices?.[0]?.message?.content ?? '{}'
    parsed = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')).items ?? []
  } catch {
    return { model, error: 'judge returned invalid JSON', raw: body.choices?.[0]?.message?.content }
  }
  const labels = sample.map((c, i) => {
    const hit = parsed.find((p) => Number(p.i) === i)
    const label = LABELS.includes(String(hit?.label).toLowerCase())
      ? String(hit.label).toLowerCase()
      : 'missing'
    return { page: c.page, path: c.path, claim: c.text, label, reason: hit?.reason ?? null }
  })
  const counts = Object.fromEntries(
    [...LABELS, 'missing'].map((l) => [l, labels.filter((x) => x.label === l).length])
  )
  const judged = labels.filter((x) => x.label !== 'missing' && x.label !== 'unverifiable').length
  return {
    model,
    sampled: sample.length,
    labels,
    counts,
    // Precision over checkable claims: supported / (supported + partial + unsupported).
    precision: judged ? counts.supported / judged : null,
    lenientPrecision: judged ? (counts.supported + counts.partial) / judged : null,
  }
}
