// Pure and import-free: the page strip and a unit test both load it.

/**
 * What a page is called in the strip: `Cover`, `Entry 2` (its brief), `Entry 2 · detail` and
 * `Entry 2 · detail 2`, and `Sources` (`Sources (2)` for a continuation page). Detail pages take the
 * number of the brief before them; the one sources appendix is at the end.
 */
export function pageLabel(pages: readonly { design: string }[], index: number) {
  const design = pages[index]?.design
  const before = pages.slice(0, index + 1)
  const count = (d: string) => before.filter((p) => p.design === d).length
  if (design === 'cover') return 'Cover'
  if (design === 'ai_page') return `Page ${index + 1}`
  if (design === 'sources')
    return count('sources') > 1 ? `Sources (${count('sources')})` : 'Sources'
  if (design === 'brief' || design === 'entry') return `Entry ${count(design)}`
  if (design === 'detail') {
    // The details since the last brief: the first is "detail", the next "detail 2".
    let n = 0
    for (let i = index; i >= 0 && pages[i].design === 'detail'; i--) n++
    return `Entry ${count('brief')} · detail${n > 1 ? ` ${n}` : ''}`
  }
  return (design ?? '').replaceAll('_', ' ')
}
