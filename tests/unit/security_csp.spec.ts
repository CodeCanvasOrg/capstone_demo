import { test } from '@japa/runner'
import { readFileSync } from 'node:fs'
import { cspDirectives } from '#services/security/csp'

test.group('Content-Security-Policy', () => {
  test('production scripts need the nonce and nothing is framed or embedded elsewhere', ({
    assert,
  }) => {
    const d = cspDirectives({ production: true })
    assert.deepEqual(d.scriptSrc, [`'self'`, '@nonce'])
    assert.notInclude(d.scriptSrc, `'unsafe-inline'`)
    assert.deepEqual(d.connectSrc, [`'self'`])
    assert.deepEqual(d.objectSrc, [`'none'`])
    assert.deepEqual(d.frameAncestors, [`'self'`])
  })

  test('development lets Vite refresh and HMR through, without a nonce', ({ assert }) => {
    const d = cspDirectives({ production: false })
    assert.include(d.scriptSrc, `'unsafe-inline'`)
    assert.notInclude(d.scriptSrc, '@nonce')
    assert.include(d.connectSrc, 'ws:')
  })

  test('every inline script in the layout carries the nonce', ({ assert }) => {
    const layout = readFileSync('resources/views/inertia_layout.edge', 'utf8')
    const inline = [...layout.matchAll(/<script\b([^>]*)>/g)].filter((m) => !/\bsrc=/.test(m[1]))
    assert.isAbove(inline.length, 0)
    for (const [, attrs] of inline) assert.match(attrs, /nonce="\{\{\s*cspNonce/)
  })
})
