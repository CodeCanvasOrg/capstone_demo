import { test } from '@japa/runner'
import {
  BLOCK_TYPES,
  BRIEF_SEQUENCE,
  CONT_SPACE,
  blockSchema,
  blockHeight,
  correctOrder,
  fitBlocks,
  heightOverrun,
  layoutBlocks,
  structureProblems,
  validateBlocks,
  type Block,
} from '../../shared/canvas/portfolio/blocks.ts'
import { continuationFill } from '../../shared/canvas/portfolio/content.ts'
import { SAMPLE_BRIEF, SAMPLE_CONTINUATION } from '../../shared/canvas/portfolio/sample.ts'
import { CONT } from '../../shared/canvas/portfolio/tokens.ts'

const blocks = () => structuredClone(SAMPLE_CONTINUATION.blocks) as Block[]
const of = (type: string) => blocks().find((b) => b.type === type)!
const brief = SAMPLE_BRIEF.page

test.group('blocks: schemas', () => {
  test('the library has the sections of all four content types', ({ assert }) => {
    for (const t of [
      'sectionHeader',
      'statRow',
      'twoColumn',
      'steps',
      'cards',
      'callout',
      'comparison',
      'bulletList',
      'figure',
      'roadmap',
      'cta',
      'audience',
      'features',
      'howItWorks',
      'quote',
      'availability',
      'whatThisEnables',
      'plainAbstract',
      'researchMeta',
      'keyFigure',
      'metricVsBaseline',
      'newsSummary',
    ])
      assert.include(BLOCK_TYPES, t as never)
  })

  test('every block of the sample parses, and a block of an unknown type does not', ({
    assert,
  }) => {
    for (const b of blocks()) assert.isTrue(blockSchema.safeParse(b).success, b.type)
    assert.isFalse(blockSchema.safeParse({ type: 'hero', title: 'Big' }).success)
  })

  test('item counts and character limits are enforced per block', ({ assert }) => {
    const ok = (b: unknown) => blockSchema.safeParse(b).success
    const stat = (of('statRow') as { items: unknown[] }).items[0]
    assert.isFalse(ok({ type: 'statRow', items: [stat] }))
    assert.isFalse(ok({ type: 'statRow', items: Array(9).fill(stat) }))
    assert.isTrue(ok({ type: 'statRow', items: Array(4).fill(stat) }))
    assert.isTrue(ok({ type: 'statRow', items: Array(8).fill(stat) }))
    // `tone` is optional (neutral) and limited to neutral, negative and positive.
    const toned = (tone: string) => ({
      type: 'statRow',
      items: [{ ...(stat as object), tone }, stat],
    })
    assert.isTrue(ok(toned('negative')))
    assert.isTrue(ok(toned('positive')))
    assert.isFalse(ok(toned('purple')))
    assert.isFalse(ok({ type: 'bulletList', items: ['a', 'b'] }))
    assert.isFalse(ok({ type: 'callout', text: 'x'.repeat(231) }))
    assert.isFalse(ok({ type: 'twoColumn', columns: [{ label: 'a', text: 'b' }] }))
    assert.isFalse(ok({ type: 'newsSummary', sentences: ['One sentence only.'] }))
    assert.isTrue(ok({ type: 'newsSummary', sentences: ['One.', 'Two.', 'Three.'] }))
    assert.isTrue(ok({ type: 'quote', text: 'We trust it.' }))
    assert.isFalse(ok({ type: 'keyFigure', value: 'x'.repeat(15), label: 'l' }))
  })
})

