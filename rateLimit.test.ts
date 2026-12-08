import test from 'node:test';
import assert from 'node:assert/strict';
import { LoginRateLimiter } from './rateLimit';
import { isPrivateOrReservedIp, validateExternalBaseUrl } from './crypto';

test('LoginRateLimiter enforces progressive lockout after repeated failures and resets on success', () => {
  const limiter = new LoginRateLimiter({
    windowMs: 60_000,
    maxAttempts: 3,
    baseLockoutMs: 10_000,
    maxLockoutMs: 60_000,
  });
  const keys = ['ip:1.2.3.4', 'email:owner@example.com'];
  let now = 1_000_000;

  assert.equal(limiter.check(keys, now).allowed, true);
  limiter.recordFailure(keys, now);
  limiter.recordFailure(keys, now + 100);
  const third = limiter.recordFailure(keys, now + 200);
  assert.equal(third.allowed, false);
  assert.equal(third.retryAfterSeconds, 10);

  // Unlock after 10s, next burst triggers 20s progressive lockout
  now += 10_500;
  assert.equal(limiter.check(keys, now).allowed, true);
  limiter.recordFailure(keys, now);
  limiter.recordFailure(keys, now + 100);
  const secondLock = limiter.recordFailure(keys, now + 200);
  assert.equal(secondLock.allowed, false);
  assert.equal(secondLock.retryAfterSeconds, 20);

  limiter.reset(keys);
  assert.equal(limiter.check(keys, now + 300).allowed, true);
});

test('validateExternalBaseUrl blocks http, localhost, CGNAT, and private/mapped IPs', () => {
  assert.equal(validateExternalBaseUrl('https://api.openai.com/v1/'), 'https://api.openai.com/v1');
  assert.throws(() => validateExternalBaseUrl('http://api.openai.com/v1'));
  assert.throws(() => validateExternalBaseUrl('https://localhost:8080/v1'));
  assert.throws(() => validateExternalBaseUrl('https://100.64.0.1/v1'));
  assert.throws(() => validateExternalBaseUrl('https://169.254.169.254/latest'));
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
});
