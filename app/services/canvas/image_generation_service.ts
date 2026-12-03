import env from '#start/env'
import logger from '@adonisjs/core/services/logger'
import sharp from 'sharp'
import type DocumentImage from '#models/document_image'
import type { GenerationRecord } from '#models/document_image'
import DocumentImageService from '#services/documents/document_image_service'
import OpenRouterService from '#services/open_router_service'
import type { WorkspaceAccessContext } from '#services/workspaces/access_service'
import { COLORS, ILLUSTRATION_LABEL } from '../../../shared/canvas/portfolio/tokens.ts'

/** Model used when `CANVAS_IMAGE_MODEL` is not set (docs/image-generation-research.md). */
export const DEFAULT_IMAGE_MODEL = 'google/gemini-3.1-flash-image'
export { ILLUSTRATION_LABEL }

/** The brief's hero card in points: the landscape frame a generated picture is fitted to. */
export const HERO_FRAME_PT = { w: 190, h: 150 }
/** The aspect ratio asked of the model for the hero card (4:3, the closest it offers to 190 x 150). */
export const GENERATION_ASPECT = '4:3'
/** Pixels of the hero card at 300 dpi (792 x 625): what a generated picture is fitted to. */
export const PRINT_SIZE = {
  width: Math.round((HERO_FRAME_PT.w / 72) * 300),
  height: Math.round((HERO_FRAME_PT.h / 72) * 300),
}
/** Shortest edge a model's picture may have: under this it would print soft after fitting. */
const MIN_SOURCE_EDGE = 640
/** The largest the fitting may enlarge a picture; beyond it the print would be visibly soft. */
const MAX_ENLARGE = 1.6
/** The stored original stays under the document image limit of 10 MB. */
const MAX_BYTES = 9 * 1024 * 1024

export type ImageReference = { bytes: Buffer; mime: string }

export type GeneratedImage = {
  /** Fitted to `PRINT_SIZE`; PNG, or JPEG when the PNG would be too large to store. */
  bytes: Buffer
  mime: 'image/png' | 'image/jpeg'
  width: number
  height: number
  record: GenerationRecord
}

/** What the provider returns, so tests and callers can stand in for it. */
export type ImageProvider = (input: {
  model: string
  prompt: string
  references: ImageReference[]
  aspectRatio?: string
}) => ReturnType<OpenRouterService['generateImage']>

let override: ImageProvider | null = null

/** What an illustration shows: the brief's fields, or the older { title, intro, category } shape. */
export type IllustrationSubject = {
  headline: string
  category?: string
  illustration?: { subject: string; scene: string; objects: string[] }
  /** Text, or the brief's `{ text }` block so a whole `BriefPage` can be passed. */
  solution?: string | { text: string }
  steps?: { title: string }[]
}
/** The legacy entry shape callers on older branches still pass. */
export type LegacyIllustrationSubject = { title: string; intro?: string; category?: string }

/** Accepts the new subject or the legacy shape (title becomes headline, intro the solution). */
export function toIllustrationSubject(
  input: IllustrationSubject | LegacyIllustrationSubject
): IllustrationSubject & { solution?: string } {
  if ('headline' in input)
    return {
      ...input,
      solution: typeof input.solution === 'string' ? input.solution : input.solution?.text,
    }
  return { headline: input.title, category: input.category, solution: input.intro }
}

export class ImageGenerationFailure extends Error {
  constructor(
    message: string,
    readonly reason: 'provider' | 'refused' | 'unusable'
  ) {
    super(message)
  }
}

/**
 * Pictures from an image-output model, for places where the author has none: illustrations only.
 * They are fitted to the print size, stored as `generated` document images with the model and
 * prompt kept for audit, and never carry a source chunk, so nothing can cite them as evidence.
 * Off unless `CANVAS_IMAGE_GENERATION=on`. Callers (the portfolio image planner, the AI design
 * pipeline) must label what they place with `ILLUSTRATION_LABEL` and never put one where a real
 * source picture exists.
 */
export default class ImageGenerationService {
  static enabled() {
    return env.get('CANVAS_IMAGE_GENERATION') === 'on'
  }

  static model() {
    return env.get('CANVAS_IMAGE_MODEL') || DEFAULT_IMAGE_MODEL
  }

  /** Tests only: replaces the provider call. Pair with `restore`. */
  static fake(provider: ImageProvider) {
    override = provider
  }

  static restore() {
    override = null
  }

