import React, { forwardRef, memo, useId, useMemo } from 'react';
import {
  type ViewInstance,
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  Platform,
  type GestureResponderEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { BUTTON_MIN_TARGET, BUTTON_SIZE_METRICS } from '@/components/ui/buttonGroupLayout';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme';
import { globalFocusStyles } from '@/styles/globalFocus'; // ИСПРАВЛЕНИЕ: Импорт focus-стилей
import { shouldHandleLinkClick, type LinkPressEvent } from '@/components/ui/LinkPressable';
import { normalizeExternalUrl } from '@/utils/externalLinks';
import { webDataSetProps, type WebDataSet } from '@/utils/webProps';

// soft = tonal (primarySoft bg + primaryText); danger-outline = красная рамка+текст, прозрачный фон
// tonal = нейтральный серый фон (backgroundTertiary) + primaryText, для второстепенных pill-кнопок
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'soft' | 'danger-outline' | 'tonal';
type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress?: (event: GestureResponderEvent) => void;
  /**
   * Web: внешний абсолютный http(s)-адрес, проверенный `normalizeExternalUrl`
   * (константа вызывающего) — кнопка становится настоящей ссылкой `<a href>`
   * (видна в серверном HTML без JS, работают «открыть в новой вкладке» и
   * «копировать адрес»). Обычный клик по-прежнему идёт в `onPress` (переход —
   * через helpers `utils/externalLinks.ts`), клик с модификатором остаётся
   * браузеру. На native не используется.
   */
  href?: string;
  /**
   * Web, только вместе с `href`: клик с модификатором (новая вкладка/окно), который
   * `onPress` не получает, — переход делает браузер, вызывающий лишь учитывает его
   * (цель аналитики), сам ничего не открывает.
   */
  onHrefFollow?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
  /** Замыкающая иконка справа от label. Рендерится одновременно с leading `icon`. */
  trailingIcon?: React.ReactNode;
  /** Иконочная кнопка: рендерит только icon (label уходит в accessibilityLabel), квадрат 44/48. */
  iconOnly?: boolean;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /**
   * Кнопка раскрывает и сворачивает блок: состояние уходит вспомогательным технологиям
   * (`accessibilityState.expanded`, на web — `aria-expanded`). Не задано — кнопка состояния не объявляет.
   */
  expanded?: boolean;
  testID?: string;
  dataSet?: WebDataSet;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  /** Explicit line limit for compact controls. Action labels wrap by default. */
  labelNumberOfLines?: number;
  hoverStyle?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
}

const spacing = DESIGN_TOKENS.spacing;
const radii = DESIGN_TOKENS.radii;

const getBoxShadows = (colors: ThemedColors) => {
  const themed = colors as unknown as { boxShadows?: typeof DESIGN_TOKENS.shadows };
  return themed.boxShadows ?? DESIGN_TOKENS.shadows;
};

