import type { EntryPage, LegacyEntryPage } from '../../../../shared/canvas/portfolio/content.ts'
import type { Written } from './portfolio_writer.ts'

/**
 * TODO(writer-prompts): temporary bridge. When this was assembled the writer still wrote and
 * adjusted the legacy row page; the pipeline stores the new `EntryPage`. When `Written['page']`
 * is an `EntryPage` the tripwire below stops compiling: delete this file and its two callers.
 */
type WriterIsLegacy = Written['page'] extends LegacyEntryPage ? true : false
export const WRITER_RETURNS_LEGACY_TRIPWIRE: WriterIsLegacy extends true ? true : never = true

/** A legacy page as a brief (no results, steps or details); an `EntryPage` is returned as it is. */
export function asEntryPage(page: EntryPage | LegacyEntryPage): EntryPage {
  if (!('rows' in page)) return page
  const [first, second, ...rest] = page.rows
  const say = (row?: { body: string; constraint?: string }) =>
    [row?.constraint, row?.body].filter(Boolean).join(' ').slice(0, 420) || page.intro.slice(0, 420)
  return {
    title: page.title,
    category: page.category,
    headline: page.title.slice(0, 70),
    subhead: page.intro.slice(0, 200),
    results: [],
    challenge: { text: say(first), chunks: first?.chunks ?? [] },
    solution: {
      text: say(second ?? first),
      chunks: [
        ...new Set([...((second ?? first)?.chunks ?? []), ...rest.flatMap((r) => r.chunks)]),
      ],
    },
    steps: [],
    capabilities: [],
    footnotes: [],
    illustration: {
      subject: page.title.slice(0, 200),
      scene: page.intro.slice(0, 400),
      objects: [],
    },
    summary: page.summary,
    reviewer_notes: page.reviewer_notes,
    details: [],
  }
}

/** A stored brief as the legacy page the writer can adjust: challenge and solution become rows. */
export function asWriterPage(page: EntryPage): Written['page'] {
  const row = (label: string, body: string, chunks: string[]) => ({ label, body, chunks })
  return {
    title: page.title,
    category: page.category,
    intro: page.subhead,
    rows: [
      row('Challenge', page.challenge.text, page.challenge.chunks),
      row('Solution', page.solution.text, page.solution.chunks),
      ...page.steps.map((s) => row(s.title, s.body, s.chunks)),
      ...page.capabilities.map((c) => row(c.title, c.body, c.chunks)),
    ].slice(0, 8),
    claims: [],
    sourceNotes: [],
    summary: page.summary,
    reviewer_notes: page.reviewer_notes,
  }
}
