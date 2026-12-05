import { Link } from '@adonisjs/inertia/react'
import { Button } from '@/components/ui/button'
import { ErrorShell } from '@/components/error_shell'
export default function AccessProblem({ status = 404 }: { status?: number }) {
  return (
    <ErrorShell
      code={status}
      eyebrow="Access unavailable"
      title="This link is unavailable."
      description={
        status === 410
          ? 'This link expired or was revoked. Request a new invitation.'
          : status === 403
            ? 'Your account does not have permission to perform this action.'
            : 'The item could not be found in a workspace you can access.'
      }
      actions={
        <Button asChild>
          <Link route="home">Back to home</Link>
        </Button>
      }
    />
  )
}
