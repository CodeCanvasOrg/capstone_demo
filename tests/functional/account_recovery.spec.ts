import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import { createHash } from 'node:crypto'
import hash from '@adonisjs/core/services/hash'
import encryption from '@adonisjs/core/services/encryption'
import mail from '@adonisjs/mail/services/main'
import User from '#models/user'
import UserToken from '#models/user_token'
import AccountRecoveryService from '#services/auth/account_recovery_service'
import InvitationService from '#services/workspaces/invitation_service'
import RequestPasswordReset from '../../app/jobs/request_password_reset.ts'
import PasswordResetNotification from '../../app/mails/password_reset_notification.ts'
import EmailVerificationNotification from '../../app/mails/email_verification_notification.ts'
import SendAccountEmail from '../../app/jobs/send_account_email.ts'
import { account, reset } from '../helpers/workspaces.ts'
import WorkspaceService from '#services/workspaces/workspace_service'

const realDispatch = RequestPasswordReset.dispatch
const PASSWORD = 'test-password-123'
const FORGOT_FLASH = 'If an account exists for that address, we sent a link to reset the password.'

const register = (email = 'reset@example.test', verified = true) =>
  new WorkspaceService().register({
    email,
    password: PASSWORD,
    emailVerifiedAt: verified ? DateTime.utc() : null,
  })

type Fake = ReturnType<typeof mail.fake>['mails']

/** The raw token from the newest mail of a kind, as the recipient would see it in the link. */
function tokenFrom(
  mails: Fake,
  kind: typeof PasswordResetNotification | typeof EmailVerificationNotification
) {
  const sent = mails.sent((m) => m instanceof kind) as (
    PasswordResetNotification | EmailVerificationNotification
  )[]
  const token = sent.at(-1)?.url.split('/').pop()
  if (!token) throw new Error('no mail was sent')
  return token
}

const rowFor = (token: string) =>
  UserToken.query()
    .where('tokenHash', createHash('sha256').update(token).digest('hex'))
    .firstOrFail()

const inertia = <T extends { header(key: string, value: string): T }>(request: T) =>
  request.header('x-inertia', 'true').header('x-inertia-version', 'tenancy-test')

