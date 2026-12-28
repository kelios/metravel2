import { createURL } from 'expo-linking';
import { Linking, Platform } from 'react-native';
import type { NativeIntent } from 'expo-router';

import { resolveIncomingAppLink } from '@/utils/incomingAppLinkFallback';

const quickActions = new Set(['metravel:///search', 'metravel:///map', 'metravel:///favorites']);

function expoRoot(): string {
  try { return createURL('/'); }
  catch { return '/'; }
}

// On a cold scene launch, iOS puts the shortcut into RN launch options.
// Expo Linking may only expose the fallback root. Never delay other links.
async function resolveInitialRoot(path: string) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const url = await Promise.race([
      Linking.getInitialURL(),
      new Promise<null>(resolve => { timeout = setTimeout(() => resolve(null), 300); }),
    ]);
    if (url && quickActions.has(url)) return resolveIncomingAppLink(url);
  } catch {
    // Preserve the router's original root when the RN module is unavailable.
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
  return resolveIncomingAppLink(path);
}

/**
 * Expo Router calls this for both the initial iOS URL and subsequent Linking events.
 * Returning null is fail-closed: no route is interpolated and a warm app stays put.
 * #3104: a safe site link without an app screen is handed to the system browser
 * before that null, so an Android App Link never silently lands on the home tab.
 */
export const redirectSystemPath: NonNullable<
  NativeIntent['redirectSystemPath']
> = ({ path, initial }) => {
  if (initial && Platform.OS === 'ios' && path === expoRoot()) return resolveInitialRoot(path);
  return resolveIncomingAppLink(path);
};
