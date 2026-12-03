import type { Sheet } from '../model.ts'
import type { SlotBudget } from '../copy_rules.ts'
import type { BriefPage, BudgetIssue } from './content.ts'
import {
  SheetBuilder,
  footer,
  type PortfolioImage,
  type Representatives,
  type SourceInfo,
} from './compose.ts'

/**
 * The brief page (design id `brief`): the one-page case study, the 6/11 mockup.
 * Phase 1 holds the final signatures only; phase 2 (brief-layout) writes the layout.
 */

export type BriefInput = {
  page: BriefPage
  images?: PortfolioImage[]
  /** Draws the design's sample thumbnails in the figure frame: for the template's own sample only. */
  sampleFigure?: boolean
}

/** What every composed sheet is given: its id and place in the document, the sources and the footer. */
export type SheetContext = {
  sheetId: string
  index: number
  sources: ReadonlyMap<string, SourceInfo>
  reps: Representatives
  footer: string
  page: number
  total: number
}

// TODO(phase 2): lay out the hero, stat band, columns, steps, capabilities, roadmap, CTA, footnotes.
export function composeBrief(entry: BriefInput, ctx: SheetContext): Sheet {
  void entry
  const b = new SheetBuilder(ctx.sheetId)
  footer(b, 'brief', ctx.footer, ctx.page, ctx.total)
  return { id: ctx.sheetId, background: 'white', frames: b.frames }
}

// TODO(phase 2)
export function briefOverBudget(page: BriefPage, hasImage: boolean): BudgetIssue[] {
  void page
  void hasImage
  return []
}

// TODO(phase 2)
export function briefSlotBudgets(): SlotBudget[] {
  return []
}

// TODO(phase 2, brief-layout): stub with the final signature; the layout agent implements the cut.
export const fitBrief = (
  page: BriefPage,
  hasImage: boolean
): { page: BriefPage; cut: string[] } => (void hasImage, { page, cut: [] })
