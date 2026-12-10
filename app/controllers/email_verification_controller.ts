import type { HttpContext } from '@adonisjs/core/http'
import type User from '#models/user'
import AccountRecoveryService from '#services/auth/account_recovery_service'

export default class EmailVerificationController {
  async notice({ auth, response, inertia, session }: HttpContext) {
    const user = auth.user!
    if (user.emailVerifiedAt) {
      session.reflash()
      return response.redirect().toRoute('home')
    }
    return inertia.render('auth/verify_email', { email: user.email })
  }

  async resend({ auth, response, session }: HttpContext) {
    const user = auth.user!
    if (user.emailVerifiedAt) return response.redirect().toRoute('home')
    const sent = await new AccountRecoveryService().sendVerification(user)
    if (!sent) {
      session.flash('error', 'We could not send the email right now. Try again in a few minutes.')
      return response.redirect().back()
    }
    session.flash('success', 'We sent a new verification link. Check your inbox.')
    return response.redirect().back()
  }

  async verify({ params, auth, request, response, session }: HttpContext) {
    // Link scanners send HEAD (router.get also serves it); it must not consume the token.
    if (request.method() === 'HEAD') return response.noContent()
    let verified: User
    try {
      verified = await new AccountRecoveryService().verifyEmail(params.token)
    } catch (error) {
      if ((error as { status?: number }).status !== 410) throw error
      session.flash('error', 'This verification link expired or was already used.')
      return response.redirect().toRoute(auth.user ? 'email_verification.notice' : 'session.create')
    }
    if (auth.user && auth.user.id !== verified.id) {
      // The link verified someone else's address; this session keeps its own account and invitation.
      session.flash(
        'success',
        'That address is verified. You are still signed in with your own account.'
      )
      return response.redirect().toRoute('home')
    }
    session.flash('success', 'Your email address is verified.')
    if (!auth.user) return response.redirect().toRoute('session.create')
    const intended = session.get('invitationReturnTo')
    if (typeof intended === 'string' && /^\/invitations\/[a-f0-9]{64}$/i.test(intended))
      return response.redirect().toPath(intended)
    return response.redirect().toRoute('home')
  }
}
