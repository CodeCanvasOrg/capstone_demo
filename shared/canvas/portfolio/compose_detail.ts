import type { Sheet } from '../model.ts'
import type { SlotBudget } from '../copy_rules.ts'
import type { BudgetIssue, DetailPage } from './content.ts'
import { SheetBuilder, footer } from './compose.ts'
import type { SheetContext } from './compose_brief.ts'

/**
 * The detail page (design id `detail`), the 7/11 layout.
 * Phase 1 holds the final signatures only; phase 2 (detail-layout) writes the layout.
 */

// TODO(phase 2): badge, eyebrow, heading, lead, table, card grid, callout.
export function composeDetail(page: DetailPage, ctx: SheetContext & { entryIndex: number }): Sheet {
  void page
  const b = new SheetBuilder(ctx.sheetId)
  footer(b, 'detail', ctx.footer, ctx.page, ctx.total)
  return { id: ctx.sheetId, background: 'white', frames: b.frames }
}

// TODO(phase 2)
export function detailOverBudget(page: DetailPage): BudgetIssue[] {
  void page
  return []
}

// TODO(phase 2)
export function detailSlotBudgets(): SlotBudget[] {
  return []
}

// TODO(phase 2, detail-layout): stub with the final signature; the layout agent implements the cut.
export const fitDetail = (page: DetailPage): { page: DetailPage; cut: string[] } => ({
  page,
  cut: [],
})
