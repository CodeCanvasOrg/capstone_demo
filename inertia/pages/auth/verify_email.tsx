import { useState, type FormEvent } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthShell } from '@/components/auth_shell'
import { Head, router, usePage } from '@inertiajs/react'
import { Alert, AlertTitle } from '@/components/ui/alert'
import { ApiError, api, safeMessage } from '@/lib/api'
import { CircleCheck, OctagonX } from 'lucide-react'
import type { Data } from '@generated/data'

export default function VerifyEmail({ email }: { email: string }) {
  const { flash, props } = usePage<Data.SharedProps>()
  const [editing, setEditing] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  async function changeAddress(event: FormEvent) {
    event.preventDefault()
    setStatus(null)
    const address = newEmail.trim().toLowerCase()
    if (address === email.toLowerCase()) {
      setErrors({ email: 'Enter a different address.' })
      return
    }
    setSaving(true)
    setErrors({})
    try {
      await api('/settings/profile', 'PATCH', {
        fullName: props.user?.fullName ?? null,
        email: address,
        currentPassword,
      })
      setCurrentPassword('')
      setNewEmail('')
      setEditing(false)
      setStatus('Your address was updated. We sent a new verification link to it.')
      router.reload()
    } catch (error) {
      const details = error instanceof ApiError ? error.details : {}
      if (Object.keys(details).length) setErrors(details)
      else
        setErrors({
          form:
            error instanceof ApiError ? error.message : 'This could not finish. Please try again.',
        })
    } finally {
      setSaving(false)
    }
  }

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
      {status && (
        <Alert role="status">
          <CircleCheck aria-hidden="true" />
          <AlertTitle>{status}</AlertTitle>
        </Alert>
      )}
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
      <section className="flex flex-col gap-3 border-t border-border pt-5">
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          aria-expanded={editing}
          aria-controls="wrong-address-form"
          onClick={() => {
            setEditing((open) => !open)
            setErrors({})
          }}
        >
          Wrong address?
        </Button>
        {editing && (
          <form
            id="wrong-address-form"
            onSubmit={changeAddress}
            className="flex flex-col gap-4"
            aria-label="Change your email address"
          >
            <p className="text-sm text-muted-foreground">
              Enter the correct address and your current password. We will send a new verification
              link there.
            </p>
            {errors.form && (
              <Alert variant="destructive" role="alert">
                <OctagonX aria-hidden="true" />
                <AlertTitle>{errors.form}</AlertTitle>
              </Alert>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-email" className="text-sm font-medium">
                New email
              </Label>
              <Input
                type="email"
                name="email"
                id="new-email"
                autoComplete="email"
                value={newEmail}
                onChange={(event) => setNewEmail(event.target.value)}
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? 'new-email-error' : undefined}
                className="h-10 border-muted-foreground bg-background"
                required
              />
              {errors.email && (
                <p id="new-email-error" role="alert" className="text-sm text-destructive">
                  {errors.email}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="change-address-password" className="text-sm font-medium">
                Current password
              </Label>
              <Input
                type="password"
                name="currentPassword"
                id="change-address-password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                aria-invalid={errors.currentPassword ? true : undefined}
                aria-describedby={
                  errors.currentPassword ? 'change-address-password-error' : undefined
                }
                className="h-10 border-muted-foreground bg-background"
                required
              />
              {errors.currentPassword && (
                <p
                  id="change-address-password-error"
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {errors.currentPassword}
                </p>
              )}
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={saving}>
              {saving ? 'Saving…' : 'Update address'}
            </Button>
          </form>
        )}
      </section>
    </AuthShell>
  )
}
