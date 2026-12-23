import { memo, useId, useState } from 'react';
import { Text, Platform } from 'react-native';
import { useThemedColors } from '@/hooks/useTheme';
import RadioPressable from '@/components/ui/RadioPressable';
import SwitchPressable from '@/components/ui/SwitchPressable';
import { FilterOption } from './types';
import FilterCheckbox from './FilterCheckbox';
import FilterRadio from './FilterRadio';
import { useTranslation } from '@/i18n/LocaleProvider';
import { formatInteger } from '@/i18n/format';

interface FilterOptionItemProps {
  option: FilterOption;
  isSelected: boolean;
  isMultiSelect: boolean;
  onPress: () => void;
  styles: any;
  colors: ReturnType<typeof useThemedColors>;
}

const FilterOptionItem = memo(({
  option,
  isSelected,
  isMultiSelect,
  onPress,
  styles,
  colors,
}: FilterOptionItemProps) => {
  const [isHovered, setIsHovered] = useState(false);
  const { t } = useTranslation();
  const countId = useId();
  const count = option.count;
  const countDescription = option.countIsCurrent !== false && typeof count === 'number' && Number.isSafeInteger(count) && count >= 0
    ? t('travel:components.listTravel.filters.FilterOptionItem.matchCount', { count, value: formatInteger(count) }) : undefined;
  // #3722: Space переключает флажок/радио через общие примитивы (RNW сам
  // активирует пробелом только роль button); Enter и указатель — как раньше.
  const rowProps = {
    style: [
      styles.filterOption,
      isSelected && styles.filterOptionSelected,
      Platform.OS === 'web' && isHovered && !isSelected && styles.filterOptionHover,
    ],
    accessibilityLabel: option.name,
    ...(countDescription && Platform.OS === 'web' ? { 'aria-describedby': countId } : {}),
    ...(countDescription && Platform.OS !== 'web' ? { accessibilityHint: countDescription } : {}),
    accessibilityState: { checked: isSelected },
    onHoverIn: () => setIsHovered(true),
    onHoverOut: () => setIsHovered(false),
  };
  const content = (
    <>
      {isMultiSelect ? (
        <FilterCheckbox
          checked={isSelected}
          checkboxStyle={styles.filterCheckboxGlyph}
          checkboxCheckedStyle={styles.filterCheckboxGlyphChecked}
          checkColor={colors.textOnPrimary}
        />
      ) : (
        <FilterRadio
          checked={isSelected}
          radioStyle={styles.radio}
          radioCheckedStyle={styles.radioChecked}
          radioDotStyle={styles.radioDot}
        />
      )}
      <Text
        style={[
          styles.filterOptionText,
          isSelected && styles.filterOptionTextSelected
        ]}
        numberOfLines={Platform.OS === 'web' ? undefined : 1}
      >
        {option.name}
      </Text>
      {typeof option.count === 'number' && option.count > 0 && (
        <Text style={styles.filterOptionCount} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {option.count}
        </Text>
      )}
      {countDescription && Platform.OS === 'web' ? (
        <Text nativeID={countId} aria-hidden style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 }}>
          {countDescription}
        </Text>
      ) : null}
    </>
  );

  return isMultiSelect ? (
    <SwitchPressable {...rowProps} role="checkbox" onToggle={onPress}>{content}</SwitchPressable>
  ) : (
    <RadioPressable {...rowProps} onSelect={onPress}>{content}</RadioPressable>
  );
});

FilterOptionItem.displayName = 'FilterOptionItem';

export default FilterOptionItem;

