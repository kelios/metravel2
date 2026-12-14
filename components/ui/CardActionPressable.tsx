import React, { useCallback, useEffect, useRef } from 'react';
import { applyWebTitle } from '@/utils/webProps';
import { shouldHandleLinkClick } from './LinkPressable';
import {
  Platform,
  Pressable,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

type CardActionPressableProps = {
  accessibilityLabel?: string;
  accessibilityHint?: string;
  title?: string;
  webHref?: string;
  onPress?: () => void;
  onPressIn?: () => void;
  onLongPress?: () => void;
  onHoverIn?: () => void;
  onHoverOut?: () => void;
  disabled?: boolean;
  accessibilityRole?: 'button' | 'radio' | 'checkbox';
  accessibilityState?: { checked?: boolean; selected?: boolean; disabled?: boolean; expanded?: boolean; busy?: boolean };
  style?: StyleProp<ViewStyle> | ((state: PressableStateCallbackType) => StyleProp<ViewStyle>);
  testID?: string;
  webTabIndex?: 0 | -1;
  'aria-haspopup'?: React.AriaAttributes['aria-haspopup'];
  'aria-controls'?: string;
  enableWebClickFallback?: boolean;
  /** Узел кнопки — например, чтобы вернуть на неё фокус (#3706). */
  ref?: React.Ref<ViewInstance>;
  children: React.ReactNode;
};

export const buildWebAccessibilityAttributes = (
  accessibilityState?: CardActionPressableProps['accessibilityState'],
  accessibilityRole: NonNullable<CardActionPressableProps['accessibilityRole']> = 'button',
) => {
  if (!accessibilityState) return {};

  const toggleState =
    typeof accessibilityState.checked === 'boolean'
      ? accessibilityState.checked
      : accessibilityState.selected;

  return {
    ...(typeof toggleState === 'boolean'
      ? accessibilityRole === 'button'
        ? { 'aria-pressed': String(toggleState) }
        : { 'aria-checked': String(toggleState) }
      : null),
    ...(typeof accessibilityState.disabled === 'boolean'
      ? { 'aria-disabled': String(accessibilityState.disabled) }
      : null),
    ...(typeof accessibilityState.expanded === 'boolean'
      ? { 'aria-expanded': String(accessibilityState.expanded) }
      : null),
    ...(typeof accessibilityState.busy === 'boolean'
      ? { 'aria-busy': String(accessibilityState.busy) }
      : null),
  };
};

export const stopWebPointerEvent = (e?: any) => {
  if (Platform.OS !== 'web') return;
  try {
    e?.stopPropagation?.();
    e?.nativeEvent?.stopPropagation?.();
    e?.nativeEvent?.stopImmediatePropagation?.();
  } catch {
    // noop
  }
};

const CardActionPressable = ({
  accessibilityLabel,
  accessibilityHint,
  title,
  onPress,
  onPressIn,
  onLongPress,
  onHoverIn,
  onHoverOut,
  disabled = false,
  accessibilityRole = 'button',
  webHref,
  accessibilityState,
  style,
  testID,
  webTabIndex,
  'aria-haspopup': ariaHasPopup,
  'aria-controls': ariaControls,
  enableWebClickFallback = false,
  ref,
  children,
}: CardActionPressableProps) => {
  const href = Platform.OS === 'web' && !disabled ? webHref : undefined;
  const anchorProps = href ? { accessibilityRole: 'link' as const, href } : { accessibilityRole };
  const webRef = useRef<any>(null);
  const setNodeRef = useCallback((node: ViewInstance | null) => {
    webRef.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  }, [ref]);
  const lastActivationEventTimeRef = useRef<number | null>(null);
  const safeChildren = React.Children.toArray(children).filter((child) => typeof child !== 'string');
  const tooltipText = title ?? accessibilityLabel;
  const effectiveAccessibilityState = accessibilityState ?? { disabled };
  const platformAccessibilityState =
    Platform.OS === 'web'
      ? {
          disabled: effectiveAccessibilityState.disabled,
          expanded: effectiveAccessibilityState.expanded,
          busy: effectiveAccessibilityState.busy,
        }
      : effectiveAccessibilityState;
  const webAccessibilityAttributes =
    Platform.OS === 'web'
      ? buildWebAccessibilityAttributes(effectiveAccessibilityState, accessibilityRole)
      : {};

  const activate = useCallback((e?: any) => {
    if (disabled) return;
    if (href && e && !shouldHandleLinkClick(e)) {
      e.stopPropagation?.();
      return;
    }
    const eventTime =
      typeof e?.timeStamp === 'number'
        ? e.timeStamp
        : typeof e?.nativeEvent?.timeStamp === 'number'
          ? e.nativeEvent.timeStamp
          : null;
    if (eventTime !== null && lastActivationEventTimeRef.current === eventTime) {
      return;
    }
    lastActivationEventTimeRef.current = eventTime;
    try {
      e?.preventDefault?.();
      e?.stopPropagation?.();
    } catch {
      // noop
    }
    onPress?.();
  }, [disabled, href, onPress]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    applyWebTitle(webRef.current, tooltipText);
  }, [tooltipText]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !enableWebClickFallback) return;
    const node = webRef.current;
    if (!node?.addEventListener) return;

    node.addEventListener('click', activate);
    return () => {
      node.removeEventListener('click', activate);
    };
  }, [activate, enableWebClickFallback]);

  return (
    <Pressable
      ref={setNodeRef}
      style={style}
      {...anchorProps}
      {...(accessibilityLabel ? { accessibilityLabel } : {})}
      accessibilityHint={accessibilityHint}
      accessibilityState={platformAccessibilityState}
      disabled={disabled}
      onPressIn={onPressIn}
      onPress={activate}
      onLongPress={onLongPress}
      onHoverIn={onHoverIn}
      onHoverOut={onHoverOut}
      testID={testID}
      {...(Platform.OS === 'web'
        ? ({
            // Маркер для `closest('[data-card-action="true"]')` кликабельных карточек
            // и курсора из `app/global.css`: RNW переносит в DOM только `dataSet`.
            dataSet: { cardAction: 'true' },
            tabIndex: webTabIndex,
            'aria-haspopup': ariaHasPopup,
            'aria-controls': ariaControls,
            onMouseDown: stopWebPointerEvent,
            onMouseUp: stopWebPointerEvent,
            onPointerDown: stopWebPointerEvent,
            onPointerUp: stopWebPointerEvent,
            onTouchStart: stopWebPointerEvent,
            onTouchEnd: stopWebPointerEvent,
          } as any)
        : null)}
      {...(webAccessibilityAttributes as any)}
    >
      {safeChildren}
    </Pressable>
  );
};

export default React.memo(CardActionPressable);
