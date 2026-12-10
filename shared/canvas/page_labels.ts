// Pure and import-free: the page strip and a unit test both load it.

/**
 * What a page is called in the strip: `Cover`, `Entry 2` (its brief), `Entry 2 · continued` (the
 * classic row page after a brief) and `Sources` (`Sources (2)` for a continuation page). A
 * continuation takes the number of the brief before it; the one sources appendix is at the end.
 * An `entry` page with no brief before it (a canvas saved with the older layout) is its own entry.
 * A v1 `detail` page (runs saved before v2) is labelled as an entry with its own number.
 */
export function pageLabel(pages: readonly { design: string }[], index: number) {
  const design = pages[index]?.design
  const before = pages.slice(0, index + 1)
  const count = (d: string) => before.filter((p) => p.design === d).length
  if (design === 'cover') return 'Cover'
  if (design === 'ai_page') return `Page ${index + 1}`
  if (design === 'sources')
    return count('sources') > 1 ? `Sources (${count('sources')})` : 'Sources'
  if (design === 'brief') return `Entry ${count('brief') + standalone(before)}`
  if (design === 'detail') return `Entry ${count('brief') + standalone(before)} · detail`
  if (design === 'entry') {
    const run = continuationRun(pages, index)
    if (run > 0)
      return `Entry ${count('brief') + standalone(before)} · continued${run > 1 ? ` (${run})` : ''}`
    return `Entry ${count('brief') + standalone(before)}`
  }
  return (design ?? '').replaceAll('_', ' ')
}

/**
 * Which continuation of its brief an `entry` page is: 1 for the one right after a brief, 2 for the
 * `entry` page after that, and so on; 0 for an `entry` page with no brief before its run (an older canvas).
 */
function continuationRun(pages: readonly { design: string }[], index: number) {
  let run = 0
  for (let i = index; pages[i]?.design === 'entry'; i--) run++
  return pages[index - run]?.design === 'brief' ? run : 0
}

/** Entry pages with no brief before their run: whole entries of an older canvas. */
function standalone(pages: readonly { design: string }[]) {
  return pages.filter((p, i) => p.design === 'entry' && continuationRun(pages, i) === 0).length
}
