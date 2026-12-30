/**
 * #5407 — «Моё местоположение» нажимают и пока страница native-карты грузится: команда в
 * неё пропала бы. Последнее нажатие живёт до `onLoadEnd`: на Android `onLoadStart` приходит
 * и после READY, точки уходят заново, и страница подгоняет вид по ним поверх уже
 * выполненного центрирования. #5509 — новый выбор, зум или подгонка заменяют нажатие.
 * Поздняя перезагрузка старое нажатие не повторяет.
 */
import { useMemo, useRef, type MutableRefObject } from 'react';

export interface NativeCenterCommand {
  send: (script: string) => void;
  /** Жест или выбор внутри WebView отменяет досылку при позднем onLoadStart. */
  cancel: () => void;
  /** Страница готова и точки отправлены: досылаем нажатие, если эта загрузка его потеряла. */
  flush: () => void;
  /** `onLoadEnd`: загрузка завершена, хранить нажатие больше незачем. */
  settle: () => void;
  /** Страница перезагружается: отправленное в неё потеряно. */
  reset: () => void;
}

export const useNativeCenterCommand = (
  injectMapCommand: (script: string) => void,
  isReadyRef: MutableRefObject<boolean>,
): NativeCenterCommand => {
  const isLoadedRef = useRef(false);
  const pressRef = useRef<{ script: string; sent: boolean } | null>(null);

  return useMemo(() => ({
    send: (script) => {
      const sent = isReadyRef.current;
      if (sent) injectMapCommand(script);
      pressRef.current = isLoadedRef.current ? null : { script, sent };
    },
    cancel: () => { pressRef.current = null; },
    flush: () => {
      const press = pressRef.current;
      if (!press || press.sent) return;
      press.sent = true;
      injectMapCommand(press.script);
    },
    settle: () => {
      isLoadedRef.current = true;
      pressRef.current = null;
    },
    reset: () => {
      isLoadedRef.current = false;
      if (pressRef.current) pressRef.current.sent = false;
    },
  }), [injectMapCommand, isReadyRef]);
};
