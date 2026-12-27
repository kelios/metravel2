import React, { useMemo } from 'react';
import { ActivityIndicator, View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useThemedColors } from '@/hooks/useTheme';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { globalFocusStyles } from '@/styles/globalFocus';
import { useTranslation } from '@/i18n/LocaleProvider';
import { useResponsive } from '@/hooks/useResponsive';
import { isPhoneLayout } from '@/utils/phoneLayout';

export interface ProfileStatPill {
  key: string;
  label: string;
  /** Число — подтверждённое значение; null — недоступно; undefined — навигационная иконка. */
  value?: number | null;
  loading?: boolean;
  icon: React.ComponentProps<typeof Feather>['name'];
  onPress: () => void;
  accessibilityHint?: string;
}

interface ProfileStatPillsProps {
  pills: ProfileStatPill[];
  /** Ряд встроен в общий ряд шапки: внешние отступы держит родитель. */
  embedded?: boolean;
}

const formatValue = (value: number) => (value > 999 ? '999+' : String(value));

export function ProfileStatPills({ pills, embedded = false }: ProfileStatPillsProps) {
  const { t } = useTranslation();
  const colors = useThemedColors();
  // Телефон: плиты на всю ширину ряда (число над подписью). Шире телефона —
  // компактные пилюли «54 Маршруты» по содержимому: на desktop две плиты по
  // полэкрана давали пустой ряд высотой 60 px. `clientOnly` — как у вкладок
  // той же шапки (#2174), без прыжка нулевого кадра.
  const { width, isPhone, isLargePhone } = useResponsive({ clientOnly: true });
  const inline = !isPhoneLayout({ width, isPhone, isLargePhone });

  const styles = useMemo(
    () =>
      StyleSheet.create({
        row: {
          flexDirection: 'row',
          gap: DESIGN_TOKENS.spacing.xs,
          paddingHorizontal: DESIGN_TOKENS.spacing.md,
          paddingBottom: DESIGN_TOKENS.spacing.sm,
        },
        pill: {
          alignItems: 'center',
          justifyContent: 'center',
          gap: 3,
          paddingVertical: 10,
          paddingHorizontal: 3,
          borderRadius: DESIGN_TOKENS.radii.lg,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.borderLight,
          minHeight: DESIGN_TOKENS.touchTarget.minHeight,
          ...Platform.select({
            web: { cursor: 'pointer' } as any,
            default: {},
          }),
        },
        value: {
          minWidth: 24,
          textAlign: 'center',
          fontSize: 18,
          fontWeight: DESIGN_TOKENS.typography.weights.bold as any,
          color: colors.text,
          lineHeight: 22,
        },
        label: {
          fontSize: 11,
          lineHeight: 14,
          fontWeight: DESIGN_TOKENS.typography.weights.medium as any,
          color: colors.textMuted,
        },
        // Телефон: плиты делят ряд поровну. `flex: 1` только здесь, а не в базе:
        // в Yoga (native-планшет) `flex > 0` с `flexBasis: 'auto'` даёт базу 0, и
        // инлайн-пилюля схлопывалась до своих отступов.
        stretchPill: {
          flex: 1,
        },
        inlineRow: {
          flexWrap: 'wrap',
        },
        embeddedRow: {
          paddingHorizontal: 0,
          paddingBottom: 0,
          maxWidth: '100%',
        },
        inlinePill: {
          flexDirection: 'row',
          gap: 6,
          paddingVertical: 0,
          paddingHorizontal: DESIGN_TOKENS.spacing.sm,
          borderRadius: DESIGN_TOKENS.radii.pill,
        },
        inlineValue: {
          fontSize: 15,
          lineHeight: 20,
        },
        inlineLabel: {
          fontSize: 13,
          lineHeight: 18,
        },
      }),
    [colors]
  );

  return (
    <View style={[styles.row, inline && styles.inlineRow, embedded && styles.embeddedRow]}>
      {pills.map((pill) => (
        <Pressable
          key={pill.key}
          onPress={pill.onPress}
          accessibilityRole="button"
          accessibilityState={{ busy: pill.loading }}
          accessibilityLabel={pill.loading
            ? `${pill.label}: ${t('sharedStatic:profileTabs.countLoading')}`
            : pill.value === null
            ? `${pill.label}: ${t('sharedStatic:profileTabs.countUnavailable')}`
            : pill.value !== undefined ? `${pill.label}: ${pill.value}` : pill.label}
          accessibilityHint={pill.accessibilityHint}
          style={({ pressed }) => [
            styles.pill,
            inline ? styles.inlinePill : styles.stretchPill,
            globalFocusStyles.focusable,
            { opacity: pressed ? 0.85 : 1 },
          ]}
        >
          {pill.loading ? (
            <ActivityIndicator size="small" color={colors.primaryDark} style={{ height: inline ? 20 : 22, minWidth: 24 }} />
          ) : pill.value !== undefined ? (
            <Text style={[styles.value, inline && styles.inlineValue]}>{pill.value === null ? '—' : formatValue(pill.value)}</Text>
          ) : (
            <Feather name={pill.icon} size={18} color={colors.primaryDark} />
          )}
          <Text style={[styles.label, inline && styles.inlineLabel]} numberOfLines={1}>
            {pill.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
