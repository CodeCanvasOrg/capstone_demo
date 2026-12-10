import db from '@adonisjs/lucid/services/db'
import type Document from '#models/document'
import CanvasGenerationPage from '#models/canvas_generation_page'
import CanvasGenerationRun from '#models/canvas_generation_run'
import CanvasService from '#services/canvas/canvas_service'
import { uuid, type WorkspaceAccessContext } from '#services/workspaces/access_service'
import { parseCanvas } from '../../../shared/canvas/model.ts'
import {
  summarizeCanvas,
  type CanvasOverview,
  type CanvasSummary,
} from '../../../shared/canvas/overview.ts'

/**
 * The numbers the case study page shows for a canvas case study, from what is saved: the current
 * version's canvas, the latest generation run and the document's sources. Cheap: no rendering,
 * no model call.
 */
export default class CanvasOverviewService {
  async overview(context: WorkspaceAccessContext, doc: Document): Promise<CanvasOverview> {
    const { workspaceId } = context
    const run = await CanvasGenerationRun.query()
      .where({ workspaceId, documentId: doc.id })
      .orderBy('createdAt', 'desc')
      .first()
    // The saved canvas comes from the latest ready run, even when a later run failed.
    const ready = await CanvasGenerationRun.query()
      .where({ workspaceId, documentId: doc.id, status: 'ready' })
      .orderBy('createdAt', 'desc')
      .first()
    const row = doc.currentVersionId
      ? await new CanvasService().forVersion(doc.currentVersionId)
      : null
    const parsed = row ? parseCanvas(row.project) : null
    const canvas = parsed?.ok ? parsed.canvas : null

    // The pages of the latest ready run name each sheet's design, as the page strip does:
    // only while they still describe the sheets.
    const generated = ready
      ? await CanvasGenerationPage.query().where('runId', ready.id).orderBy('pageIndex', 'asc')
      : []
    const designs =
      canvas && generated.length === canvas.sheets.length
        ? generated.map((page) => page.designId)
        : null
    const summary: CanvasSummary = canvas
      ? summarizeCanvas(canvas, designs)
      : { pages: [], words: 0, images: 0, entries: null, citedChunkIds: [] }

    const mode = await new CanvasService().mode(workspaceId, doc.id)
    const generating =
      !!run?.active || (!canvas && ['processing', 'generating'].includes(doc.generationStatus))
    const failed = run?.status === 'failed'
    const empty = !!canvas && summary.words === 0 && summary.images === 0
    const state: CanvasOverview['state'] = generating
      ? 'generating'
      : canvas
        ? empty
          ? 'empty'
          : 'ready'
        : failed
          ? 'failed'
          : mode === 'canvas'
            ? 'empty'
            : 'not_laid_out'

    // Fill was measured when the run wrote the pages: it describes this version only if the
    // version is that run's own and nobody edited it since.
    const measured =
      designs && row?.source === 'generated' && row.generationRunId === ready?.id
        ? generated
            .map((page) => page.fillRatio)
            .filter((value) => value !== null)
            .map(Number)
        : []
    return {
      state,
      stage: run?.active ? run.status : null,
      lastRunFailed: failed && !!canvas,
      pages: summary.pages,
      entries: summary.entries,
      words: summary.words,
      images: summary.images,
      sources: {
        cited: await this.citedFiles(workspaceId, summary.citedChunkIds),
        selected: await this.selectedFiles(workspaceId, doc.id),
      },
      fill: measured.length ? measured.reduce((a, b) => a + b, 0) / measured.length : null,
      savedAt: row?.createdAt.toISO() ?? null,
      generatedAt: ready?.updatedAt.toISO() ?? null,
    }
  }

  /** Distinct source files behind the cited chunks of this workspace. */
  private async citedFiles(workspaceId: string, chunkIds: string[]) {
    chunkIds = chunkIds.filter(uuid)
    if (!chunkIds.length) return 0
    const rows = await db
      .from('chunks')
      .where('workspace_id', workspaceId)
      .whereIn('id', chunkIds)
      .countDistinct('file_id as total')
    return Number(rows[0]?.total ?? 0)
  }

  private async selectedFiles(workspaceId: string, documentId: string) {
    const rows = await db
      .from('document_files')
      .where({ workspace_id: workspaceId, document_id: documentId })
      .count('* as total')
    return Number(rows[0]?.total ?? 0)
  }
}
