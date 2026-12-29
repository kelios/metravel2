import { webFloatingAnchor } from '@/components/layout/bottomChromeInset';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Feather from '@expo/vector-icons/Feather';

import { useTranslation } from '@/i18n/LocaleProvider';
import { WEB_TOAST_EVENT_NAME, type ToastPayload } from '@/utils/toast.web';
import { DESIGN_TOKENS } from '@/constants/designSystem';

type ToastType = 'success' | 'error' | 'info' | 'warning';

// Canonical Feather glyphs (project icon standard) instead of raw Unicode symbols.
const ICON_MAP: Record<ToastType, React.ComponentProps<typeof Feather>['name']> = {
  success: 'check',
  error: 'x',
  info: 'info',
  warning: 'alert-triangle',
};

const ACCENT_COLORS: Record<ToastType, string> = {
  success: DESIGN_TOKENS.colors.success,
  error: DESIGN_TOKENS.colors.error,
  info: DESIGN_TOKENS.colors.info,
  warning: DESIGN_TOKENS.colors.warning,
};

const SLIDE_DURATION_MS = 250;

// Сигнатура как у native-хоста: `overDock` там выбирает отступ над доком, на
// web позицию задаёт CSS-резерв, проп не используется.
export default function ToastHost(_props: { overDock?: boolean } = {}) {
  const [payload, setPayload] = useState<ToastPayload | null>(null);
  const [visible, setVisible] = useState(false);
  // A transient confirmation (including Undo) and a retry have different lifetimes.
  const [pinned, setPinned] = useState<ToastPayload | null>(null);
  const currentPin = useRef<ToastPayload | null>(null);
  const frame = useRef<number | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (slideTimerRef.current) clearTimeout(slideTimerRef.current);
  }, []);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent).detail as ToastPayload;
      if (detail?.until && detail.action) {
        if (detail.until.aborted || (!detail.text1 && !detail.text2)) return;
        const previous = currentPin.current;
        currentPin.current = detail;
        if (previous !== detail) previous?.onDismiss?.();
        setPinned(detail);
        return;
      }
      clearTimers();

      setPayload(detail ?? null);
      // Trigger slide-in on next frame
      frame.current = requestAnimationFrame(() => setVisible(true));

      const visibilityTime =
        typeof detail?.visibilityTime === 'number' && detail.visibilityTime > 0
          ? detail.visibilityTime
          : 3000;

      hideTimerRef.current = setTimeout(() => {
        setVisible(false);
        slideTimerRef.current = setTimeout(() => setPayload(null), SLIDE_DURATION_MS);
      }, visibilityTime);
    };

    window.addEventListener(WEB_TOAST_EVENT_NAME, handler as EventListener);
    return () => {
      const previous = currentPin.current;
      currentPin.current = null;
      previous?.onDismiss?.();
      window.removeEventListener(WEB_TOAST_EVENT_NAME, handler as EventListener);
      clearTimers();
    };
  }, [clearTimers]);

  const hide = useCallback(() => {
    clearTimers();
    setVisible(false);
    slideTimerRef.current = setTimeout(() => setPayload(null), SLIDE_DURATION_MS);
  }, [clearTimers]);

  const dismissPin = useCallback(() => {
    if (!pinned || currentPin.current !== pinned) return false;
    currentPin.current = null;
    setPinned(null);
    return true;
  }, [pinned]);

  useEffect(() => {
    const signal = pinned?.until;
    if (!signal) return;
    if (signal.aborted) { dismissPin(); return; }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && !event.repeat && dismissPin()) pinned.onDismiss?.();
    };
    signal.addEventListener('abort', dismissPin);
    window.addEventListener('keydown', escape);
    return () => {
      signal.removeEventListener('abort', dismissPin);
      window.removeEventListener('keydown', escape);
    };
  }, [pinned, dismissPin]);

  // Put a transient toast on the opposite edge when the retry occupies its usual position.
  const reserved = pinned && (pinned.position ?? 'bottom') === (payload?.position ?? 'bottom');
  return <>
    {pinned && <ToastCard payload={pinned} visible pinned hide={dismissPin} />}
    {payload && <ToastCard payload={payload} visible={visible} hide={hide} opposite={Boolean(reserved)} />}
  </>;
}

