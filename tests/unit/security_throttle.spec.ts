import { test } from '@japa/runner'
import {
  aiKey,
  emailChangeKey,
  limitFrom,
  loginIpKey,
  loginKey,
  normalizeEmail,
  passwordResetKey,
  renderKey,
  throttleMessage,
  verificationResendKey,
} from '#services/security/throttle_policy'
import { isStaleSession } from '#services/security/auth_epoch'

test.group('Throttle policy', () => {
  test('limits fall back for missing or invalid values', ({ assert }) => {
    assert.equal(limitFrom(undefined, 20), 20)
    assert.equal(limitFrom(0, 20), 20)
    assert.equal(limitFrom(-3, 20), 20)
    assert.equal(limitFrom(1.5, 20), 20)
    assert.equal(limitFrom(Number.NaN, 20), 20)
    assert.equal(limitFrom(7, 20), 7)
    assert.equal(limitFrom('12', 20), 12)
    assert.equal(limitFrom('abc', 20), 20)
  })

  test('login keys ignore email case and padding but separate IPs', ({ assert }) => {
    assert.equal(loginKey('1.2.3.4', '  Ada@Example.COM '), loginKey('1.2.3.4', 'ada@example.com'))
    assert.notEqual(loginKey('1.2.3.4', 'ada@example.com'), loginKey('5.6.7.8', 'ada@example.com'))
    assert.notEqual(loginKey('1.2.3.4', 'a@example.com'), loginIpKey('1.2.3.4'))
    assert.equal(normalizeEmail({ not: 'a string' }), '')
    assert.lengthOf(normalizeEmail('a'.repeat(1000)), 254)
  })

  test('password reset keys fold email case and padding and tolerate a missing email', ({
    assert,
  }) => {
    assert.equal(passwordResetKey('1.2.3.4', undefined), 'password_reset_1.2.3.4_')
    assert.equal(passwordResetKey('1.2.3.4', 42), 'password_reset_1.2.3.4_')
    assert.equal(passwordResetKey('1.2.3.4', '   '), 'password_reset_1.2.3.4_')
    assert.equal(passwordResetKey('1.2.3.4', ' A@B.C '), passwordResetKey('1.2.3.4', 'a@b.c'))
    assert.equal(passwordResetKey('1.2.3.4', 'a@b.c'), 'password_reset_1.2.3.4_a@b.c')
    assert.notEqual(passwordResetKey('1.2.3.4', 'a@b.c'), passwordResetKey('5.6.7.8', 'a@b.c'))
  })

  test('verification resend is keyed by user id, falling back to IP for guests', ({ assert }) => {
    assert.equal(verificationResendKey(undefined, '9.9.9.9'), 'verification_resend_ip_9.9.9.9')
    assert.equal(verificationResendKey(7, '9.9.9.9'), 'verification_resend_7')
    assert.equal(verificationResendKey('7', '1.1.1.1'), verificationResendKey(7, '2.2.2.2'))
    assert.notEqual(verificationResendKey(7, '9.9.9.9'), verificationResendKey(8, '9.9.9.9'))
    assert.notEqual(
      verificationResendKey(undefined, '9.9.9.9'),
      verificationResendKey(undefined, '8.8.8.8')
    )
  })

  test('per-user keys never collide across users or kinds', ({ assert }) => {
    assert.notEqual(aiKey(1, 'ip'), aiKey(2, 'ip'))
    assert.notEqual(aiKey(1, 'ip'), renderKey(1, 'ip'))
    assert.equal(aiKey(undefined, '9.9.9.9'), 'ai_ip_9.9.9.9')
  })

  test('email change keys are per user, with an IP fallback for guests', ({ assert }) => {
    assert.equal(emailChangeKey(7, '1.1.1.1'), emailChangeKey(7, '2.2.2.2'))
    assert.notEqual(emailChangeKey(1, '1.1.1.1'), emailChangeKey(2, '1.1.1.1'))
    assert.equal(emailChangeKey(undefined, '9.9.9.9'), 'email_change_ip_9.9.9.9')
    assert.notEqual(emailChangeKey(1, '1.1.1.1'), verificationResendKey(1, '1.1.1.1'))
  })

  test('the 429 message says how long to wait', ({ assert }) => {
    assert.include(throttleMessage(30, 'AI generation requests'), '30 seconds')
    assert.include(throttleMessage(0, 'x'), '1 second')
    assert.include(throttleMessage(600, 'x'), '10 minutes')
    assert.notInclude(throttleMessage(1, 'x'), '1 seconds')
  })
})

test.group('Session auth epoch', () => {
  test('a session issued under the current epoch is valid', ({ assert }) => {
    assert.isFalse(isStaleSession(3, 3))
  })

  test('a bumped epoch makes older sessions stale', ({ assert }) => {
    assert.isTrue(isStaleSession(0, 1))
    assert.isTrue(isStaleSession(2, 3))
  })

  test('sessions without an epoch count as epoch 0', ({ assert }) => {
    assert.isFalse(isStaleSession(undefined, 0))
    assert.isTrue(isStaleSession(undefined, 1))
  })
})
