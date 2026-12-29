import { act, fireEvent, render, screen } from '@testing-library/react';

import ToastHost from '@/components/ui/ToastHost.web';
import { translate as i18nT } from '@/i18n';
import { showToast, WEB_TOAST_EVENT_NAME } from '@/utils/toast.web';

describe('ToastHost (web)', () => {
  it('does not let the global #root min-height:100vh stretch the toast container', async () => {
    // jsdom cannot parse CSS var() dimensions; retain the actual style assignment.
    const bottomAssignment = jest.spyOn(CSSStyleDeclaration.prototype, 'bottom', 'set');
    render(<ToastHost />);

    act(() => {
      window.dispatchEvent(
        new CustomEvent(WEB_TOAST_EVENT_NAME, {
          detail: { type: 'success', text1: 'Сохранено' },
        })
      );
    });

    const host = document.body.querySelector('div[role="status"]') as HTMLElement | null;
    expect(host).toBeTruthy();
    // Regression: a global rule `#root, #root > div, #root > div > div { min-height: 100vh }`
    // matched the fixed toast container and stretched it to full height, pushing the card to
    // the top of the screen (behind the header). The host must opt out of that min-height so it
    // sizes to the card and stays at the bottom edge.
    expect(host?.style.minHeight).toBe('0');
    expect(host?.style.position).toBe('fixed');
    expect(bottomAssignment).toHaveBeenCalledWith('calc(max(var(--mt-dock-h, 0px) + var(--mt-screen-bar-h, 0px), var(--mt-footer-h, 0px)) + 16px)');
    bottomAssignment.mockRestore();
  });

  it('renders an action button («Отменить») that runs the action', () => {
    const onPress = jest.fn();
    render(<ToastHost />);

    act(() => {
      window.dispatchEvent(
        new CustomEvent(WEB_TOAST_EVENT_NAME, {
          detail: { type: 'success', text1: 'Добавлено в избранное', action: { label: 'Отменить', onPress } },
        })
      );
    });

    const button = document.body.querySelector('[data-testid="toast-action"]') as HTMLElement;
    expect(button.textContent).toBe('Отменить');
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('has no action button when none is passed', () => {
    render(<ToastHost />);
    act(() => {
      window.dispatchEvent(
        new CustomEvent(WEB_TOAST_EVENT_NAME, { detail: { type: 'info', text1: 'Готово' } })
      );
    });
    expect(document.body.querySelector('[data-testid="toast-action"]')).toBeNull();
  });
});

describe('web retry feedback (#5527)', () => {
  const closeLabel = i18nT('common:action.close');
  const pin = (signal: AbortSignal, onPress = jest.fn(), onDismiss = jest.fn()) => {
    act(() => {
      void showToast({ text1: 'Cleanup incomplete', type: 'error', until: signal, onDismiss, action: { label: 'Retry', onPress } });
    });
    return onPress;
  };
  const button = (name: string) => screen.getByRole('button', { name });
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  it('keeps a retry after the ordinary timeout and lets a simultaneous Undo run', () => {
    render(<ToastHost />);
    const retry = pin(new AbortController().signal);
    const undo = jest.fn();
    act(() => {
      void showToast({ text1: 'Added', action: { label: 'Undo', onPress: undo } });
      jest.advanceTimersByTime(20);
    });
    expect(button('Undo').closest<HTMLElement>('[role="status"]')?.style.top).toBe('12px');
    fireEvent.click(button('Undo'));
    expect(undo).toHaveBeenCalledTimes(1);
    act(() => { jest.advanceTimersByTime(60_000); });
    expect(screen.queryByText('Added')).toBeNull();
    expect(screen.getByText('Cleanup incomplete').parentElement?.style.overflowWrap).toBe('anywhere');
    fireEvent.click(button('Retry'));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Retry')).toBeNull();
  });

  it('can dismiss with the close button or Escape without consuming an ordinary action', () => {
    render(<ToastHost />);
    const undo = jest.fn();
    act(() => { void showToast({ text1: 'Added', action: { label: 'Undo', onPress: undo } }); });
    const dismissed = jest.fn();
    const retry = pin(new AbortController().signal, jest.fn(), dismissed);
    const close = button(closeLabel);
    expect([close.style.width, close.style.height]).toEqual(['44px', '44px']);
    fireEvent.click(close);
    expect(screen.queryByText('Retry')).toBeNull();
    expect(dismissed).toHaveBeenCalledTimes(1);
    pin(new AbortController().signal, retry, dismissed);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(dismissed).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Retry')).toBeNull();
    expect(retry).not.toHaveBeenCalled();
    fireEvent.click(button('Undo'));
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('ignores a retired signal and disposes the current listener on abort or unmount', () => {
    const { unmount } = render(<ToastHost />);
    const old = new AbortController(), current = new AbortController();
    const previousRetry = pin(old.signal);
    const retry = pin(current.signal);
    act(() => { old.abort(); });
    pin(old.signal, previousRetry);
    expect(button('Retry')).toBeTruthy();
    act(() => { current.abort(); });
    expect(screen.queryByText('Retry')).toBeNull();
    expect(previousRetry).not.toHaveBeenCalled();
    expect(retry).not.toHaveBeenCalled();
    const active = new AbortController();
    const remove = jest.spyOn(active.signal, 'removeEventListener');
    pin(active.signal);
    unmount();
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
    expect(jest.getTimerCount()).toBe(0);
  });
});
