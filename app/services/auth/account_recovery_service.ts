import { randomBytes, createHash } from 'node:crypto'
import { Exception } from '@adonisjs/core/exceptions'
import encryption from '@adonisjs/core/services/encryption'
import logger from '@adonisjs/core/services/logger'
import mail from '@adonisjs/mail/services/main'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'
import env from '#start/env'
import User from '#models/user'
import UserToken, { type UserTokenPurpose } from '#models/user_token'
import PasswordResetNotification from '../../mails/password_reset_notification.ts'
import EmailVerificationNotification from '../../mails/email_verification_notification.ts'
import SendAccountEmail from '../../jobs/send_account_email.ts'
import RequestPasswordReset from '../../jobs/request_password_reset.ts'

const TOKEN_FORMAT = /^[a-f0-9]{64}$/i
const LIFETIME_MINUTES: Record<UserTokenPurpose, number> = {
  password_reset: 60,
  email_verification: 24 * 60,
}

const tokenHash = (value: string) => createHash('sha256').update(value).digest('hex')

/** A 410 for a link that is unknown, expired, used or issued for an address the account left. */
const gone = () => new Exception('This link expired or was already used', { status: 410 })

export default class AccountRecoveryService {
  /** Queues the reset request, so the response time does not depend on whether the account exists. */
  async requestPasswordReset(rawEmail: string) {
    const email = rawEmail.trim().toLowerCase()
    try {
      await RequestPasswordReset.dispatch({ email })
    } catch (error) {
      // Never surfaced: the response must not depend on whether the request could be queued.
      logger.error({ err: error }, 'could not queue password reset request')
    }
  }

  /** Runs in the queue job: mails a reset link when the address belongs to an account. Never reveals which. */
  async processPasswordResetRequest(rawEmail: string) {
    const email = rawEmail.trim().toLowerCase()
    const user = await User.query().where('email', email).first()
    if (!user) return
    await this.issue(user, 'password_reset')
  }

  /** True when the token could currently be used to reset a password. */
  async passwordResetUsable(token: string) {
    const row = await this.lookup(token, 'password_reset')
    if (!row) return false
    const user = await User.find(row.userId)
    return !!user && user.email === row.email
  }

  async resetPassword(token: string, password: string) {
    if (!TOKEN_FORMAT.test(token ?? '')) throw gone()
    return db.transaction(async (trx) => {
      const row = await this.lockUsable(token, 'password_reset', trx)
      const user = await User.query({ client: trx }).where('id', row.userId).forUpdate().first()
      if (!user || user.email !== row.email) throw gone()
      const now = DateTime.utc()
      user.password = password
      // Ends every other session of this account.
      user.authEpoch += 1
      if (!user.emailVerifiedAt) user.emailVerifiedAt = now
      await user.save()
      await this.invalidate(user.id, 'password_reset', trx, now)
      return user
    })
  }

  /** Retires every unused reset link, e.g. after the password or address was changed in Settings. */
  async revokeResetTokens(userId: number) {
    await db.transaction((trx) => this.invalidate(userId, 'password_reset', trx, DateTime.utc()))
  }

  /**
   * Issues (or reissues) a verification link for the user's current address.
   * False when nothing was sent: the account is already verified or the job could not be queued.
   */
  async sendVerification(user: User): Promise<boolean> {
    if (user.emailVerifiedAt) return false
    return this.issue(user, 'email_verification')
  }

  async verifyEmail(token: string) {
    if (!TOKEN_FORMAT.test(token ?? '')) throw gone()
    return db.transaction(async (trx) => {
      const row = await UserToken.query({ client: trx })
        .where({ tokenHash: tokenHash(token.toLowerCase()), purpose: 'email_verification' })
        .forUpdate()
        .first()
      if (!row || row.expiresAt <= DateTime.utc()) throw gone()
      const user = await User.query({ client: trx }).where('id', row.userId).forUpdate().first()
      if (!user || user.email !== row.email) throw gone()
      // Mail scanners open the link before the person does. A repeat of a link that already
      // verified this address succeeds again; any other used link is still gone.
      if (row.usedAt) {
        if (user.emailVerifiedAt) return user
        throw gone()
      }
      const now = DateTime.utc()
      if (!user.emailVerifiedAt) {
        user.emailVerifiedAt = now
        await user.save()
      }
      await this.invalidate(user.id, 'email_verification', trx, now)
      return user
    })
  }

