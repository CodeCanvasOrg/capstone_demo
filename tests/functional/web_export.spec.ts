import { test } from '@japa/runner'
import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import drive from '@adonisjs/drive/services/main'
import { account, reset } from '../helpers/workspaces.ts'
import WorkspaceTask from '#models/workspace_task'
import VersionService from '#services/documents/version_service'
import DocumentExportService from '#services/exports/document_export_service'
import ExportPdfService from '#services/exports/pdf_service'
import TaskService from '#services/workspaces/task_service'
import TaskDispatchService from '#services/workspaces/task_dispatch_service'
import CanvasGenerationPage from '#models/canvas_generation_page'
import CanvasGenerationRun from '#models/canvas_generation_run'
import CanvasService from '#services/canvas/canvas_service'
import { composePortfolio } from '../../shared/canvas/portfolio/compose.ts'
import { SAMPLE } from '../../shared/canvas/portfolio/sample.ts'
import DocumentCanvas from '#models/document_canvas'
import { flagsOff, generatable } from '../helpers/portfolio_generation.ts'

async function saved() {
  const a = await account()
  const version = await new VersionService().save(a.context, a.document.id, {
    baseVersionId: null,
    mutationId: randomUUID(),
    content: {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'The challenge' }],
        },
        { type: 'paragraph', content: [{ type: 'text', text: 'Saved web draft <b>' }] },
      ],
    },
  })
  await a.document.refresh()
  return { ...a, version }
}

/** Saves a generated canvas portfolio (cover, one brief, one continuation page) as the document's version. */
async function generatedPortfolio(g: Awaited<ReturnType<typeof generatable>>) {
  // The sample portfolio without citations, so the canvas needs none of the document's sources.
  const bare = JSON.parse(JSON.stringify(SAMPLE, (key, value) => (key === 'chunks' ? [] : value)))
  const entry = { ...bare.entries[0], images: [] }
  const input = { ...bare, entries: [entry], sources: new Map() }
  const canvas = composePortfolio(input)
  const run = await CanvasGenerationRun.create({
    workspaceId: g.a.workspace.id,
    documentId: g.a.document.id,
    baseVersionId: g.baseVersionId,
    profile: 'academic',
    depth: 'standard',
    templateSet: 'portfolio',
    status: 'ready',
    plannerModel: 'test',
    writerModel: 'test',
    pipelineVersion: 'test',
    plan: {
      title: 'Sample',
      thesis: 't',
      audience: 'a',
      coverageGaps: [],
      pages: [],
      sources: {},
    },
  })
  const row = (index: number, designId: string, content: unknown) =>
    CanvasGenerationPage.create({
      runId: run.id,
      workspaceId: g.a.workspace.id,
      pageIndex: index,
      designId,
      status: 'fitted',
      purpose: designId,
      queries: [],
      chunkIds: [],
      citedChunkIds: [],
      imageIds: [],
      content,
      attempts: 1,
      notes: [],
    })
  await row(0, 'cover', {
    eyebrow: input.cover.eyebrow,
    title: input.cover.title,
    subtitle: input.cover.subtitle,
  })
  await row(1, 'brief', entry.page)
  await row(2, 'entry', entry.page.continuations[0])
  await row(3, 'sources', null)
  await new CanvasService().saveGenerated(g.a.context, g.a.document.id, {
    canvas,
    baseVersionId: g.baseVersionId,
    mutationId: randomUUID(),
    generationRunId: run.id,
  })
}

