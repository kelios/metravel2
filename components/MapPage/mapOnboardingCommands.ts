// Shared command lifecycle without importing the lazy tour UI into MapScreen.
let restartCallback: ((returnFocus?: HTMLElement | null) => void) | null = null;
let pendingRestart: { returnFocus?: HTMLElement | null } | null = null;

export function requestMapOnboardingRestart(returnFocus?: HTMLElement | null): void {
  if (restartCallback) restartCallback(returnFocus);
  else pendingRestart = { returnFocus };
}

export function cancelMapOnboardingRestart(): void {
  pendingRestart = null;
}

export function registerMapOnboardingRestart(
  callback: (returnFocus?: HTMLElement | null) => void,
): () => void {
  restartCallback = callback;
  return () => {
    if (restartCallback === callback) {
      restartCallback = null;
      pendingRestart = null;
    }
  };
}

export function consumeMapOnboardingRestart(): void {
  if (!pendingRestart || !restartCallback) return;
  const { returnFocus } = pendingRestart;
  pendingRestart = null;
  restartCallback(returnFocus);
}
