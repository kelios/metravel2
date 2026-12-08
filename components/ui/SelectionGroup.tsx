import { useMemo, type ComponentProps, type KeyboardEvent } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ViewStyle } from 'react-native';
import { useThemedColors } from '@/hooks/useTheme';

export interface SelectionOption<T extends string | number> {
  value: T;
  label: string;
}

interface SelectionGroupProps<T extends string | number> {
  options: SelectionOption<T>[] | T[];
  value: T;
  onChange: (value: T) => void;
  style?: ViewStyle;
  itemStyle?: ViewStyle;
  webLabelledBy?: string;
}

/** Navigation for an explicit web radiogroup. Keep modal Tab/focus handling outside it. */
export function handleWebRadioGroupKeyDown(event: KeyboardEvent<HTMLElement>) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const group = event.currentTarget;
  const radios = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]:not([aria-disabled="true"])'))
    .filter(radio => radio.closest('[role="radiogroup"]') === group);
  const index = radios.indexOf(event.target as HTMLElement);
  if (index < 0) return;

  let next: number;
  switch (event.key) {
    case 'ArrowRight':
    case 'ArrowDown':
      next = (index + 1) % radios.length;
      break;
    case 'ArrowLeft':
    case 'ArrowUp':
      next = (index + radios.length - 1) % radios.length;
      break;
    case 'Home':
      next = 0;
      break;
    case 'End':
      next = radios.length - 1;
      break;
    case ' ':
      next = index;
      break;
    default:
      return;
  }
  event.preventDefault();
  event.stopPropagation();
  radios[next].focus();
  radios[next].click();
}

// React Native types View's callback as a native event, but its web implementation
// forwards the DOM keyboard event unchanged. Never attach this adapter on native.
export const handleWebViewRadioGroupKeyDown: NonNullable<ComponentProps<typeof View>['onKeyDown']> =
  event => handleWebRadioGroupKeyDown(event as unknown as KeyboardEvent<HTMLElement>);

export function SelectionGroup<T extends string | number>({
  options,
  value,
  onChange,
  style,
  itemStyle,
  webLabelledBy,
}: SelectionGroupProps<T>) {
  const colors = useThemedColors();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const normalizedOptions: SelectionOption<T>[] = useMemo(() => {
    return options.map((opt) => {
      if (typeof opt === 'object' && 'value' in opt) {
        return opt;
      }
      return { value: opt, label: String(opt) };
    });
  }, [options]);

  const webRadio = Platform.OS === 'web' && Boolean(webLabelledBy);
  const tabStop = normalizedOptions.find(option => option.value === value) ?? normalizedOptions[0];
  return (
    <View
      style={[styles.container, style]}
      {...(webRadio ? { role: 'radiogroup' as const, 'aria-labelledby': webLabelledBy, onKeyDown: handleWebViewRadioGroupKeyDown } : {})}
    >
      {normalizedOptions.map((option) => {
        const isActive = value === option.value;
        return (
          <Pressable
            key={String(option.value)}
            style={[
              styles.item,
              isActive && styles.itemActive,
              itemStyle,
            ]}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: isActive }}
            accessibilityLabel={option.label}
            {...(webRadio ? { 'aria-checked': isActive, tabIndex: option === tabStop ? 0 : -1 } : {})}
          >
            <Text
              style={[
                styles.text,
                isActive && styles.textActive,
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const createStyles = (colors: any) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  item: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.backgroundSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    // Пилюля выбора сама является тач-таргетом, поэтому её собственный размер
    // не может быть ниже принятого floor 44dp (#1297).
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  text: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textMuted,
  },
  textActive: {
    color: colors.textOnPrimary,
  },
});
