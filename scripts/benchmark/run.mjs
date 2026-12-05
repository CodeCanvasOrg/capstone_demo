// Portfolio benchmark: runs the real upload → prepare → plan → write → compose → save → render
// pipeline on the frozen corpus and records timing, tokens, cost, grounding and output quality.
//
//   npm run bench:portfolio -- [--limit N] [--only id1,id2] [--no-judge] [--judge-model M] [--out DIR]
//
// See docs/benchmark.md for the protocol and metric definitions.
import '@poppinss/ts-exec'
import { boot } from './pipeline-runtime.mjs'
import { audit, judge } from './audit.mjs'
import { summarize, markdown, csv } from './report.mjs'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { randomUUID, createHash } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
process.chdir(repo)
process.env.LOG_LEVEL = 'error'

const argv = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = argv.indexOf(name)
  return i < 0 ? fallback : argv[i + 1]
}
const limit = Number(flag('--limit', Infinity))
const only = flag('--only', '').split(',').filter(Boolean)
const noJudge = argv.includes('--no-judge')
const judgeModel = flag('--judge-model', 'anthropic/claude-sonnet-5.5')
const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
const out = path.resolve(flag('--out', `output/benchmark/${timestamp}`))
await mkdir(out, { recursive: true })

const corpus = JSON.parse(await readFile(new URL('./corpus.json', import.meta.url), 'utf8'))
const selected = corpus.filter((x) => !only.length || only.includes(x.id)).slice(0, limit)
if (!selected.length) throw new Error('No corpus sources selected')
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()
const revision = git('rev-parse', '--short', 'HEAD')

const state = {
  startedAt: new Date().toISOString(),
  revision,
  branch: git('rev-parse', '--abbrev-ref', 'HEAD'),
  options: { templateSet: 'portfolio', entries: 1, depth: 'standard', images: false },
  judge: noJudge ? null : { model: judgeModel, maxClaimsPerSource: 20 },
  protocol: {
    sources: selected.length,
    trialsPerSource: 1,
    selection:
      'Ten preselected public HumbleBee AI case-study PDFs spanning platform architecture, automation, NLP, MLOps, predictive analytics and computer vision; corpus paths and SHA-256 hashes frozen before generation.',
    execution: 'Sequential; one isolated benchmark workspace; new upload and preparation per PDF.',
    timing:
      'Monotonic wall clock. Preparation = upload, extraction, chunking, embedding, persistence. Generation = planner + writer calls + correctives + composition. LLM latency is the sum of OpenRouter request durations per stage. Save and PDF render measured separately. Queue wait and UI excluded.',
    accuracy:
      'Deterministic: every number in client copy is checked against its cited chunks and against the whole source. LLM judge: up to 20 claims per source (numeric claims first), each shown only with the chunks it cites, labelled supported / partial / unsupported / unverifiable by a different model than the writer.',
    limits: [
      'One run per source; no repeated-run distribution',
      'Small convenience sample of company case studies, not scanned or adversarial PDFs',
      'Images disabled; image generation latency not included',
      'Single-user local harness; not a concurrency or UI usability study',
      'The judge is an LLM, not independent human adjudication',
      'Embedding tokens are not reported by the embeddings endpoint usage observer',
    ],
  },
  sources: [],
  llmCalls: [],
}
const save = () => writeFile(path.join(out, 'results.json'), JSON.stringify(state, null, 2))

// --- LLM usage observer: wraps fetch for OpenRouter chat completions without changing behaviour
// beyond asking OpenRouter to include usage/cost in the response.
let currentSource = null
const record = (call) =>
  state.llmCalls.push({ source: currentSource, at: new Date().toISOString(), ...call })
