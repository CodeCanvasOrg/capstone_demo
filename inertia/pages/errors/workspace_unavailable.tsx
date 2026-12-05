import { Link } from '@adonisjs/inertia/react'
import { Button } from '@/components/ui/button'
import { ErrorShell } from '@/components/error_shell'
export default function WorkspaceUnavailable() {
  return (
    <ErrorShell
      eyebrow="Workspace unavailable"
      title="Workspace unavailable"
      description="Your membership may have changed. Choose a workspace you can access."
      actions={
        <Button asChild>
          <Link route="workspaces.index">Your workspaces</Link>
        </Button>
      }
    />
  )
}
