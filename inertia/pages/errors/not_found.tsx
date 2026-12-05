import { Link } from '@adonisjs/inertia/react'
import { Button } from '@/components/ui/button'
import { ErrorShell } from '@/components/error_shell'
export default function ErrorPage() {
  return (
    <ErrorShell
      code={404}
      eyebrow="Not found"
      title="Page not found"
      description="This page may have moved or is no longer available."
      actions={
        <Button asChild>
          <Link route="home">Back to home</Link>
        </Button>
      }
    />
  )
}
