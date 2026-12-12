import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { usePathname } from 'expo-router';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { asBottomDimension, useFloatingAnchorPx, webFloatingAnchor } from '@/components/layout/bottomChromeInset';
import { useResponsive } from '@/hooks/useResponsive';
import { useThemedColors } from '@/hooks/useTheme';
import Button from '@/components/ui/Button';
import LinkPressable from '@/components/ui/LinkPressable';
import { readConsent, writeConsent, ConsentState } from '@/utils/consent';
import { clearAnalyticsIdentity } from '@/utils/analyticsContext';
import { clearQuestFunnelRuns } from '@/utils/questFunnelAnalytics';
import { getCriticalBottomChromeOwner, releaseBottomChromeReserve, setBottomChromeReserve, subscribeBottomChromeReserve } from '@/utils/bottomChromeReserve';
import { useFooterOverlayOpen } from '@/hooks/useFooterOverlayOpen';
import { useWebKeyboardInset } from '@/hooks/useWebKeyboardInset';
import { translate as i18nT } from '@/i18n'


const isWeb = Platform.OS === 'web';

function ConsentBanner() {
  const colors = useThemedColors();
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [measuredHeight, setMeasuredHeight] = useState<number | null>(null);
  const footerOverlayOpen = useFooterOverlayOpen();
  const keyboardInset = useWebKeyboardInset();
  const criticalOwner = useSyncExternalStore(subscribeBottomChromeReserve, getCriticalBottomChromeOwner, () => null);
  const suspendForOverlay = footerOverlayOpen || keyboardInset > 0 || criticalOwner !== null;
  // RootWebDeferredChrome mounts this banner only after its client effect.
  const { isMobile } = useResponsive({ clientOnly: true });
  const anchorPx = useFloatingAnchorPx();
  const anchorGap = isMobile ? 8 : DESIGN_TOKENS.spacing.xs;
  const bottomOffset = anchorPx + anchorGap;
  const bottomPosition = isWeb ? webFloatingAnchor(anchorGap) : bottomOffset;
  const isConsentSettingsRoute = pathname === '/cookies' || pathname === '/privacy';
  const shouldExposeBanner = visible && !suspendForOverlay && !isConsentSettingsRoute;
  const outlineSurface = { borderColor: colors.border, borderWidth: 1, backgroundColor: 'transparent' };

  useEffect(() => {
    if (!isWeb || typeof window === 'undefined') return;
    // The settings route can save consent without remounting this root banner.
    const choseOnThisPage = document.body?.getAttribute('data-consent-choice-made') === 'true';
    setVisible(!choseOnThisPage && !readConsent());
  }, [pathname]);

  useEffect(() => {
    if (!isWeb || typeof document === 'undefined') return;
    const body = document.body;
    if (!body) return;

    if (shouldExposeBanner) {
      body.setAttribute('data-consent-banner-open', 'true');
    } else {
      body.removeAttribute('data-consent-banner-open');
    }

    return () => {
      body.removeAttribute('data-consent-banner-open');
    };
  }, [shouldExposeBanner]);

  useEffect(() => {
    if (!isWeb || typeof document === 'undefined') return;
    if (!shouldExposeBanner) {
      releaseBottomChromeReserve('consent-banner');
      return;
    }
    // Keep an estimate until onLayout measures the current wrapping/font size.
    // Other bottom chrome can stack above this reserve without covering consent.
    const bannerH = measuredHeight ?? (isMobile ? 96 : 64);
    setBottomChromeReserve('consent-banner', bottomOffset + bannerH + 8);
    return () => {
      releaseBottomChromeReserve('consent-banner');
    };
  }, [bottomOffset, isMobile, measuredHeight, shouldExposeBanner]);

  const recordChoice = (consent: ConsentState) => {
    writeConsent(consent);
    // The map tip can follow an explicit choice on this page even if storage is unavailable.
    if (typeof document !== 'undefined') {
      document.body?.setAttribute('data-consent-choice-made', 'true');
    }
  };

  const handleAcceptAll = () => {
    const consent: ConsentState = {
      necessary: true,
      analytics: true,
      date: new Date().toISOString(),
    };
    recordChoice(consent);
    if (isWeb && typeof window !== 'undefined') {
      const gaId = (window as any).__metravelGaId;
      if (gaId) {
        try {
          (window as any)[`ga-disable-${String(gaId)}`] = false;
        } catch {
          // ignore
        }
      }
    }
    if (isWeb && typeof window !== 'undefined' && (window as any).metravelLoadAnalytics) {
      try {
        (window as any).metravelLoadAnalytics();
      } catch {
        // ignore
      }
    }
    setVisible(false);
  };

  const handleNecessaryOnly = () => {
    const consent: ConsentState = {
      necessary: true,
      analytics: false,
      date: new Date().toISOString(),
    };
    recordChoice(consent);
    if (isWeb && typeof window !== 'undefined') {
      const gaId = (window as any).__metravelGaId;
      if (gaId) {
        try {
          (window as any)[`ga-disable-${String(gaId)}`] = true;
        } catch {
          // ignore
        }
      }
          // Отзыв согласия снимает и метки аналитики: приостановить отправку
      // недостаточно, уже заведённый client_id обязан исчезнуть.
      clearAnalyticsIdentity();
      clearQuestFunnelRuns();
    }
    setVisible(false);
  };

  if (!visible || !isWeb || isConsentSettingsRoute) return null;

  return (
    <View
      style={[
        styles.wrapper,
        styles.pointerEventsNone,
        isMobile && styles.wrapperMobile,
        !isMobile && styles.wrapperDesktop,
        { bottom: asBottomDimension(bottomPosition) },
        suspendForOverlay && styles.wrapperHidden,
      ]}
    >
      <View
        testID="consent-banner"
        onLayout={({ nativeEvent }) => {
          const height = nativeEvent.layout.height;
          if (Number.isFinite(height) && height > 0) setMeasuredHeight(height);
        }}
        style={[
          styles.container,
          styles.pointerEventsAuto,
          {
            backgroundColor: colors.surface,
            borderColor: colors.borderLight,
          },
          isMobile && styles.containerMobile,
          !isMobile && styles.containerDesktop,
        ]}
      >
        <View style={[styles.textBlock, !isMobile && styles.textBlockDesktop]}>
          <Text
            numberOfLines={isMobile ? 2 : undefined}
            style={[styles.text, isMobile && styles.textMobile, { color: colors.textMuted }]}
          >
            {i18nT('navigation:components.layout.ConsentBanner.analitika_bez_reklamy_dannye_dlya_reklamy_ne_615618ed')}</Text>
        </View>
        <View
          style={[
            styles.buttonsRow,
            isMobile && styles.buttonsRowMobile,
          ]}
        >
          <LinkPressable
            href="/cookies"
            accessibilityLabel={i18nT('navigation:components.layout.ConsentBanner.podrobnee_o_cookies_caf7ecdc')}
            style={styles.detailsLink}
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.detailsLinkPill,
                  isMobile && styles.detailsLinkPillMobile,
                  { borderColor: colors.border },
                  pressed && styles.detailsLinkPressed,
                ]}
              >
                <Text style={[styles.detailsLinkText, { color: colors.primaryText }]}>
                  {i18nT('navigation:components.layout.ConsentBanner.podrobnee_1db70e5c')}</Text>
              </View>
            )}
          </LinkPressable>
          <View style={[styles.choices, isMobile && styles.choicesMobile]}>
            <Button
              label={i18nT('navigation:components.layout.ConsentBanner.otklonit_054e0823')}
              onPress={handleNecessaryOnly}
              variant="outline"
              size="sm"
              style={[styles.button, isMobile && styles.buttonMobile, outlineSurface]}
              accessibilityLabel={i18nT('navigation:components.layout.ConsentBanner.otklonit_054e0823')}
              testID="consent-decline"
            />
            <Button
              label={i18nT('navigation:components.layout.ConsentBanner.prinyat_007a0122')}
              onPress={handleAcceptAll}
              variant={isMobile ? 'outline' : 'primary'}
              size="sm"
              style={[
                styles.button,
                isMobile && styles.buttonMobile,
                isMobile ? outlineSurface : { backgroundColor: colors.primary },
              ]}
              accessibilityLabel={i18nT('navigation:components.layout.ConsentBanner.prinyat_007a0122')}
              testID="consent-accept"
            />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'fixed' as any,
    left: DESIGN_TOKENS.spacing.md,
    right: DESIGN_TOKENS.spacing.md,
    bottom: DESIGN_TOKENS.spacing.md,
    zIndex: 900,
    alignItems: 'flex-end',
  },
  wrapperMobile: {
    alignItems: 'stretch',
  },
  wrapperDesktop: {
    alignItems: 'center',
  },
  wrapperHidden: {
    opacity: 0,
    display: 'none',
  },
  pointerEventsNone: {
    pointerEvents: 'none',
  },
  pointerEventsAuto: {
    pointerEvents: 'auto',
  },
  container: {
    flexDirection: 'column',
    borderRadius: DESIGN_TOKENS.radii.lg,
    borderWidth: 1,
    paddingHorizontal: DESIGN_TOKENS.spacing.md,
    paddingVertical: DESIGN_TOKENS.spacing.sm,
    maxWidth: 520,
    width: '100%',
    gap: DESIGN_TOKENS.spacing.sm as any,
    ...Platform.select({
      web: {
        boxShadow: DESIGN_TOKENS.shadows.modal,
      },
      ios: {
        shadowOpacity: 0.15,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
      },
      android: {
        elevation: 4,
      },
    }),
  },
  containerDesktop: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: 820,
    paddingHorizontal: DESIGN_TOKENS.spacing.lg,
    paddingVertical: DESIGN_TOKENS.spacing.sm,
    gap: DESIGN_TOKENS.spacing.md as any,
    // Живой backdrop-filter только на десктопе: на мобильном fixed-баннере он
    // жжёт GPU без эффекта (фон и так непрозрачный colors.surface). См. правило
    // backdrop-blur в CLAUDE.md (BottomDock/TravelStickyActions).
    ...Platform.select({ web: { backdropFilter: 'blur(10px)' as any } }),
  },
  containerMobile: {
    flexDirection: 'column',
    alignItems: 'stretch',
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
    paddingVertical: 6,
    gap: DESIGN_TOKENS.spacing.xs,
  },
  textBlock: {
    flexShrink: 1,
  },
  textBlockDesktop: {
    flex: 1,
    minWidth: 260,
  },
  text: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  textMobile: {
    fontSize: 11,
    lineHeight: 15,
  },
  buttonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.xs as any,
    flexShrink: 0,
  },
  buttonsRowMobile: {
    flexWrap: 'wrap',
  },
  choices: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: DESIGN_TOKENS.spacing.xs,
  },
  // Пара кнопок не сжимается уже своего текста: с базой 176 и `flexShrink: 1`
  // на 360–390 ей доставалось ~200 px, и «Отклонить» ломалось посреди слова
  // («Отклонит / ь»). База по содержимому: не влезает рядом с «Подробнее» —
  // ряд (`buttonsRowMobile`, wrap) уносит пару целиком на свою строку.
  choicesMobile: {
    flexBasis: 'auto',
    flexGrow: 1,
    flexShrink: 0,
  },
  button: {
    borderRadius: DESIGN_TOKENS.radii.pill,
    paddingVertical: 5,
    paddingHorizontal: DESIGN_TOKENS.spacing.md,
    // D-010 / WCAG 2.5.5: the consent buttons use Button size="sm" (minHeight 36);
    // bump only these two to a ≥44px tap target without touching the shared sm variant.
    minHeight: 44,
  },
  // Не `flex: 1` (база 0%): кнопка шириной по тексту, лишнее место делят поровну.
  buttonMobile: {
    flexBasis: 'auto',
    flexGrow: 1,
    flexShrink: 0,
    minWidth: 44,
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
  },
  detailsLink: {
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  // Рамка живёт на ВНУТРЕННЕЙ таблетке: `opacity` нажатия обязана притушить кнопку целиком, а
  // стиль ребёнка `Link asChild` не умеет зависеть от `pressed`. `flexGrow` тянет таблетку на
  // всю высоту ссылки, когда ряд кнопок выше.
  detailsLinkPill: {
    flexGrow: 1,
    minHeight: 44,
    paddingHorizontal: DESIGN_TOKENS.spacing.md,
    borderRadius: DESIGN_TOKENS.radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailsLinkPressed: {
    opacity: 0.78,
  },
  detailsLinkPillMobile: {
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
  },
  detailsLinkText: {
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});

export default React.memo(ConsentBanner);
