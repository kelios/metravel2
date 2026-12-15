import { memo, useEffect, useId, useState } from 'react';
import { Platform, Text, TextInput, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { useTranslation } from '@/i18n/LocaleProvider';
import type { useThemedColors } from '@/hooks/useTheme';
import { CATALOG_YEAR_MIN, getCatalogYearMax, normalizeCatalogYear } from '@/components/listTravel/utils/catalogYear';
import type { createModernFiltersStyles } from './modernFiltersStyles';

type ModernFiltersStyles = ReturnType<typeof createModernFiltersStyles>;

interface YearFilterInputProps {
  year?: string | number;
  onYearChange: (value: string | undefined) => void;
  styles: ModernFiltersStyles;
  colors: ReturnType<typeof useThemedColors>;
}

// Keep the draft separate from applied catalog state. An invalid edit must
// neither change the query nor disappear when focus leaves the field.
const YearFilterInput = memo(({ year, onYearChange, styles, colors }: YearFilterInputProps) => {
  const { t } = useTranslation();
  const errorId = useId();
  const appliedYear = year ? String(year) : '';
  const [draft, setDraft] = useState(appliedYear);
  const [focused, setFocused] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const invalid = Boolean(draft && (attempted || draft.length === 4) && !normalizeCatalogYear(draft));

  useEffect(() => {
    setDraft(appliedYear);
    setAttempted(false);
  }, [appliedYear]);

  const handleChangeText = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, '').slice(0, 4);
    setDraft(cleaned);
    setAttempted(false);
    if (!cleaned) {
      if (appliedYear) onYearChange(undefined);
      return;
    }
    const nextYear = normalizeCatalogYear(cleaned);
    if (nextYear && nextYear !== appliedYear) onYearChange(nextYear);
  };

  return (
    <View style={[styles.filterGroup, styles.filterGroupLast, styles.yearGroup]}>
      <View style={styles.yearInlineRow}>
        <View style={styles.yearLabelContainer}>
          <Feather name="calendar" size={16} color={colors.textSecondary} />
          <Text style={styles.yearLabel}>{t('travel:components.listTravel.ModernFilters.god_ad7f26e4')}</Text>
        </View>
        <TextInput
          value={draft}
          onChangeText={handleChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            setAttempted(true);
          }}
          onSubmitEditing={() => setAttempted(true)}
          placeholder={t('travel:components.listTravel.ModernFilters.anyYearPlaceholder')}
          placeholderTextColor={colors.textMuted}
          keyboardType="numeric"
          maxLength={4}
          style={[styles.yearInput, focused && styles.yearInputFocused]}
          accessibilityLabel={t('travel:components.listTravel.ModernFilters.filtr_po_godu_95020f4a')}
          {...(Platform.OS === 'web' && invalid ? { 'aria-invalid': true, 'aria-describedby': errorId } : {})}
        />
      </View>
      {invalid && (
        <View nativeID={errorId} accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.yearGroupContent}>
          <Text style={{ color: colors.dangerDark }}>
            {t('travel:components.listTravel.ModernFilters.yearInvalidRange', { min: CATALOG_YEAR_MIN, max: getCatalogYearMax() })}
          </Text>
          {appliedYear ? (
            <Text style={{ color: colors.textSecondary }}>
              {t('travel:components.listTravel.ModernFilters.yearAppliedResult', { year: appliedYear })}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
});

YearFilterInput.displayName = 'YearFilterInput';

export default YearFilterInput;
