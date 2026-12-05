import type { HttpContext } from '@adonisjs/core/http'

export const AUTH_EPOCH_KEY = 'authEpoch'

/**
 * A session is stale when it was issued under a different epoch than the user has now. A session
 * with no recorded epoch (issued before the column existed) counts as epoch 0, which is every
 * user's starting value, so existing sessions stay valid until the first password change.
 */
export function isStaleSession(sessionEpoch: unknown, userEpoch: number): boolean {
  const issued = typeof sessionEpoch === 'number' ? sessionEpoch : 0
  return issued !== userEpoch
}

/**
 * Logs the current user out when the session is stale. Returns true when it did.
 */
export async function signOutStaleSession(ctx: HttpContext): Promise<boolean> {
  const user = ctx.auth.user
  if (!user || !isStaleSession(ctx.session.get(AUTH_EPOCH_KEY), user.authEpoch)) return false
  await ctx.auth.use('web').logout()
  return true
}
