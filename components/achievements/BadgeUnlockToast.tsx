import { memo, useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { useMyAchievements } from '@/hooks/useAchievementsApi';
import { useSeenAwards } from '@/hooks/useSeenAwards';
import type { UserBadge } from '@/api/achievements';
import BadgeMedal from '@/components/achievements/BadgeMedal';
import { badgeAwardKey, type SeenAwards } from '@/utils/awardToastSeen';
import { translate as i18nT } from '@/i18n'


import { useAnimatedToastVisibility } from '@/components/achievements/useAnimatedToastVisibility';

/**
 * Где живёт сообщение о значке.
 *
 * `overlay` — тост поверх экрана у его верхнего края, сам исчезает. Подходит
 * экрану, у которого наверху шапка (профиль, адвент).
 *
 * `inline` — блок в потоке родителя. Финал квеста начинается с результата
 * («Квест завершен!», «Первопроходец»), и тост поверх него закрывал ровно то,
 * ради чего экран открыт (#5270). В потоке блок ничего не перекрывает и сам не
 * исчезает: пропажа сдвинула бы кнопки под пальцем. Несколько значков сменяют
 * друг друга на месте; убрать блок можно нажатием.
 */
export type BadgeUnlockToastPlacement = 'overlay' | 'inline';

interface Props {
  enabled?: boolean;
  placement?: BadgeUnlockToastPlacement;
}

// `recentlyEarned` — всё выданное за сутки, а не «новое»: о значке говорим один раз
// на пользователя и устройство (#5291). Пока память показанного не прочитана
// (`seen === null`), молчим: лучше не сказать, чем объявить уже выданный значок.
function takeNextBadge(recentlyEarned: UserBadge[] | undefined, seen: SeenAwards | null): UserBadge | null {
  if (!seen) return null;
  const next = recentlyEarned?.find((ub) => !seen.has(badgeAwardKey(ub.badge.id, ub.earnedAt)));
  if (!next) return null;
  seen.add(badgeAwardKey(next.badge.id, next.earnedAt));
  return next;
}

function BadgeUnlockToast({ enabled = true, placement = 'overlay' }: Props) {
  const { data, scopeId, isCurrentScope } = useMyAchievements({ enabled });
  if (!data) return null;
  return <ScopedBadgeUnlockToast key={scopeId} recentlyEarned={data.recentlyEarned} placement={placement} isCurrentScope={isCurrentScope} />;
}

function ScopedBadgeUnlockToast({ recentlyEarned, placement, isCurrentScope }: {
  recentlyEarned: UserBadge[];
  placement: BadgeUnlockToastPlacement;
  isCurrentScope: () => boolean;
}) {
  const colors = useThemedColors();
  const seen = useSeenAwards();
  const inline = placement === 'inline';
  // Очередь нужна таймеру только в потоке: рефетч не должен продлевать overlay.
  const inlineQueue = inline ? recentlyEarned : undefined;
  const [current, setCurrent] = useState<UserBadge | null>(null);

  useEffect(() => {
    if (current || !isCurrentScope()) return;
    const next = takeNextBadge(recentlyEarned, seen);
    if (next) setCurrent(next);
  }, [recentlyEarned, current, seen, isCurrentScope]);

  const { opacity, translateY, dismiss } = useAnimatedToastVisibility(current, {
    onDismiss: shown => { if (isCurrentScope()) setCurrent(value => value === shown ? null : value); },
    onElapsed: inline ? () => {
      if (!isCurrentScope()) return;
      const next = takeNextBadge(inlineQueue, seen);
      if (next) setCurrent(next);
    } : undefined,
    inlineQueue,
    seen,
  });
  if (!current) return null;

  const styles = getStyles(colors);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={inline ? [styles.wrapInline, { opacity }] : [styles.wrap, { opacity, transform: [{ translateY }] }]}
      testID="badge-unlock-toast"
    >
      <Pressable
        style={inline ? [styles.toast, styles.toastInline] : styles.toast}
        onPress={dismiss}
        accessibilityRole="alert"
        accessibilityLabel={i18nT('achievements:components.achievements.BadgeUnlockToast.novyy_znachok_value1_9fc66015', { value1: current.badge.name })}
      >
        <BadgeMedal badge={current.badge} size={48} earned />
        <View style={styles.textBlock}>
          <Text style={styles.title}>{i18nT('achievements:components.achievements.BadgeUnlockToast.novyy_znachok_7f3e7132')}</Text>
          <Text style={styles.name} numberOfLines={1}>
            {current.badge.name}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const getStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    wrap: {
      position: 'absolute',
      top: DESIGN_TOKENS.spacing.lg,
      left: DESIGN_TOKENS.spacing.md,
      right: DESIGN_TOKENS.spacing.md,
      alignItems: 'center',
      zIndex: DESIGN_TOKENS.zIndex.toast,
    },
    wrapInline: {
      alignSelf: 'center',
      maxWidth: '100%',
      marginBottom: DESIGN_TOKENS.spacing.sm,
    },
    toast: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      maxWidth: 380,
      paddingVertical: DESIGN_TOKENS.spacing.sm,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      borderRadius: DESIGN_TOKENS.radii.lg,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.borderLight,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.18,
      shadowRadius: 16,
      elevation: 8,
    },
    // В потоке блок лежит на карточке финала, а не парит над экраном.
    toastInline: { shadowOpacity: 0, elevation: 0 },
    textBlock: { flexShrink: 1, minWidth: 0 },
    title: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      fontWeight: '700',
      color: colors.primaryText,
      letterSpacing: 0.3,
    },
    name: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: '700',
      color: colors.text,
    },
  });

export default memo(BadgeUnlockToast);
