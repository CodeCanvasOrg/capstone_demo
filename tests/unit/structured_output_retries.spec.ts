import { test } from '@japa/runner'
import { RunnableLambda } from '@langchain/core/runnables'
import logger from '@adonisjs/core/services/logger'
import { z } from 'zod'
import OpenRouterService from '#services/open_router_service'
import { continuationPageSchema, briefPageSchema } from '../../shared/canvas/portfolio/content.ts'
import { modelSchema } from '../../shared/canvas/model_output.ts'

const callSchema = z.object({
  skip: z.boolean().default(false),
  page: continuationPageSchema.nullish(),
})

type Shown = { required?: string[]; properties: Record<string, any> }

type Portfolio = {
  chat: (model: string) => unknown
  portfolioCall: (...args: unknown[]) => Promise<unknown>
  writeCaseStudyContinuation: (input: unknown) => Promise<unknown>
}

/** A service whose model answers with `answers` in turn; returns the inputs each call saw. */
function serviceAnswering(answers: unknown[]) {
  const service = new OpenRouterService() as unknown as Portfolio
  const seen: unknown[] = []
  service.chat = () => ({
    withStructuredOutput: () =>
      RunnableLambda.from(async (input: unknown) => {
        seen.push(input)
        return answers[Math.min(seen.length - 1, answers.length - 1)]
      }),
  })
  return { service, seen }
}

const INPUT = { system: 's', user: 'u', model: 'm' }
const header = { type: 'sectionHeader', title: 'What changed', label: null, lead: null }
const goodPage = {
  title: 'Customs automation',
  category: 'Trade',
  lead: '',
  blocks: [header],
  summary: 'A short summary.',
  reviewer_notes: null,
}

test.group('Structured output | shown schema', () => {
  test('no defaulted or nullish field is required', ({ assert }) => {
    const shown = modelSchema(callSchema) as Shown
    assert.notInclude(shown.required ?? [], 'skip')
    const page = shown.properties.page.anyOf.find((n: any) => n.type === 'object')
    assert.sameMembers(page.required, ['title', 'category', 'blocks', 'summary'])
    const brief = modelSchema(briefPageSchema) as Shown
    for (const key of ['chunks', 'reviewer_notes', 'roadmap', 'cta', 'footnotes', 'capabilities'])
      assert.notInclude(brief.required ?? [], key)
    // A transformed optional text keeps its type instead of becoming `{}`.
    assert.deepEqual(page.properties.lead.anyOf.map((n: any) => n.type).sort(), ['null', 'string'])
  })

  test('length limits are shown as descriptions, not as hard limits', ({ assert }) => {
    const shown = modelSchema(callSchema) as Shown
    const page = shown.properties.page.anyOf.find((n: any) => n.type === 'object')
    assert.isUndefined(page.properties.title.maxLength)
    assert.match(page.properties.title.description, /At most 60 characters/)
    assert.match(page.properties.blocks.description, /At most 12 items/)
  })
})

test.group('Structured output | attempt 1 is usable', () => {
  test('null and empty optional fields pass on the first attempt', async ({ assert }) => {
    const { service, seen } = serviceAnswering([{ skip: null, page: goodPage }])
    const out = (await service.portfolioCall(
      'n',
      'case study continuation page',
      callSchema,
      INPUT
    )) as z.output<typeof callSchema>
    assert.lengthOf(seen, 1)
    assert.equal(out.page?.title, 'Customs automation')
    assert.deepEqual(out.page?.reviewer_notes, [])
  })

  test('a slightly long text is cut, not sent back for a rewrite', async ({ assert }) => {
    const long = 'A decent heading about customs automation and its measured effect'
    assert.isAbove(long.length, 60)
    assert.isAtMost(long.length, 75)
    const { service, seen } = serviceAnswering([{ page: { ...goodPage, title: long } }])
    const out = (await service.portfolioCall('n', 'page', callSchema, INPUT)) as any
    assert.lengthOf(seen, 1)
    assert.isAtMost(out.page.title.length, 60)
  })

  test('a text far over its limit is still sent back once, with the previous answer', async ({
    assert,
  }) => {
    const wild = { ...goodPage, title: 'x '.repeat(100) }
    const { service, seen } = serviceAnswering([{ page: wild }, { page: goodPage }])
    await service.portfolioCall('n', 'page', callSchema, {
      ...INPUT,
      corrections: [],
    })
    assert.lengthOf(seen, 2)
    const second = seen[1] as { constructor: { name: string }; content: unknown }[]
    assert.deepEqual(
      second.map((m) => m.constructor.name),
      ['SystemMessage', 'HumanMessage', 'AIMessage', 'HumanMessage']
    )
    assert.include(String(second[2].content), 'x x x')
  })

  test('an invalid block is dropped, not fatal', async ({ assert }) => {
    const answer = {
      skip: false,
      page: {
        ...goodPage,
        blocks: [{ type: 'bogus', text: 'x' }, header, { type: 'callout', text: 5 }],
      },
    }
    const { service, seen } = serviceAnswering([answer])
    const out = (await service.writeCaseStudyContinuation(INPUT)) as any
    assert.lengthOf(seen, 1)
    assert.lengthOf(out.blocks, 1)
    assert.equal(out.blocks[0].type, 'sectionHeader')
  })

  test('a page with no usable block is still unusable', async ({ assert }) => {
    const answer = { page: { ...goodPage, blocks: [{ type: 'bogus' }] } }
    const { service, seen } = serviceAnswering([answer])
    await assert.rejects(() => service.writeCaseStudyContinuation(INPUT))
    assert.lengthOf(seen, 3)
  })
})

test.group('Structured output | retry log', () => {
  test('the warning says why the attempt was unusable', async ({ assert }) => {
    const warnings: string[] = []
    const original = logger.warn
    ;(logger as any).warn = (message: string) => warnings.push(String(message))
    try {
      const bad = { page: { ...goodPage, title: undefined, summary: 'secret source text' } }
      const { service } = serviceAnswering([bad, { page: goodPage }])
      await service.portfolioCall('n', 'case study brief', callSchema, INPUT)
    } finally {
      ;(logger as any).warn = original
    }
    assert.lengthOf(warnings, 1)
    assert.match(warnings[0], /attempt 1\/3 returned unusable structured output/)
    assert.match(warnings[0], /invalid case study brief/)
    assert.match(warnings[0], /page\.title:invalid_type/)
    assert.notInclude(warnings[0], 'secret source text')
  })
})
