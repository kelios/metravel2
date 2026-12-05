import type { KeyboardEvent } from 'react';
import { Platform, Pressable, type PressableProps } from 'react-native';

export type SwitchPressableProps = Omit<PressableProps, 'onPress' | 'accessibilityRole'> & {
  onToggle: () => void;
  /** `switch` по умолчанию; `checkbox` — для флажков с той же клавиатурной моделью. */
  role?: 'switch' | 'checkbox';
};

/**
 * RNW активирует Pressable пробелом только для роли `button` (`isValidKeyPress`
 * в PressResponder), поэтому переключатель с ролью `switch`/`checkbox` реагирует
 * лишь на Enter. Пара к `RadioPressable`: Space переключает один раз и не
 * прокручивает страницу; Enter и указатель остаются за RNW.
 */
export default function SwitchPressable({ onToggle, disabled, role = 'switch', ...props }: SwitchPressableProps) {
  const webKeyboardProps = Platform.OS === 'web' ? {
    'aria-checked': props.accessibilityState?.checked,
    onKeyDown: ((event: KeyboardEvent<HTMLElement>) => {
      if (disabled || (event.key !== ' ' && event.key !== 'Spacebar')) return;
      if (event.target !== event.currentTarget || event.currentTarget.ownerDocument.activeElement !== event.currentTarget) return;
      event.preventDefault();
      if (!event.repeat) onToggle();
    }) as unknown as NonNullable<PressableProps['onKeyDown']>,
  } : {};

  return (
    <Pressable
      {...props}
      disabled={disabled}
      accessibilityRole={role}
      onPress={onToggle}
      {...webKeyboardProps}
    />
  );
}