  /** Deletes tokens that expired more than seven days ago. Returns how many rows were removed. */
  async pruneExpiredTokens(): Promise<number> {
    const deleted = await UserToken.query()
      .whereRaw(`expires_at < now() - interval '7 days'`)
      .delete()
    return Number(deleted)
  }

  /** Called by the queue job: decrypts the token, sends the mail, then drops the stored secret. */
  async deliver(id: string, hash: string) {
    const row = await UserToken.query().where({ id, tokenHash: hash }).first()
    if (!row || row.usedAt || row.expiresAt <= DateTime.utc() || !row.deliveryTokenEncrypted) return
    const token = encryption.decrypt<string>(row.deliveryTokenEncrypted)
    if (!token || tokenHash(token) !== hash) throw new Error('Account token is invalid')
    const purpose = row.purpose as UserTokenPurpose
    const path = purpose === 'password_reset' ? '/reset-password' : '/verify-email'
    const url = new URL(`${path}/${token}`, env.get('APP_URL')).toString()
    await mail.send(
      purpose === 'password_reset'
        ? new PasswordResetNotification(row.email, url)
        : new EmailVerificationNotification(row.email, url)
    )
    await UserToken.query().where({ id, tokenHash: hash }).update({ deliveryTokenEncrypted: null })
  }

  /** True when the delivery job was queued; false when queuing failed (logged, never thrown). */
  private async issue(user: User, purpose: UserTokenPurpose): Promise<boolean> {
    const token = randomBytes(32).toString('hex')
    const row = await db.transaction(async (trx) => {
      // Serialises concurrent issues for this account so only one live token survives.
      await User.query({ client: trx }).where('id', user.id).forUpdate().first()
      await this.invalidate(user.id, purpose, trx, DateTime.utc())
      return UserToken.create(
        {
          userId: user.id,
          purpose,
          email: user.email,
          tokenHash: tokenHash(token),
          deliveryTokenEncrypted: encryption.encrypt(token),
          expiresAt: DateTime.utc().plus({ minutes: LIFETIME_MINUTES[purpose] }),
        },
        { client: trx }
      )
    })
    try {
      await SendAccountEmail.dispatch({ tokenId: row.id, tokenHash: row.tokenHash })
      return true
    } catch (error) {
      // Not rethrown: password reset must answer the same whether or not delivery was queued.
      logger.error({ err: error, purpose }, 'could not queue account email')
      return false
    }
  }

  /** Marks every earlier unused token of this purpose as used, so only the newest works. */
  private async invalidate(
    userId: number,
    purpose: UserTokenPurpose,
    trx: TransactionClientContract,
    now: DateTime
  ) {
    await UserToken.query({ client: trx })
      .where({ userId, purpose })
      .whereNull('usedAt')
      .update({ usedAt: now, deliveryTokenEncrypted: null })
  }

  private async lookup(token: string, purpose: UserTokenPurpose) {
    if (!TOKEN_FORMAT.test(token ?? '')) return null
    const row = await UserToken.query()
      .where({ tokenHash: tokenHash(token.toLowerCase()), purpose })
      .first()
    return row && !row.usedAt && row.expiresAt > DateTime.utc() ? row : null
  }

  private async lockUsable(
    token: string,
    purpose: UserTokenPurpose,
    trx: TransactionClientContract
  ) {
    const row = await UserToken.query({ client: trx })
      .where({ tokenHash: tokenHash(token.toLowerCase()), purpose })
      .forUpdate()
      .first()
    if (!row || row.usedAt || row.expiresAt <= DateTime.utc()) throw gone()
    return row
  }
}
