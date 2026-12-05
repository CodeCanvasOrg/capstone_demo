import { Link } from '@adonisjs/inertia/react'
import { Button } from '@/components/ui/button'
import { ErrorShell } from '@/components/error_shell'
export default function ErrorPage() {
  return (
    <ErrorShell
      eyebrow="Server error"
      title="Something went wrong"
      description="We could not open this page. Try again shortly."
      actions={
        <>
          <Button asChild>
            <Link route="home">Back to home</Link>
          </Button>
          <Button variant="outline" onClick={() => window.location.reload()}>
            Try again
          </Button>
        </>
      }
    />
  )
}
