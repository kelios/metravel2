'use strict';

// One export budget everywhere: the CI job limit is sized for it.
const DEFAULT_EXPORT_TIMEOUT_MS = 540_000;
const MIN_SERVER_TIMEOUT_MS = 600_000;
const DEFAULT_EXPORT_EXIT_GRACE_MS = 15_000;
const SERVER_BOOT_AND_CLEANUP_GRACE_MS = 45_000;

/** Keep Playwright's server deadline outside the managed export deadline. */
function resolveE2EStartupBudget(env = process.env) {
  const configured = Number(env.E2E_BUILD_TIMEOUT_MS);
  const exportTimeoutMs = Number.isFinite(configured) && configured > 0
    ? configured
    : DEFAULT_EXPORT_TIMEOUT_MS;

  const configuredExitGrace = Number(env.E2E_BUILD_EXIT_GRACE_MS);
  const exitGraceMs = String(env.E2E_BUILD_EXIT_GRACE_MS ?? '').trim() &&
    Number.isFinite(configuredExitGrace) && configuredExitGrace >= 0
    ? configuredExitGrace
    : DEFAULT_EXPORT_EXIT_GRACE_MS;

  return {
    exportTimeoutMs,
    exitGraceMs,
    serverTimeoutMs: Math.max(MIN_SERVER_TIMEOUT_MS, exportTimeoutMs + exitGraceMs + SERVER_BOOT_AND_CLEANUP_GRACE_MS),
  };
}

module.exports = { MIN_SERVER_TIMEOUT_MS, resolveE2EStartupBudget };