const isChat = (url) => /\/chat\/completions(\?|$)/.test(url) && /openrouter/.test(url)
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : (input?.url ?? String(input))
  if (!isChat(url) || typeof init?.body !== 'string') return originalFetch(input, init)
  let request = {}
  try {
    request = JSON.parse(init.body)
    request.usage = { ...(request.usage ?? {}), include: true }
    init = { ...init, body: JSON.stringify(request) }
  } catch {}
  const started = performance.now()
  const res = await originalFetch(input, init)
  const latencyMs = performance.now() - started
  const source = currentSource
  res
    .clone()
    .json()
    .then((json) =>
      state.llmCalls.push({
        source,
        at: new Date().toISOString(),
        stage: stageOf(request),
        model: request.model ?? json.model ?? null,
        status: res.status,
        latencyMs,
        promptTokens: json.usage?.prompt_tokens ?? null,
        completionTokens: json.usage?.completion_tokens ?? null,
        totalTokens: json.usage?.total_tokens ?? null,
        costUsd: json.usage?.cost ?? null,
      })
    )
    .catch(() => {})
  return res
}

/** Stage from the forced tool name; a request with prior assistant turns is a corrective. */
function stageOf(req) {
  const tool =
    req.tool_choice?.function?.name ??
    (req.tools?.length === 1 ? req.tools[0]?.function?.name : null) ??
    (req.response_format?.json_schema?.name || null)
  const base =
    {
      plan_portfolio: 'planner',
      write_case_study_brief: 'writer_brief',
      write_case_study_continuation: 'writer_continuation',
    }[tool] ?? (tool ? `tool:${tool}` : 'other')
  const corrective =
    (req.messages ?? []).filter((m) => m.role === 'assistant' || m.role === 'tool').length > 0
  return corrective ? `${base}_corrective` : base
}

