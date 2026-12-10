import type { HttpContext } from '@adonisjs/core/http'
import { emailChangeThrottle } from '#start/limiter'
import { AUTH_EPOCH_KEY } from '#services/security/auth_epoch'
import UserSettingsService from '#services/settings/user_settings_service'
import { credentialValidator, passwordValidator, profileValidator } from '#validators/settings'

export default class SettingsController {
  async show({ auth, response }: HttpContext) {
    return response.ok({ data: await new UserSettingsService().load(auth.user!) })
  }

  async profile(ctx: HttpContext) {
    const { auth, request, response } = ctx
    const input = await request.validateUsing(profileValidator)
    // The profile form always sends the email, so only a real address change counts against the
    // limit: that is the request that sends a verification mail.
    if (input.email !== auth.user!.email) {
      await emailChangeThrottle(ctx).throttle('emailChange', ctx)
    }
    const user = await new UserSettingsService().updateProfile(auth.user!, input)
    return response.ok({ data: { fullName: user.fullName, email: user.email } })
  }

  async preferences({ auth, request, response }: HttpContext) {
    const preferences = await new UserSettingsService().updatePreferences(
      auth.user!,
      request.body()
    )
    return response.ok({ data: preferences })
  }

  async password({ auth, request, response, session }: HttpContext) {
    const { currentPassword, password } = await request.validateUsing(passwordValidator)
    const user = auth.user!
    await new UserSettingsService().changePassword(user, currentPassword, password)
    // Keep this browser signed in under the new epoch; every other session is now stale.
    await auth.use('web').login(user)
    session.put(AUTH_EPOCH_KEY, user.authEpoch)
    return response.ok({ data: { updated: true } })
  }

  async storeCredential({ auth, params, request, response }: HttpContext) {
    const input = await request.validateUsing(credentialValidator)
    const credential = await new UserSettingsService().saveCredential(
      auth.user!,
      params.kind,
      params.provider,
      input
    )
    return response.ok({ data: credential })
  }

  async destroyCredential({ auth, params, response }: HttpContext) {
    await new UserSettingsService().removeCredential(auth.user!, params.kind, params.provider)
    return response.ok({ data: { deleted: true } })
  }
}