test.group('blocks: fill', () => {
  test('the sample reaches the foot of the page: fill at least 0.9', ({ assert }) => {
    const f = continuationFill({ blocks: blocks() })
    assert.isAtLeast(f.natural, 0.9)
    assert.isAtLeast(f.fill, 0.9)
  })

  test('a thin page is filled by distributing leftover space between and inside blocks', ({
    assert,
  }) => {
    // Drop two blocks: the natural stack is well under the page, the distribution reaches 0.9.
    const thin = blocks().filter((b) => !['roadmap', 'sectionHeader'].includes(b.type))
    const f = layoutBlocks(thin)
    assert.isBelow(f.naturalFill, 0.9)
    assert.isAtLeast(f.fill, 0.9, 'after distribution')
    // The gaps were widened, each by at most the cap.
    const gaps = f.placed.slice(1).map((p, i) => p.y - (f.placed[i].y + f.placed[i].h))
    for (const g of gaps) {
      assert.isAbove(g, CONT.gap)
      assert.isAtMost(g, CONT.gap + CONT.gapCap + 0.01)
    }
  })

  test('a very thin page cannot be filled, and says so', ({ assert }) => {
    assert.isBelow(continuationFill({ blocks: blocks().slice(0, 2) }).fill, 0.9)
  })

  test('over-budget pages drop the lowest-priority blocks until they fit', ({ assert }) => {
    const many = [...blocks(), ...blocks()]
    const over = heightOverrun(many)
    assert.isAbove(over, 0)
    const laid = layoutBlocks(many)
    assert.isAbove(laid.dropped.length, 0)
    const last = laid.placed.at(-1)!
    assert.isAtMost(last.y + last.h, CONT.bottom + 0.01)
    assert.isAtMost(laid.natural, CONT_SPACE)
    // The call to action and the roadmap go before the header band.
    const fitted = fitBlocks([
      ...blocks(),
      { type: 'cta', text: 'Talk to us', button: 'Go' },
      ...blocks(),
    ])
    assert.isTrue(fitted.blocks.some((b) => b.type === 'sectionHeader'))
    assert.isFalse(fitted.blocks.some((b) => b.type === 'cta'))
    assert.isAtMost(heightOverrun(fitted.blocks), 0)
  })

  test('heights are measured: longer text makes a taller block', ({ assert }) => {
    const col = of('twoColumn') as { columns: { text: string }[] }
    const before = blockHeight(col as Block)
    col.columns[0].text = col.columns[0].text.repeat(2).slice(0, 330)
    assert.isAtLeast(blockHeight(col as Block), before)
  })
})

test.group('blocks: not the brief again', () => {
  const types = (list: string[]) => list as never[]

  test('the sample is valid against the brief', ({ assert }) => {
    assert.deepEqual(validateBlocks(blocks(), new Map(), brief), [])
  })

  test('a page must not open with the brief’s first bands, a roadmap or a cta', ({ assert }) => {
    const codes = (l: string[]) => structureProblems(types(l)).map((p) => p.code)
    assert.include(codes(['statRow', 'twoColumn', 'callout', 'comparison']), 'starts_like_brief')
    assert.include(codes(['roadmap', 'callout', 'comparison', 'bulletList']), 'starts_like_brief')
    assert.notInclude(
      codes(['sectionHeader', 'statRow', 'comparison', 'bulletList']),
      'starts_like_brief'
    )
  })

  test('the brief’s order of bands is rejected, and a reorder corrects it', ({ assert }) => {
    const sequence = [...BRIEF_SEQUENCE]
    assert.include(
      structureProblems(types(sequence)).map((p) => p.code),
      'same_sequence_as_brief'
    )
    const page: Block[] = [
      { ...(of('statRow') as object), type: 'statRow' } as Block,
      of('twoColumn'),
      {
        type: 'steps',
        items: [1, 2, 3].map((n) => ({ title: `S${n}`, body: 'Body text.', chunks: [] })),
      },
      {
        type: 'cards',
        items: [1, 2].map((n) => ({ title: `C${n}`, body: 'Body text.', chunks: [] })),
      },
      of('roadmap'),
      { type: 'cta', text: 'Talk', button: 'Go' },
    ] as Block[]
    const fixed = correctOrder(page)!
    assert.isNotNull(fixed)
    assert.notEqual(fixed[0].type, 'statRow')
    assert.equal(fixed.at(-1)!.type, 'cta', 'the call to action stays last')
    assert.lengthOf(fixed, page.length)
    assert.deepEqual(
      structureProblems(fixed.map((b) => b.type)).filter((p) => /brief/.test(p.code)),
      []
    )
  })

  test('too few blocks, too few types and a repeated type are problems', ({ assert }) => {
    const codes = (l: string[]) => structureProblems(types(l)).map((p) => p.code)
    assert.include(codes(['callout', 'comparison']), 'too_few_blocks')
    assert.include(codes(['callout', 'callout', 'callout', 'callout']), 'too_few_types')
    assert.include(codes(['callout', 'callout', 'callout', 'comparison']), 'type_repeated')
    assert.include(codes(['sectionHeader', 'callout', 'cta', 'comparison']), 'cta_not_last')
  })

  test('a block that restates the brief is rejected, with the statement it repeats', ({
    assert,
  }) => {
    const list = blocks()
    const col = list.find((b) => b.type === 'twoColumn') as { columns: { text: string }[] }
    col.columns[0].text = brief.challenge.text
    const found = validateBlocks(list, new Map(), brief)
    assert.deepEqual(
      found.map((p) => p.code),
      ['repeats_brief']
    )
    assert.match(found[0].field, /^blocks\[4\]\.columns\[0\]/)
    // A stat the brief already shows is a repeat too.
    const stats = blocks()
    ;(stats[1] as { items: { value: string; label: string }[] }).items[0] = {
      ...(stats[1] as { items: object[] }).items[0],
      value: 'Up to 90%',
      label: 'less time spent processing documents',
    } as never
    assert.include(
      validateBlocks(stats, new Map(), brief).map((p) => p.code),
      'repeats_brief'
    )
  })

  test('a figure needs a picture', ({ assert }) => {
    const list = [...blocks(), { type: 'figure', caption: 'A picture' } as Block]
    assert.include(
      validateBlocks(list, new Map(), brief, 0).map((p) => p.code),
      'figure_without_image'
    )
    assert.notInclude(
      validateBlocks(list, new Map(), brief, 1).map((p) => p.code),
      'figure_without_image'
    )
  })
})

