import { test } from '@japa/runner'
import { readFileSync } from 'node:fs'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test.group('Render queue wiring', () => {
  test('RenderDocument runs on its own queue, not behind generation jobs', ({ assert }) => {
    const source = read('app/jobs/render_document.ts')
    assert.match(source, /queue: 'renders'/)
    assert.notMatch(source, /queue: 'documents'/)
  })

  test('RenderDocument logs start, finish with duration, and failure', ({ assert }) => {
    const source = read('app/jobs/render_document.ts')
    assert.include(source, "'render started'")
    assert.include(source, "'render finished'")
    assert.include(source, "'render failed'")
    assert.include(source, 'durationMs')
  })

  test('the worker entrypoint serves renders and still drains legacy documents jobs', ({
    assert,
  }) => {
    const entry = read('docker/entrypoint.sh')
    assert.include(entry, '--queue=renders')
    assert.include(entry, '--queue=documents,mail')
    assert.include(entry, '--queue=renders,documents,mail')
  })

  test('every queue:work invocation includes renders', ({ assert }) => {
    assert.include(read('package.json'), '--queue=renders,documents,mail')
    assert.include(read('terraform/app.tf'), '--queue=renders,documents,mail')
  })

  test('tini forwards signals to the whole group so the renders worker stops too', ({ assert }) => {
    assert.include(read('Dockerfile'), '"/usr/bin/tini", "-g"')
  })
})
