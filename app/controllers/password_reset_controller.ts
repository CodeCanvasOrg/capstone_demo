import type { HttpContext } from '@adonisjs/core/http'
import AccountRecoveryService from '#services/auth/account_recovery_service'
import { forgotPasswordValidator, resetPasswordValidator } from '#validators/user'

export default class PasswordResetController {
  async create({ inertia }: HttpContext) {
    return inertia.render('auth/forgot_password', {})
  }

  async store({ request, response, session }: HttpContext) {
    const { email } = await request.validateUsing(forgotPasswordValidator)
    await new AccountRecoveryService().requestPasswordReset(email)
    // Same answer whether or not the account exists.
    session.flash(
      'success',
      'If an account exists for that address, we sent a link to reset the password.'
    )
    return response.redirect().back()
  }

  async edit({ params, response, inertia }: HttpContext) {
    response.header('Referrer-Policy', 'no-referrer').header('Cache-Control', 'private, no-store')
    const valid = await new AccountRecoveryService().passwordResetUsable(params.token)
    return inertia.render('auth/reset_password', { token: String(params.token), valid })
  }

  async update({ auth, params, request, response, session }: HttpContext) {
    const { password } = await request.validateUsing(resetPasswordValidator)
    try {
      await new AccountRecoveryService().resetPassword(params.token, password)
    } catch (error) {
      if ((error as { status?: number }).status !== 410) throw error
      session.flash('error', 'This reset link expired or was already used. Request a new one.')
      return response.redirect().toRoute('password_reset.create')
    }
    // The browser may be signed in as someone other than the reset account: end that session.
    if (auth.user) await auth.use('web').logout()
    session.flash('success', 'Your password was reset. Sign in with your new password.')
    return response.redirect().toRoute('session.create')
  }
}
