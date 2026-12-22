import { useMemo, type ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { globalFocusStyles } from '@/styles/globalFocus';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { Body, Heading } from '@/components/ui/Typography';
import { useIsScreenHeaderMobile } from '@/components/layout/ScreenHeaderContext';
import { translate as i18nT } from '@/i18n'
import { SCREEN_HEADER_DESKTOP_PROPS } from '@/utils/webProps'


type FeatherIconName = ComponentProps<typeof Feather>['name'];

export type ProfileCollectionBreadcrumb = {
  label: string;
  path?: string;
  icon?: FeatherIconName;
};

/**
 * Шапка кабинетной коллекции на desktop: заголовок, «Назад», «Очистить». На
 * телефоне молчит — строку «←» + заголовок + «⋯» там рисует `HeaderContextBar`
 * по декларации `useScreenHeader` самого экрана (#2099), «Назад» ровно один.
 */
type Props = {
  title: string;
  titleLevel?: 1 | 2;
  subtitle?: string;
  onBackPress: () => void;
  breadcrumbs?: ProfileCollectionBreadcrumb[];
  onBreadcrumbPress?: (path: string) => void;
  showClearButton?: boolean;
  onClearPress?: () => void;
  clearAccessibilityLabel?: string;
  clearButtonText?: string;
  /**
   * Icon-only кнопка очистки (без текстовой подписи) — для экранов, где текст
   * дублирует уже видимую идентичность (напр. /history).
   */
  compactClear?: boolean;
  backAccessibilityLabel?: string;
  /**
   * Компактная шапка для экранов с тяжёлым контентом под ней (календарь):
   * на телефоне держит заголовок и кнопку «Назад» в одной строке,
   * скрывает подзаголовок и поджимает вертикальные паддинги — чтобы под
   * фиксированной шапкой сразу был виден контент (правило «шапка ≤20%»).
   */
  dense?: boolean;
};

export default function ProfileCollectionHeader({
  title,
  titleLevel = 2,
  subtitle = i18nT('profile:components.profile.ProfileCollectionHeader.profil_17d20d76'),
  onBackPress,
  breadcrumbs,
  onBreadcrumbPress,
  showClearButton = false,
  onClearPress,
  clearAccessibilityLabel = i18nT('profile:components.profile.ProfileCollectionHeader.ochistit_585aebf5'),
  clearButtonText = i18nT('profile:components.profile.ProfileCollectionHeader.ochistit_585aebf5'),
  compactClear = false,
  backAccessibilityLabel = i18nT('profile:components.profile.ProfileCollectionHeader.nazad_1a2cc10a'),
  dense = false,
}: Props) {
  const colors = useThemedColors();
  const { isPhone } = useResponsive();
  const isScreenHeaderMobile = useIsScreenHeaderMobile();
  const stackOnPhone = isPhone && !dense;
  const visibleBreadcrumbs = breadcrumbs ?? [];
  const styles = useMemo(
    () =>
      StyleSheet.create({
        header: {
          paddingHorizontal: 16,
          paddingTop: dense ? 6 : 8,
          paddingBottom: dense ? 4 : 6,
        },
        headerRow: {
          flexDirection: stackOnPhone ? 'column' : 'row',
          alignItems: stackOnPhone ? 'stretch' : 'flex-end',
          justifyContent: 'space-between',
          gap: 8,
        },
        headerTitleBlock: {
          flexGrow: 1,
          flexShrink: stackOnPhone ? 0 : 1,
          flexBasis: stackOnPhone ? 'auto' : 0,
        },
        breadcrumbRow: {
          flexDirection: 'row',
          alignItems: 'center',
          flexWrap: 'wrap',
          marginBottom: dense ? 4 : 6,
          minHeight: 20,
        },
        breadcrumbSegment: {
          flexDirection: 'row',
          alignItems: 'center',
        },
        breadcrumbItem: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: DESIGN_TOKENS.spacing.xs,
          paddingHorizontal: DESIGN_TOKENS.spacing.xs,
          borderRadius: DESIGN_TOKENS.radii.sm,
          minHeight: 44,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: 'transparent',
        },
        breadcrumbItemInteractive: {
          ...(Platform.OS === 'web' ? { cursor: 'pointer' } as any : {}),
        },
        breadcrumbItemLast: {
          backgroundColor: colors.backgroundSecondary,
          borderColor: colors.borderLight,
        },
        breadcrumbItemPressed: {
          opacity: 0.7,
          backgroundColor: colors.surfaceMuted,
        },
        breadcrumbSeparator: {
          marginHorizontal: DESIGN_TOKENS.spacing.xs,
        },
        breadcrumbLabel: {
          fontSize: 13,
          color: colors.textMuted,
          fontWeight: '500',
        },
        breadcrumbLabelLast: {
          color: colors.text,
          fontWeight: '600',
        },
        headerActions: {
          alignSelf: 'auto',
        },
        title: {
          fontSize: 18,
          fontWeight: '700',
          lineHeight: 24,
          color: colors.text,
        },
        subtitle: {
          marginTop: 4,
          fontSize: 13,
          color: colors.textMuted,
        },
        clearLabel: {
          color: colors.danger,
        },
        // Web-hover `ghost` заливает primarySoft (Button.tsx:330) — под красной
        // подписью это брендовый тон. Перекрываем мягким danger-фоном.
        clearHover: {
          backgroundColor: colors.dangerSoft,
        },
      }),
    [colors, dense, stackOnPhone]
  );

  if (isScreenHeaderMobile) return null;

  return (
    <View style={styles.header} {...SCREEN_HEADER_DESKTOP_PROPS}>
      {visibleBreadcrumbs.length > 0 && (
        <View
          style={styles.breadcrumbRow}
          {...(Platform.OS === 'web' ? ({ role: 'navigation', 'aria-label': i18nT('profile:components.profile.ProfileCollectionHeader.breadcrumb_ea080886') } as any) : {})}
        >
          {visibleBreadcrumbs.map((item, index) => {
            const isLast = index === visibleBreadcrumbs.length - 1;
            const isInteractive = Boolean(item.path && !isLast && onBreadcrumbPress);

            return (
              <View key={`${item.path ?? item.label}-${index}`} style={styles.breadcrumbSegment}>
                {index > 0 && (
                  <Feather
                    name="chevron-right"
                    size={14}
                    color={colors.textMuted}
                    style={styles.breadcrumbSeparator}
                  />
                )}
                <Pressable
                  onPress={() => {
                    if (!item.path || isLast || !onBreadcrumbPress) return;
                    onBreadcrumbPress(item.path);
                  }}
                  disabled={!isInteractive}
                  accessibilityRole="button"
                  accessibilityLabel={isLast ? i18nT('profile:components.profile.ProfileCollectionHeader.tekuschaya_stranitsa_value1_8269506d', { value1: item.label }) : i18nT('profile:components.profile.ProfileCollectionHeader.pereyti_na_value1_c52f60b9', { value1: item.label })}
                  {...(Platform.OS === 'web' && isLast ? ({ 'aria-current': 'page' } as any) : {})}
                  style={({ pressed }) => [
                    styles.breadcrumbItem,
                    isInteractive && styles.breadcrumbItemInteractive,
                    isLast && styles.breadcrumbItemLast,
                    pressed && isInteractive && styles.breadcrumbItemPressed,
                    globalFocusStyles.focusable,
                  ]}
                >
                  {item.icon ? <Feather name={item.icon} size={13} color={colors.textMuted} /> : null}
                  <Text
                    style={[styles.breadcrumbLabel, isLast && styles.breadcrumbLabelLast]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}

      <View style={styles.headerRow}>
        <View style={styles.headerTitleBlock}>
          <Heading level={titleLevel} style={styles.title}>{title}</Heading>
          {!dense && <Body variant="small" muted style={styles.subtitle}>{subtitle}</Body>}
        </View>

        {/* Действия шапки стоят в ряду с заголовком и не должны отнимать у него ширину. */}
        <ButtonGroup fill={false} style={styles.headerActions}>
          <Button
            label={i18nT('profile:components.profile.ProfileCollectionHeader.nazad_1a2cc10a')}
            onPress={onBackPress}
            variant="secondary"
            icon={<Feather name="arrow-left" size={16} color={colors.primaryDark} />}
            accessibilityLabel={backAccessibilityLabel}
          />

          {/* Очистка коллекции — второстепенное разрушающее действие: ghost без
              заливки и рамки, вес несёт только красная подпись с корзиной
              (#1670). Подтверждение удаления остаётся на стороне вызывающего. */}
          {showClearButton && typeof onClearPress === 'function' && (
            <Button
              label={clearButtonText}
              onPress={onClearPress}
              variant="ghost"
              size={compactClear ? 'md' : undefined}
              iconOnly={compactClear}
              icon={<Feather name="trash-2" size={16} color={colors.danger} />}
              labelStyle={styles.clearLabel}
              hoverStyle={styles.clearHover}
              accessibilityLabel={clearAccessibilityLabel}
            />
          )}
        </ButtonGroup>
      </View>
    </View>
  );
}
