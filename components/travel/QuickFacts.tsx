/**
 * Компонент QuickFacts - быстрые факты о путешествии
 * Показывает ключевую информацию: дата, длительность, страна, категории
 * ✅ РЕДИЗАЙН: Поддержка темной темы + компактный дизайн
 */

import React, { useEffect, useLayoutEffect, useMemo } from 'react';
import { View, Text, StyleSheet, Pressable, Platform, useWindowDimensions } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import TravelCompanionBadges, { travelCompanionBadges } from '@/components/ui/TravelCompanionBadges';
import type { Travel } from '@/types/types';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { METRICS } from '@/constants/layout';
import { useThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import { travelCountryLabel, travelMonthLabel } from '@/utils/travelReferenceLabels'
import { formatDays } from '@/utils/pluralize'
import { getTravelQuickFactCategories } from './travelQuickFactCategories'
import { usePointListCategoryDictionaryModel } from './hooks/usePointListCategoryDictionaryModel'


const isWeb = Platform.OS === 'web' || typeof document !== 'undefined';

const getWebA11yProps = (label?: string, role?: string) => {
  if (!isWeb) {
    return {};
  }
  const webProps: { role?: string; 'aria-label'?: string } = {};
  if (role) {
    webProps.role = role;
  }
  if (label) {
    webProps['aria-label'] = label;
  }
  return webProps;
};

const SafeView = ({
  children,
  accessibilityLabel,
  accessibilityRole,
  ...props
}: React.ComponentProps<typeof View>) => {
  const webA11yProps = getWebA11yProps(accessibilityLabel, accessibilityRole);
  return (
    <View
      {...props}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      {...(webA11yProps as any)}
    >
      {React.Children.map(children, (child) => (typeof child === 'string' ? <Text>{child}</Text> : child))}
    </View>
  );
};

interface QuickFactsProps {
  travel: Travel;
  onCategoryPress?: (category: string) => void;
  filterCategoriesById?: boolean;
  onInitialDictionaryReady?: () => void;
}

function QuickFacts({ travel, onCategoryPress, filterCategoriesById = false, onInitialDictionaryReady }: QuickFactsProps) {
  const { width } = useWindowDimensions();
  const isMobile = width < METRICS.breakpoints.tablet;
  const colors = useThemedColors(); // ✅ РЕДИЗАЙН: Темная тема
  const styles = useMemo(() => createStyles(colors), [colors]);

  // Извлекаем данные о путешествии
  const locale = useLocaleRevision();
  const monthName = travelMonthLabel(travel.monthName || '', locale);
  const year = travel && (travel as any).year != null ? String((travel as any).year) : '';
  const numberDays = travel && (travel as any).number_days != null 
    ? Number((travel as any).number_days) 
    : null;
  const countryName = travelCountryLabel(travel.countryName || '', travel.countryCode, locale);
  
  const useCategoryIds = filterCategoriesById && Boolean(onCategoryPress);
  const { categoryIdToName, initialDictionarySettled } = usePointListCategoryDictionaryModel(useCategoryIds);
  const categories = useMemo(
    () => getTravelQuickFactCategories(travel, useCategoryIds ? categoryIdToName : undefined),
    [travel, categoryIdToName, useCategoryIds],
  );

  // The hero mounts its real facts/actions under the measured skeleton. Reveal
  // the exact committed dictionary frame, not the initial legacy labels. Slow
  // or failed dictionaries must never block the actual actions indefinitely.
  useLayoutEffect(() => {
    if (initialDictionarySettled) onInitialDictionaryReady?.();
  }, [initialDictionarySettled, onInitialDictionaryReady]);
  useEffect(() => {
    if (!onInitialDictionaryReady || initialDictionarySettled) return;
    const timeout = setTimeout(onInitialDictionaryReady, 1000);
    return () => clearTimeout(timeout);
  }, [initialDictionarySettled, onInitialDictionaryReady]);

  // Форматируем дату
  const whenLine = [monthName, year].filter(Boolean).join(' ');
  
  // Форматируем длительность
  const daysText = numberDays != null && Number.isFinite(numberDays)
    ? formatDays(numberDays) || null
    : null;

  const badges = travelCompanionBadges(travel.companions);
  // Если нет данных, не показываем компонент
  if (!whenLine && !daysText && !countryName && categories.length === 0 && !badges.length) {
    return null;
  }

  const factItems: React.ReactNode[] = [];
  const iconSize = Platform.select({ default: 13, web: 14 });
  const iconColor = colors.textMuted;

  if (whenLine) {
    factItems.push(
      <SafeView key="when" style={styles.factItem}>
        <Feather name="calendar" size={iconSize} color={iconColor} />
        <Text style={styles.factText}>{whenLine}</Text>
      </SafeView>
    );
  }
  if (daysText) {
    factItems.push(
      <SafeView key="days" style={styles.factItem}>
        <Feather name="clock" size={iconSize} color={iconColor} />
        <Text style={styles.factText}>{daysText}</Text>
      </SafeView>
    );
  }
  if (countryName) {
    factItems.push(
      <SafeView key="country" style={styles.factItem}>
        <Feather name="map-pin" size={iconSize} color={iconColor} />
        <Text style={styles.factText}>{countryName}</Text>
      </SafeView>
    );
  }

  return (
    <SafeView 
      style={[
        styles.container,
        isMobile && styles.containerMobile,
      ]}
      accessibilityLabel={i18nT('travel:components.travel.QuickFacts.klyuchevaya_informatsiya_o_puteshestvii_353cd257')}
    >
      {factItems}
      <TravelCompanionBadges badges={badges} color={colors.textSecondary} />

      {/* Метка и чипы — один переносимый поток: чипы не уходят отдельной
          колонкой справа от метки, а продолжают её строку. */}
      {categories.length > 0 && (
        <SafeView style={styles.categoriesContainer}>
          <SafeView style={styles.categoriesHeader}>
            <Feather name="tag" size={iconSize} color={iconColor} />
            <Text style={styles.categoriesLabel}>{i18nT('travel:components.travel.QuickFacts.kategorii_074cf050')}</Text>
          </SafeView>
          {categories.map(({ id, label }) => {
            const filterValue = useCategoryIds ? id : label;
            const canFilter = Boolean(onCategoryPress && filterValue);
            const categoryRole = canFilter ? 'button' : 'text';
            const categoryLabel = i18nT('travel:components.travel.QuickFacts.kategoriya_value1_3e381353', { value1: label });
            const webA11yProps = getWebA11yProps(categoryLabel, categoryRole);

            return (
              <Pressable
                key={id ? `id:${id}` : `name:${label}`}
                onPress={filterValue ? () => onCategoryPress?.(filterValue) : undefined}
                style={({ hovered }) => [
                  styles.categoryTag,
                  canFilter && Platform.OS === 'web' && styles.webCategoryTarget,
                  hovered && canFilter && styles.categoryTagHovered,
                ]}
                disabled={!canFilter}
                accessibilityRole={categoryRole}
                accessibilityLabel={categoryLabel}
                accessibilityHint={canFilter ? i18nT('travel:components.travel.QuickFacts.filtruet_puteshestviya_po_etoy_kategorii_e6c229bd') : undefined}
                {...(webA11yProps as any)}
              >
              <Text style={styles.categoryText}>{label}</Text>
              </Pressable>
            );
          })}
        </SafeView>
      )}
    </SafeView>
  );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
  // Факты — справка, а не кнопки: иконка + текст без рамки, чтобы строка меты
  // не спорила с рядом действий под ней. Рамку сохраняют только категории —
  // они кликабельны.
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    flexShrink: 1,
    maxWidth: '100%',
    columnGap: DESIGN_TOKENS.spacing.md,
    rowGap: DESIGN_TOKENS.spacing.xs,
    paddingVertical: DESIGN_TOKENS.spacing.xs,
    paddingHorizontal: 0,
    backgroundColor: 'transparent',
  },
  containerMobile: {
    columnGap: DESIGN_TOKENS.spacing.sm,
  },
  factItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    minHeight: 24,
  },
  factText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
    letterSpacing: 0,
    lineHeight: 18,
  },
  categoriesContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    flexShrink: 1,
    maxWidth: '100%',
    gap: 6,
  },
  categoriesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 24,
  },
  categoriesLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textMuted,
    letterSpacing: 0,
  },
  categoryTag: {
    backgroundColor: colors.surface,
    paddingHorizontal: Platform.select({
      default: 10,
      web: 12,
    }),
    paddingVertical: Platform.select({
      default: 4,
      web: 5,
    }),
    borderRadius: DESIGN_TOKENS.radii.sm,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderStyle: 'solid',
    minHeight: Platform.select({
      default: 26,
      web: 28,
    }),
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
        transition: 'background-color 0.2s ease, border-color 0.2s ease, transform 0.15s ease, box-shadow 0.2s ease' as any,
      },
    }),
  },
  webCategoryTarget: {
    minHeight: DESIGN_TOKENS.touchTarget.minHeight,
    minWidth: DESIGN_TOKENS.touchTarget.minWidth,
    maxWidth: '100%',
  },
  // Наведение мыши на кликабельную категорию — состояние `hovered` у Pressable:
  // ключ-псевдокласс в StyleSheet react-native-web компилирует в битое правило (#2036).
  categoryTagHovered: {
    borderColor: colors.primary,
    transform: [{ translateY: -1 }],
    ...Platform.select({ web: { boxShadow: colors.boxShadows.hover } }),
  },
  categoryText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.text,
    letterSpacing: 0,
    lineHeight: 16,
  },
});

export default React.memo(QuickFacts);
