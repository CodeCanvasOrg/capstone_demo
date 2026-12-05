import type { HttpContext } from '@adonisjs/core/http'
import { signOutStaleSession } from '#services/security/auth_epoch'
import type { NextFn } from '@adonisjs/core/types/http'
import type { Authenticators } from '@adonisjs/auth/types'

/**
 * Auth middleware is used authenticate HTTP requests and deny
 * access to unauthenticated users.
 */
export default class AuthMiddleware {
  /**
   * The URL to redirect to, when authentication fails
   */
  redirectTo = '/login'

  async handle(
    ctx: HttpContext,
    next: NextFn,
    options: {
      guards?: (keyof Authenticators)[]
    } = {}
  ) {
    await ctx.auth.authenticateUsing(options.guards, { loginRoute: this.redirectTo })
    // A password change elsewhere ends this session: sign out, then authenticate again so the
    // usual unauthenticated response (redirect or 401) is produced.
    if (await signOutStaleSession(ctx)) {
      await ctx.auth.authenticateUsing(options.guards, { loginRoute: this.redirectTo })
    }
    return next()
  }
}
