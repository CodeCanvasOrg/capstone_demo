/*
|--------------------------------------------------------------------------
| Define HTTP limiters
|--------------------------------------------------------------------------
|
| Throttles for login, signup, AI generation and synchronous Chromium
| renders. Limits come from env (see `.env.example`); the defaults are
| deliberately generous for real people and tight for scripts.
|
*/

import env from '#start/env'
import limiterService from '@adonisjs/limiter/services/main'
import type { LimiterManager } from '@adonisjs/limiter'
import type { HttpContext } from '@adonisjs/core/http'
import type { errors } from '@adonisjs/limiter'

type ThrottleException = InstanceType<typeof errors.E_TOO_MANY_REQUESTS>
import {
  aiKey,
  limitFrom,
  loginIpKey,
  loginKey,
  passwordResetIpKey,
  passwordResetKey,
  renderKey,
  signupKey,
  throttleMessage,
  emailChangeKey,
  verificationResendKey,
} from '#services/security/throttle_policy'

// LimitersList is an interface, which does not satisfy the service's Record<string, ...>
// constraint, so the service type collapses to `never`; the widened type is what the API accepts.
const limiter = limiterService as unknown as LimiterManager<any>

/**
 * Sets a friendly message on the 429. Inertia requests get a flash error and a
 * redirect back (shown as a toast), instead of Inertia's raw-error modal. JSON
 * clients still receive the 429 with the message through the exception handler.
 */
const friendly = (action: string) => (error: ThrottleException) => {
  error.setMessage(throttleMessage(error.response.availableIn, action))
  const original = error.handle.bind(error)
  error.handle = async (self: ThrottleException, ctx: HttpContext) => {
    if (ctx.request.header('X-Inertia')) {
      ctx.session.flash('error', self.message)
      return ctx.response.redirect().back()
    }
    return original(self, ctx)
  }
}

const ip = (ctx: HttpContext) => ctx.request.ip()
const userId = (ctx: HttpContext) => ctx.auth?.user?.id

const loginAttempts = limitFrom(env.get('LOGIN_RATE_LIMIT'), 10)
const loginIpAttempts = limitFrom(env.get('LOGIN_IP_RATE_LIMIT'), 50)
const signupAttempts = limitFrom(env.get('SIGNUP_RATE_LIMIT'), 5)
const passwordResetAttempts = limitFrom(env.get('PASSWORD_RESET_RATE_LIMIT'), 5)
const aiRequests = limitFrom(env.get('AI_RATE_LIMIT'), 20)
const renderRequests = limitFrom(env.get('RENDER_RATE_LIMIT'), 30)

/** Per IP and email: stops password guessing against one account. */
export const loginThrottle = limiter.define('login', (ctx) =>
  limiter
    .allowRequests(loginAttempts)
    .every('15 minutes')
    .usingKey(loginKey(ip(ctx), ctx.request.input('email')))
    .blockFor('15 minutes')
    .limitExceeded(friendly('sign-in attempts'))
)

/** Per IP: stops one address from rotating through many emails. */
export const loginIpThrottle = limiter.define('loginIp', (ctx) =>
  limiter
    .allowRequests(loginIpAttempts)
    .every('15 minutes')
    .usingKey(loginIpKey(ip(ctx)))
    .blockFor('15 minutes')
    .limitExceeded(friendly('sign-in attempts'))
)

export const signupThrottle = limiter.define('signup', (ctx) =>
  limiter
    .allowRequests(signupAttempts)
    .every('1 hour')
    .usingKey(signupKey(ip(ctx)))
    .limitExceeded(friendly('sign-up attempts'))
)

/** Per user: LLM calls billed to the server's OpenRouter key. */
export const aiThrottle = limiter.define('ai', (ctx) =>
  limiter
    .allowRequests(aiRequests)
    .every('1 hour')
    .usingKey(aiKey(userId(ctx), ip(ctx)))
    .limitExceeded(friendly('AI generation requests'))
)

/** Per user: synchronous Chromium/PDF renders. */
export const renderThrottle = limiter.define('render', (ctx) =>
  limiter
    .allowRequests(renderRequests)
    .every('10 minutes')
    .usingKey(renderKey(userId(ctx), ip(ctx)))
    .limitExceeded(friendly('preview or export requests'))
)

/** Per IP and email: stops one address from being flooded with reset mails. */
export const passwordResetThrottle = limiter.define('passwordReset', (ctx) =>
  limiter
    .allowRequests(passwordResetAttempts)
    .every('1 hour')
    .usingKey(passwordResetKey(ip(ctx), ctx.request.input('email')))
    .limitExceeded(friendly('password reset requests'))
)

/** Per IP: caps reset requests and reset attempts from one address across all emails or tokens. */
export const passwordResetIpThrottle = limiter.define('passwordResetIp', (ctx) =>
  limiter
    .allowRequests(passwordResetAttempts * 4)
    .every('1 hour')
    .usingKey(passwordResetIpKey(ip(ctx)))
    .limitExceeded(friendly('password reset requests'))
)

/**
 * Per user: 5 email changes per hour. Each change sends a verification mail to the new address.
 * Not a middleware: the settings controller consumes it only when the email actually changes.
 * Pair it with `.throttle('emailChange', ctx)`.
 */
export const emailChangeThrottle = (ctx: HttpContext) =>
  limiter
    .allowRequests(5)
    .every('1 hour')
    .usingKey(emailChangeKey(userId(ctx), ip(ctx)))
    .limitExceeded(friendly('email changes'))

/** Per user: 3 verification mails per 15 minutes. */
export const verificationResendThrottle = limiter.define('verificationResend', (ctx) =>
  limiter
    .allowRequests(3)
    .every('15 minutes')
    .usingKey(verificationResendKey(userId(ctx), ip(ctx)))
    .limitExceeded(friendly('verification emails'))
)