type CardProps = {
  payload: ToastPayload;
  visible: boolean;
  hide: () => boolean | void;
  pinned?: boolean;
  opposite?: boolean;
};

function ToastCard({ payload, visible, hide, pinned, opposite }: CardProps) {
  const { t } = useTranslation();
  const toastType = (payload.type ?? 'info') as ToastType;
  const accent = ACCENT_COLORS[toastType] ?? ACCENT_COLORS.info;
  const icon = ICON_MAP[toastType] ?? ICON_MAP.info;
  const position = payload.position ?? 'bottom';
  const isBottom = opposite ? position === 'top' : position !== 'top';

  const containerStyle = useMemo((): React.CSSProperties => ({
    position: 'fixed',
    left: '50%',
    zIndex: 99999,
    maxWidth: 420,
    width: 'calc(100% - 32px)',
    // Keep the host card-sized even if global CSS sets viewport minimum dimensions.
    minHeight: 0,
    height: 'fit-content',
    pointerEvents: 'auto',
    transition: `transform ${SLIDE_DURATION_MS}ms cubic-bezier(0.4,0,0.2,1), opacity ${SLIDE_DURATION_MS}ms ease`,
    transform: visible
      ? 'translateX(-50%) translateY(0)'
      : `translateX(-50%) translateY(${isBottom ? '20px' : '-20px'})`,
    opacity: visible ? 1 : 0,
    ...(isBottom ? { bottom: webFloatingAnchor(DESIGN_TOKENS.spacing.md) } : { top: 12 }),
  }), [visible, isBottom]);

  const cardStyle = useMemo((): React.CSSProperties => ({
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: '12px 16px',
    borderRadius: 12,
    backgroundColor: 'rgba(17, 17, 17, 0.94)',
    color: DESIGN_TOKENS.colors.textOnDark,
    boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
    fontSize: 14,
    lineHeight: '1.4',
    borderLeft: `3px solid ${accent}`,
    backdropFilter: 'blur(8px)',
  }), [accent]);

  const iconStyle = useMemo((): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: accent,
    color: DESIGN_TOKENS.colors.textOnDark,
    fontSize: 12,
    fontWeight: 700,
    flexShrink: 0,
    lineHeight: '22px',
    textAlign: 'center',
    marginTop: 1,
  }), [accent]);

  if (typeof document === 'undefined' || (!payload.text1 && !payload.text2)) return null;

  // Escape RNW View stacking contexts so retained body-portal modals cannot cover feedback.
  return createPortal(
    <div style={containerStyle} aria-live="polite" role="status">
      <div style={cardStyle}>
        {pinned ? (
          <button type="button" aria-label={t('common:action.close')} onClick={() => { if (hide() !== false) payload.onDismiss?.(); }}
            style={{
              width: 44, height: 44, flexShrink: 0, margin: '-11px 0 -11px -11px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'none', border: 0, cursor: 'pointer',
            }}>
            <Feather name="x" size={18} color={DESIGN_TOKENS.colors.textOnDark} />
          </button>
        ) : (
          <div style={iconStyle} aria-hidden="true">
            <Feather name={icon} size={14} color={DESIGN_TOKENS.colors.textOnDark} />
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
          {payload.text1 ? (
            <div style={{ fontWeight: 600, fontSize: 14 }}>{payload.text1}</div>
          ) : null}
          {payload.text2 ? (
            <div style={{ opacity: 0.78, fontSize: 13, marginTop: 2 }}>{payload.text2}</div>
          ) : null}
        </div>
        {payload.action ? (
          <button
            type="button"
            data-testid="toast-action"
            onClick={() => {
              const { onPress } = payload.action!;
              if (hide() !== false && !(pinned && payload.until?.aborted)) onPress();
            }}
            style={{
              flexShrink: 0,
              alignSelf: 'center',
              minHeight: 44,
              minWidth: 44,
              maxWidth: '45%',
              overflowWrap: 'anywhere',
              margin: '-12px -16px -12px 0',
              padding: '0 16px',
              background: 'none',
              border: 0,
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: 14,
              color: DESIGN_TOKENS.colors.textOnDark,
              textDecoration: 'underline',
            }}
          >
            {payload.action.label}
          </button>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
