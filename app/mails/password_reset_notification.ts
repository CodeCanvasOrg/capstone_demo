import { BaseMail } from '@adonisjs/mail'

export default class PasswordResetNotification extends BaseMail {
  constructor(
    readonly recipient: string,
    readonly url: string
  ) {
    super()
  }
  prepare() {
    this.message
      .to(this.recipient)
      .subject('Reset your HumbleBeeAI password')
      .text(
        `Someone asked to reset the password for the HumbleBeeAI account at ${this.recipient}.\n\nOpen this link to choose a new password:\n${this.url}\n\nThis single-use link expires in 60 minutes. If you did not ask for it, you can ignore this email and your password will stay as it is.`
      )
  }
}