const ButtonComponent = forwardRef<ViewInstance, ButtonProps>(({
  label,
  onPress,
  href,
  onHrefFollow,
  variant = 'primary',
  size = 'md',
  icon,
  iconPosition = 'left',
  trailingIcon,
  iconOnly = false,
  disabled = false,
  loading = false,
  fullWidth = false,
  accessibilityLabel,
  accessibilityHint,
  expanded,
  testID,
  dataSet,
  style,
  labelStyle,
  labelNumberOfLines,
  hoverStyle,
  pressedStyle,
}, ref) => {
  const colors = useThemedColors();
  const hintId = useId();
  const webHint = Platform.OS === 'web' ? accessibilityHint : undefined;
  const styles = staticStyles;
  const variantStyles = useMemo(() => getVariantStyles(colors), [colors]);
  const variantHoverStyles = useMemo(() => getVariantHoverStyles(colors), [colors]);
  const variantPressedStyles = useMemo(() => getVariantPressedStyles(colors), [colors]);
  const isDisabled = disabled || loading;
  const linkHref = Platform.OS === 'web' && href && !isDisabled && normalizeExternalUrl(href) || '';
  const handlePress = linkHref && onPress
    ? (event: GestureResponderEvent) => {
        if (event && !shouldHandleLinkClick(event as unknown as LinkPressEvent, true)) {
          onHrefFollow?.();
          return;
        }
        event?.preventDefault?.();
        onPress(event);
      }
    : onPress;
  const anchorProps = linkHref
    ? ({ href: linkHref, hrefAttrs: { target: '_blank', rel: 'noopener' } } as object)
    : null;

  // Цвет текста/иконки-спиннера по варианту (единый источник для label и ActivityIndicator)
  const foreground = getForegroundColor(variant, colors);
  // Загрузка не меняет размер кнопки: индикатор встаёт поверх своей иконки, а если
  // иконки нет — поверх подписи. Кнопка, которая при нажатии становилась шире на
  // индикатор, перестраивала тесный ряд группы в столбик.
  const loadingSlot: 'icon' | 'trailing' | 'label' | null = !loading || iconOnly
    ? null
    : icon ? 'icon' : trailingIcon ? 'trailing' : 'label';

  return (
    <Pressable
      ref={ref}
      {...(Platform.OS === 'web' && dataSet ? webDataSetProps(dataSet) : null)}
      {...anchorProps}
      accessibilityRole={linkHref ? 'link' : 'button'}
      accessibilityState={{ disabled: isDisabled, busy: loading, ...(typeof expanded === 'boolean' ? { expanded } : null) }}
      // aria-* понимают и RN, и react-native-web (accessibilityState на web не
      // переводится); undefined атрибут не рисует.
      aria-expanded={expanded}
      aria-busy={loading || undefined}
      accessibilityLabel={accessibilityLabel || label}
      accessibilityHint={accessibilityHint}
      {...(webHint ? { 'aria-describedby': hintId } : null)}
      testID={testID}
      // Загрузка блокирует нажатие, но не выключает элемент: на web `disabled`
      // у сфокусированной <button> сбрасывает фокус на <body>, и человек с
      // клавиатуры после «Показать ещё»/«Отправить» начинает с начала страницы
      // (#3687). На native фокус так не теряется, а RN Pressable переписывает
      // `accessibilityState.disabled` значением `disabled` — там загрузка
      // по-прежнему выключает кнопку, иначе её объявят доступной.
      disabled={Platform.OS === 'web' ? disabled : isDisabled}
      onPress={loading ? undefined : handlePress}
      android_ripple={!isDisabled ? { color: 'rgba(0,0,0,0.12)', borderless: false } : undefined}
      style={({ pressed, hovered }) => [
        styles.base,
        globalFocusStyles.focusable, // ИСПРАВЛЕНИЕ: Добавлен focus-индикатор
        sizeStyles[size],
        iconOnly && styles.iconOnly,
        style,
        variantStyles[variant],
        fullWidth && styles.fullWidth,
        isDisabled && styles.disabled,
        !isDisabled && hovered && Platform.OS === 'web' && variantHoverStyles[variant],
        !isDisabled && pressed && variantPressedStyles[variant],
        !isDisabled && hovered && Platform.OS === 'web' && hoverStyle,
        !isDisabled && pressed && pressedStyle,
        styles.visualShell,
      ]}
    >
      <View style={styles.content}>
        {iconOnly && loading ? <ActivityIndicator size="small" color={foreground} /> : null}
        {iconOnly && !loading && icon ? <View>{icon}</View> : null}
        {!iconOnly && icon && iconPosition === 'left'
          ? <View style={styles.icon}>{loadingSlot === 'icon' ? busySlot(icon, foreground) : icon}</View>
          : null}
        {!iconOnly && (
          <Text
            style={[styles.label, labelSizeStyles[size], { color: foreground }, labelStyle, loadingSlot === 'label' && styles.busyHidden]}
            numberOfLines={labelNumberOfLines}
          >
            {label}
          </Text>
        )}
        {!iconOnly && icon && iconPosition === 'right'
          ? <View style={styles.icon}>{loadingSlot === 'icon' ? busySlot(icon, foreground) : icon}</View>
          : null}
        {!iconOnly && trailingIcon
          ? <View style={styles.trailingIcon}>{loadingSlot === 'trailing' ? busySlot(trailingIcon, foreground) : trailingIcon}</View>
          : null}
        {loadingSlot === 'label' ? busySpinner(foreground) : null}
      </View>
      {webHint ? (
        // RN-web drops accessibilityHint; an explicitly referenced hidden node
        // still supplies the accessible description without changing layout.
        <Text nativeID={hintId} style={styles.accessibilityHint}>{webHint}</Text>
      ) : null}
    </Pressable>
  );
});

ButtonComponent.displayName = 'Button';

