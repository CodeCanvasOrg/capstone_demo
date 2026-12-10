import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

/**
 * Holds back accounts whose email address is not verified yet. Runs after `auth`. Invitations use
 * the address as proof of identity, so unverified accounts cannot act on it.
 */
export default class VerifiedMiddleware {
  async handle({ auth, request, response }: HttpContext, next: NextFn) {
    if (auth.user?.emailVerifiedAt) return next()
    if (request.accepts(['html', 'json']) === 'json' && !request.header('X-Inertia')) {
      return response.status(403).send({
        error: {
          code: 'E_EMAIL_NOT_VERIFIED',
          message: 'Verify your email address to continue.',
          retryable: false,
        },
      })
    }
    return response.redirect().toRoute('email_verification.notice')
  }
}
