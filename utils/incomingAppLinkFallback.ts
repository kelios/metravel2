import { Platform } from 'react-native';
import { translate as i18nT } from '@/i18n';
import { confirmAction } from '@/utils/confirmAction';
import { showToast } from '@/utils/toast';
import { openSiteUrlInSystemBrowser } from '@/utils/externalLinks';
import { classifyIncomingAppLink } from '@/utils/incomingAppLinks';

// Холодный старт идёт через `app/+native-intent.ts`, тёплый на Android — через
// `hooks/useIncomingAppLinks.native.ts` (#1047); одна и та же ссылка может
// дойти обоими путями, поэтому открытие браузера склеивается в окне.
const DUPLICATE_EXTERNAL_WINDOW_MS = 1_000;
let lastExternalOpen: { url: string; at: number } | null = null;
const pendingExternalOpens = new Set<string>();

// A platform rejection is never a reason to hand the URL back to Linking:
// Android would dispatch the same verified App Link to us again.
async function openOrOfferCopy(url: string): Promise<void> {
  try {
    let opened = false;
    try {
      opened = await openSiteUrlInSystemBrowser(url);
    } catch {
      // A native adapter can reject as well as return false.
    }
    if (opened || Platform.OS === 'web') return;

    const copy = await confirmAction({
      title: i18nT('navigationStatic:incomingLink.browserUnavailable'),
      message: i18nT('navigationStatic:incomingLink.browserUnavailableHelp'),
      confirmText: i18nT('navigationStatic:incomingLink.copyLink'),
      cancelText: i18nT('common:action.close'),
      confirmStyle: 'default',
    });
    if (!copy) return;
    let copied = false;
    try {
      const Clipboard = await import('expo-clipboard');
      copied = await Clipboard.setStringAsync(url);
    } catch {
      // Clipboard access may itself be unavailable; never report false success.
    }
    await showToast({
      type: copied ? 'success' : 'error',
      text1: i18nT(copied ? 'navigationStatic:incomingLink.copied' : 'navigationStatic:incomingLink.copyFailed'),
    });
  } catch {
    // Fail closed on native UI lifecycle errors; do not retry an App Link.
  } finally {
    pendingExternalOpens.delete(url);
  }
}

/**
 * #3104: безопасная https-ссылка на сайт без экрана в приложении открывается во
 * внешнем браузере, а не теряется на главной. Возвращает, был ли запущен показ.
 */
export function openUnsupportedSiteLink(rawUrl: string): boolean {
  const decision = classifyIncomingAppLink(rawUrl);
  if (decision.kind !== 'external') return false;
  // Copy only the canonical trusted HTTPS address, never the untrusted input or
  // raw browser exception. The ingress policy deliberately discards fragments.
  const url = decision.url;
  if (pendingExternalOpens.has(url)) return false;
  const now = Date.now();
  if (
    lastExternalOpen?.url === url &&
    now - lastExternalOpen.at <= DUPLICATE_EXTERNAL_WINDOW_MS
  ) {
    return false;
  }
  lastExternalOpen = { url, at: now };
  pendingExternalOpens.add(url);
  void openOrOfferCopy(url);
  return true;
}

/**
 * Единое решение для обоих входов ОС-ссылки: маршрут приложения → href,
 * неподдерживаемая ссылка на сайт → внешний браузер и null, всё остальное → null.
 */
export function resolveIncomingAppLink(url: unknown): string | null {
  const decision = classifyIncomingAppLink(url);
  if (decision.kind === 'route') return decision.href;
  if (decision.kind === 'external') openUnsupportedSiteLink(decision.url);
  return null;
}
