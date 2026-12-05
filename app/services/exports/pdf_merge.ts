import {
  type PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  type PDFRef,
} from 'pdf-lib'

/** One bookmark: a title and the 1-based page of the merged file it opens. */
export type OutlineEntry = readonly [title: string, page: number]

const load = (data: Uint8Array) => PDFDocument.load(data, { updateMetadata: false })

/** Sheet counts of PDF files, in the order given. */
export async function countPages(parts: readonly Uint8Array[]): Promise<number[]> {
  return Promise.all(
    parts.map(async (part) => {
      const doc = await load(part)
      return doc.getPageCount()
    })
  )
}

/**
 * Joins PDFs in order and writes `outline` as flat top-level bookmarks, as the
 * former PyMuPDF worker did (no page labels or title were set). Link
 * annotations are copied with their pages; internal links to pages of the same
 * part are not re-targeted (pdf-lib cannot do that), URI links are kept.
 */
export async function mergePdfs(
  parts: readonly Uint8Array[],
  outline: readonly OutlineEntry[]
): Promise<Buffer> {
  const merged = await PDFDocument.create({ updateMetadata: false })
  for (const part of parts) {
    const source = await load(part)
    for (const page of await merged.copyPages(source, source.getPageIndices())) merged.addPage(page)
  }
  const total = merged.getPageCount()
  for (const [title, page] of outline)
    if (!Number.isInteger(page) || page < 1 || page > total)
      throw new RangeError(`Bookmark "${title}" points at page ${page} of ${total}`)
  if (outline.length > 0) writeOutline(merged, outline)
  return Buffer.from(await merged.save())
}

function writeOutline(doc: PDFDocument, outline: readonly OutlineEntry[]) {
  const { context } = doc
  const rootRef = context.nextRef()
  const refs = outline.map(() => context.nextRef())
  const pages = doc.getPages()
  outline.forEach(([title, page], index) => {
    const entries: Record<string, PDFHexString | PDFRef | PDFArray> = {
      Title: PDFHexString.fromText(title),
      Parent: rootRef,
      Dest: context.obj([pages[page - 1].ref, 'Fit']),
    }
    if (index > 0) entries.Prev = refs[index - 1]
    if (index < outline.length - 1) entries.Next = refs[index + 1]
    context.assign(refs[index], context.obj(entries))
  })
  const root = PDFDict.withContext(context)
  root.set(PDFName.of('Type'), PDFName.of('Outlines'))
  root.set(PDFName.of('First'), refs[0])
  root.set(PDFName.of('Last'), refs.at(-1)!)
  root.set(PDFName.of('Count'), PDFNumber.of(outline.length))
  context.assign(rootRef, root)
  doc.catalog.set(PDFName.of('Outlines'), rootRef)
  doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'))
}
