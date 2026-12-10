import type { HttpContext } from '@adonisjs/core/http'
import AccessService from '#services/workspaces/access_service'
export default class EntryController {
  async handle({ auth, response, session }: HttpContext) {
    if (!auth.user) {
      session.reflash()
      return response.redirect().toRoute('session.create')
    }
    if (!auth.user.emailVerifiedAt) {
      session.reflash()
      return response.redirect().toRoute('email_verification.notice')
    }
    const workspaceId = await new AccessService().destination(auth.user)
    session.reflash()
    return workspaceId
      ? response.redirect().toRoute('workspaces.show', { workspaceId })
      : response.redirect().toRoute('workspaces.index')
  }
}