/** Индикатор загрузки поверх содержимого слота: место в раскладке он не занимает. */
const busySpinner = (color: string) => (
  <View style={staticStyles.busyOverlay}>
    <ActivityIndicator size="small" color={color} />
  </View>
);

/** Слот иконки во время загрузки: иконка держит размер слота, индикатор — поверх неё. */
const busySlot = (node: React.ReactNode, color: string) => (
  <>
    <View style={staticStyles.busyHidden}>{node}</View>
    {busySpinner(color)}
  </>
);

// Стили визуального «шелла» кнопки не зависят от темы — цвет текста/иконки
// применяется инлайном через getForegroundColor(), а фон/бордер — через variantStyles.
const staticStyles = StyleSheet.create({
  accessibilityHint: { display: 'none' },
  base: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    minHeight: BUTTON_MIN_TARGET, // AND-26: M3 touch target 48dp on Android
    paddingHorizontal: BUTTON_SIZE_METRICS.md.paddingHorizontal,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
    ...Platform.select({
      web: {
        transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        cursor: 'pointer',
        touchAction: 'pan-y',
      } as any,
    }),
  },
  visualShell: {
    // borderRadius задаётся в `base` (radii.md по умолчанию); здесь не дублируем,
    // чтобы caller мог переопределить радиус через `style` (напр. pill).
    ...Platform.select({
      web: {
        backgroundImage: 'none',
      } as any,
    }),
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    // Let the label wrap inside a width-constrained button.
    flexShrink: 1,
    minWidth: 0,
  },
  icon: {
    marginRight: spacing.xs,
  },
  trailingIcon: {
    marginLeft: spacing.xs,
  },
  label: {
    fontSize: BUTTON_SIZE_METRICS.md.fontSize,
    fontWeight: '600',
    textAlign: 'center',
    flexShrink: 1,
    minWidth: 0,
  },
  iconOnly: {
    paddingHorizontal: spacing.sm,
    minWidth: BUTTON_MIN_TARGET,
  },
  disabled: {
    opacity: 0.5,
  },
  busyHidden: {
    opacity: 0,
  },
  busyOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  fullWidth: {
    width: '100%',
  },
});

// Цвет переднего плана (label + spinner) по варианту.
const getForegroundColor = (variant: ButtonVariant, colors: ThemedColors): string => {
  switch (variant) {
    case 'secondary':
    case 'ghost':
    case 'outline':
      return colors.text;
    case 'soft':
    case 'tonal':
      return colors.primaryText;
    case 'danger-outline':
      return colors.danger;
    case 'primary':
    case 'danger':
    default:
      return colors.textOnPrimary;
  }
};

const sizeStyles: Record<ButtonSize, ViewStyle> = {
  sm: {
    // `sizeStyles` применяется ПОСЛЕ `styles.base` и перебивал его floor
    // (AND-26) вниз до 36dp на всех поверхностях, включая Android. Компактность
    // размера `sm` держат горизонтальные/вертикальные паддинги, а не высота.
    minHeight: BUTTON_MIN_TARGET,
    paddingHorizontal: BUTTON_SIZE_METRICS.sm.paddingHorizontal,
    paddingVertical: spacing.xs,
  },
  md: {},
  lg: {
    minHeight: 52,
    paddingHorizontal: BUTTON_SIZE_METRICS.lg.paddingHorizontal,
    paddingVertical: spacing.md,
  },
};

// Размер различим подписью: до этого `sm` и `md` при одинаковой высоте области
// нажатия отличались только полями и на экране выглядели одной и той же кнопкой.
// Поля и кегль шкалы — `BUTTON_SIZE_METRICS`: по ним же `ButtonGroup` считает ширину слова.
const labelSizeStyles: Record<ButtonSize, TextStyle> = {
  sm: { fontSize: BUTTON_SIZE_METRICS.sm.fontSize },
  md: {},
  lg: {},
};

