import { z } from 'zod'

/**
 * Helpers for structured model calls: the JSON schema a model is shown and a lenient parse
 * that fixes what is only too long. Browser-safe.
 */

/** Words a cut text must not end on: a text ending "...validation in" reads as broken. */
const DANGLING =
  /\s+(?:a|an|the|and|or|but|nor|of|in|on|at|to|for|from|by|with|into|onto|over|under|than|that|which|who|whose|as|so|if|is|are|was|were|be|been|can|could|would|should|will|may|might|must|has|have|had|do|does|did|its|their|our|your|this|these|those|each|every|not|no|more|less|most|very|while|when|where|because|across|between|without|within|after|before)$/i

/**
 * Cuts a string to `max` characters without leaving a fragment: at the last sentence end that
 * keeps at least half of the limit, else at a word, dropping dangling words ("in", "the", "could")
 * and closing a cut sentence with a full stop.
 */
export function clipWords(value: string, max: number) {
  if (value.length <= max) return value
  const cut = value.slice(0, max)
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
  if (sentence >= max * 0.5) return cut.slice(0, sentence + 1)
  const space = cut.lastIndexOf(' ')
  let text = (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:–—-]+$/, '')
  for (let i = 0; i < 4 && DANGLING.test(text); i++)
    text = text.replace(DANGLING, '').replace(/[\s,;:–—-]+$/, '')
  // A sentence (it ended with a stop, or runs to several words) is closed; a label is left bare.
  const prose = /[.!?]$/.test(value.trim()) || text.split(/\s+/).length >= 6
  if (prose && text.length < max && !/[.!?]$/.test(text)) text += '.'
  return text
}

/**
 * The strings in `value` over their schema limit: path, limit and length. A call can send these
 * back to the model once so it rewrites them whole, before `parseLenient` cuts anything.
 */
export function overlongStrings(schema: z.ZodType, value: unknown, tolerance = 1) {
  const parsed = schema.safeParse(value)
  if (parsed.success) return []
  return parsed.error.issues
    .filter((issue) => issue.code === 'too_big' && issue.origin === 'string')
    .map((issue) => {
      const item = (issue.path as (string | number)[]).reduce<unknown>(
        (node, key) => (node as Record<string | number, unknown>)?.[key],
        value
      )
      return {
        path: issue.path.join('.'),
        max: Number((issue as { maximum: number | bigint }).maximum),
        length: typeof item === 'string' ? item.length : 0,
      }
    })
    .filter((over) => over.length > over.max * tolerance)
}

/**
 * The JSON schema a model is shown for a call. It is the schema's INPUT shape: fields with a
 * default or a transform are optional there (the output shape would make every one of them
 * required and hide what a transform accepts). The hard length limits are left out, because the
 * client library would refuse a value over a limit before `parseLenient` could cut it; they are
 * stated in each field's `description` instead, so the model writes to them the first time.
 */
export function modelSchema(schema: z.ZodType): Record<string, unknown> {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip)
    if (!node || typeof node !== 'object') return node
    const source = node as Record<string, unknown>
    const out = Object.fromEntries(
      Object.entries(source)
        .filter(([key]) => key !== 'maxLength' && key !== 'maxItems')
        .map(([key, value]) => [key, strip(value)])
    )
    const hint =
      typeof source.maxLength === 'number'
        ? `At most ${source.maxLength} characters.`
        : typeof source.maxItems === 'number'
          ? `At most ${source.maxItems} items.`
          : ''
    if (hint && typeof source.type === 'string')
      out.description = [source.description, hint].filter(Boolean).join(' ')
    return out
  }
  return strip(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' })) as Record<
    string,
    unknown
  >
}

/** `value` without the keys a model sent as `null`: for every optional field null means absent. */
export function dropNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(dropNulls)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== null)
      .map(([key, item]) => [key, dropNulls(item)])
  )
}

/** A compact, text-free account of zod issues for logs: `path:code`, the first `limit`. */
export function summarizeIssues(issues: readonly z.core.$ZodIssue[], limit = 8) {
  const shown = issues
    .slice(0, limit)
    .map((issue) => `${issue.path.join('.') || 'root'}:${issue.code}`)
    .join(', ')
  return issues.length > limit ? `${shown} (+${issues.length - limit} more)` : shown
}

/**
 * Parses model output against a schema, fixing what is only too long: a string is cut
 * at a word and a list is cut to its limit. Length is the application's to fix (the
 * brochure's `fitPage` does the same); anything else wrong stays an error the model is
 * asked to correct. Browser-safe.
 */
export function parseLenient<T>(schema: z.ZodType<T>, value: unknown) {
  let current = structuredClone(value)
  for (let pass = 0; pass < 4; pass++) {
    const parsed = schema.safeParse(current)
    if (parsed.success) return parsed
    const issues = parsed.error.issues
    const fixable = issues.filter(
      (issue) => issue.code === 'too_big' && (issue.origin === 'string' || issue.origin === 'array')
    )
    if (!fixable.length || fixable.length < issues.length) return parsed
    for (const issue of fixable) {
      const path = issue.path as (string | number)[]
      const parent = path
        .slice(0, -1)
        .reduce<unknown>((node, key) => (node as Record<string | number, unknown>)?.[key], current)
      const key = path.at(-1)!
      const max = Number((issue as { maximum: number | bigint }).maximum)
      const target = parent as Record<string | number, unknown> | undefined
      const item = target?.[key]
      if (typeof item === 'string') target![key] = clipWords(item, max)
      else if (Array.isArray(item)) target![key] = item.slice(0, max)
    }
  }
  return schema.safeParse(current)
}
