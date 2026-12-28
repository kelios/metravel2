// Browsers have no hardware Back: the Android handler stays out of every web page (#5433).
export function useAndroidBackHandler(
  _onDismiss?: () => boolean,
  _options?: { resolveBack?: () => boolean },
): void {}
