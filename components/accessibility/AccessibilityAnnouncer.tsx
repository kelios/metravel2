/**
 * 🎯 AccessibilityAnnouncer Component
 *
 * ARIA Live Region для объявления динамических событий screen reader'ам
 * Используется для уведомлений, загрузки, ошибок и т.д.
 */

import React, { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

interface AccessibilityAnnouncerProps {
  /**
   * Сообщение для объявления
   */
  message?: string;
  /**
   * Приоритет объявления
   * 'polite' - ждет паузы в речи screen reader'а
   * 'assertive' - прерывает текущее объявление
   */
  priority?: 'polite' | 'assertive';
  /**
   * Если true, элемент полностью переобъявляется при изменении
   */
  atomic?: boolean;
  /**
   * ID региона (для связи с aria-labelledby)
   */
  id?: string;
}

export const AccessibilityAnnouncer: React.FC<AccessibilityAnnouncerProps> = ({
  message = '',
  priority = 'polite',
  atomic = true,
  id = 'aria-announcer',
}) => {
  const announcerRef = useRef<HTMLDivElement>(null);

  // Очищаем сообщение через время чтобы область была готова для новых объявлений
  useEffect(() => {
    if (!message || Platform.OS !== 'web') return;

    const timer = setTimeout(() => {
      if (announcerRef.current) {
        announcerRef.current.textContent = '';
      }
    }, 2000);

    return () => clearTimeout(timer);
  }, [message]);

  if (Platform.OS !== 'web') {
    return null;
  }

  return (
    <div
      ref={announcerRef}
      id={id}
      role="status"
      aria-live={priority}
      aria-atomic={atomic}
      style={{
        position: 'absolute',
        left: '-10000px',
        width: '1px',
        height: '1px',
        overflow: 'hidden',
      }}
    >
      {message}
    </div>
  );
};

export default AccessibilityAnnouncer;
