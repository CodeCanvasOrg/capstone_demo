// Pure and import-free: the UI feedback table and the server both load it.

/** Fixed, so the one sentence reaches the user as written (see `knownMessages`). */
export const CANVAS_ONLY_MESSAGE =
  'This case study was created in the canvas. Its pages are edited there, not as plain text.'

/**
 * Whether a case study was created as a canvas one ("Use a template" or "Let AI choose"), as
 * opposed to a plain text document. The creation form stores the brochure outline in
 * `templateSetup` for the first two and none for the plain text document, and nothing rewrites it
 * later, so it tells how the case study was born even after its editor mode changes. A plain text
 * document that is later laid out in the canvas keeps no such outline and can still go back to text.
 */
export function createdAsCanvas(templateSetup: unknown) {
  const outline = (templateSetup as { outline?: { definition?: { format?: unknown } } } | null)
    ?.outline
  return outline?.definition?.format === 'brochure_entry'
}