test.group('Password reset', (group) => {
  group.each.setup(reset)
  group.each.teardown(() => mail.restore())

  test('known and unknown addresses get the same answer; only the account is mailed', async ({
    client,
    assert,
  }) => {
    const mails = mail.fake().mails
    const user = await register()
    const known = await client
      .post('/forgot-password')
      .withCsrfToken()
      .redirects(0)
      .form({ email: 'RESET@example.test' })
    const unknown = await client
      .post('/forgot-password')
      .withCsrfToken()
      .redirects(0)
      .form({ email: 'nobody@example.test' })
    known.assertStatus(302)
    unknown.assertStatus(302)
    known.assertFlashMessage('success', FORGOT_FLASH)
    unknown.assertFlashMessage('success', FORGOT_FLASH)
    mails.assertSentCount(1)
    mails.assertSent(PasswordResetNotification, (m) => {
      return m.recipient === user.email && /\/reset-password\/[a-f0-9]{64}$/.test(m.url)
    })
    const sent = mails.sent()[0] as PasswordResetNotification
    await sent.prepare()
    assert.include(sent.message.toJSON().message.text as string, '60 minutes')
    const rows = await UserToken.query().where('userId', user.id)
    assert.lengthOf(rows, 1)
    assert.isNull(rows[0].deliveryTokenEncrypted)
  })

  test('known and unknown addresses each queue one reset request with the normalised address', async ({
    client,
    assert,
  }) => {
    const dispatched: { email: string }[] = []
    RequestPasswordReset.dispatch = (async (payload: { email: string }) => {
      dispatched.push(payload)
    }) as unknown as typeof realDispatch
    await register()
    await client
      .post('/forgot-password')
      .withCsrfToken()
      .redirects(0)
      .form({ email: 'RESET@example.test' })
    await client
      .post('/forgot-password')
      .withCsrfToken()
      .redirects(0)
      .form({ email: 'Nobody@Example.test' })
    assert.deepEqual(dispatched, [
      { email: 'reset@example.test' },
      { email: 'nobody@example.test' },
    ])
  }).cleanup(() => {
    RequestPasswordReset.dispatch = realDispatch
  })

  test('a valid link changes the password, signs out other sessions and works once', async ({
    client,
    assert,
  }) => {
    const mails = mail.fake().mails
    const user = await register('reset@example.test', false)
    await new AccountRecoveryService().requestPasswordReset(user.email)
    const token = tokenFrom(mails, PasswordResetNotification)
    await user.refresh()
    const epoch = user.authEpoch

    const page = await inertia(client.get(`/reset-password/${token}`))
    page.assertStatus(200)
    assert.equal(page.body().component, 'auth/reset_password')
    assert.deepInclude(page.body().props, { token, valid: true })
    assert.notInclude(JSON.stringify(page.body().props), 'reset@example.test')

    const form = { password: 'brand-new-password', passwordConfirmation: 'brand-new-password' }
    const mismatch = await client
      .post(`/reset-password/${token}`)
      .withCsrfToken()
      .redirects(0)
      .form({ ...form, passwordConfirmation: 'different-password' })
    mismatch.assertStatus(302)
    await user.refresh()
    assert.equal(user.authEpoch, epoch)

    const ok = await client.post(`/reset-password/${token}`).withCsrfToken().redirects(0).form(form)
    ok.assertStatus(302)
    ok.assertHeader('location', '/login')
    ok.assertFlashMessage('success', 'Your password was reset. Sign in with your new password.')
    await user.refresh()
    assert.isTrue(await hash.verify(user.password, 'brand-new-password'))
    assert.equal(user.authEpoch, epoch + 1)
    assert.isNotNull(user.emailVerifiedAt)

    const again = await client
      .post(`/reset-password/${token}`)
      .withCsrfToken()
      .redirects(0)
      .form({ password: 'another-password-1', passwordConfirmation: 'another-password-1' })
    again.assertHeader('location', '/forgot-password')
    again.assertFlashMessage(
      'error',
      'This reset link expired or was already used. Request a new one.'
    )
    await user.refresh()
    assert.isTrue(await hash.verify(user.password, 'brand-new-password'))
    const used = await inertia(client.get(`/reset-password/${token}`))
    assert.isFalse(used.body().props.valid)
  })

  test('expired, malformed, superseded and address-mismatched tokens are rejected', async ({
    assert,
  }) => {
    const mails = mail.fake().mails
    const service = new AccountRecoveryService()
    const user = await register()
    await service.requestPasswordReset(user.email)
    const first = tokenFrom(mails, PasswordResetNotification)
    await service.requestPasswordReset(user.email)
    const second = tokenFrom(mails, PasswordResetNotification)
    assert.notEqual(first, second)
    await assert.rejects(() => service.resetPassword(first, 'whatever-pass-1'), /expired/)
    await assert.rejects(() => service.resetPassword('not-a-token', 'whatever-pass-1'), /expired/)

    const secondRow = await rowFor(second)
    await UserToken.query()
      .where('id', secondRow.id)
      .update({ expiresAt: DateTime.utc().minus({ minutes: 1 }) })
    await assert.rejects(() => service.resetPassword(second, 'whatever-pass-1'), /expired/)

    await service.requestPasswordReset(user.email)
    const third = tokenFrom(mails, PasswordResetNotification)
    await User.query().where('id', user.id).update({ email: 'moved@example.test' })
    await assert.rejects(() => service.resetPassword(third, 'whatever-pass-1'), /expired/)
    assert.isFalse(await service.passwordResetUsable(third))
  })

  test('changing the password in Settings retires an outstanding reset link', async ({
    client,
    assert,
  }) => {
    const mails = mail.fake().mails
    const user = await register()
    await new AccountRecoveryService().requestPasswordReset(user.email)
    const token = tokenFrom(mails, PasswordResetNotification)

    const changed = await client
      .put('/settings/password')
      .loginAs(user)
      .withCsrfToken()
      .accept('json')
      .json({
        currentPassword: PASSWORD,
        password: 'settings-changed-1',
        passwordConfirmation: 'settings-changed-1',
      })
    changed.assertStatus(200)

    const reused = await client
      .post(`/reset-password/${token}`)
      .withCsrfToken()
      .redirects(0)
      .form({ password: 'reset-after-change-1', passwordConfirmation: 'reset-after-change-1' })
    reused.assertHeader('location', '/forgot-password')
    reused.assertFlashMessage(
      'error',
      'This reset link expired or was already used. Request a new one.'
    )
    await user.refresh()
    assert.isTrue(await hash.verify(user.password, 'settings-changed-1'))
  })

  test('a reset link from before an A→B→A email change stays dead', async ({ client, assert }) => {
    const mails = mail.fake().mails
    const service = new AccountRecoveryService()
    const user = await register('first@example.test')
    await service.requestPasswordReset(user.email)
    const token = tokenFrom(mails, PasswordResetNotification)

    for (const email of ['second@example.test', 'first@example.test']) {
      const response = await client
        .patch('/settings/profile')
        .loginAs(user)
        .withCsrfToken()
        .accept('json')
        .json({ fullName: 'Ada', email, currentPassword: PASSWORD })
      response.assertStatus(200)
    }
    await user.refresh()
    assert.equal(user.email, 'first@example.test')
    await assert.rejects(() => service.resetPassword(token, 'revived-password-1'), /expired/)
    assert.isTrue(await hash.verify(user.password, PASSWORD))
  })

  test('a reset link issued before the account changed its address renders as invalid', async ({
    client,
    assert,
  }) => {
    const mails = mail.fake().mails
    const user = await register()
    await new AccountRecoveryService().requestPasswordReset(user.email)
    const token = tokenFrom(mails, PasswordResetNotification)
    await User.query().where('id', user.id).update({ email: 'moved-reset@example.test' })

    const page = await inertia(client.get(`/reset-password/${token}`))
    page.assertStatus(200)
    assert.equal(page.body().component, 'auth/reset_password')
    assert.equal(page.body().props.token, token)
    assert.isFalse(page.body().props.valid)
  })

  test('a failing mail queue still gets the same forgot-password answer', async ({
    client,
    assert,
    cleanup,
  }) => {
    const mails = mail.fake().mails
    const user = await register('queue-down@example.test')
    const dispatch = SendAccountEmail.dispatch
    cleanup(() => {
      SendAccountEmail.dispatch = dispatch
    })
    SendAccountEmail.dispatch = (async () => {
      throw new Error('mail queue unavailable')
    }) as unknown as typeof SendAccountEmail.dispatch

    const response = await client
      .post('/forgot-password')
      .withCsrfToken()
      .redirects(0)
      .form({ email: user.email })
    response.assertStatus(302)
    response.assertFlashMessage('success', FORGOT_FLASH)
    assert.lengthOf(mails.sent(), 0)
  })

  test('a reset token cannot verify an address', async ({ assert }) => {
    const mails = mail.fake().mails
    const service = new AccountRecoveryService()
    const user = await register('plain@example.test', false)
    await service.requestPasswordReset(user.email)
    await assert.rejects(() => service.verifyEmail(tokenFrom(mails, PasswordResetNotification)))
  })

  test('concurrent reset requests leave exactly one live token', async ({ assert }) => {
    mail.fake()
    const user = await register()
    const service = new AccountRecoveryService()
    // Calls the job body directly: requestPasswordReset only queues it. Five racing calls make
    // the transactions overlap reliably (two often run back to back and pass without the lock).
    await Promise.all(
      Array.from({ length: 5 }, () => service.processPasswordResetRequest(user.email))
    )
    const live = await UserToken.query()
      .where({ userId: user.id, purpose: 'password_reset' })
      .whereNull('usedAt')
    assert.lengthOf(live, 1)
  })

  test('a signed-in browser can open the reset link, and the reset signs it out', async ({
    client,
    assert,
  }) => {
    const mails = mail.fake().mails
    const user = await register('reset@example.test', false)
    await new AccountRecoveryService().requestPasswordReset(user.email)
    const token = tokenFrom(mails, PasswordResetNotification)

    const page = await inertia(client.get(`/reset-password/${token}`).loginAs(user))
    page.assertStatus(200)
    assert.equal(page.body().component, 'auth/reset_password')
    assert.deepInclude(page.body().props, { token, valid: true })

    const ok = await client
      .post(`/reset-password/${token}`)
      .loginAs(user)
      .withCsrfToken()
      .redirects(0)
      .form({ password: 'brand-new-password', passwordConfirmation: 'brand-new-password' })
    ok.assertStatus(302)
    ok.assertHeader('location', '/login')

    const session = ok.cookie('adonis-session')
    assert.isDefined(session)
    const after = await client
      .get('/settings')
      .accept('json')
      .cookie('adonis-session', session?.value)
      .redirects(0)
    after.assertStatus(401)
  })
})

