import WorkspaceService from '#services/workspaces/workspace_service'
import AccountRecoveryService from '#services/auth/account_recovery_service'
import { signupValidator } from '#validators/user'
import { AUTH_EPOCH_KEY } from '#services/security/auth_epoch'
import type { HttpContext } from '@adonisjs/core/http'

export default class NewAccountController {
  async create({ inertia }: HttpContext) {
    return inertia.render('auth/signup', {})
  }

  async store({ request, response, auth, session }: HttpContext) {
    const { passwordConfirmation, ...payload } = await request.validateUsing(signupValidator)
    const user = await new WorkspaceService().register(payload)

    await new AccountRecoveryService().sendVerification(user)
    await auth.use('web').login(user)
    session.put(AUTH_EPOCH_KEY, user.authEpoch)
    // The pending invitation stays in the session; verifying the address resumes it.
    return response.redirect().toRoute('email_verification.notice')
  }
}