test.group('blocks: content types and never inventing', () => {
  const evidence = new Map([
    [
      'c',
      'Authors: A. Morgan and J. Lee. Journal of Service Design, 2026. "We trust the tool because it shows doubt," said one reviewer. Completion was 31% faster.',
    ],
  ])
  const research = (extra: object[]): Block[] =>
    [
      { type: 'sectionHeader', title: 'The study' },
      {
        type: 'twoColumn',
        columns: [
          { label: 'Found', text: 'People finished faster.', chunks: ['c'] },
          { label: 'Limited', text: 'One pilot only.', chunks: ['c'] },
        ],
      },
      {
        type: 'callout',
        tone: 'navy',
        kind: 'insight',
        text: 'Doubt builds trust.',
        chunks: ['c'],
      },
      { type: 'bulletList', items: ['One', 'Two', 'Three'], chunks: ['c'] },
      ...extra,
    ] as Block[]

  test('a research page needs a research section; a case study does not', ({ assert }) => {
    const found = validateBlocks(research([]), evidence, undefined, 0, 'research')
    assert.include(
      found.map((p) => p.code),
      'missing_type_section'
    )
    const meta = { type: 'researchMeta', authors: 'A. Morgan and J. Lee', chunks: ['c'] }
    assert.notInclude(
      validateBlocks(research([meta]), evidence, undefined, 0, 'research').map((p) => p.code),
      'missing_type_section'
    )
    assert.notInclude(
      validateBlocks(research([]), evidence, undefined, 0, 'case_study').map((p) => p.code),
      'missing_type_section'
    )
  })

  test('authors and venue are only kept when the cited chunks print them', ({ assert }) => {
    const bad = {
      type: 'researchMeta',
      authors: 'B. Stranger',
      venue: 'Journal of Service Design',
      chunks: ['c'],
    }
    const found = validateBlocks(research([bad]), evidence, undefined, 0, 'research')
    assert.deepEqual(
      found.filter((p) => p.code === 'meta_not_in_source').map((p) => p.detail),
      ['B. Stranger']
    )
  })

  test('a quote must be word for word in a cited chunk', ({ assert }) => {
    const quote = (text: string) => ({ type: 'quote', tone: 'navy', text, chunks: ['c'] }) as Block
    const real = quote('We trust the tool because it shows doubt')
    const fake = quote('This tool changed how we work')
    assert.notInclude(
      validateBlocks(research([real]), evidence).map((p) => p.code),
      'quote_not_in_source'
    )
    assert.include(
      validateBlocks(research([fake]), evidence).map((p) => p.code),
      'quote_not_in_source'
    )
  })

  test('a figure in a key figure must appear in its chunk', ({ assert }) => {
    const key = (value: string) =>
      ({
        type: 'keyFigure',
        value,
        label: 'faster completion',
        evidence: 'measured',
        chunks: ['c'],
      }) as Block
    assert.deepEqual(
      validateBlocks(research([key('31%')]), evidence).map((p) => p.code),
      []
    )
    assert.include(
      validateBlocks(research([key('44%')]), evidence).map((p) => p.code),
      'unsupported_number'
    )
  })

  test('the new section blocks lay out and fill like the others', ({ assert }) => {
    const page = [
      { type: 'sectionHeader', title: 'Product', label: 'Product' },
      {
        type: 'audience',
        items: [1, 2, 3].map((n) => ({ title: `A${n}`, body: 'Who this is for.', chunks: [] })),
      },
      {
        type: 'features',
        items: [1, 2, 3, 4, 5, 6].map((n) => ({
          title: `F${n}`,
          body: 'What it does.',
          chunks: [],
        })),
      },
      {
        type: 'howItWorks',
        items: [1, 2, 3].map((n) => ({ title: `H${n}`, body: 'How it works.', chunks: [] })),
      },
      { type: 'availability', text: 'Available as a pilot.' },
    ] as Block[]
    const laid = layoutBlocks(page)
    assert.lengthOf(laid.placed, 5)
    assert.equal(laid.placed[1].block.type, 'audience')
    // Default titles are filled in when the writer gives none.
    assert.equal((laid.placed[1].block as { title?: string }).title, 'Who it is for')
    assert.equal((laid.placed[3].block as { title?: string }).title, 'How it works')
    assert.equal((laid.placed[4].block as { label?: string }).label, 'Availability')
  })
})
