import { BaseMail } from '@adonisjs/mail'

export default class EmailVerificationNotification extends BaseMail {
  constructor(
    readonly recipient: string,
    readonly url: string
  ) {
    super()
  }
  prepare() {
    this.message
      .to(this.recipient)
      .subject('Verify your email address for HumbleBeeAI')
      .text(
        `Confirm that ${this.recipient} is your email address for HumbleBeeAI.\n\nOpen this link to verify it:\n${this.url}\n\nThis single-use link expires in 24 hours. If you did not create or change an account with this address, you can ignore this email.`
      )
  }
}
