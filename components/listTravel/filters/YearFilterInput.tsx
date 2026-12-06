import { memo, useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { translate as i18nT } from '@/i18n';
import type { useThemedColors } from '@/hooks/useTheme';
import { normalizeCatalogYear } from '@/components/listTravel/utils/catalogYear';
import type { createModernFiltersStyles } from './modernFiltersStyles';

type ModernFiltersStyles = ReturnType<typeof createModernFiltersStyles>;

interface YearFilterInputProps {
  year?: string | number;
  onYearChange: (value: string | undefined) => void;
  styles: ModernFiltersStyles;
  colors: ReturnType<typeof useThemedColors>;
}

/**
 * #3723: поле держит набранный текст у себя, а наружу (выдача, адрес, чип)
 * отдаёт только допустимый полный год или очистку. Пока набрано «202» или
 * «9999», условие каталога остаётся прежним; уход из поля возвращает в него
 * действующий год.
 */
const YearFilterInput = memo(({ year, onYearChange, styles, colors }: YearFilterInputProps) => {
  const appliedYear = year ? String(year) : '';
  const [draft, setDraft] = useState(appliedYear);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    setDraft(appliedYear);
  }, [appliedYear]);

  const handleChangeText = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, '').slice(0, 4);
    setDraft(cleaned);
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
          <Text style={styles.yearLabel}>{i18nT('travel:components.listTravel.ModernFilters.god_ad7f26e4')}</Text>
        </View>
        <TextInput
          value={draft}
          onChangeText={handleChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            setDraft(appliedYear);
          }}
          placeholder={i18nT('travel:components.listTravel.ModernFilters.anyYearPlaceholder')}
          placeholderTextColor={colors.textMuted}
          keyboardType="numeric"
          maxLength={4}
          style={[styles.yearInput, focused && styles.yearInputFocused]}
          accessibilityLabel={i18nT('travel:components.listTravel.ModernFilters.filtr_po_godu_95020f4a')}
        />
      </View>
    </View>
  );
});

YearFilterInput.displayName = 'YearFilterInput';

export default YearFilterInput;