test.group('Expired token pruning', (group) => {
  group.each.setup(reset)
  group.each.teardown(() => mail.restore())

  test('deletes tokens expired over seven days ago and keeps fresh ones', async ({ assert }) => {
    mail.fake()
    const user = await register('prune@example.test', false)
    const service = new AccountRecoveryService()
    await service.requestPasswordReset(user.email)
    const old = await UserToken.query().where('userId', user.id).firstOrFail()
    await UserToken.query()
      .where('id', old.id)
      .update({ expiresAt: DateTime.utc().minus({ days: 8 }) })
    await service.sendVerification(user)
    const fresh = await UserToken.query()
      .where('userId', user.id)
      .where('purpose', 'email_verification')
      .firstOrFail()

    const deleted = await service.pruneExpiredTokens()

    assert.equal(deleted, 1)
    assert.isNull(await UserToken.find(old.id))
    assert.isNotNull(await UserToken.find(fresh.id))
  })
})

test.group('Email verification', (group) => {
  group.each.setup(reset)
  group.each.teardown(() => mail.restore())

  test('signup mails a link, signs in and lands on the notice', async ({ client, assert }) => {
    const mails = mail.fake().mails
    const response = await client.post('/signup').withCsrfToken().redirects(0).form({
      fullName: 'New Person',
      email: 'new@example.test',
      password: PASSWORD,
      passwordConfirmation: PASSWORD,
    })
    response.assertStatus(302)
    response.assertHeader('location', '/verify-email')
    mails.assertSent(EmailVerificationNotification, (m) => {
      return m.recipient === 'new@example.test' && /\/verify-email\/[a-f0-9]{64}$/.test(m.url)
    })
    const user = await User.findByOrFail('email', 'new@example.test')
    assert.isNull(user.emailVerifiedAt)
    const sent = mails.sent()[0] as EmailVerificationNotification
    await sent.prepare()
    assert.include(sent.message.toJSON().message.text as string, '24 hours')
  })

  test('unverified users are redirected from gated pages and refused JSON', async ({ client }) => {
    mail.fake()
    const user = await register('unverified@example.test', false)
    const page = await client.get('/workspaces').loginAs(user).redirects(0)
    page.assertStatus(302)
    page.assertHeader('location', '/verify-email')
    const home = await client.get('/').loginAs(user).redirects(0)
    home.assertHeader('location', '/verify-email')
    const json = await client.get('/workspaces').loginAs(user).accept('json')
    json.assertStatus(403)
    json.assertBodyContains({
      error: {
        code: 'E_EMAIL_NOT_VERIFIED',
        message: 'Verify your email address to continue.',
        retryable: false,
      },
    })
  })

  test('settings, the notice and logout stay reachable while unverified', async ({
    client,
    assert,
  }) => {
    mail.fake()
    const user = await register('unverified@example.test', false)
    const settings = await client.get('/settings').loginAs(user).accept('json')
    settings.assertStatus(200)
    const notice = await inertia(client.get('/verify-email').loginAs(user))
    notice.assertStatus(200)
    assert.equal(notice.body().component, 'auth/verify_email')
    assert.equal(notice.body().props.email, 'unverified@example.test')
    assert.isFalse(notice.body().props.user.emailVerified)
    const logout = await client.post('/logout').loginAs(user).withCsrfToken().redirects(0)
    logout.assertStatus(302)
  })

  test('verified users are sent away from the notice', async ({ client }) => {
    const user = await register()
    const response = await client.get('/verify-email').loginAs(user).redirects(0)
    response.assertHeader('location', '/')
  })

  test('resend mails a fresh link and retires the old one', async ({ client, assert }) => {
    const mails = mail.fake().mails
    const user = await register('unverified@example.test', false)
    const service = new AccountRecoveryService()
    await service.sendVerification(user)
    const old = tokenFrom(mails, EmailVerificationNotification)
    const response = await client
      .post('/verify-email/resend')
      .loginAs(user)
      .withCsrfToken()
      .redirects(0)
    response.assertStatus(302)
    response.assertFlashMessage('success', 'We sent a new verification link. Check your inbox.')
    mails.assertSentCount(EmailVerificationNotification, 2)
    assert.notEqual(tokenFrom(mails, EmailVerificationNotification), old)
    await assert.rejects(() => service.verifyEmail(old))
  })

  test('resend for a verified user redirects home and mails nothing', async ({ client }) => {
    const mails = mail.fake().mails
    const user = await register()
    const response = await client
      .post('/verify-email/resend')
      .loginAs(user)
      .withCsrfToken()
      .redirects(0)
    response.assertStatus(302)
    response.assertHeader('location', '/')
    response.assertFlashMissing('success')
    response.assertFlashMissing('error')
    mails.assertSentCount(EmailVerificationNotification, 0)
  })

  test('the link verifies the address, logged in or not', async ({ client, assert }) => {
    const mails = mail.fake().mails
    const service = new AccountRecoveryService()
    const user = await register('unverified@example.test', false)
    await service.sendVerification(user)
    const token = tokenFrom(mails, EmailVerificationNotification)

    const anon = await client.get(`/verify-email/${token}`).redirects(0)
    anon.assertHeader('location', '/login')
    anon.assertFlashMessage('success', 'Your email address is verified.')
    await user.refresh()
    assert.isNotNull(user.emailVerifiedAt)

    const reused = await client.get(`/verify-email/${token}`).redirects(0)
    reused.assertHeader('location', '/login')
    reused.assertFlashMessage('success', 'Your email address is verified.')

    const other = await register('other@example.test', false)
    await service.sendVerification(other)
    const next = tokenFrom(mails, EmailVerificationNotification)
    const signedIn = await client.get(`/verify-email/${next}`).loginAs(other).redirects(0)
    signedIn.assertHeader('location', '/')
    const again = await client.get(`/verify-email/${next}`).loginAs(other).redirects(0)
    again.assertHeader('location', '/')
    again.assertFlashMessage('success', 'Your email address is verified.')
  })

  test('a repeated click on a verification link shows the same success as the first', async ({
    client,
    assert,
  }) => {
    const mails = mail.fake().mails
    const service = new AccountRecoveryService()
    const user = await register('repeat@example.test', false)
    await service.sendVerification(user)
    const token = tokenFrom(mails, EmailVerificationNotification)

    const first = await client.get(`/verify-email/${token}`).redirects(0)
    first.assertStatus(302)
    first.assertHeader('location', '/login')
    first.assertFlashMessage('success', 'Your email address is verified.')

    const second = await client.get(`/verify-email/${token}`).redirects(0)
    second.assertStatus(302)
    second.assertHeader('location', '/login')
    second.assertFlashMessage('success', 'Your email address is verified.')
    await user.refresh()
    assert.isNotNull(user.emailVerifiedAt)
  })

  test('a HEAD request from a link scanner leaves the verification link usable', async ({
    client,
    assert,
  }) => {
    const mails = mail.fake().mails
    const service = new AccountRecoveryService()
    const user = await register('scanner@example.test', false)
    await service.sendVerification(user)
    const token = tokenFrom(mails, EmailVerificationNotification)

    const scan = await client.head(`/verify-email/${token}`).redirects(0)
    scan.assertStatus(204)
    await user.refresh()
    assert.isNull(user.emailVerifiedAt)
    const row = await rowFor(token)
    assert.isNull(row.usedAt)

    const click = await client.get(`/verify-email/${token}`).redirects(0)
    click.assertHeader('location', '/login')
    click.assertFlashMessage('success', 'Your email address is verified.')
    await user.refresh()
    assert.isNotNull(user.emailVerifiedAt)
  })

  test('another account link verifies only that address and leaves the signed-in account alone', async ({
    client,
    assert,
  }) => {
    const mails = mail.fake().mails
    const service = new AccountRecoveryService()
    const signedIn = await register('signed-in@example.test', false)
    const owner = await register('owner@example.test', false)
    await service.sendVerification(owner)
    const token = tokenFrom(mails, EmailVerificationNotification)

    const response = await client.get(`/verify-email/${token}`).loginAs(signedIn).redirects(0)
    response.assertStatus(302)
    response.assertHeader('location', '/')
    response.assertFlashMessage(
      'success',
      'That address is verified. You are still signed in with your own account.'
    )
    await owner.refresh()
    await signedIn.refresh()
    assert.isNotNull(owner.emailVerifiedAt)
    assert.isNull(signedIn.emailVerifiedAt)
  })

  test('an expired link does not verify', async ({ assert }) => {
    const mails = mail.fake().mails
    const service = new AccountRecoveryService()
    const user = await register('unverified@example.test', false)
    await service.sendVerification(user)
    const token = tokenFrom(mails, EmailVerificationNotification)
    const tokenRow = await rowFor(token)
    await UserToken.query()
      .where('id', tokenRow.id)
      .update({ expiresAt: DateTime.utc().minus({ minutes: 1 }) })
    await assert.rejects(() => service.verifyEmail(token))
    await user.refresh()
    assert.isNull(user.emailVerifiedAt)
  })

  test('a signed-in verification keeps its success flash through the redirects', async ({
    client,
    assert,
  }) => {
    const mails = mail.fake().mails
    const service = new AccountRecoveryService()
    const user = await register('signed-in@example.test', false)
    await service.sendVerification(user)
    const token = tokenFrom(mails, EmailVerificationNotification)

    const verify = await client.get(`/verify-email/${token}`).loginAs(user).redirects(0)
    verify.assertHeader('location', '/')
    verify.assertFlashMessage('success', 'Your email address is verified.')

    // The session test client starts every request with a fresh session, so the flash is carried
    // forward by hand: each hop must reflash it for the next request to still see it.
    const entry = await client
      .get('/')
      .loginAs(user)
      .withFlashMessages(verify.flashMessages())
      .redirects(0)
    entry.assertStatus(302)
    const workspace = entry.header('location') ?? ''
    assert.match(workspace, /^\/workspaces\//)
    entry.assertFlashMessage('success', 'Your email address is verified.')

    const page = await inertia(
      client.get(workspace).loginAs(user).withFlashMessages(entry.flashMessages())
    )
    page.assertStatus(200)
    assert.equal(page.body().flash.success, 'Your email address is verified.')
  })

  test('the resend throttle allows three mails in 15 minutes, then refuses', async ({
    client,
    assert,
  }) => {
    const mails = mail.fake().mails
    const user = await register('throttled@example.test', false)
    for (let attempt = 0; attempt < 3; attempt++) {
      const sent = await client
        .post('/verify-email/resend')
        .loginAs(user)
        .withCsrfToken()
        .redirects(0)
      sent.assertStatus(302)
      sent.assertFlashMessage('success', 'We sent a new verification link. Check your inbox.')
    }
    mails.assertSentCount(EmailVerificationNotification, 3)

    // The notice page's resend form is an Inertia form: the throttle answers it with a flash.
    const refused = await client
      .post('/verify-email/resend')
      .loginAs(user)
      .withCsrfToken()
      .header('x-inertia', 'true')
      .redirects(0)
    refused.assertStatus(302)
    assert.match(String(refused.flashMessage('error')), /^Too many /)
    mails.assertSentCount(EmailVerificationNotification, 3)

    const json = await client
      .post('/verify-email/resend')
      .loginAs(user)
      .withCsrfToken()
      .accept('json')
    json.assertStatus(429)
    assert.match(JSON.stringify(json.body()), /Too many/)
  })

  test('an expired verification link over HTTP leaves the address unverified', async ({
    client,
    assert,
  }) => {
    const mails = mail.fake().mails
    const service = new AccountRecoveryService()
    const user = await register('expired-link@example.test', false)
    await service.sendVerification(user)
    const token = tokenFrom(mails, EmailVerificationNotification)
    const row = await rowFor(token)
    await UserToken.query()
      .where('id', row.id)
      .update({ expiresAt: DateTime.utc().minus({ minutes: 1 }) })

    const response = await client.get(`/verify-email/${token}`).redirects(0)
    response.assertStatus(302)
    response.assertHeader('location', '/login')
    response.assertFlashMessage('error', 'This verification link expired or was already used.')
    await user.refresh()
    assert.isNull(user.emailVerifiedAt)
  })

  test('changing the email resets verification and mails the new address', async ({
    client,
    assert,
  }) => {
    const mails = mail.fake().mails
    const user = await register()
    const response = await client
      .patch('/settings/profile')
      .loginAs(user)
      .withCsrfToken()
      .accept('json')
      .json({ fullName: 'Ada', email: 'new-address@example.test', currentPassword: PASSWORD })
    response.assertStatus(200)
    await user.refresh()
    assert.isNull(user.emailVerifiedAt)
    mails.assertSent(
      EmailVerificationNotification,
      (m) => m.recipient === 'new-address@example.test'
    )
    const gated = await client.get('/workspaces').loginAs(user).accept('json')
    gated.assertStatus(403)

    // Keeping the same address does not unverify.
    const verified = await register('keeper@example.test')
    await client
      .patch('/settings/profile')
      .loginAs(verified)
      .withCsrfToken()
      .accept('json')
      .json({ fullName: 'Kept', email: 'keeper@example.test' })
    await verified.refresh()
    assert.isNotNull(verified.emailVerifiedAt)
  })

  test('an unverified user can correct a mistyped address from the notice', async ({
    client,
    assert,
  }) => {
    const mails = mail.fake().mails
    const user = await register('typo@example.test', false)
    const response = await client
      .patch('/settings/profile')
      .loginAs(user)
      .withCsrfToken()
      .accept('json')
      .json({
        fullName: 'Typo Person',
        email: 'fixed@example.test',
        currentPassword: PASSWORD,
      })
    response.assertStatus(200)
    response.assertBodyContains({ data: { email: 'fixed@example.test', fullName: 'Typo Person' } })
    await user.refresh()
    assert.equal(user.email, 'fixed@example.test')
    assert.isNull(user.emailVerifiedAt)
    mails.assertSent(
      EmailVerificationNotification,
      (m) => m.recipient === 'fixed@example.test' && /\/verify-email\/[a-f0-9]{64}$/.test(m.url)
    )

    const notice = await inertia(client.get('/verify-email').loginAs(user))
    notice.assertStatus(200)
    assert.equal(notice.body().props.email, 'fixed@example.test')
  })

  test('accepting an invitation requires a verified address', async ({ client, assert }) => {
    mail.fake()
    const user = await register('unverified@example.test', false)
    const token = 'a'.repeat(64)
    const response = await client
      .post(`/invitations/${token}/accept`)
      .loginAs(user)
      .withCsrfToken()
      .redirects(0)
    response.assertStatus(302)
    response.assertHeader('location', '/verify-email')
    const json = await client
      .post(`/invitations/${token}/accept`)
      .loginAs(user)
      .withCsrfToken()
      .accept('json')
    json.assertStatus(403)
    assert.equal(json.body().error.code, 'E_EMAIL_NOT_VERIFIED')
  })

  test('a signed-in unverified invitee returns to the invitation after verifying', async ({
    client,
  }) => {
    const mails = mail.fake().mails
    const owner = await account()
    const invitee = await register('invitee@example.test', false)
    const invite = await new InvitationService().manage(owner.context, 'invitee@example.test')
    await invite.refresh()
    const token = encryption.decrypt<string>(invite.deliveryTokenEncrypted!)!
    const returnPath = `/invitations/${token}`

    const shown = await client
      .get(returnPath)
      .loginAs(invitee)
      .header('x-inertia', 'true')
      .header('x-inertia-version', 'tenancy-test')
    shown.assertStatus(200)
    shown.assertSession('invitationReturnTo', returnPath)

    // The session test client starts every request with a fresh session, so carry the value over.
    await new AccountRecoveryService().sendVerification(invitee)
    const verifyToken = tokenFrom(mails, EmailVerificationNotification)
    const verify = await client
      .get(`/verify-email/${verifyToken}`)
      .loginAs(invitee)
      .withSession({ invitationReturnTo: shown.session('invitationReturnTo') })
      .redirects(0)
    verify.assertStatus(302)
    verify.assertHeader('location', returnPath)
  })
})