const getVariantStyles = (colors: ThemedColors): Record<ButtonVariant, ViewStyle> => {
  const boxShadows = getBoxShadows(colors);

  return {
    primary: {
      backgroundColor: colors.primary,
      ...Platform.select({
        web: {
          boxShadow: boxShadows.medium,
        },
        default: {
          shadowColor: colors.text,
          shadowOpacity: 0.12,
          shadowOffset: { width: 0, height: 2 },
          shadowRadius: 8,
          elevation: 3,
        },
      }),
    },
    secondary: {
      backgroundColor: colors.surface,
      ...Platform.select({
        web: {
          boxShadow: boxShadows.light,
        },
        default: {
          shadowColor: colors.text,
          shadowOpacity: 0.08,
          shadowOffset: { width: 0, height: 2 },
          shadowRadius: 6,
          elevation: 2,
        },
      }),
    },
    ghost: {
      backgroundColor: 'transparent',
      borderColor: 'transparent',
    },
    danger: {
      backgroundColor: colors.danger,
      ...Platform.select({
        web: {
          boxShadow: boxShadows.medium,
        },
        default: {
          shadowColor: colors.text,
          shadowOpacity: 0.12,
          shadowOffset: { width: 0, height: 2 },
          shadowRadius: 8,
          elevation: 3,
        },
      }),
    },
    outline: {
      backgroundColor: 'transparent',
      borderColor: colors.primary,
      borderWidth: 2,
    },
    soft: {
      backgroundColor: colors.primarySoft,
      borderColor: 'transparent',
    },
    tonal: {
      backgroundColor: colors.backgroundTertiary,
      borderColor: 'transparent',
    },
    'danger-outline': {
      backgroundColor: 'transparent',
      borderColor: colors.danger,
      borderWidth: 2,
    },
  };
};

const getVariantHoverStyles = (colors: ThemedColors): Record<ButtonVariant, ViewStyle> => {
  const boxShadows = getBoxShadows(colors);

  return {
    primary: {
      backgroundColor: colors.primaryDark,
      ...Platform.select({
        web: {
          boxShadow: boxShadows.heavy,
        },
      }),
    },
    secondary: {
      backgroundColor: colors.primaryLight,
      ...Platform.select({
        web: {
          boxShadow: boxShadows.hover,
        },
      }),
    },
    ghost: {
      backgroundColor: colors.primarySoft,
      ...Platform.select({
        web: {},
      }),
    },
    danger: {
      backgroundColor: colors.dangerDark,
      ...Platform.select({
        web: {
          boxShadow: boxShadows.heavy,
        },
      }),
    },
    outline: {
      backgroundColor: colors.primarySoft,
      ...Platform.select({
        web: {},
      }),
    },
    soft: {
      backgroundColor: colors.primaryLight,
      ...Platform.select({
        web: {},
      }),
    },
    tonal: {
      backgroundColor: colors.mutedBackground,
      ...Platform.select({
        web: {},
      }),
    },
    'danger-outline': {
      backgroundColor: colors.dangerLight,
      ...Platform.select({
        web: {},
      }),
    },
  };
};

const getVariantPressedStyles = (colors: ThemedColors): Record<ButtonVariant, ViewStyle> => {
  const boxShadows = getBoxShadows(colors);

  return {
    primary: {
      transform: [{ scale: 0.99 }],
      ...Platform.select<Partial<ViewStyle>>({
        web: {
          // @ts-ignore -- web transform string type conflicts with RN transform array type
          transform: 'translateY(0)',
          boxShadow: boxShadows.light,
        },
      }),
    },
    secondary: {
      transform: [{ scale: 0.99 }],
      ...Platform.select<Partial<ViewStyle>>({
        web: {
          // @ts-ignore -- web transform string type conflicts with RN transform array type
          transform: 'translateY(0)',
        },
      }),
    },
    ghost: {
      transform: [{ scale: 0.99 }],
      ...Platform.select<Partial<ViewStyle>>({
        web: {
          // @ts-ignore -- web transform string type conflicts with RN transform array type
          transform: 'translateY(0)',
        },
      }),
    },
    danger: {
      transform: [{ scale: 0.99 }],
      ...Platform.select<Partial<ViewStyle>>({
        web: {
          // @ts-ignore -- web transform string type conflicts with RN transform array type
          transform: 'translateY(0)',
          boxShadow: boxShadows.light,
        },
      }),
    },
    outline: {
      transform: [{ scale: 0.99 }],
      ...Platform.select<Partial<ViewStyle>>({
        web: {
          // @ts-ignore -- web transform string type conflicts with RN transform array type
          transform: 'translateY(0)',
        },
      }),
    },
    soft: {
      transform: [{ scale: 0.99 }],
    },
    tonal: {
      transform: [{ scale: 0.99 }],
    },
    'danger-outline': {
      transform: [{ scale: 0.99 }],
    },
  };
};

export default memo(ButtonComponent);
