import { Form, Link } from '@adonisjs/inertia/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthShell } from '@/components/auth_shell'
import { Head, usePage } from '@inertiajs/react'
import { Alert, AlertTitle } from '@/components/ui/alert'
import { safeMessage } from '@/lib/api'
import { ArrowUpRight, CircleCheck, OctagonX } from 'lucide-react'

export default function ForgotPassword() {
  const { flash } = usePage()
  return (
    <AuthShell
      title="Forgot your password?"
      description="Enter your email and we'll send a link to reset it."
    >
      <Head title="Forgot password" />
      <Form route="password_reset.store" className="flex flex-col gap-4">
        {({ errors, processing }) => (
          <>
            {flash.success && !processing && (
              <Alert role="status">
                <CircleCheck aria-hidden="true" />
                <AlertTitle>
                  {safeMessage(flash.success, 'If an account exists, we sent a link.')}
                </AlertTitle>
              </Alert>
            )}
            {flash.error && !processing && (
              <Alert variant="destructive" role="alert">
                <OctagonX aria-hidden="true" />
                <AlertTitle>
                  {safeMessage(flash.error, 'This could not finish. Please try again.')}
                </AlertTitle>
              </Alert>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="email" className="text-sm font-medium">
                Email
              </Label>
              <Input
                type="email"
                name="email"
                id="email"
                autoComplete="email"
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? 'email-error' : undefined}
                className="h-10 border-muted-foreground bg-background"
                required
              />
              {errors.email && (
                <p id="email-error" role="alert" className="text-sm text-destructive">
                  {errors.email}
                </p>
              )}
            </div>
            <Button type="submit" size="lg" disabled={processing}>
              {processing ? 'Sending…' : 'Send reset link'}
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </Button>
          </>
        )}
      </Form>
      <p className="border-t border-border pt-5 text-sm text-muted-foreground">
        Remembered it?{' '}
        <Link
          route="session.create"
          className="font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
        >
          Back to login
        </Link>
      </p>
    </AuthShell>
  )
}
