import { Form } from '@adonisjs/inertia/react'
import { Button } from '@/components/ui/button'
import { AuthShell } from '@/components/auth_shell'
import { Head, usePage } from '@inertiajs/react'
import { Alert, AlertTitle } from '@/components/ui/alert'
import { safeMessage } from '@/lib/api'
import { CircleCheck, OctagonX } from 'lucide-react'

export default function VerifyEmail({ email }: { email: string }) {
  const { flash } = usePage()
  return (
    <AuthShell
      title="Check your email."
      description="Confirm your address to start using your workspace."
    >
      <Head title="Verify your email" />
      <p className="text-sm leading-6">
        We sent a verification link to <strong className="font-semibold break-all">{email}</strong>.
        The link expires in 24 hours.
      </p>
      {flash.success && (
        <Alert role="status">
          <CircleCheck aria-hidden="true" />
          <AlertTitle>{safeMessage(flash.success, 'Done.')}</AlertTitle>
        </Alert>
      )}
      {flash.error && (
        <Alert variant="destructive" role="alert">
          <OctagonX aria-hidden="true" />
          <AlertTitle>
            {safeMessage(flash.error, 'This could not finish. Please try again.')}
          </AlertTitle>
        </Alert>
      )}
      <div className="flex flex-col gap-3">
        <Form route="email_verification.resend">
          {({ processing }) => (
            <Button type="submit" size="lg" className="w-full" disabled={processing}>
              {processing ? 'Sending…' : 'Resend verification email'}
            </Button>
          )}
        </Form>
        <Form route="session.destroy">
          {({ processing }) => (
            <Button type="submit" variant="outline" className="w-full" disabled={processing}>
              {processing ? 'Logging out…' : 'Log out'}
            </Button>
          )}
        </Form>
      </div>
    </AuthShell>
  )
}
