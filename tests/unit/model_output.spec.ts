import { test } from '@japa/runner'
import { z } from 'zod'
import { clipWords, overlongStrings, parseLenient } from '../../shared/canvas/model_output.ts'

test.group('Model output | clipWords', () => {
  test('leaves a text within its limit unchanged', ({ assert }) => {
    assert.equal(clipWords('Short text.', 40), 'Short text.')
  })

  test('cuts at the last sentence end when it keeps at least half the limit', ({ assert }) => {
    const text =
      'Reviewers trust a tool that shows its doubt. They check flagged fields first and move on.'
    assert.equal(clipWords(text, 60), 'Reviewers trust a tool that shows its doubt.')
  })

  test('never ends on a dangling word and closes a cut sentence', ({ assert }) => {
    const text =
      'The constraints below explain why thorough validation was rarely possible in practice for most teams.'
    const out = clipWords(text, 62)
    assert.isAtMost(out.length, 62)
    assert.match(out, /\.$/)
    assert.notMatch(out, /\b(was|in|the|why)\.$/)
  })

  test('a short label is cut to a phrase without a stop or a dangling word', ({ assert }) => {
    const out = clipWords('What this meant in practice', 24)
    assert.equal(out, 'What this meant')
  })
})

test.group('Model output | overlongStrings', () => {
  const schema = z.object({
    label: z.string().max(10),
    items: z.array(z.object({ body: z.string().max(20) })),
  })

  test('names every string over its limit with its length', ({ assert }) => {
    const long = overlongStrings(schema, {
      label: 'A label that is long',
      items: [{ body: 'fine' }, { body: 'This body is far longer than twenty' }],
    })
    assert.deepEqual(long, [
      { path: 'label', max: 10, length: 20 },
      { path: 'items.1.body', max: 20, length: 35 },
    ])
  })

  test('is empty for a valid value, and parseLenient still cuts what remains', ({ assert }) => {
    assert.deepEqual(overlongStrings(schema, { label: 'ok', items: [] }), [])
    const parsed = parseLenient(schema, { label: 'A label that is long', items: [] })
    assert.isTrue(parsed.success)
  })
})