test.group('Web page export', (group) => {
  group.each.setup(reset)
  const dispatch = TaskDispatchService.prototype.dispatch
  const pdf = ExportPdfService.generate
  const disk = drive.use
  let stored: { key: string; body: Buffer; contentType?: string }[] = []
  group.each.setup(() => {
    stored = []
    TaskDispatchService.prototype.dispatch = async () => 0
    ExportPdfService.generate = async () => Buffer.from('local synthetic PDF')
    drive.use = () =>
      ({
        put: async (key: string, body: Buffer, options: { contentType?: string }) => {
          stored.push({ key, body, contentType: options.contentType })
        },
        delete: async () => {},
        getStream: async (key: string) =>
          Readable.from([stored.find((item) => item.key === key)?.body ?? Buffer.from('')]),
      }) as any
  })
  group.each.teardown(() => {
    TaskDispatchService.prototype.dispatch = dispatch
    ExportPdfService.generate = pdf
    drive.use = disk
  })

  test('a solo web export renders the saved content and downloads as an .html attachment', async ({
    client,
    assert,
  }) => {
    const a = await saved()
    const root = `/workspaces/${a.workspace.id}/documents/${a.document.id}`
    const response = await client
      .post(`${root}/exports/web`)
      .loginAs(a.user)
      .withCsrfToken()
      .header('accept', 'application/json')
      .json({ baseVersionId: a.version.id, mutationId: randomUUID() })
    response.assertStatus(202)
    const task = await WorkspaceTask.findOrFail(response.body().data.id)
    assert.equal(task.payload.format, 'web')
    const lease = await new TaskService().claim(task.id)
    await new DocumentExportService().render(lease!)

    assert.lengthOf(stored, 1)
    assert.match(stored[0].key, new RegExp(`/exports/${task.id}\\.html$`))
    assert.include(stored[0].contentType!, 'text/html')
    const html = stored[0].body.toString('utf8')
    assert.include(html, 'The challenge')
    assert.include(html, 'Saved web draft &lt;b&gt;')
    assert.notInclude(html, 'PREVIEW · NOT APPROVED')

    const polled = await client
      .get(`/workspaces/${a.workspace.id}/tasks/${task.id}`)
      .loginAs(a.user)
    polled.assertStatus(200)
    assert.equal(polled.body().data.result.format, 'web')

    const downloaded = await client.get(`${root}/exports/${task.id}/download`).loginAs(a.user)
    downloaded.assertStatus(200)
    assert.include(downloaded.header('content-type')!, 'text/html')
    assert.equal(downloaded.header('x-content-type-options'), 'nosniff')
    assert.match(downloaded.header('content-disposition')!, /^attachment; .*\.html$/)
  })

  test('PDF requests keep their original payload and a mutation id cannot switch format', async ({
    assert,
  }) => {
    const a = await saved()
    const service = new DocumentExportService()
    const input = { baseVersionId: a.version.id, mutationId: randomUUID() }
    const first = await service.request(a.context, a.document.id, input)
    assert.notProperty(first.payload, 'format')
    await assert.rejects(() =>
      service.request(a.context, a.document.id, { ...input, format: 'web' })
    )
  })

  test('the web preview is a draft page served under the preview CSP', async ({
    client,
    assert,
  }) => {
    const a = await saved()
    const response = await client
      .get(`/workspaces/${a.workspace.id}/documents/${a.document.id}/preview/web`)
      .loginAs(a.user)
    response.assertStatus(200)
    assert.include(response.header('content-type')!, 'text/html')
    assert.include(response.header('content-security-policy')!, "default-src 'none'")
    assert.include(response.text(), 'PREVIEW · NOT APPROVED')
    assert.include(response.text(), 'name="viewport"')
  })

  test('a canvas portfolio previews as the portfolio design, continuation pages included', async ({
    client,
    assert,
  }) => {
    const g = await generatable(1)
    try {
      await generatedPortfolio(g)

      const response = await client
        .get(`/workspaces/${g.a.workspace.id}/documents/${g.a.document.id}/preview/web`)
        .loginAs(g.a.user)
      response.assertStatus(200)
      const html = response.text()
      assert.include(html, 'PREVIEW · NOT APPROVED')
      assert.include(html, "default-src 'none'")
      // The brief and the continuation page, in the portfolio design.
      assert.include(html, 'Automating customs documentation with local AI')
      assert.include(html, 'How the design was tested, and what it taught us')
      assert.include(html, 'participants completed the task unaided')
      assert.include(html, 'class="stat tone-positive"')
      assert.include(html, 'Every participant checked the extracted fields')
      assert.include(html, 'Reviewer confirms each field first')
      assert.include(html, 'portfolio-web-1')
      assert.notInclude(html, 'class="sec ')
      assert.notMatch(html, /<script/i)
    } finally {
      flagsOff()
    }
  })

  test('an edited body of a canvas portfolio previews and exports the edited text, not the generated text', async ({
    client,
    assert,
  }) => {
    const g = await generatable(1)
    try {
      await generatedPortfolio(g)
      // Canvas mode, then a saved edit to a continuation page's text (the cover is not touched).
      await new CanvasService().enable(g.a.context, g.a.document.id, randomUUID())
      await g.a.document.refresh()
      const generated = await DocumentCanvas.query()
        .where('versionId', g.a.document.currentVersionId!)
        .firstOrFail()
      const stale = 'Every participant checked the extracted fields'
      const body = JSON.stringify(generated.project.sheets.slice(1))
      assert.include(body, stale)
      const edited = JSON.parse(body.replace(stale, 'Reviewers rechecked each extracted field'))
      await new CanvasService().save(g.a.context, g.a.document.id, {
        project: { ...generated.project, sheets: [generated.project.sheets[0], ...edited] },
        baseVersionId: g.a.document.currentVersionId,
        mutationId: randomUUID(),
      })
      await g.a.document.refresh()

      const root = `/workspaces/${g.a.workspace.id}/documents/${g.a.document.id}`
      const preview = await client.get(`${root}/preview/web`).loginAs(g.a.user)
      preview.assertStatus(200)
      assert.include(preview.text(), 'Reviewers rechecked each extracted field')
      assert.notInclude(preview.text(), stale)

      const response = await client
        .post(`${root}/exports/web`)
        .loginAs(g.a.user)
        .withCsrfToken()
        .header('accept', 'application/json')
        .json({ baseVersionId: g.a.document.currentVersionId, mutationId: randomUUID() })
      response.assertStatus(202)
      const task = await WorkspaceTask.findOrFail(response.body().data.id)
      const lease = await new TaskService().claim(task.id)
      await new DocumentExportService().render(lease!)
      assert.lengthOf(stored, 1)
      const html = stored[0].body.toString('utf8')
      assert.include(html, 'Reviewers rechecked each extracted field')
      assert.notInclude(html, stale)
      assert.notInclude(html, 'PREVIEW · NOT APPROVED')
    } finally {
      flagsOff()
    }
  })
})
