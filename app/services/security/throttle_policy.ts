/**
 * Pure helpers behind the HTTP throttles in `start/limiter.ts`: how limits are
 * read from the environment and how rate-limit keys are built. Kept free of
 * framework imports so they can be unit tested.
 */

/** Reads a positive integer limit, falling back to the default for missing or invalid values. */
export function limitFrom(value: number | string | undefined, fallback: number): number {
  const parsed = typeof value === 'string' ? Number(value) : value
  return typeof parsed === 'number' && Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

/** Normalizes an email the same way the login validator does, so case tricks share one bucket. */
export function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase().slice(0, 254) : ''
}

export const loginKey = (ip: string, email: unknown) => `login_${ip}_${normalizeEmail(email)}`
export const loginIpKey = (ip: string) => `login_ip_${ip}`
export const signupKey = (ip: string) => `signup_${ip}`
export const passwordResetKey = (ip: string, email: unknown) =>
  `password_reset_${ip}_${normalizeEmail(email)}`
export const passwordResetIpKey = (ip: string) => `password_reset_ip_${ip}`
export const verificationResendKey = (userId: number | string | undefined, ip: string) =>
  userId === undefined ? `verification_resend_ip_${ip}` : `verification_resend_${userId}`
export const emailChangeKey = (userId: number | string | undefined, ip: string) =>
  userId === undefined ? `email_change_ip_${ip}` : `email_change_${userId}`
export const aiKey = (userId: number | string | undefined, ip: string) =>
  userId === undefined ? `ai_ip_${ip}` : `ai_${userId}`
export const renderKey = (userId: number | string | undefined, ip: string) =>
  userId === undefined ? `render_ip_${ip}` : `render_${userId}`

/** The friendly sentence shown (flash or JSON) when a throttle trips. */
export function throttleMessage(availableInSeconds: number, action: string): string {
  const seconds = Math.max(1, Math.ceil(availableInSeconds))
  const minutes = Math.ceil(seconds / 60)
  const wait =
    seconds < 90
      ? `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`
      : `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
  return `Too many ${action}. Please wait about ${wait} and try again.`
}
