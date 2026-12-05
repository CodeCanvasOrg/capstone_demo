import type { Block } from '../../shared/canvas/portfolio/blocks.ts'
import type { ContinuationPage } from '../../shared/canvas/portfolio/content.ts'

/**
 * A full, valid block-composed continuation page for the urban heat test sources: no database,
 * so unit tests can use it too. Every number it prints (83, 12, 2.4) is in the test chunks, and
 * it says nothing the mock brief says.
 */
export function mockContinuationBlocks(chunks: string[], title = 'Entry', category = 'Urban heat') {
  const blocks: Block[] = [
    {
      type: 'sectionHeader',
      label: 'Evaluation',
      title: 'How the cooling was checked',
      lead: 'Sensors, baselines and what the planners still need to confirm in later summers across more of the city.',
    },
    {
      type: 'statRow',
      items: [
        {
          value: '2.4x',
          label: 'the reduction the planners compared each district against',
          evidence: 'measured',
          chunks,
        },
        {
          value: '12',
          label: 'monitored districts, each with the same sensors',
          evidence: 'measured',
          chunks,
        },
        {
          value: 'Yearly',
          label: 'review every summer against the baseline',
          evidence: 'estimated',
          chunks,
        },
      ],
    },
    {
      type: 'comparison',
      columns: ['Question', 'What the planners asked', 'What they found'],
      rows: [
        { cells: ['Heat', 'Where is it hottest?', 'Where shade was thinnest'] },
        { cells: ['Ground', 'Where does rain pool?', 'Streets that were fully paved'] },
        { cells: ['Air', 'Where does it stay cool?', 'Along wind corridors at night'] },
      ],
      chunks,
    },
    {
      type: 'callout',
      tone: 'yellow',
      kind: 'insight',
      text: 'Sensors left in the same places every year made each summer directly comparable with the one before.',
      chunks,
    },
    {
      type: 'twoColumn',
      columns: [
        {
          label: 'What worked',
          text: 'Trees on the sunny side of the street and permeable surfaces where water collected gave the largest drop in each district.',
          chunks,
        },
        {
          label: 'What limits the result',
          text: 'The figures come from the pilot years only, and the planners will confirm them over a longer period and in more districts.',
          chunks,
        },
      ],
    },
    {
      type: 'bulletList',
      title: 'For the next summer',
      items: [
        'Keep the sensors where they are so each year is comparable.',
        'Add the districts that were not monitored in the first summer.',
        'Record soil volume for every new tree from the day it is planted.',
      ],
      chunks,
    },
    {
      type: 'roadmap',
      label: 'Next steps',
      text: 'Extend the programme to the unmonitored districts and confirm the results over a longer period.',
    },
  ]
  return {
    title,
    category,
    blocks,
    summary: `${title} was checked against a baseline.`,
    reviewer_notes: [],
  } satisfies ContinuationPage
}
