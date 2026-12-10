// Pure and import-free: the UI feedback table and the server both load it.

/** Fixed, so the one sentence reaches the user as written (see `knownMessages`). */
export const CANVAS_ONLY_MESSAGE =
  'This case study was created in the canvas. Its pages are edited there, not as plain text.'

/** Whether the document's outline is the brochure one (`brochure_entry`), set for every brochure document. */
export function hasBrochureOutline(templateSetup: unknown) {
  const outline = (templateSetup as { outline?: { definition?: { format?: unknown } } } | null)
    ?.outline
  return outline?.definition?.format === 'brochure_entry'
}

/**
 * Whether a case study is canvas-only: it has the brochure outline AND the canvas pipeline
 * actually generated or laid it out. That is shown by canvas generation options stored on its
 * layout at creation (`options.canvas`, written only when canvas generation is on) or by a
 * canvas generation run for the document. The outline alone is not enough: every brochure
 * document has it, including ones made while canvas generation was off, and those keep their
 * text editor. Documents without the outline are never canvas-only. Data-driven, so no
 * migration is needed; the caller loads `layoutOptions` and `hasRuns` (see `CanvasService`).
 */
export function canvasOnly(input: {
  templateSetup: unknown
  /** The document's layout `options` JSON, or null when it has no layout row. */
  layoutOptions: unknown
  /** Whether a canvas generation run exists for the document. */
  hasRuns: boolean
}) {
  if (!hasBrochureOutline(input.templateSetup)) return false
  const canvas = (input.layoutOptions as { canvas?: unknown } | null)?.canvas
  return (canvas !== undefined && canvas !== null) || input.hasRuns
}
