import PdfUnavailableException from '#exceptions/pdf_unavailable_exception'
import workspaceConfig from '#config/workspaces'
import logger from '@adonisjs/core/services/logger'
import { Job } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import TaskService from '#services/workspaces/task_service'
import DocumentExportService from '#services/exports/document_export_service'
import { trackLease } from '#services/workspaces/active_leases'
export default class RenderDocument extends Job<{ version: 1; taskId: string }> {
  // Own queue so a PDF never waits behind 10-20 minute generation/ingest jobs on `documents`.
  // Jobs enqueued on `documents` before this change are still run: the worker listens to both.
  static options: JobOptions = { queue: 'renders', timeout: '5m' }
  async execute() {
    if (this.payload.version !== 1 || typeof this.payload.taskId !== 'string') return
    const service = new TaskService()
    const lease = await service.claim(this.payload.taskId)
    if (!lease || lease.task.kind !== 'render') {
      logger.info({ job: 'RenderDocument', taskId: this.payload.taskId }, 'render job skipped')
      return
    }
    const started = Date.now()
    const log = {
      job: 'RenderDocument',
      taskId: lease.task.id,
      documentId: lease.task.documentId,
      workspaceId: lease.context.workspaceId,
    }
    logger.info(log, 'render started')
    const heartbeat = setInterval(() => {
      void service.renew(lease).catch(() => {})
    }, workspaceConfig.heartbeatMilliseconds)
    heartbeat.unref()
    const untrack = trackLease(lease)
    try {
      await new DocumentExportService().render(lease)
      logger.info({ ...log, durationMs: Date.now() - started }, 'render finished')
    } catch (error) {
      logger.error({ ...log, err: error, durationMs: Date.now() - started }, 'render failed')
      await service.fail(
        lease,
        !!error && typeof error === 'object' && 'status' in error && error.status === 409,
        error instanceof PdfUnavailableException ? error.message : undefined,
        error instanceof PdfUnavailableException
      )
    } finally {
      clearInterval(heartbeat)
      untrack()
    }
  }
}
