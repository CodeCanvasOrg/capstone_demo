import { Form, Link } from '@adonisjs/inertia/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthShell } from '@/components/auth_shell'
import { Head, usePage } from '@inertiajs/react'
import { Alert, AlertTitle } from '@/components/ui/alert'
import { safeMessage } from '@/lib/api'
import { ArrowUpRight, OctagonX } from 'lucide-react'

export default function ResetPassword({ token, valid }: { token: string; valid: boolean }) {
  const { flash } = usePage()
  if (!valid)
    return (
      <AuthShell
        title="This link is no longer valid."
        description="This reset link expired or was already used."
      >
        <Head title="Reset password" />
        <Button asChild size="lg" className="w-full">
          <Link route="password_reset.create">Request a new link</Link>
        </Button>
        <p className="border-t border-border pt-5 text-sm text-muted-foreground">
          <Link
            route="session.create"
            className="font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            Back to login
          </Link>
        </p>
      </AuthShell>
    )
  return (
    <AuthShell title="Choose a new password." description="Use at least 8 characters.">
      <Head title="Reset password" />
      <Form route="password_reset.update" routeParams={{ token }} className="flex flex-col gap-4">
        {({ errors, processing }) => (
          <>
            {flash.error && !processing && (
              <Alert variant="destructive" role="alert">
                <OctagonX aria-hidden="true" />
                <AlertTitle>
                  {safeMessage(flash.error, 'This could not finish. Please try again.')}
                </AlertTitle>
              </Alert>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="password" className="text-sm font-medium">
                New password
              </Label>
              <Input
                type="password"
                name="password"
                id="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? 'password-error' : undefined}
                className="h-10 border-muted-foreground bg-background"
                required
              />
              {errors.password && (
                <p id="password-error" role="alert" className="text-sm text-destructive">
                  {errors.password}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="passwordConfirmation" className="text-sm font-medium">
                Confirm new password
              </Label>
              <Input
                type="password"
                name="passwordConfirmation"
                id="passwordConfirmation"
                autoComplete="new-password"
                aria-invalid={errors.passwordConfirmation ? true : undefined}
                aria-describedby={
                  errors.passwordConfirmation ? 'passwordConfirmation-error' : undefined
                }
                className="h-10 border-muted-foreground bg-background"
                required
              />
              {errors.passwordConfirmation && (
                <p
                  id="passwordConfirmation-error"
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {errors.passwordConfirmation}
                </p>
              )}
            </div>
            <Button type="submit" size="lg" disabled={processing}>
              {processing ? 'Resetting…' : 'Reset password'}
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </Button>
          </>
        )}
      </Form>
    </AuthShell>
  )
}
