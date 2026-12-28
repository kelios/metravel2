import React, { memo, useId, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View, Platform, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { DESIGN_TOKENS, NATIVE_SHADOW_COLOR } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { globalFocusStyles } from '@/styles/globalFocus';
import { useBreakpoints } from '@/hooks/useResponsive';
import { breakpointLayoutProps, breakpointStyle } from '@/utils/breakpointLayout';
import { CHIP_LAYOUT } from './chipLayout';
import { webAccessibilityProps } from '@/utils/webProps';

interface ChipProps {
  label: string;
  selected?: boolean;
  count?: number;
  /**
   * Число ещё грузится: счётчик занимает тот же слот, что после загрузки.
   */
  countPending?: boolean;
  icon?: React.ReactNode;
  /**
   * `fromTablet` — иконка видна только с ширины планшета и верна с первого кадра:
   * узел есть всегда, видимость задаёт `CHIP_LAYOUT` (React + critical CSS, #2157).
   * Условный `icon={isMobile ? undefined : …}` расширял чип после гидратации.
   */
  iconVisibility?: 'always' | 'fromTablet';
  /**
   * Фиксированный бокс иконки: догрузка шрифта иконок не меняет ширину чипа
   * (тот же приём, что `globeSlot` у `LanguageSwitcher`, #1298).
   */
  iconSlotSize?: number;
  onPress?: (event: GestureResponderEvent) => void;
  nativeID?: string;
  webPressableProps?: Pick<PressableProps, 'accessibilityRole' | 'onKeyDown'> & {
    'aria-selected'?: boolean;
    'aria-pressed'?: boolean;
    'aria-controls'?: string;
    tabIndex?: 0 | -1;
  };
  /** Optional original taxonomy name, kept separate for web language markup. */
  sourceLabel?: { text: string; language: string };
  testID?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

const radii = DESIGN_TOKENS.radii;
const spacing = DESIGN_TOKENS.spacing;

function Chip({
  label,
  selected = false,
  count,
  countPending = false,
  icon,
  iconVisibility = 'always',
  iconSlotSize,
  onPress,
  nativeID,
  webPressableProps,
  sourceLabel,
  testID,
  disabled = false,
  style,
}: ChipProps) {
  const generatedLabelId = useId();
  const qualifiedNameId = Platform.OS === 'web' && sourceLabel ? `${nativeID ?? generatedLabelId}-label` : undefined;
  const colors = useThemedColors(); // ✅ РЕДИЗАЙН: Динамическая поддержка тем
  const iconSlotStyle = useMemo(
    () => (iconSlotSize ? { width: iconSlotSize, height: iconSlotSize, alignItems: 'center' as const, justifyContent: 'center' as const } : null),
    [iconSlotSize],
  );

  const styles = useMemo(() => StyleSheet.create({
    base: {
      flexDirection: 'row',
      alignItems: 'center',
      maxWidth: '100%',
      paddingHorizontal: DESIGN_TOKENS.spacing.md, // ✅ УЛУЧШЕНИЕ: Увеличен padding
      paddingVertical: DESIGN_TOKENS.spacing.sm, // ✅ УЛУЧШЕНИЕ: Увеличен padding для высоты 40px
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      gap: spacing.xs,
      minHeight: DESIGN_TOKENS.touchTarget.minHeight, // ✅ УЛУЧШЕНИЕ: Минимальная высота для touch-целей
      shadowColor: NATIVE_SHADOW_COLOR,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.04,
      shadowRadius: 3,
      elevation: 1,
      ...Platform.select({
        web: {
          cursor: 'pointer',
          transition: 'all 0.2s ease',
          boxShadow: DESIGN_TOKENS.shadows.light,
        },
      }),
    },
    // Отклик мыши на web: состояние `hovered` у Pressable (RNW отдаёт его только
    // мыши, на native не приходит). Ключ-псевдокласс в StyleSheet react-native-web
    // компилирует в битое правило (#2036).
    hovered: {
      transform: [{ scale: 1.05 }],
    },
    selected: {
      backgroundColor: colors.primarySoft,
      shadowColor: colors.accentShadow,
      shadowOpacity: 0.15,
      shadowOffset: { width: 0, height: 4 },
      shadowRadius: 10,
    },
    pressed: {
      transform: [{ scale: 0.98 }],
    },
    disabled: {
      opacity: 0.5,
    },
    label: {
      color: colors.text,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: '600',
      flexShrink: 1,
      minWidth: 0,
    },
    labelSelected: {
      color: colors.primaryText,
    },
    count: {
      color: colors.textMuted,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: '500',
      // Loading `(0)` must reserve room for a two-digit result, not only zero.
      // Tabular digits also keep equal-length counts from changing the width.
      minWidth: spacing.xl,
      fontVariant: ['tabular-nums'],
      textAlign: 'center',
      flexShrink: 0,
    },
    countSelected: {
      color: colors.primaryText,
    },
    countPending: {
      opacity: 0,
    },
    icon: {
      marginRight: spacing.xs / 2,
    },
  }), [colors]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      // RN-Web does not map accessibilityState.selected for toggle buttons.
      aria-pressed={selected}
      {...webPressableProps}
      accessibilityLabel={qualifiedNameId ? undefined : label}
      {...(qualifiedNameId ? webAccessibilityProps({ 'aria-labelledby': qualifiedNameId }) : null)}
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      nativeID={nativeID}
      style={({ pressed, hovered }) => [
        styles.base,
        globalFocusStyles.focusable, // ✅ УЛУЧШЕНИЕ: Добавлен focus-индикатор
        selected && styles.selected,
        hovered && !disabled && styles.hovered,
        pressed && !selected && !disabled && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {icon ? (
        iconVisibility === 'fromTablet' ? (
          <TabletIconSlot style={[styles.icon, iconSlotStyle]} testID={testID ? `${testID}-icon` : undefined}>
            {icon}
          </TabletIconSlot>
        ) : (
          <View style={[styles.icon, iconSlotStyle]} testID={testID ? `${testID}-icon` : undefined}>{icon}</View>
        )
      ) : null}
      <Text nativeID={qualifiedNameId} style={[styles.label, selected && styles.labelSelected]} numberOfLines={sourceLabel ? 2 : 1}>
        {label}{sourceLabel ? (
          <Text {...webAccessibilityProps({ lang: sourceLabel.language })}> ({sourceLabel.text})</Text>
        ) : null}
      </Text>
      {typeof count === 'number' ? (
        <Text style={[styles.count, selected && styles.countSelected]}>({count})</Text>
      ) : countPending ? (
        <Text
          style={[styles.count, styles.countPending]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
          testID={testID ? `${testID}-count-pending` : undefined}
        >
          (0)
        </Text>
      ) : null}
    </Pressable>
  );
}

/**
 * Слот иконки «от ширины планшета»: узел есть на любой ширине, видимость — из
 * `CHIP_LAYOUT` (React по живой ширине, первый кадр — critical CSS, #2157).
 * Отдельный компонент, чтобы на ширину подписывались только такие чипы.
 */
function TabletIconSlot({ style, testID, children }: { style: StyleProp<ViewStyle>; testID?: string; children: React.ReactNode }) {
  const { width } = useBreakpoints();
  return (
    <View
      style={[style, breakpointStyle(CHIP_LAYOUT, 'tabletIcon', width >= CHIP_LAYOUT.minWidth)]}
      {...breakpointLayoutProps(CHIP_LAYOUT, 'tabletIcon')}
      testID={testID}
    >
      {children}
    </View>
  );
}

const MemoChip = memo(Chip);
export { MemoChip as Chip };
export default MemoChip;

type PlainFilterChipProps = {
  label: string;
  selected?: boolean;
  onPress: () => void;
  testID: string;
};

function WebPlainFilterChip({ label, selected = false, onPress, testID }: PlainFilterChipProps) {
  const colors = useThemedColors();
  const style: React.CSSProperties = {
    maxWidth: '100%',
    minWidth: 0,
    minHeight: DESIGN_TOKENS.touchTarget.minHeight,
    paddingBlock: DESIGN_TOKENS.spacing.sm,
    paddingInline: DESIGN_TOKENS.spacing.md,
    borderRadius: DESIGN_TOKENS.radii.lg,
    backgroundColor: selected ? colors.primarySoft : colors.surface,
    color: selected ? colors.primaryText : colors.text,
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    fontWeight: 600,
    // Match the existing RN-Web Chip's selected primary shadow and its
    // ordinary composed web + RN shadow. Web theme colors remain CSS vars.
    boxShadow: selected
      ? `0px 4px 10px ${colors.primary}`
      : `${DESIGN_TOKENS.shadows.light}, 0px 1px 3px rgba(0,0,0,0.04)`,
  };
  return (
    <button type="button" className="plain-filter-chip" style={style}
      data-testid={testID} aria-label={label} aria-pressed={selected} onClick={onPress}>
      {label}
    </button>
  );
}

/** Plain labels only. The web button owns its text node and native uses the standard Chip. */
export const PlainFilterChip: React.ComponentType<PlainFilterChipProps> =
  Platform.OS === 'web' ? WebPlainFilterChip : MemoChip;
