import { test } from '@japa/runner'
import { PDFArray, PDFDict, PDFDocument, type PDFHexString, PDFName, type PDFRef } from 'pdf-lib'
import { countPages, mergePdfs } from '#services/exports/pdf_merge'

/** A PDF whose pages are 100+n wide, so page order can be read back. */
const make = async (widths: number[]) => {
  const doc = await PDFDocument.create()
  for (const width of widths) doc.addPage([width, 200])
  return doc.save()
}

const outlineOf = (doc: PDFDocument) => {
  const root = doc.catalog.lookup(PDFName.of('Outlines'), PDFDict)
  const items: { title: string; page: number }[] = []
  let ref = root.get(PDFName.of('First')) as PDFRef | undefined
  const refs = doc.getPages().map((page) => page.ref)
  while (ref) {
    const item = doc.context.lookup(ref, PDFDict)
    const dest = item.lookup(PDFName.of('Dest'), PDFArray)
    items.push({
      title: (item.lookup(PDFName.of('Title')) as PDFHexString).decodeText(),
      page: refs.indexOf(dest.get(0) as PDFRef) + 1,
    })
    ref = item.get(PDFName.of('Next')) as PDFRef | undefined
  }
  return { count: String(root.get(PDFName.of('Count'))), items }
}

test.group('pdf merge', () => {
  test('counts the sheets of each file in order', async ({ assert }) => {
    assert.deepEqual(await countPages([await make([100]), await make([100, 100, 100])]), [1, 3])
  })

  test('keeps page order across parts', async ({ assert }) => {
    const merged = await PDFDocument.load(
      await mergePdfs([await make([101, 102]), await make([103]), await make([104, 105])], [])
    )
    assert.deepEqual(
      merged.getPages().map((page) => page.getWidth()),
      [101, 102, 103, 104, 105]
    )
  })

  test('writes flat bookmarks to the right pages, with non-ASCII titles', async ({ assert }) => {
    const merged = await PDFDocument.load(
      await mergePdfs(
        [await make([101, 102]), await make([103])],
        [
          ['Cover', 1],
          ['Café – Ünïcode', 3],
        ]
      )
    )
    const outline = outlineOf(merged)
    assert.equal(outline.count, '2')
    assert.deepEqual(outline.items, [
      { title: 'Cover', page: 1 },
      { title: 'Café – Ünïcode', page: 3 },
    ])
  })

  test('writes no outline or title when there are no bookmarks', async ({ assert }) => {
    const merged = await PDFDocument.load(await mergePdfs([await make([100])], []))
    assert.isUndefined(merged.catalog.get(PDFName.of('Outlines')))
    assert.isUndefined(merged.getTitle())
  })

  test('refuses a bookmark outside the merged pages', async ({ assert }) => {
    await assert.rejects(async () => mergePdfs([await make([100])], [['Gone', 2]]), /page 2 of 1/)
  })
})
