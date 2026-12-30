// Compared by identity: returning to the same route starts a new visit.
export type ToastVisit = Readonly<{ pathname: string }>;
let visit: ToastVisit = Object.freeze({ pathname: '' });
export const captureToastVisit = () => visit;
export function enterToastRoute(pathname: string) {
  if (visit.pathname !== pathname) visit = Object.freeze({ pathname });
  return visit;
}

export type ToastPayload = {
  visit?: ToastVisit;
  signal?: AbortSignal;
  text1?: string;
  text2?: string;
  type?: string;
  visibilityTime?: number;
  position?: 'top' | 'bottom';
  /** Кнопка в тосте («Отменить»): рисуется ToastHost.web, нажатие скрывает тост. */
  action?: ToastAction;
  /** На web удерживает действие до закрытия, нажатия или отмены сигнала. */
  until?: AbortSignal;
  onDismiss?: () => void;
};

export type ToastAction = { label: string; onPress: () => void };

export const WEB_TOAST_EVENT_NAME = 'metravel:toast';

export async function showToast(payload: ToastPayload): Promise<void> {
  try {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent(WEB_TOAST_EVENT_NAME, { detail: payload }));
  } catch {
    // ignore
  }
}

export const showToastMessage = showToast
