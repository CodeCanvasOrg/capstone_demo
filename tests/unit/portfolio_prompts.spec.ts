import { test } from '@japa/runner'
import {
  briefSystem,
  condenseCorrective,
  expandCorrective,
  minimumLines,
  coverSystem,
  continuationSystem,
  plannerSystem,
  problemCorrective,
} from '../../app/services/canvas/portfolio/portfolio_prompts.ts'

test.group('portfolio prompts', () => {
  test('the brief prompt states the copy rules, evidence tags and illustration brief', ({
    assert,
  }) => {
    const prompt = briefSystem()
    assert.include(prompt, 'write_case_study_brief')
    // Footnotes come from chunk ids; the copy never talks about the evidence.
    assert.include(prompt, 'The application turns them into numbered footnotes')
    assert.include(prompt, 'never mentions "the source"')
    assert.include(prompt, 'add a reviewer note')
    assert.include(prompt, 'Never write "not stated"')
    for (const kind of ['measured', 'estimated', 'client_reported', 'design_target'])
      assert.include(prompt, kind)
    assert.include(prompt, 'when unsure choose estimated')
    assert.include(prompt, 'never into the label')
    assert.include(prompt, 'at most 3 sentences')
    assert.include(prompt, 'verb-led title')
    assert.include(prompt, 'at most 60 characters')
    assert.include(prompt, 'at most 160 characters')
    assert.include(prompt, '"Talk to our team"')
    assert.include(prompt, 'No contact details')
    assert.include(prompt, 'no brand names, no real people, no readable text')
    assert.include(prompt, 'Length per slot')
    // The slot budgets come from the real layouts, so the section is never empty.
    assert.match(prompt, /headline[^\n]*\d+ (?:lines|characters)/)
    assert.include(prompt, 'first footnote explains the first such result')
  })

  test('the brief prompt asks for every slot to be filled, within the sources', ({ assert }) => {
    const prompt = briefSystem()
    assert.include(prompt, 'Fill each slot')
    assert.include(prompt, 'a short slot leaves a hole on the page')
    assert.include(prompt, 'close to its maximum length')
    assert.include(prompt, '3 results, 4 steps and 3 capabilities')
    assert.include(prompt, 'the roadmap (only planned work the sources mention)')
    assert.include(prompt, 'Prefer specific detail from the sources over generic phrasing')
    // The honesty rules stay: nothing is invented to fill a slot.
    assert.include(prompt, 'never allows inventing')
    assert.include(prompt, 'add a reviewer note')
  })

  test('minimum lengths are listed next to the maximum lines', ({ assert }) => {
    assert.equal(minimumLines([]), '')
    const text = minimumLines([
      { field: 'challenge.text', minLines: 4, max: 5 },
      { field: 'steps[].body', minLines: 3, max: 3, items: { atLeast: 4, of: 4 } },
      { field: 'roadmap', minLines: 1, max: 1 },
    ])
    assert.include(text, 'Minimum length per slot')
    assert.include(text, '- challenge.text: at least 4 of 5 lines')
    assert.include(text, '- steps[].body: at least 3 of 3 lines (4 of 4 items)')
    assert.include(text, '- roadmap: at least 1 of 1 line')
  })

  test('the expand corrective names the short fields with current and target lines', ({
    assert,
  }) => {
    const text = expandCorrective(
      [
        { field: 'challenge.text', lines: 2, target: 5 },
        { field: 'steps[1].body', lines: 1, target: 3 },
      ],
      ['capabilities', 'roadmap']
    )
    assert.include(text, 'challenge.text has 2 lines (target 5)')
    assert.include(text, 'steps[1].body has 1 line (target 3)')
    assert.include(text, 'empty: capabilities, roadmap')
    assert.include(text, 'Use only the supplied chunks, never invent anything')
  })

  test('the continuation prompt tells the model what the brief covers and allows a skip', ({
    assert,
  }) => {
    const prompt = continuationSystem()
    assert.include(prompt, 'write_case_study_continuation')
    assert.include(prompt, 'do not repeat it')
    assert.include(prompt, 'skip: true')
    assert.include(prompt, 'a small navy band')
    assert.include(prompt, 'Never a page hero')
  })

  test('the continuation prompt asks for a classification and the sections of that type', ({
    assert,
  }) => {
    const prompt = continuationSystem()
    assert.include(prompt, '"contentType"')
    for (const t of ['case_study', 'product', 'research', 'news']) assert.include(prompt, t)
    for (const b of [
      'audience',
      'features',
      'howItWorks',
      'quote',
      'researchMeta',
      'plainAbstract',
      'keyFigure',
      'metricVsBaseline',
      'whatThisEnables',
      'newsSummary',
      'availability',
    ])
      assert.include(prompt, b)
    assert.include(prompt, 'only when a chunk holds that sentence word for word')
    assert.include(prompt, 'left out when they do not print them')
  })

  test("the continuation prompt forbids the brief's look and demands a full page", ({ assert }) => {
    const prompt = continuationSystem()
    assert.include(prompt, 'this page must not look like the brief'.replace('this', 'This'))
    assert.include(prompt, 'never open with roadmap or cta'.replace('never', 'never'))
    assert.include(prompt, 'The page must be full')
    assert.include(prompt, 'thrown away')
    assert.include(continuationSystem(0), 'do not use a figure block')
    assert.include(continuationSystem(2), '2 real pictures are available')
  })

  test('the planner is told the entry count, the heading and category limits', ({ assert }) => {
    assert.include(plannerSystem({ depth: 'standard', entries: 'auto' }), '2 to 4')
    assert.include(plannerSystem({ depth: 'standard', entries: 3 }), 'exactly 3')
    assert.include(plannerSystem({ depth: 'standard', entries: 'auto' }), 'at most 40 characters')
  })

  test('the planner asks for a number of continuation pages, up to the most there can be', ({
    assert,
  }) => {
    const prompt = plannerSystem({ depth: 'standard', entries: 'auto' })
    assert.include(prompt, 'continuationPages: a whole number from 0 to 4')
    assert.include(prompt, 'most case studies need at least 1')
    assert.include(prompt, 'about 500 words of source material of its own')
  })

  test('the cover prompt asks for three composed lines and a short subtitle', ({ assert }) => {
    const prompt = coverSystem()
    assert.include(prompt, 'three composed lines')
    assert.match(prompt, /- subtitle: about \d+ characters/)
  })

  test('corrections name the field, its lines and its limit', ({ assert }) => {
    assert.include(
      condenseCorrective([{ field: 'rows[0].body', lines: 4, max: 2 }]),
      'rows[0].body takes 4 lines (limit 2)'
    )
    assert.include(
      problemCorrective(
        [{ code: 'result_unsupported', field: 'results[1]', detail: '90' }],
        'brief'
      ),
      'results[1] (has a figure its cited chunks do not contain: 90)'
    )
  })
})
