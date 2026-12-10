import { UserTokenSchema } from '#database/schema'

export type UserTokenPurpose = 'password_reset' | 'email_verification'

export default class UserToken extends UserTokenSchema {}
