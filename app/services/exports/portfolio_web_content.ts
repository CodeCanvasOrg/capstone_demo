import logger from '@adonisjs/core/services/logger'
import CanvasGenerationPage from '#models/canvas_generation_page'
import CanvasGenerationRun from '#models/canvas_generation_run'
import type Document from '#models/document'
import DocumentCanvas from '#models/document_canvas'
import DocumentImage from '#models/document_image'
import DocumentImageService from '#services/documents/document_image_service'
import { olderLayout, runningFooter } from '#services/canvas/portfolio/portfolio_regenerate'
import type { StoredPlan } from '#services/canvas/portfolio/portfolio_pipeline'
import type { WorkspaceAccessContext } from '#services/workspaces/access_service'
import type {
  PortfolioWebEntry,
  PortfolioWebInput,
  WebImage,
} from '#services/exports/portfolio_web_renderer'
import { walkNodes, type CanvasDocument } from '../../../shared/canvas/model.ts'
import type { CoverInput, SourceInfo } from '../../../shared/canvas/portfolio/compose.ts'
import {
  normaliseEntryPage,
  type CoverMeta,
  type CoverPage,
} from '../../../shared/canvas/portfolio/content.ts'
import { TEMPLATE_ID } from '../../../shared/canvas/portfolio/tokens.ts'
import { hashOf } from '../../../shared/layout/hash.ts'

/** Size an embedded picture is resized to, in tenths of a millimetre: about 1400 px wide. */
const WEB_FRAME = { w: 1400, h: 1000 }

/** The text of a canvas frame, with hard line breaks as newlines. */
function frameText(canvas: CanvasDocument, sheet: number, slot: string) {
  const first = canvas.sheets[sheet]
  const frame = first?.frames.find(
    (f) => f.kind === 'text' && f.id === `${first.id}-${slot.replaceAll('.', '-')}`
  )
  if (!frame || frame.kind !== 'text') return undefined
  let out = ''
  walkNodes(frame.doc, (node) => {
    if (node.type === 'text') out += String((node as { text?: string }).text ?? '')
    else if (node.type === 'hardBreak') out += '\n'
  })
  return out.trim() || undefined
}

/**
 * The cover as the saved canvas shows it. The cover is the one page an author edits as text, so the
 * web page reads its words from the canvas: a changed title or date appears on both. Anything the
 * canvas does not have comes from the stored cover.
 */
export function coverFromCanvas(canvas: CanvasDocument, stored: Partial<CoverPage>): CoverInput {
  const meta: CoverMeta[] = []
  for (let i = 1; i <= 3; i++) {
    const label = frameText(canvas, 0, `cover.meta.${i}.label`)
    const value = frameText(canvas, 0, `cover.meta.${i}.value`)
    if (!label || !value) continue
    const secondary = frameText(canvas, 0, `cover.meta.${i}.secondary`)
    meta.push({ label, value, ...(secondary ? { secondary } : {}) })
  }
  return {
    eyebrow: frameText(canvas, 0, 'cover.eyebrow') ?? stored.eyebrow,
    title: frameText(canvas, 0, 'cover.title') ?? stored.title ?? '',
    subtitle: frameText(canvas, 0, 'cover.subtitle') ?? stored.subtitle ?? '',
    meta,
  }
}

/**
 * Whether a canvas differs from the generated one anywhere but the cover (sheet 0). The cover is read
 * from the canvas, so a cover-only edit keeps the structured pages; any change to the body sheets
 * means the stored pages no longer match what the author approved, so the caller uses the text.
 */
export function editedExceptCover(saved: CanvasDocument, generated: CanvasDocument) {
  return hashOf(saved.sheets.slice(1)) !== hashOf(generated.sheets.slice(1))
}

export type PortfolioWebSource = {
  input: PortfolioWebInput
  /** The saved canvas of the version, which says which brand kit draws it. */
  canvas: CanvasDocument
  /**
   * The saved canvas has changed outside its cover since the pages it was composed from were
   * written (see `editedExceptCover`). The stored pages then do not show the canvas.
   */
  edited: boolean
}

