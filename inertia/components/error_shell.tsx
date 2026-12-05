import type { ReactNode } from 'react'
import { Head } from '@inertiajs/react'

export function ErrorShell({
  code,
  eyebrow,
  title,
  description,
  actions,
}: {
  code?: number
  eyebrow: string
  title: string
  description: string
  actions: ReactNode
}) {
  return (
    <section className="mx-auto max-w-lg">
      <Head title={title} />
      <p className="eyebrow">{code ? `${code} / ${eyebrow}` : eyebrow}</p>
      <h1 className="page-title mt-4 text-3xl">{title}</h1>
      <p className="mt-5 text-sm leading-relaxed text-muted-foreground">{description}</p>
      <div className="mt-8 flex flex-wrap gap-3">{actions}</div>
    </section>
  )
}
