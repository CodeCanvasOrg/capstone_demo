import { test } from '@japa/runner'
import {
  briefSystem,
  condenseCorrective,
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

  test('the continuation prompt tells the model what the brief covers and allows a skip', ({
    assert,
  }) => {
    const prompt = continuationSystem()
    assert.include(prompt, 'write_case_study_continuation')
    assert.include(prompt, 'never repeat it')
    assert.include(prompt, 'skip: true')
    assert.include(prompt, 'rows[0].body')
  })

  test('the planner is told the entry count, the heading and category limits', ({ assert }) => {
    assert.include(plannerSystem({ depth: 'standard', entries: 'auto' }), '2 to 4')
    assert.include(plannerSystem({ depth: 'standard', entries: 3 }), 'exactly 3')
    assert.include(plannerSystem({ depth: 'standard', entries: 'auto' }), 'at most 40 characters')
  })

  test('the planner asks for a continuation flag and defaults to false', ({ assert }) => {
    const prompt = plannerSystem({ depth: 'standard', entries: 'auto' })
    assert.include(prompt, 'continuation: true or false')
    assert.include(prompt, 'Most entries need false')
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