let app, drive, Pdf
try {
  app = await boot()
  const { default: db } = await import('@adonisjs/lucid/services/db')
  const { default: Workspace } = await import('#services/workspaces/workspace_service')
  const { default: Access } = await import('#services/workspaces/access_service')
  const { default: Upload } = await import('#services/upload_service')
  const { default: Tasks } = await import('#services/workspaces/task_service')
  const { default: Processing } = await import('#services/documents/processing_service')
  const { default: Documents } = await import('#services/documents/document_service')
  const { default: Operator } = await import('#services/canvas/generation/canvas_operator')
  const { default: Pipeline } = await import('#services/canvas/generation/canvas_pipeline')
  const { default: Generation } =
    await import('#services/canvas/generation/canvas_generation_service')
  const { default: Render } = await import('#services/canvas/portfolio/portfolio_render_service')
  const { default: ExportPdf } = await import('#services/exports/pdf_service')
  const { inspectPdf } = await import('#services/exports/pdf_inspector')
  const quality = await import('../../shared/canvas/portfolio/quality.ts')
  const { default: config } = await import('#config/open_router')
  const { default: embedding } = await import('#config/embeddings')
  const { default: pdfConfig } = await import('#config/pdf_worker')
  const { default: env } = await import('#start/env')
  drive = (await import('@adonisjs/drive/services/main')).default
  Pdf = (await import('#services/documents/pdf_worker_service')).default
  drive.fake()

  const account = await new Workspace().register({
    fullName: 'Portfolio benchmark',
    email: `benchmark-${randomUUID()}@example.invalid`,
    password: randomUUID() + randomUUID(),
  })
  const { context } = await new Access().resolve(account.id, account.lastWorkspaceId)
  state.workspaceId = context.workspaceId
  state.models = {
    planner: config.canvasPlannerModel,
    writer: config.canvasWriterModel,
    embedding: embedding.model,
    dimensions: embedding.dimensions,
  }
  state.environment = {
    node: process.version,
    database: (await db.rawQuery('select current_database() as name')).rows[0].name,
    extractor: pdfConfig.extractor,
    queue: env.get('QUEUE_DRIVER'),
    storage: 'drive.fake (temporary local disk)',
  }
  const options = new Generation().options(state.options)
  const tasks = new Tasks()
  const operator = new Operator()
  // Validators are looked up by name so the harness survives page-design renames.
  const validators = Object.entries(quality).filter(
    ([n, v]) => typeof v === 'function' && /^validate/i.test(n)
  )

  for (const source of selected) {
    currentSource = source.id
    const dir = path.join(out, source.id)
    await mkdir(dir, { recursive: true })
    const row = {
      id: source.id,
      title: source.title,
      category: source.category,
      sourceWords: source.words,
      inputSha256: source.sha256,
      status: 'started',
      timingMs: {},
      phases: {},
    }
    state.sources.push(row)
    await save()
    console.log(`▶ ${source.id}`)
    const totalStart = performance.now()
    let phase = 'preparation'
    try {
      const t = performance.now()
      const bytes = await readFile(source.path)
      if (createHash('sha256').update(bytes).digest('hex') !== source.sha256)
        throw Error('Input SHA-256 mismatch')
      const file = await new Upload().upload(context, {
        filename: path.basename(source.path),
        contents: bytes,
      })
      row.fileId = file.id
      const task = await db
        .from('workspace_tasks')
        .where({ workspace_id: context.workspaceId, file_id: file.id, kind: 'ingest' })
        .orderBy('created_at', 'desc')
        .first()
      const lease = task && (await tasks.claim(task.id))
      if (!lease) throw Error('Ingest task was not claimable')
      const heartbeat = setInterval(() => void tasks.renew(lease).catch(() => {}), 20000)
      try {
        await new Processing().processRun(lease)
      } finally {
        clearInterval(heartbeat)
      }
      const doc = await new Documents().create(
        context,
        {
          title: source.title,
          description:
            'Create a clear, evidence-linked case study for a company portfolio using only the selected source PDF. Cover the problem, delivered solution and reported outcomes. Preserve the exact units, qualifiers and comparison scope of numerical claims. Do not invent measured results or future plans when the source does not provide them.',
          sourceMode: 'files',
        },
        [file.id]
      )
      row.documentId = doc.id
      const input = await operator.inputs(context, doc.id)
      if (input.pins.length !== 1) throw Error('Expected exactly one prepared source pin')
      row.timingMs.preparation = performance.now() - t
      const chunks = await db
        .from('chunks')
        .where({ workspace_id: context.workspaceId, file_id: file.id })
        .select('id', 'chunk_index', 'content', 'context')
      await writeFile(path.join(dir, 'prepared-chunks.json'), JSON.stringify(chunks, null, 2))
      row.chunks = chunks.length
      row.phases.preparation = 'success'

      phase = 'generation'
      const g = performance.now()
      const generated = await new Pipeline().generate({
        context,
        documentId: doc.id,
        title: input.title,
        brief: input.brief,
        pins: input.pins,
        options,
        guard: async () => {},
      })
      row.timingMs.generation = performance.now() - g
      row.phases.generation = 'success'
      row.metrics = generated.metrics
      row.modelsUsed = generated.models
      row.coverageGaps = generated.plan?.coverageGaps ?? null
      await writeFile(path.join(dir, 'generated.json'), JSON.stringify(generated, null, 2))

      const report = quality.portfolioReport?.(generated.canvas)
      row.report = report
        ? {
            pages: report.pages.map((p) => ({
              index: p.index,
              kind: p.portfolio,
              words: p.words,
              fill: p.fill,
              citations: p.citations,
            })),
            maxOverlap: report.maxOverlap,
            placeholders: report.placeholders,
          }
        : null
      row.pageDesigns = generated.pages.map((p) => p.design)
      row.continuationProduced =
        generated.pages.some((p) => !['cover', 'brief', 'sources'].includes(p.design)) ||
        generated.pages.some((p) => p.content?.continuation)
      const evidence = new Map(Object.entries(generated.evidence ?? {}))
      row.validationProblems = []
      for (const p of generated.pages) {
        const v = validators.find(([n]) => n.toLowerCase() === `validate${p.design}`.toLowerCase())
        if (v)
          try {
            row.validationProblems.push(
              ...v[1](p.content, evidence).map((x) => ({ page: p.design, problem: x }))
            )
          } catch (e) {
            row.validationProblems.push({
              page: p.design,
              problem: `validator threw: ${e.message}`,
            })
          }
      }

      phase = 'save'
      await doc.refresh()
      let s = performance.now()
      const saved = await operator.save(context, doc, generated, options)
      row.timingMs.save = performance.now() - s
      row.versionId = saved.version.id
      row.phases.save = 'success'

      phase = 'render'
      s = performance.now()
      const html = await new Render().html(generated.canvas)
      await writeFile(path.join(dir, 'output.html'), html)
      const pdf = Buffer.from(await ExportPdf.fromHtml(html))
      await writeFile(path.join(dir, 'output.pdf'), pdf)
      row.timingMs.render = performance.now() - s
      const inspected = await inspectPdf(path.join(dir, 'output.pdf'))
      row.pdf = {
        pages: inspected.pages,
        bytes: inspected.bytes,
        fonts: inspected.fonts,
        sha256: createHash('sha256').update(pdf).digest('hex'),
      }
      row.pageCountMatches = inspected.pages === generated.canvas.sheets.length
      row.renderOk = row.pageCountMatches && inspected.text.trim().length > 100
      row.phases.render = row.renderOk ? 'success' : 'failed'
      await writeFile(path.join(dir, 'output-text.txt'), inspected.text)
      try {
        execFileSync(
          'pdftoppm',
          ['-png', '-r', '110', path.join(dir, 'output.pdf'), path.join(dir, 'page')],
          {
            stdio: 'ignore',
          }
        )
      } catch {}
      row.timingMs.total = performance.now() - totalStart

      phase = 'audit'
      const a = audit(generated, chunks)
      row.audit = a.totals
      const auditFile = { totals: a.totals, claims: a.claims }
      if (!noJudge) {
        auditFile.judge = await judge(a, {
          fetchImpl: originalFetch,
          baseUrl: config.baseUrl,
          apiKey: config.apiKey.release(),
          model: judgeModel,
          record,
        })
        row.judge = {
          sampled: auditFile.judge.sampled,
          counts: auditFile.judge.counts,
          precision: auditFile.judge.precision,
          lenientPrecision: auditFile.judge.lenientPrecision,
          error: auditFile.judge.error,
        }
      }
      await writeFile(path.join(dir, 'audit.json'), JSON.stringify(auditFile, null, 2))
      row.status = row.renderOk ? 'completed' : 'render_check_failed'
      console.log(
        `✔ ${source.id} ${(row.timingMs.total / 1000).toFixed(1)}s pages=${row.pdf.pages} precision=${row.judge?.precision ?? '—'}`
      )
    } catch (e) {
      row.status = 'failed'
      row.failedPhase = phase
      row.error = String(e?.stack || e).slice(0, 2000)
      row.phases[phase] = 'failed'
      row.timingMs.total ??= performance.now() - totalStart
      console.log(`✘ ${source.id} (${phase}): ${String(e?.message ?? e).slice(0, 200)}`)
      if (/insufficient credits|authentication failed|\b40[12]\b/i.test(row.error)) {
        state.stoppedReason = 'Provider account could not continue'
        await save()
        break
      }
    }
    // Let in-flight usage bodies resolve before attributing the next source.
    await new Promise((r) => setTimeout(r, 500))
    await save()
  }
  state.completedAt = new Date().toISOString()
} catch (e) {
  state.fatalError = String(e?.stack || e)
  process.exitCode = 1
} finally {
  globalThis.fetch = originalFetch
  await new Promise((r) => setTimeout(r, 500))
  const summary = summarize(state)
  await save()
  await writeFile(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2))
  await writeFile(path.join(out, 'summary.md'), markdown(state, summary))
  await writeFile(path.join(out, 'per-source.csv'), csv(state))
  console.log(`Results: ${out}`)
  if (Pdf) await Pdf.shutdown()
  if (drive) drive.restore()
  if (app) await app.terminate()
}
