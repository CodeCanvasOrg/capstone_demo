import { test } from '@japa/runner'
import { pageLabel } from '../../shared/canvas/page_labels.ts'

const labels = (designs: string[]) => {
  const pages = designs.map((design) => ({ design }))
  return pages.map((_, i) => pageLabel(pages, i))
}

test.group('portfolio page strip labels', () => {
  test('cover, entries, their detail pages and the one sources appendix', ({ assert }) => {
    assert.deepEqual(
      labels(['cover', 'brief', 'detail', 'detail', 'brief', 'brief', 'detail', 'sources']),
      [
        'Cover',
        'Entry 1',
        'Entry 1 · detail',
        'Entry 1 · detail 2',
        'Entry 2',
        'Entry 3',
        'Entry 3 · detail',
        'Sources',
      ]
    )
  })

  test('a continued appendix numbers its later pages', ({ assert }) => {
    assert.deepEqual(labels(['cover', 'brief', 'sources', 'sources', 'sources']), [
      'Cover',
      'Entry 1',
      'Sources',
      'Sources (2)',
      'Sources (3)',
    ])
  })

  test('pages of a canvas generated before the brief layout keep counting their entries', ({
    assert,
  }) => {
    assert.deepEqual(labels(['cover', 'entry', 'sources', 'entry', 'sources']), [
      'Cover',
      'Entry 1',
      'Sources',
      'Entry 2',
      'Sources (2)',
    ])
  })
})
