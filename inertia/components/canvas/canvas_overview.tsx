import { router } from '@inertiajs/react'
import { Link } from '@adonisjs/inertia/react'
import { AlertTriangle, ArrowRight, LayoutTemplate, LoaderCircle } from 'lucide-react'
import { useEffect } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { StatusBadge } from '@/components/documents/status'
import type { CanvasOverview as Overview } from '../../../shared/canvas/overview.ts'

const STAGES: Record<string, string> = {
  queued: 'Waiting to start',
  planning: 'Planning the pages',
  retrieving: 'Gathering evidence from the sources',
  writing: 'Writing the pages',
  fitting: 'Fitting the text to the pages',
  images: 'Placing images',
  composing: 'Laying out the pages',
}

const number = new Intl.NumberFormat('en')
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-lg border bg-background px-3 py-2.5">
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

/**
 * What a canvas case study holds, in place of a text editor: pages, words, sources, images, open
 * checks and the review state, with the way into the canvas. The numbers are computed on the
 * server from the saved canvas.
 */
export function CanvasOverview({
  overview,
  workspaceId,
  documentId,
  status,
  generationStatus,
  openIssues,
  blockingIssues,
}: {
  overview: Overview
  workspaceId: string
  documentId: string
  /** The case study's review status (`draft`, `in_review`, `approved`...). */
  status: string | null
  /** The document's generation status; `failed` means the edit page already shows the banner. */
  generationStatus?: string | null
  openIssues: number
  blockingIssues: number
}) {
  const generating = overview.state === 'generating'
  // The edit page shows the failed banner with "Retry generation" above this overview, so the
  // overview does not repeat it as a second alert.
  const failedAbove = generationStatus === 'failed'
  useEffect(() => {
    if (!generating) return
    const timer = window.setInterval(() => router.reload({ only: ['canvas', 'document'] }), 5000)
    return () => window.clearInterval(timer)
  }, [generating])

  const open = (
    <Button asChild size="lg">
      <Link route="documentCanvases.show" routeParams={{ workspaceId, documentId }}>
        {generating ? 'Watch progress' : 'Open the canvas'} <ArrowRight aria-hidden="true" />
      </Link>
    </Button>
  )
  const stats = overview.pages.length > 0
  const cited = overview.sources.cited
  const savedAt = when(overview.savedAt)
  const generatedAt = when(overview.generatedAt)

  return (
    <section
      aria-labelledby="canvas-overview-title"
      className="flex w-full min-w-0 flex-1 flex-col gap-4 px-4 py-6 sm:px-6"
    >
      <div className="flex flex-wrap items-center gap-3">
        <LayoutTemplate aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        <h2 id="canvas-overview-title" className="min-w-0 flex-1 text-base font-semibold">
          Canvas overview
        </h2>
        {open}
      </div>

      {generating && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          The pages are being generated
          {overview.stage ? `: ${STAGES[overview.stage] ?? 'working'}` : ''}. You can leave this
          page; it keeps going.
        </p>
      )}
      {overview.state === 'failed' && !failedAbove && (
        <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
          <AlertTriangle aria-hidden="true" className="size-4" />
          The pages could not be generated. Your brief and sources are saved.
        </p>
      )}
      {overview.lastRunFailed &&
        !generating &&
        (failedAbove ? (
          <p className="flex items-center gap-2 text-sm text-destructive">
            <AlertTriangle aria-hidden="true" className="size-4" />
            The latest generation did not finish. The saved pages below are unchanged. Use Retry
            generation above.
          </p>
        ) : (
          <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
            <AlertTriangle aria-hidden="true" className="size-4" />
            The latest generation did not finish. The saved pages below are unchanged.
          </p>
        ))}
      {overview.state === 'not_laid_out' && (
        <p className="text-sm text-muted-foreground">
          This case study has no pages yet. Open the canvas to lay it out.
        </p>
      )}
      {overview.state === 'empty' && (
        <p className="text-sm text-muted-foreground">
          The canvas has no text or images yet. Open it to start writing.
        </p>
      )}

      {stats && (
        <Card size="sm">
          <CardHeader>
            <CardTitle>At a glance</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              <Stat label="Pages" value={number.format(overview.pages.length)} />
              {overview.entries !== null && (
                <Stat label="Entries" value={number.format(overview.entries)} />
              )}
              <Stat label="Words" value={number.format(overview.words)} />
              <Stat label="Images" value={number.format(overview.images)} />
              <Stat
                label="Sources cited"
                value={`${cited} of ${overview.sources.selected}`}
                hint="files cited, of files selected"
              />
              {overview.fill !== null && (
                <Stat
                  label="Average page fill"
                  value={`${Math.round(overview.fill * 100)}%`}
                  hint="as generated"
                />
              )}
              <Stat
                label="Open checks"
                value={number.format(openIssues)}
                hint={blockingIssues ? `${blockingIssues} block review` : undefined}
              />
            </dl>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          Review <StatusBadge status={status} />
        </span>
        {savedAt && <span>Last saved {savedAt}</span>}
        {generatedAt && <span>Generated {generatedAt}</span>}
      </div>

      {stats && (
        <Card size="sm">
          <CardHeader>
            <CardTitle>Pages</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="divide-y text-sm">
              {overview.pages.map((page) => (
                <li key={page.index} className="flex items-center gap-3 py-1.5">
                  <span className="w-6 shrink-0 text-right tabular-nums text-muted-foreground">
                    {page.index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{page.label}</span>
                  {page.images > 0 && (
                    <Badge variant="outline">
                      {page.images} {page.images === 1 ? 'image' : 'images'}
                    </Badge>
                  )}
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {number.format(page.words)} words
                  </span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </section>
  )
}
