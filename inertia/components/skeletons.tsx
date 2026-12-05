import type { ReactNode } from 'react'
import { cn } from 'cn'
import { Skeleton } from '@/components/ui/skeleton'

/* Skeleton fills are bg-muted from the primitive; motion-safe keeps them still for reduced motion. */
function Bone({ className }: { className?: string }) {
  return <Skeleton aria-hidden="true" className={cn('motion-safe:animate-pulse', className)} />
}

function Busy({
  label,
  className,
  as: Tag = 'div',
  children,
}: {
  label: string
  className?: string
  as?: 'div' | 'section' | 'ul' | 'ol'
  children: ReactNode
}) {
  return (
    <Tag role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </Tag>
  )
}

const LINE_WIDTHS = ['w-full', 'w-11/12', 'w-full', 'w-3/5']

export function EditorSkeleton() {
  return (
    <Busy as="section" label="Loading editor" className="w-full min-w-0 flex-1 xl:w-auto">
      <div className="flex h-12 items-center gap-2 border-b bg-sidebar px-4">
        <Bone className="h-8 w-36 rounded-full" />
        <span aria-hidden="true" className="mx-1 h-5 border-l" />
        {Array.from({ length: 9 }, (_, i) => (
          <Bone key={i} className="size-8 rounded-md" />
        ))}
        <Bone className="ml-auto h-3 w-14 rounded-md" />
      </div>
      <div className="min-h-[85vh] bg-background px-3 py-6 sm:px-7 sm:py-10">
        <div className="document-canvas mx-auto">
          <Bone className="mb-8 h-9 w-2/3 rounded-md" />
          {[0, 1, 2].map((group) => (
            <div key={group} className="mb-8 space-y-3">
              {LINE_WIDTHS.map((width, i) => (
                <Bone key={i} className={cn('h-4 rounded-md', width)} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </Busy>
  )
}

export function CanvasSheetSkeleton() {
  return (
    <Busy
      label="Loading the canvas"
      className="absolute inset-0 grid place-items-center bg-muted/30"
    >
      <Bone className="aspect-[210/297] w-[min(60%,30rem)] rounded-[3px]" />
    </Busy>
  )
}

export function PageStripSkeleton({ count = 4 }: { count?: number }) {
  return (
    <Busy as="ol" label="Loading pages" className="space-y-3">
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>
          <Bone className="aspect-[210/297] w-full rounded-sm" />
          <Bone className="mt-1 h-3 w-10 rounded-md" />
        </li>
      ))}
    </Busy>
  )
}

export function CollectionDetailSkeleton() {
  return (
    <Busy label="Loading collection" className="space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        <Bone className="h-5 w-48 rounded-md" />
        <Bone className="h-5 w-20 rounded-full" />
      </div>
      <div className="flex gap-3 overflow-hidden">
        {Array.from({ length: 6 }, (_, i) => (
          <Bone key={i} className="aspect-[210/297] w-24 shrink-0 rounded-sm" />
        ))}
      </div>
      <Bone className="h-40 w-full rounded-lg" />
      <Bone className="h-24 w-full rounded-lg" />
      <div className="divide-y border-y">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex items-center gap-2 py-2">
            <Bone className="h-4 w-10 rounded-md" />
            <Bone className="h-4 flex-1 rounded-md" />
            <Bone className="size-8 rounded-md" />
            <Bone className="size-8 rounded-md" />
          </div>
        ))}
      </div>
    </Busy>
  )
}

export function ListRowsSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <Busy
      label="Loading results"
      className={cn('overflow-hidden rounded-2xl border bg-sidebar', className)}
    >
      <ul className="divide-y">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="flex items-center gap-3 px-5 py-5">
            <Bone className="size-10 shrink-0 rounded-lg" />
            <div className="flex-1 space-y-2">
              <Bone className="h-4 w-1/2 rounded-md" />
              <Bone className="h-3 w-1/3 rounded-md" />
            </div>
            <Bone className="h-5 w-16 rounded-full" />
          </li>
        ))}
      </ul>
    </Busy>
  )
}

export function ThumbGridSkeleton({
  count = 6,
  cols = 3,
  aspect = 'square',
  label = 'Loading images',
}: {
  count?: number
  cols?: 2 | 3 | 4
  aspect?: 'square' | 'page'
  label?: string
}) {
  const colClass = { 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4' }[cols]
  return (
    <Busy as="ul" label={label} className={cn('grid gap-1.5', colClass)}>
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>
          <Bone
            className={cn('rounded-md', aspect === 'page' ? 'aspect-[210/297]' : 'aspect-square')}
          />
        </li>
      ))}
    </Busy>
  )
}

export function IssueCardsSkeleton({ count = 2 }: { count?: number }) {
  return (
    <Busy as="ul" label="Loading issues" className="space-y-3">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="space-y-2 rounded-lg border bg-background/40 p-3">
          <Bone className="h-3 w-3/4 rounded-md" />
          <Bone className="h-3 w-1/2 rounded-md" />
        </li>
      ))}
    </Busy>
  )
}

export function TextLinesSkeleton({
  lines = 3,
  label = 'Loading text',
}: {
  lines?: number
  label?: string
}) {
  const widths = ['w-full', 'w-5/6', 'w-2/3']
  return (
    <Busy label={label} className="space-y-2">
      {Array.from({ length: lines }, (_, i) => (
        <Bone key={i} className={cn('h-4 rounded-md', widths[i % widths.length])} />
      ))}
    </Busy>
  )
}

export function SettingsSkeleton() {
  return (
    <Busy label="Loading settings" className="space-y-6 p-6">
      <Bone className="h-5 w-40 rounded-md" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-2">
          <Bone className="h-3 w-24 rounded-md" />
          <Bone className="h-9 w-full rounded-md" />
        </div>
      ))}
    </Busy>
  )
}
