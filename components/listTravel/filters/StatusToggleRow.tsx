import { memo } from 'react';
import { Text } from 'react-native';

import SwitchPressable from '@/components/ui/SwitchPressable';
import FilterCheckbox from './FilterCheckbox';
import type { createModernFiltersStyles } from './modernFiltersStyles';

type ModernFiltersStyles = ReturnType<typeof createModernFiltersStyles>;

/**
 * react-native-web 0.21 не форвардит `accessibilityState` и `title` в DOM
 * (whitelist в `modules/forwardedProps`): `aria-checked` и Space даёт
 * `SwitchPressable` (#3722), а подсказка уходит в `accessibilityHint` —
 * единственный канал, который реально доезжает до пользователя (iOS/Android).
 */
interface StatusToggleRowProps {
  label: string;
  /** Пояснение, что именно сужает переключатель: уходит в accessibilityHint. */
  hint?: string;
  checked: boolean;
  onToggle: () => void;
  styles: ModernFiltersStyles;
  checkColor: string;
  testID?: string;
}

/**
 * Строка-переключатель статуса публикации в панели фильтров
 * (черновики / опубликованные / на модерации). Все три взаимоисключающие:
 * onSelect в useListTravelFilters снимает соседние ключи.
 */
const StatusToggleRow = memo(({
  label,
  hint,
  checked,
  onToggle,
  styles,
  checkColor,
  testID,
}: StatusToggleRowProps) => (
  <SwitchPressable
    testID={testID}
    role="checkbox"
    onToggle={onToggle}
    style={({ hovered, pressed }) => [
      styles.moderationRow,
      checked && styles.moderationRowSelected,
      (hovered || pressed) && styles.moderationRowPressed,
    ]}
    accessibilityLabel={label}
    accessibilityHint={hint}
    accessibilityState={{ checked }}
  >
    <FilterCheckbox
      checked={checked}
      checkboxStyle={styles.filterCheckboxGlyph}
      checkboxCheckedStyle={styles.filterCheckboxGlyphChecked}
      checkColor={checkColor}
    />
    <Text style={[styles.moderationLabel, checked && styles.moderationLabelSelected]}>
      {label}
    </Text>
  </SwitchPressable>
));

StatusToggleRow.displayName = 'StatusToggleRow';

export default StatusToggleRow;
