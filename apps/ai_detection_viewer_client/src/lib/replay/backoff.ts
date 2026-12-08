/**
 * F14 — how long to wait before trying to connect again.
 *
 * When the server is gone, retrying at once and forever would spin the CPU and
 * flood the console. The wait doubles with every failed attempt (1 s, 2 s, 4 s, …)
 * up to a ceiling, and starts over after a connection that actually opened.
 *
 * Pure: it returns numbers; the caller owns the timer.
 */

export type BackoffOptions = {
  /** Wait before the first retry, ms. */
  firstMs: number;
  /** The wait never exceeds this, ms. */
  maxMs: number;
};

export const DEFAULT_BACKOFF: BackoffOptions = { firstMs: 1000, maxMs: 10_000 };

/**
 * The wait before retry number `attempt` (1 = the first retry after a failure).
 * Anything below 1 is treated as 1; the result never exceeds `maxMs`.
 */
export function retryDelayMs(attempt: number, options: BackoffOptions = DEFAULT_BACKOFF): number {
  const n = Number.isFinite(attempt) ? Math.max(1, Math.floor(attempt)) : 1;
  // 2^(n-1) overflows to Infinity for huge n; Math.min still returns maxMs.
  return Math.min(options.maxMs, options.firstMs * 2 ** (n - 1));
}
