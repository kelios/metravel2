export const HYDRATION_TAP_SHIELD_SCRIPT_ID: string;
export function getHydrationTapShieldScript(): string;
export function createHydrationTapShield(
  win: Window,
  root: Element,
  limitMs: number,
  isUserEvent: (event: Event) => boolean,
): void;
