import { webFloatingAnchor } from '@/components/layout/bottomChromeInset';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'expo-router';
import { createPortal } from 'react-dom';
import Feather from '@expo/vector-icons/Feather';

import { WEB_TOAST_EVENT_NAME, captureToastVisit, enterToastRoute, type ToastPayload } from '@/utils/toast.web';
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
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const frameRef = useRef<number | null>(null);
  const active = useRef<ToastPayload | null>(null);
  const pathname = usePathname();

  const clearTimers = useCallback(() => {
    if (hideTimerRef.current !== null) clearTimeout(hideTimerRef.current);
    if (slideTimerRef.current !== null) clearTimeout(slideTimerRef.current);
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    hideTimerRef.current = slideTimerRef.current = null;
  }, []);

  const discard: () => void = useCallback(() => {
    clearTimers();
    active.current?.signal?.removeEventListener('abort', discard);
    active.current = null;
    setVisible(false);
    setPayload(null);
  }, [clearTimers]);

  useLayoutEffect(() => {
    const visit = enterToastRoute(pathname);
    if (active.current?.visit && active.current.visit !== visit) discard();
  }, [pathname, discard]);

  const hide = useCallback(() => {
    clearTimers();
    setVisible(false);
    slideTimerRef.current = setTimeout(discard, SLIDE_DURATION_MS);
  }, [clearTimers, discard]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<ToastPayload>).detail;
      // A late completion must not cancel the next page's notification.
      if (detail?.signal?.aborted || (detail?.visit && detail.visit !== captureToastVisit())) return;
      clearTimers();
      active.current?.signal?.removeEventListener('abort', discard);
      active.current = detail ?? null;
      detail?.signal?.addEventListener('abort', discard, { once: true });
      setPayload(detail ?? null);
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        setVisible(true);
      });
      const duration = detail?.visibilityTime;
      hideTimerRef.current = setTimeout(hide, duration && duration > 0 ? duration : 3000);
    };

    window.addEventListener(WEB_TOAST_EVENT_NAME, handler);
    return () => {
      window.removeEventListener(WEB_TOAST_EVENT_NAME, handler);
      active.current?.signal?.removeEventListener('abort', discard);
      clearTimers();
    };
  }, [clearTimers, discard, hide]);

  const toastType = (payload?.type ?? 'info') as ToastType;
  const accent = ACCENT_COLORS[toastType] ?? ACCENT_COLORS.info;
  const icon = ICON_MAP[toastType] ?? ICON_MAP.info;
  const position = payload?.position ?? 'bottom';
  const isBottom = position !== 'top';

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

  if (typeof document === 'undefined' || (!payload?.text1 && !payload?.text2)) return null;

  // Escape RNW View stacking contexts so retained body-portal modals cannot cover feedback.
  return createPortal(
    <div style={containerStyle} aria-live="polite" role="status">
      <div style={cardStyle}>
        <div style={iconStyle} aria-hidden="true">
          <Feather name={icon} size={14} color={DESIGN_TOKENS.colors.textOnDark} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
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
              hide();
              onPress();
            }}
            style={{
              flexShrink: 0,
              alignSelf: 'center',
              minHeight: 44,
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
