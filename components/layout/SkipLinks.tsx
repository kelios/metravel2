import type { PressableProps } from 'react-native';
import { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n'
import { webLinkPressProps } from '@/components/ui/webLinkPressProps'
import { continueRouteSkipOnTab } from '@/components/layout/continueRouteSkipOnTab'


interface SkipLink {
  id: string;
  label: string;
  targetId: string;
}

interface SkipLinksProps {
  links?: SkipLink[];
  initiallyVisible?: boolean;
  preferPostHeaderTarget?: boolean;
  navigationTargetId?: string;
}

const DEFAULT_LINKS: SkipLink[] = [
  { id: 'skip-main', get label() { return i18nT('navigationStatic:components.layout.SkipLinks.pereyti_k_osnovnomu_soderzhimomu_6663999c') }, targetId: 'main-content' },
  { id: 'skip-nav', get label() { return i18nT('navigationStatic:components.layout.SkipLinks.pereyti_k_navigatsii_bb05b7ca') }, targetId: 'main-navigation' },
];

export default function SkipLinks({
  links,
  initiallyVisible = false,
  preferPostHeaderTarget = false,
  navigationTargetId = 'main-navigation',
}: SkipLinksProps) {
  const colors = useThemedColors();
  const visibleLinks = links ?? [
    preferPostHeaderTarget ? { ...DEFAULT_LINKS[0], targetId: 'route-main-content' } : DEFAULT_LINKS[0],
    navigationTargetId === DEFAULT_LINKS[1].targetId
      ? DEFAULT_LINKS[1] : { ...DEFAULT_LINKS[1], targetId: navigationTargetId },
  ];
  const [focusedIndex, setFocusedIndex] = useState(initiallyVisible ? 0 : -1);

  const stopTabHandoff = useRef<(() => void) | null>(null);
  useEffect(() => () => stopTabHandoff.current?.(), []);

  const handleSkip = (targetId: string) => {
    if (Platform.OS !== 'web') return;
    stopTabHandoff.current?.();

    let target = document.getElementById(targetId)
      ?? (targetId === 'route-main-content' ? document.getElementById('main-content') : null);
    if (target?.dataset.headerBrand === 'quest-compact-hidden') {
      const dock = document.getElementById('mobile-bottom-navigation');
      if (dock?.getClientRects().length) target = dock;
    }
    if (target) {
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus();
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      stopTabHandoff.current = continueRouteSkipOnTab(target);
      setFocusedIndex(-1);
    }
  };

  if (Platform.OS !== 'web') {
    return null;
  }

  return (
	    <View style={[styles.container, focusedIndex === -1 && styles.containerHidden]}>
	      {visibleLinks.map((link, index) => (
	        <Pressable
	          key={link.id}
	          style={[
	            createLinkStyle(colors) as any,
	            focusedIndex === index && (createLinkFocusedStyle(colors) as any),
	          ]}
	          // #3500: in-page `<a href="#…">`, а не `<div role="link">` без адреса.
	          {...webLinkPressProps({ href: `#${link.targetId}`, navigate: () => handleSkip(link.targetId) })}
	          onFocus={() => setFocusedIndex(index)}
          onBlur={() => {
            setTimeout(() => {
              const active = document.activeElement as HTMLElement | null;
              if (active?.dataset?.skipLink !== 'true') {
                setFocusedIndex(-1);
              }
            }, 0);
          }}
          accessibilityRole="link"
          accessibilityLabel={link.label}
          {...Platform.select({
            web: {
              // @ts-ignore -- tabIndex is a web-only attribute not in RN Pressable types
              tabIndex: 0,
              // `onBlur` выше читает `dataset.skipLink` у нового фокуса: переход Tab
              // между ссылками не должен прятать блок. RNW переносит в DOM только `dataSet`.
              dataSet: { skipLink: 'true' },
              onKeyDown: ((event: { key: string; preventDefault: () => void }) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                handleSkip(link.targetId);
              }) as unknown as NonNullable<PressableProps['onKeyDown']>,
            },
          })}
        >
          <Text style={createLinkTextStyle(colors)}>{link.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 10000,
    flexDirection: 'column',
    gap: DESIGN_TOKENS.spacing.sm,
    padding: DESIGN_TOKENS.spacing.sm,
  },
  containerHidden: {
    opacity: 0,
    transform: [{ translateY: -160 }],
    pointerEvents: 'none',
  },
});

const createLinkStyle = (colors: ThemedColors) => ({
  backgroundColor: colors.primary,
  paddingVertical: DESIGN_TOKENS.spacing.sm,
  paddingHorizontal: DESIGN_TOKENS.spacing.lg,
  borderRadius: DESIGN_TOKENS.radii.md,
  minHeight: DESIGN_TOKENS.touchTarget.minHeight,
  justifyContent: 'center' as const,
  alignItems: 'center' as const,
  ...Platform.select({
    web: {
      boxShadow: DESIGN_TOKENS.shadows.medium,
      transition: 'all 0.2s ease',
      cursor: 'pointer',
    },
  }),
});

// Кольцо фокуса живёт на состоянии `focusedIndex` (его ставит `onFocus`): ключ-псевдокласс
// в стиле react-native-web компилирует в битое правило (#2036).
const createLinkFocusedStyle = (colors: ThemedColors) => ({
  backgroundColor: colors.primary,
  opacity: 0.9,
  transform: [{ scale: 1.05 }],
  outlineWidth: 3,
  outlineStyle: 'solid' as const,
  outlineColor: colors.primary,
  outlineOffset: 2,
});

const createLinkTextStyle = (colors: ThemedColors) => ({
  color: colors.textOnPrimary,
  fontSize: 14,
  fontWeight: '600' as const,
});
