import { Job, exponentialBackoff } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import logger from '@adonisjs/core/services/logger'
import AccountRecoveryService from '#services/auth/account_recovery_service'

/** Sends a password-reset or email-verification mail; the payload never carries the token. */
export default class SendAccountEmail extends Job<{ tokenId: string; tokenHash: string }> {
  static options: JobOptions = {
    queue: 'mail',
    retry: { maxRetries: 3, backoff: exponentialBackoff({ baseDelay: '5s', maxDelay: '1m' }) },
  }
  async execute() {
    await new AccountRecoveryService().deliver(this.payload.tokenId, this.payload.tokenHash)
  }

  /** Called once retries are exhausted; without it a delivery failure leaves no trace in the logs. */
  async failed(error: Error) {
    logger.error({ err: error, job: 'SendAccountEmail' }, 'mail job failed after all retries')
  }
}
