import { Job, exponentialBackoff } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import AccountRecoveryService from '#services/auth/account_recovery_service'

/** Does the account lookup and token issue off the request, so both answers cost one queue write. */
export default class RequestPasswordReset extends Job<{ email: string }> {
  static options: JobOptions = {
    queue: 'mail',
    retry: { maxRetries: 3, backoff: exponentialBackoff({ baseDelay: '5s', maxDelay: '1m' }) },
  }
  async execute() {
    await new AccountRecoveryService().processPasswordResetRequest(this.payload.email)
  }
}
