import { Exception } from '@adonisjs/core/exceptions'
import CollectionService from '#services/layout/collection_service'
import DocumentExportService from '#services/exports/document_export_service'
import ExportPdfService from '#services/exports/pdf_service'
import { countPages, mergePdfs } from '#services/exports/pdf_merge'
import { renderPageHtml } from '#services/exports/collection_html'
import { type WorkspaceAccessContext } from '#services/workspaces/access_service'
import { effectiveDesign } from '../../../shared/layout/collection.ts'
import { planPages, validateDesign } from '../../../shared/layout/portfolio.ts'
import { getBrandKit } from '../../../shared/layout/brand.ts'

const unsettled = (what: string) =>
  new Exception(`The collection could not be paginated: ${what}.`, {
    status: 422,
    code: 'E_COLLECTION_PAGINATION',
  })

/**
 * Composes one collection PDF from the portfolio design: its pages in order,
 * with each pinned entry where the design puts it. Entries are rendered first
 * so the contents shows their measured page counts. A preview is watermarked per entry; the final
 * download requires a current approval and renders without the watermark.
 * Merging runs in-process with pdf-lib, so no Python is needed in the web request.
 */
export default class CollectionExportService {
  async render(
    context: WorkspaceAccessContext,
    id: string,
    { final }: { final: boolean }
  ): Promise<Buffer> {
    const collections = new CollectionService()
    if (final) await collections.assertPublishable(context, id)
    const { manifest } = await collections.get(context, id)
    const brand = getBrandKit(manifest.brand.id, manifest.brand.version)
    if (!brand) throw unsettled('its brand version is unavailable')

    const entryFiles: Buffer[] = []
    for (const entry of manifest.entries)
      entryFiles.push(
        (await new DocumentExportService().preview(context, entry.entryId, 'pdf', {
          versionId: entry.revisionId,
          final,
        })) as Buffer
      )
    const counts = await countPages(entryFiles)
    const measured = manifest.entries.map((entry, index) => ({ ...entry, pages: counts[index] }))

    // The design decides every page and its order; entries only supply their length.
    const design = effectiveDesign({ design: manifest.design, wrapper: manifest.wrapper }, measured)
    const problems = validateDesign(design, measured, manifest.wrapper)
    if (problems.length) throw unsettled(problems[0].message.replace(/\.$/, ''))
    const plan = planPages(design, measured)

    const files = new Map<string, Uint8Array>()
    const ctx = { manifest, brand, rows: plan.rows }
    for (const page of plan.pages) {
      if (page.kind === 'entry') {
        files.set(page.id, entryFiles[measured.findIndex((e) => e.entryId === page.entry!.entryId)])
        continue
      }
      files.set(page.id, await ExportPdfService.fromHtml(await renderPageHtml(page, ctx)))
    }
    // Every portfolio page must take exactly the sheets the plan gave it, or the contents is wrong.
    const own = plan.pages.filter((page) => page.kind !== 'entry')
    const ownCounts = await countPages(own.map((page) => files.get(page.id)!))
    own.forEach((page, index) => {
      if (ownCounts[index] !== page.count)
        throw unsettled(
          page.kind === 'contents'
            ? 'the contents length changed while rendering'
            : `the ${page.kind} page does not fit one sheet`
        )
    })

    return mergePdfs(
      plan.pages.map((page) => files.get(page.id)!),
      plan.rows.map((row) => [row.title, row.page] as const)
    )
  }
}
