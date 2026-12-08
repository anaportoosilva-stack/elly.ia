export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
  lockedUntil?: number;
}

interface AttemptBucket {
  failures: number[];
  lockedUntil: number;
  consecutiveLockouts: number;
}

export interface LoginRateLimiterOptions {
  windowMs?: number;
  maxAttempts?: number;
  baseLockoutMs?: number;
  maxLockoutMs?: number;
}

export class LoginRateLimiter {
  private readonly buckets = new Map<string, AttemptBucket>();
  private readonly windowMs: number;
  private readonly maxAttempts: number;
  private readonly baseLockoutMs: number;
  private readonly maxLockoutMs: number;

  constructor(options: LoginRateLimiterOptions = {}) {
    this.windowMs = options.windowMs ?? 15 * 60 * 1000;
    this.maxAttempts = options.maxAttempts ?? 6;
    this.baseLockoutMs = options.baseLockoutMs ?? 60 * 1000;
    this.maxLockoutMs = options.maxLockoutMs ?? 15 * 60 * 1000;
  }

  private getBucket(key: string, now: number): AttemptBucket {
    const existing = this.buckets.get(key);
    if (!existing) {
      const created: AttemptBucket = { failures: [], lockedUntil: 0, consecutiveLockouts: 0 };
      this.buckets.set(key, created);
      return created;
    }
    existing.failures = existing.failures.filter((ts) => now - ts < this.windowMs);
    if (existing.lockedUntil > 0 && existing.lockedUntil <= now) {
      existing.lockedUntil = 0;
    }
    return existing;
  }

  check(keys: string[], now = Date.now()): RateLimitDecision {
    let maxLockedUntil = 0;
    let minRemaining = this.maxAttempts;

    for (const rawKey of keys) {
      const key = rawKey.trim().toLowerCase();
      if (!key) continue;
      const bucket = this.getBucket(key, now);
      if (bucket.lockedUntil > now) {
        maxLockedUntil = Math.max(maxLockedUntil, bucket.lockedUntil);
      }
      const remaining = Math.max(0, this.maxAttempts - bucket.failures.length);
      minRemaining = Math.min(minRemaining, remaining);
    }

    if (maxLockedUntil > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((maxLockedUntil - now) / 1000)),
        remainingAttempts: 0,
        lockedUntil: maxLockedUntil,
      };
    }

    return {
      allowed: true,
      retryAfterSeconds: 0,
      remainingAttempts: minRemaining,
    };
  }

  recordFailure(keys: string[], now = Date.now()): RateLimitDecision {
    for (const rawKey of keys) {
      const key = rawKey.trim().toLowerCase();
      if (!key) continue;
      const bucket = this.getBucket(key, now);
      bucket.failures.push(now);
      if (bucket.failures.length >= this.maxAttempts) {
        bucket.consecutiveLockouts += 1;
        const duration = Math.min(
          this.maxLockoutMs,
          this.baseLockoutMs * Math.pow(2, Math.max(0, bucket.consecutiveLockouts - 1)),
        );
        bucket.lockedUntil = now + duration;
        bucket.failures = [];
      }
    }
    return this.check(keys, now);
  }

  reset(keys: string[]): void {
    for (const rawKey of keys) {
      const key = rawKey.trim().toLowerCase();
      if (key) {
        this.buckets.delete(key);
      }
    }
  }
}

export const loginRateLimiter = new LoginRateLimiter();
