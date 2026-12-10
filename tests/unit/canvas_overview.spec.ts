import { test } from '@japa/runner'
import { canvasOnly } from '../../shared/canvas/canvas_only.ts'
import { summarizeCanvas } from '../../shared/canvas/overview.ts'
import type { CanvasDocument } from '../../shared/canvas/model.ts'

const geo = { x: 0, y: 0, w: 100, h: 100 }
const text = (id: string, words: string, chunk?: string) => ({
  id,
  kind: 'text' as const,
  geo,
  z: 0,
  order: 0,
  style: {},
  doc: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: words },
        ...(chunk ? [{ type: 'sourceCitation', attrs: { sourceChunkId: chunk } }] : []),
      ],
    },
  ],
})
const image = (id: string, imageId: string | null) => ({
  id,
  kind: 'image' as const,
  geo,
  z: 0,
  order: 1,
  style: {},
  imageId,
  alt: '',
  fit: 'cover' as const,
})
const sheet = (id: string, frames: unknown[]) => ({ id, background: 'white', frames })
const canvas = (sheets: unknown[]) => ({ schemaVersion: 1, sheets }) as CanvasDocument

test.group('canvas overview', () => {
  test('counts words, images and distinct cited chunks per page', ({ assert }) => {
    const summary = summarizeCanvas(
      canvas([
        sheet('s1', [text('a', 'one two three'), image('i1', null)]),
        sheet('s2', [
          text('b', 'four five', 'c1'),
          text('c', 'six', 'c1'),
          image('i2', '3f1b7b4c-0c0b-4d0e-8d6f-5b7b1c2a9e10'),
        ]),
      ]),
      null
    )
    assert.deepEqual(
      summary.pages.map((p) => [p.label, p.words, p.images]),
      [
        ['Page 1', 3, 0],
        ['Page 2', 3, 1],
      ]
    )
    assert.equal(summary.words, 6)
    assert.equal(summary.images, 1)
    assert.isNull(summary.entries)
    assert.deepEqual(summary.citedChunkIds, ['c1'])
  })

  test('names pages and counts entries from the generated designs, leaving sources out of the words', ({
    assert,
  }) => {
    const designs = ['cover', 'brief', 'entry', 'brief', 'sources']
    const summary = summarizeCanvas(
      canvas(designs.map((_, i) => sheet(`s${i}`, [text(`t${i}`, 'a b c d')]))),
      designs
    )
    assert.deepEqual(
      summary.pages.map((p) => p.label),
      ['Cover', 'Entry 1', 'Entry 1 · continued', 'Entry 2', 'Sources']
    )
    assert.equal(summary.entries, 2)
    assert.equal(summary.words, 16)
    assert.equal(summary.pages[4].words, 4)
  })

  test('counts an entry with several continuation pages once', ({ assert }) => {
    const count = (designs: string[]) =>
      summarizeCanvas(canvas(designs.map((_, i) => sheet(`s${i}`, [text(`t${i}`, 'a')]))), designs)
        .entries
    assert.equal(count(['cover', 'brief', 'entry', 'entry', 'sources']), 1)
    assert.equal(count(['cover', 'brief', 'entry', 'brief', 'sources']), 2)
    assert.equal(count(['cover', 'entry', 'entry']), 2)
  })

  test('labels several continuation pages as one entry, and the count agrees', ({ assert }) => {
    const designs = ['cover', 'brief', 'entry', 'entry', 'entry', 'brief', 'entry', 'sources']
    const summary = summarizeCanvas(
      canvas(designs.map((_, i) => sheet(`s${i}`, [text(`t${i}`, 'a')]))),
      designs
    )
    const labels = summary.pages.map((p) => p.label)
    assert.deepEqual(labels, [
      'Cover',
      'Entry 1',
      'Entry 1 · continued',
      'Entry 1 · continued (2)',
      'Entry 1 · continued (3)',
      'Entry 2',
      'Entry 2 · continued',
      'Sources',
    ])
    const numbered = new Set(labels.flatMap((l) => l.match(/^Entry (\d+)/)?.[1] ?? []))
    assert.equal(summary.entries, numbered.size)
  })

  test('ignores designs that no longer match the sheets', ({ assert }) => {
    const summary = summarizeCanvas(canvas([sheet('s1', [text('a', 'x')])]), ['cover', 'brief'])
    assert.equal(summary.pages[0].label, 'Page 1')
    assert.isNull(summary.entries)
  })

  test('an empty canvas has zero of everything', ({ assert }) => {
    const summary = summarizeCanvas(canvas([sheet('s1', [])]), null)
    assert.equal(summary.words + summary.images, 0)
    assert.deepEqual(summary.citedChunkIds, [])
  })

  test('a brochure case study is canvas-only only when the canvas laid it out', ({ assert }) => {
    const brochure = { outline: { definition: { format: 'brochure_entry' } } }
    const canvasOptions = { brochure: null, canvas: { depth: 'standard' } }
    const rule = (templateSetup: unknown, layoutOptions: unknown = null, hasRuns = false) =>
      canvasOnly({ templateSetup, layoutOptions, hasRuns })
    // Stored canvas options or a generation run: canvas-only.
    assert.isTrue(rule(brochure, canvasOptions))
    assert.isTrue(rule(brochure, null, true))
    // Brochure outline without either (created while canvas generation was off): text editing stays.
    assert.isFalse(rule(brochure))
    assert.isFalse(rule(brochure, { brochure: { source: 'ai', pages: ['auto'] } }))
    assert.isFalse(rule(brochure, { canvas: null }))
    // No brochure outline: never canvas-only, even with canvas options or runs.
    assert.isFalse(rule({ outline: { definition: { format: 'branded_entry' } } }, canvasOptions))
    assert.isFalse(rule({ outline: { definition: {} } }, null, true))
    assert.isFalse(rule({ instructions: 'x' }, canvasOptions, true))
    assert.isFalse(rule(null, canvasOptions, true))
  })
})
