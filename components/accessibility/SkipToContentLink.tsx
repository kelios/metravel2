/**
 * 🎯 SkipToContentLink Component
 *
 * Помогает пользователям с клавиатурой и screen readers быстро перейти к основному контенту
 * Видна только при фокусе (с помощью Tab)
 */

import React, { useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { recoverWebFocus } from '@/utils/webFocusRecovery';

interface SkipToContentLinkProps {
  targetId?: string;
  label?: string;
  initiallyVisible?: boolean;
  autoFocusOnMount?: boolean;
}

export const SkipToContentLink: React.FC<SkipToContentLinkProps> = ({
  targetId = 'main-content',
  label = 'Skip to main content',
  initiallyVisible = false,
  autoFocusOnMount = false,
}) => {
  const colors = useThemedColors();
  const linkRef = useRef<HTMLAnchorElement | null>(null);
  const linkStyle = useMemo(
    () => ({
      position: 'absolute',
      top: 0,
      // A delayed link must wait for onFocus when another control already owns focus.
      left: initiallyVisible && !autoFocusOnMount ? '0' : '-9999px',
      background: colors.text,
      color: colors.textOnDark,
      padding: `${DESIGN_TOKENS.spacing.xs}px ${DESIGN_TOKENS.spacing.sm}px`,
      textDecoration: 'none',
      zIndex: DESIGN_TOKENS.zIndex.fixed,
      borderRadius: `0 0 ${DESIGN_TOKENS.radii.sm}px ${DESIGN_TOKENS.radii.sm}px`,
      fontSize: `${DESIGN_TOKENS.typography.sizes.sm}px`,
      fontWeight: DESIGN_TOKENS.typography.weights.semibold,
      transition: `left ${DESIGN_TOKENS.animations.duration.normal}ms ${DESIGN_TOKENS.animations.easing.default}`,
    }),
    [colors.text, colors.textOnDark, initiallyVisible, autoFocusOnMount]
  );

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (!initiallyVisible || !autoFocusOnMount) return;
    const link = linkRef.current;
    if (!link) return;

    const rafId = requestAnimationFrame(() => {
      recoverWebFocus(link);
    });

    return () => cancelAnimationFrame(rafId);
  }, [autoFocusOnMount, initiallyVisible]);

  if (Platform.OS !== 'web') {
    return null; // Не требуется для React Native
  }

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const element = document.getElementById(targetId);
    if (element) {
      element.focus();
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <a
      ref={linkRef}
      href={`#${targetId}`}
      onClick={handleClick}
      className="skip-to-content"
      style={linkStyle as React.CSSProperties}
      onFocus={(e) => {
        (e.target as HTMLAnchorElement).style.left = '0';
      }}
      onBlur={(e) => {
        (e.target as HTMLAnchorElement).style.left = '-9999px';
      }}
    >
      {label}
    </a>
  );
};

export default SkipToContentLink;
