import type { ReactNode } from 'react'
import { FileText, type LucideIcon } from 'lucide-react'
import { cn } from 'cn'
export function EmptyState({
  title,
  description,
  action,
  icon: Icon = FileText,
  size = 'default',
}: {
  title: string
  description: string
  action?: ReactNode
  icon?: LucideIcon
  size?: 'default' | 'compact'
}) {
  const compact = size === 'compact'
  return (
    <div
      className={cn(
        'flex flex-col items-center rounded-2xl border border-dashed bg-sidebar/60 px-6 text-center',
        compact ? 'py-8' : 'py-16'
      )}
    >
      {!compact && (
        <span className="mb-5 grid size-12 place-items-center rounded-xl border bg-sidebar">
          <Icon aria-hidden="true" className="size-5" />
        </span>
      )}
      <h2 className={cn('font-semibold', compact ? 'text-sm' : 'text-xl')}>{title}</h2>
      <p
        className={cn(
          'mt-2 max-w-md text-sm leading-6 text-muted-foreground',
          action ? 'mb-6' : 'mb-0'
        )}
      >
        {description}
      </p>
      {action}
    </div>
  )
}