/**
 * The structured portfolio behind a canvas, for the web export.
 *
 * A canvas does not keep the structured copy: it stores sheets of frames, and the brief and
 * continuation pages (their blocks, stats, tones and citations) exist only as the content the
 * generation pipeline stored on its run pages. So the web page is written from that content, from
 * the run that composed the canvas of this version, or, when the version was edited in the canvas
 * editor (an edit saves a version with no run of its own), from the latest run that composed an
 * earlier version of the same document. The cover is read from the saved canvas so that edits to it
 * show. Returns null when the version is not a portfolio with stored content (a template, an AI
 * design, a layout from before the continuation pages), and the caller keeps its older rendering.
 */
export default class PortfolioWebContent {
  async load(
    context: WorkspaceAccessContext,
    doc: Document,
    versionId: string
  ): Promise<PortfolioWebSource | null> {
    const saved = await DocumentCanvas.query()
      .where({ versionId, documentId: doc.id, workspaceId: context.workspaceId })
      .first()
    if (!saved || saved.project.template?.id !== TEMPLATE_ID) return null
    const generated =
      saved.generationRunId === null
        ? await DocumentCanvas.query()
            .where({ documentId: doc.id, workspaceId: context.workspaceId })
            .whereNotNull('generationRunId')
            .where('createdAt', '<=', saved.createdAt.toISO()!)
            .orderBy('createdAt', 'desc')
            .first()
        : saved
    if (!generated?.generationRunId || generated.project.template?.id !== TEMPLATE_ID) return null
    const run = await CanvasGenerationRun.query()
      .where({
        id: generated.generationRunId,
        documentId: doc.id,
        workspaceId: context.workspaceId,
        status: 'ready',
      })
      .first()
    if (!run?.plan) return null
    const rows = await CanvasGenerationPage.query().where('runId', run.id).orderBy('pageIndex')
    const cover = rows.find((r) => r.designId === 'cover')
    const briefs = rows.filter((r) => r.designId === 'brief')
    if (!cover?.content || !briefs.length || olderLayout(rows)) return null

    const plan = run.plan as StoredPlan
    const sources = new Map<string, SourceInfo>(Object.entries(plan.sources ?? {}))
    const pictures = await this.pictures(
      context,
      doc.id,
      rows.flatMap((r) => r.imageIds ?? [])
    )
    const entries: PortfolioWebEntry[] = briefs.map((brief) => {
      const at = rows.indexOf(brief)
      // The first `entry` row after a brief is its first continuation page; it keeps the spare pictures.
      const next = rows[at + 1]
      return {
        page: normaliseEntryPage(brief.content),
        images: (brief.imageIds ?? []).flatMap((id: string) => pictures.get(id) ?? []),
        ...(next?.designId === 'entry'
          ? {
              continuationImages: (next.imageIds ?? [])
                .flatMap((id: string) => pictures.get(id) ?? [])
                .filter((p: WebImage) => !p.generated),
            }
          : {}),
      }
    })
    return {
      canvas: saved.project,
      input: {
        cover: coverFromCanvas(saved.project, cover.content as CoverPage),
        entries,
        sources,
        // The same running footer the PDF prints, read from the saved canvas's own footer frames.
        footer: runningFooter(saved.project),
      },
      edited: editedExceptCover(saved.project, generated.project),
    }
  }

  /** The stored pictures as embedded `data:` images. One that cannot be read is left out, with a log line. */
  private async pictures(context: WorkspaceAccessContext, documentId: string, ids: string[]) {
    const unique = [...new Set(ids)]
    const out = new Map<string, WebImage[]>()
    if (!unique.length) return out
    const images = await DocumentImage.query()
      .where({ workspaceId: context.workspaceId, documentId })
      .whereIn('id', unique)
    const cache = new Map<string, { mime: string; bytes: Buffer }>()
    for (const image of images) {
      try {
        const printed = await new DocumentImageService().exportAsset(
          context,
          documentId,
          image.id,
          WEB_FRAME,
          cache
        )
        if (!/^image\/(png|jpeg|gif|webp)$/.test(printed.mime)) continue
        out.set(image.id, [
          {
            src: `data:${printed.mime};base64,${printed.bytes.toString('base64')}`,
            alt: image.altText ?? image.caption ?? image.filename,
            ...(image.origin === 'generated' ? { generated: true } : {}),
          },
        ])
      } catch (error) {
        logger.warn(
          { err: error, documentId, imageId: image.id },
          'A web export picture was left out'
        )
      }
    }
    return out
  }
}
