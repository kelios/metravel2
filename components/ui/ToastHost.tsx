import React, { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, Text, StyleSheet, View } from 'react-native';
import Toast, { BaseToast, ErrorToast, InfoToast, SuccessToast } from 'react-native-toast-message';

import { useNativeBottomOverlayInset } from '@/components/layout/useNativeBottomOverlayInset';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { MODERN_MATTE_PALETTE } from '@/constants/modernMattePalette';
import { toastBottomOffset, type ToastAction } from '@/utils/toast.native';

type ToastRenderer = (params: any) => React.ReactElement;

// Подложка тоста библиотеки — литерал `#FFF` (`BaseToast.styles`) в любой теме, поэтому
// текст кнопки — литерал `primaryText` светлой палитры, а не цвет темы: на web цвет темы
// — CSS-переменная и в тёмной теме даёт светлый `primaryText`, на белом он проваливает
// AA (#4372).
const TOAST_ACTION_TEXT_COLOR = MODERN_MATTE_PALETTE.primaryText;

const TOAST_TEXT_MAX_LINES = 5;
// Полосы вариантов — прежние цвета библиотеки.
const TOAST_ACCENT = { success: '#69C779', error: '#FE6301', info: '#87CEFA', warning: '#D8D8D8' } as const;

function ToastActionButton({ action }: { action: ToastAction }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.label}
      testID="toast-action"
      hitSlop={8}
      style={styles.action}
      onPress={() => {
        Toast.hide();
        action.onPress();
      }}
    >
      <Text style={[styles.actionText, { color: TOAST_ACTION_TEXT_COLOR }]}>{action.label}</Text>
    </Pressable>
  );
}

// Тост с кнопкой («Отменить»): action приходит через props из showToast.
// Рисуется поверх штатного тоста библиотеки через renderTrailingIcon.
//
// Библиотека даёт тосту 60 pt и по одной строке на text1/text2, поэтому длинное
// сообщение обрывалось многоточием. Высота растёт по тексту от прежних 60 pt; text2
// крупнее и темнее библиотечного (10 pt, #979797), чтобы подсказку можно было прочесть.
// `style` из пропсов замещает стиль варианта целиком, поэтому цвет полосы задан здесь.
function withAction(Base: React.ComponentType<any>, borderLeftColor: string): ToastRenderer {
  return function ToastWithAction(toastProps: any) {
    const action: ToastAction | undefined = toastProps?.props?.action;
    return (
      <Base
        {...toastProps}
        style={[styles.toast, { borderLeftColor }]}
        contentContainerStyle={styles.toastContent}
        text1NumberOfLines={TOAST_TEXT_MAX_LINES}
        text2NumberOfLines={TOAST_TEXT_MAX_LINES}
        text2Style={styles.toastText2}
        renderTrailingIcon={action ? () => <ToastActionButton action={action} /> : undefined}
      />
    );
  };
}

const toastConfig = {
  success: withAction(SuccessToast, TOAST_ACCENT.success),
  error: withAction(ErrorToast, TOAST_ACCENT.error),
  info: withAction(InfoToast, TOAST_ACCENT.info),
  warning: withAction(BaseToast, TOAST_ACCENT.warning),
};

const KEYBOARD_OFFSET = 10;

type ToastHostProps = {
  /**
   * false — хост внутри полноэкранного Modal, где дока нет (#844): тост над
   * home indicator, а не над доком корневого экрана.
   */
  overDock?: boolean;
};

/**
 * Хост тостов native (#2161, #2168). Отступ — из того же резерва дока, что и
 * у экранов (`useDockReservePx`, #2097), и измеренной верхней границы активного
 * футера относительно слоя хоста. Позиция по умолчанию — снизу, как у web-хоста и
 * `useActionFeedback`. Слой — верхний: тост рисуется поверх дока и
 * sticky-баров с `elevation` на Android.
 */
export default function ToastHost({ overDock = true }: ToastHostProps) {
  const { layerRef, measureLayer, reserve, safeBottom } = useNativeBottomOverlayInset(overDock);
  const [keyboardLift, setKeyboardLift] = useState(KEYBOARD_OFFSET);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const show = Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) => {
      setKeyboardLift(Math.max(0, endCoordinates.height) + KEYBOARD_OFFSET);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardLift(KEYBOARD_OFFSET));
    return () => { show.remove(); hide.remove(); };
  }, []);
  if (Platform.OS === 'web') return null;
  const bottomOffset = toastBottomOffset(reserve, safeBottom);
  return (
    <View ref={layerRef} collapsable={false} onLayout={measureLayer} pointerEvents="box-none" style={styles.layer} testID="toast-layer">
      {/* The library snapshots its offsets at show(); move this layer for live remeasurements.
          Its iOS keyboard animation already supplies keyboardLift, so reserve only the remainder. */}
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { bottom: Math.max(0, bottomOffset - keyboardLift) }]} testID="toast-positioning">
        <Toast config={toastConfig} position="bottom" bottomOffset={0} keyboardOffset={KEYBOARD_OFFSET} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFill,
    zIndex: DESIGN_TOKENS.zIndex.toast,
    elevation: DESIGN_TOKENS.zIndex.toast,
  },
  toast: {
    height: 'auto',
    minHeight: 60,
  },
  toastContent: {
    paddingVertical: DESIGN_TOKENS.spacing.sm,
  },
  toastText2: {
    fontSize: 12,
    color: MODERN_MATTE_PALETTE.textMuted,
  },
  action: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: DESIGN_TOKENS.spacing.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionText: {
    fontWeight: '700',
    fontSize: 14,
  },
});
