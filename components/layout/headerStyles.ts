import { Platform, StyleSheet } from 'react-native';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import type { ThemedColors } from '@/hooks/useTheme';

const PANEL_RADIUS = DESIGN_TOKENS.radii.lg;
const CONTROL_RADIUS = DESIGN_TOKENS.radii.sm;

/**
 * Shared styles for header components.
 * Eliminates duplication across AccountMenu, DesktopAccountSection, MobileAccountSection.
 */

export const createAnchorStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    anchor: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      paddingVertical: 7,
      paddingHorizontal: 12,
      borderRadius: CONTROL_RADIUS,
      maxWidth: 220,
      minHeight: 44,
      minWidth: 44,
      // #1879: у View в RNW `flexShrink` по умолчанию 0, поэтому якорь не
      // сжимался и в локалях с длинным «Войти» раздвигал фиксированный слот
      // аккаунта, уводя переключатель языка влево. Теперь лишнее забирает сам
      // якорь: `anchorText` уже с `numberOfLines={1}` и даёт многоточие.
      flexShrink: 1,
      gap: 6,
      borderWidth: 1,
      borderColor: colors.borderLight,
      ...(Platform.OS === 'web'
        ? ({
            cursor: 'pointer',
            transition:
              'background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease',
          } as any)
        : null),
    },
    anchorHover: {
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.border,
      ...(Platform.OS === 'web'
        ? ({
            boxShadow:
              (colors.boxShadows as any)?.hover ?? DESIGN_TOKENS.shadows.hover,
          } as any)
        : null),
    },
  });

export const createAvatarStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    avatarSlot: {
      width: 24,
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    avatar: {
      width: 24,
      height: 24,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    anchorText: {
      fontSize: 14,
      color: colors.text,
      fontWeight: '600',
      flexShrink: 1,
    },
    chevronSlot: {
      width: 18,
      height: 18,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
  });

export const createCtaLoginStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    ctaLoginButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 8,
      paddingHorizontal: 16,
      borderRadius: CONTROL_RADIUS,
      backgroundColor: colors.primary,
      minHeight: 44,
      ...(Platform.OS === 'web'
        ? ({
            cursor: 'pointer',
            transition: 'background-color 160ms ease',
          } as any)
        : null),
    },
    // #3573: без подъёма translateY — «Войти» теперь левая половина split-кнопки,
    // и сдвиг одной половины разрывал бы шов со стрелкой меню.
    ctaLoginButtonHover: {
      backgroundColor: colors.primaryDark,
    },
    ctaLoginText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textOnPrimary,
    },
    ctaLoginIconSlot: {
      width: 16,
      height: 16,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    // #3573: у гостя один вход — кнопка «Войти» со стрелкой меню справа вместо
    // отдельного якоря «Гость». Левая часть — ссылка на вход, правая — меню
    // (разделы, тема, документы), которое раньше открывал «Гость».
    ctaLoginButtonSplit: {
      borderTopRightRadius: 0,
      borderBottomRightRadius: 0,
      paddingRight: 12,
    },
    ctaMenuToggle: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 44,
      minWidth: 44,
      paddingHorizontal: 12,
      backgroundColor: colors.primary,
      borderTopRightRadius: CONTROL_RADIUS,
      borderBottomRightRadius: CONTROL_RADIUS,
      borderLeftWidth: 1,
      borderLeftColor: colors.primaryDark,
      ...(Platform.OS === 'web'
        ? ({ cursor: 'pointer', transition: 'background-color 160ms ease' } as any)
        : null),
    },
    ctaMenuToggleHover: {
      backgroundColor: colors.primaryDark,
    },
  });

export const createMenuStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    menuContent: {
      backgroundColor: colors.surface,
      borderRadius: PANEL_RADIUS,
      paddingVertical: 8,
      minWidth: 288,
      maxWidth: 340,
      borderColor: colors.borderLight,
      borderWidth: 1,
      ...(Platform.OS === 'web'
        ? ({
            marginTop: 6,
            boxShadow:
              (colors.boxShadows as any)?.modal ??
              '0 18px 40px rgba(17, 24, 39, 0.16), 0 6px 14px rgba(17, 24, 39, 0.10)',
          } as any)
        : DESIGN_TOKENS.shadowsNative.light),
    },
    sectionTitle: {
      paddingHorizontal: 12,
      paddingTop: 8,
      paddingBottom: 4,
      fontSize: 11,
      letterSpacing: 0,
      textTransform: 'uppercase',
      color: colors.textMuted,
      fontWeight: '600',
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 8,
      marginHorizontal: 8,
      borderRadius: CONTROL_RADIUS,
      ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
    },
    sectionHeaderActive: {
      backgroundColor: colors.surfaceMuted,
    },
    sectionHeaderText: {
      fontSize: 11,
      letterSpacing: 0,
      textTransform: 'uppercase',
      color: colors.textMuted,
      fontWeight: '700',
      flex: 1,
      textAlign: 'left',
    },
    sectionDivider: {
      height: 1,
      backgroundColor: colors.borderLight,
      marginVertical: 4,
      marginHorizontal: 12,
    },
    themeSection: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      // Два ряда: светлая/тёмная/авто и праздничное оформление (#2376).
      gap: 10,
    },
    menuItem: {
      borderRadius: CONTROL_RADIUS,
      marginHorizontal: 8,
      minHeight: 44,
      justifyContent: 'center',
    },
    menuItemTitle: {
      fontSize: 15,
      color: colors.text,
      fontWeight: '500',
    },
    menuItemTitleStrong: {
      fontSize: 15,
      color: colors.text,
      fontWeight: '600',
    },
  });

export const createIconSlotStyles = () =>
  StyleSheet.create({
    iconSlot16: {
      width: 16,
      height: 16,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    iconSlot18: {
      width: 18,
      height: 18,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    iconSlot20: {
      width: 20,
      height: 20,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    iconSlot24: {
      width: 24,
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
  });

export const createUnreadBadgeStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    badge: {
      position: 'absolute',
      top: -4,
      right: -6,
      backgroundColor: colors.primary,
      borderRadius: 8,
      minWidth: 16,
      height: 16,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
    },
    badgeText: {
      color: colors.textOnPrimary,
      fontSize: 10,
      fontWeight: '700',
    },
  });
