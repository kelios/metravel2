const RATE_LIMIT_WINDOW = 1000 * 60;
const MAX_REQUESTS_PER_MINUTE = 30;
export const ROUTE_MIN_REQUEST_INTERVAL_MS = 500;

type Options = { now?: () => number; active?: boolean };

/** Process-wide scheduling policy, independent of geometry cache lifetime. */
export class RouteRequestLimiter {
  private readonly now: () => number;
  private readonly active: boolean;
  private lastRequestTime: number | null = null;
  private requestCount = 0;
  private resetTime: number;

  constructor({ now = () => Date.now(), active = true }: Options = {}) {
    this.now = now;
    this.active = active;
    this.resetTime = now() + RATE_LIMIT_WINDOW;
  }

  isRequestLimiterActive(): boolean { return this.active; }

  private refreshWindow(now: number): void {
    if (now >= this.resetTime) {
      this.requestCount = 0;
      this.resetTime = now + RATE_LIMIT_WINDOW;
      // Keep minimum spacing even across the fixed-window boundary.
    }
  }

  private intervalWait(now: number): number {
    return this.lastRequestTime === null ? 0 : Math.max(0, ROUTE_MIN_REQUEST_INTERVAL_MS - (now - this.lastRequestTime));
  }

  canMakeRequest(): boolean {
    const now = this.now();
    this.refreshWindow(now);
    return this.requestCount < MAX_REQUESTS_PER_MINUTE && this.intervalWait(now) === 0;
  }

  recordRequest(): void {
    const now = this.now();
    this.refreshWindow(now);
    this.lastRequestTime = now;
    this.requestCount++;
  }

  getTimeUntilNextRequest(): number {
    const now = this.now();
    this.refreshWindow(now);
    const quotaWait = this.requestCount >= MAX_REQUESTS_PER_MINUTE ? Math.max(0, this.resetTime - now) : 0;
    return Math.max(this.intervalWait(now), quotaWait);
  }

  /** Explicit test/admin lifecycle only. Clearing route geometry never calls this. */
  reset(): void {
    this.lastRequestTime = null;
    this.requestCount = 0;
    this.resetTime = this.now() + RATE_LIMIT_WINDOW;
  }

  getStats() {
    const now = this.now();
    this.refreshWindow(now);
    return { requestCount: this.requestCount, timeUntilReset: Math.max(0, this.resetTime - now), canMakeRequest: this.canMakeRequest() };
  }
}

// Always active in production. Tests can explicitly instantiate an isolated policy.
export const routeRequestLimiter = new RouteRequestLimiter();