  /**
   * The prompt for the brief's hero illustration: what the picture must communicate, the scene and
   * the objects that must appear (or, without an `illustration`, a scene derived from the solution
   * and step titles), a flat editorial vector style in the Navy/Gold palette, landscape 4:3, and
   * the strict rules: no readable text, logos, real data, charts, maps or screenshots.
   */
  static illustrationPrompt(input: IllustrationSubject | LegacyIllustrationSubject) {
    const subject = toIllustrationSubject(input)
    const clean = (text: string | undefined, max: number) =>
      (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
    const art = subject.illustration
    const objects = (art?.objects ?? []).map((o) => clean(o, 60)).filter(Boolean)
    const steps = (subject.steps ?? []).map((s) => clean(s.title, 30)).filter(Boolean)
    const scene: string[] = []
    if (art && (art.subject || art.scene)) {
      if (art.subject) scene.push(`The picture must communicate: ${clean(art.subject, 200)}.`)
      if (art.scene) scene.push(`Scene: ${clean(art.scene, 400)}`)
      if (objects.length)
        scene.push(`Objects that must appear, drawn clearly: ${objects.join(', ')}.`)
    } else {
      scene.push(`The picture must communicate: ${clean(subject.headline, 120)}.`)
      if (subject.solution) scene.push(`What the project did: ${clean(subject.solution, 300)}`)
      scene.push(
        steps.length
          ? `Show the workflow: ${steps.join(' \u2192 ')} as objects moving through a process, left to right.`
          : 'Show the workflow as objects moving through a process, left to right.'
      )
    }
    return [
      'Create a landscape editorial illustration for the hero card of a one-page project case study. It must show concretely what the project did, not an abstract pattern.',
      subject.category ? `Field: ${clean(subject.category, 40)}.` : '',
      ...scene,
      `Style: flat editorial vector illustration with clean outlines and soft rounded shapes, front-on and flat (not isometric). One or two stylised generic people are allowed, simplified, with no likeness to any real person. Devices and screens show icon-level abstract UI only: blocks, checkmarks and generic icons. Palette: deep navy ${COLORS.navy}, warm gold ${COLORS.gold}, off-white ${COLORS.paper}, with one soft accent. Light off-white background so it sits on a white card. Landscape 4:3 composition, the subject centred with a clear margin around it.`,
      'Strict rules: no readable text, no letters, no numbers, no logos or brands, no watermarks, no real data, no charts or graphs presented as results, no maps, no screenshots. It must read as an illustration, not a photograph or a document.',
    ]
      .filter(Boolean)
      .join('\n')
  }

  /**
   * One picture from the prompt (and optional reference pictures), fitted to the print size.
   * Throws `ImageGenerationFailure` for a provider error, a refusal or a picture too small to
   * print; callers treat that as "no picture" and carry on.
   */
  async generate(input: {
    prompt: string
    references?: ImageReference[]
    guard?: () => Promise<void>
  }): Promise<GeneratedImage> {
    // The caller's guard (a lost lease, a cancelled run) is not a provider failure: it propagates.
    await input.guard?.()
    const model = ImageGenerationService.model()
    const references = input.references ?? []
    let result: Awaited<ReturnType<ImageProvider>>
    try {
      const call: ImageProvider =
        override ?? ((i) => new OpenRouterService().generateImage({ ...i, imageSize: '1K' }))
      result = await call({
        model,
        prompt: input.prompt,
        references,
        aspectRatio: GENERATION_ASPECT,
      })
    } catch (error) {
      const failure = error as { status?: number; unusableOutput?: boolean; name?: string }
      if (failure.unusableOutput)
        throw new ImageGenerationFailure('The model returned no picture.', 'refused')
      logger.warn(
        { status: failure.status, name: failure.name, model },
        'Image generation call failed'
      )
      throw new ImageGenerationFailure(
        failure.status
          ? `The image model failed (${failure.status}).`
          : 'The image model did not answer in time.',
        'provider'
      )
    }
    const fitted = await this.fit(result.bytes)
    return {
      ...fitted,
      record: {
        model,
        prompt: input.prompt,
        costUsd: result.costUsd,
        latencyMs: result.latencyMs,
        sourceWidth: fitted.sourceWidth,
        sourceHeight: fitted.sourceHeight,
        referenceCount: references.length,
        at: new Date().toISOString(),
      },
    }
  }

  /** Generates a picture and registers it as a `generated` document image. */
  async generateAndStore(
    context: WorkspaceAccessContext,
    documentId: string,
    input: {
      prompt: string
      /** Alt text of the picture, describing what it shows. */
      altText: string
      references?: ImageReference[]
      guard?: () => Promise<void>
    }
  ): Promise<DocumentImage> {
    const made = await this.generate(input)
    const extension = made.mime === 'image/png' ? 'png' : 'jpg'
    return new DocumentImageService().storeGenerated(context, documentId, {
      filename: `generated-illustration.${extension}`,
      contents: made.bytes,
      caption: ILLUSTRATION_LABEL,
      altText: `${ILLUSTRATION_LABEL}: ${input.altText}`.slice(0, 300),
      generation: made.record,
    })
  }

  /** Validates the model's picture and fits it to the print size: cover crop, then resize. */
  private async fit(bytes: Buffer) {
    let meta: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>
    try {
      meta = await sharp(bytes, { pages: 1 }).metadata()
    } catch {
      throw new ImageGenerationFailure(
        'The model returned a file that is not a picture.',
        'unusable'
      )
    }
    const sourceWidth = meta.width ?? 0
    const sourceHeight = meta.height ?? 0
    if (Math.min(sourceWidth, sourceHeight) < MIN_SOURCE_EDGE)
      throw new ImageGenerationFailure('The picture is too small to print.', 'unusable')
    // The crop that has the frame's ratio, then how much it must grow (never shrink-then-grow).
    const ratio = PRINT_SIZE.width / PRINT_SIZE.height
    const cropWidth = Math.min(sourceWidth, Math.round(sourceHeight * ratio))
    if (PRINT_SIZE.width / cropWidth > MAX_ENLARGE)
      throw new ImageGenerationFailure('The picture is too small to print.', 'unusable')
    const base = sharp(bytes, { pages: 1 })
      .rotate()
      .flatten({ background: COLORS.paper })
      .toColourspace('srgb')
      .resize({
        width: PRINT_SIZE.width,
        height: PRINT_SIZE.height,
        fit: 'cover',
        position: 'centre',
        kernel: 'lanczos3',
      })
    let out = await base.clone().png({ compressionLevel: 9 }).toBuffer()
    let mime: GeneratedImage['mime'] = 'image/png'
    if (out.length > MAX_BYTES) {
      out = await base.clone().jpeg({ quality: 92, mozjpeg: true }).toBuffer()
      mime = 'image/jpeg'
    }
    return {
      bytes: out,
      mime,
      width: PRINT_SIZE.width,
      height: PRINT_SIZE.height,
      sourceWidth,
      sourceHeight,
    }
  }
}
