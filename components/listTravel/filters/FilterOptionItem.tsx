import { memo, useState } from 'react';
import { Text, Platform } from 'react-native';
import { useThemedColors } from '@/hooks/useTheme';
import RadioPressable from '@/components/ui/RadioPressable';
import SwitchPressable from '@/components/ui/SwitchPressable';
import { FilterOption } from './types';
import FilterCheckbox from './FilterCheckbox';
import FilterRadio from './FilterRadio';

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
  // #3722: Space переключает флажок/радио через общие примитивы (RNW сам
  // активирует пробелом только роль button); Enter и указатель — как раньше.
  const rowProps = {
    style: [
      styles.filterOption,
      isSelected && styles.filterOptionSelected,
      Platform.OS === 'web' && isHovered && !isSelected && styles.filterOptionHover,
    ],
    accessibilityLabel: option.name,
    accessibilityState: { checked: isSelected },
    onHoverIn: () => setIsHovered(true),
    onHoverOut: () => setIsHovered(false),
  };
  const content = (
    <>
      {isMultiSelect ? (
        <FilterCheckbox
          checked={isSelected}
          checkboxStyle={styles.checkbox}
          checkboxCheckedStyle={styles.checkboxChecked}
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
        <Text style={styles.filterOptionCount}>
          {option.count}
        </Text>
      )}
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

