import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { KEYBOARD_INSET_CSS_VAR, resolveWebKeyboardOverlap, useWebKeyboardInset } from '@/hooks/useWebKeyboardInset';

// Мини-имитация visualViewport: клавиатура на mobile web не сжимает layout
// viewport, поэтому реальное перекрытие = innerHeight - vv.height - vv.offsetTop.
class FakeVisualViewport extends EventTarget {
    height = 800;
    offsetTop = 0;
    scale = 1;

    resizeTo(height: number, offsetTop = 0) {
        this.height = height;
        this.offsetTop = offsetTop;
        this.dispatchEvent(new Event('resize'));
    }
}

describe('useWebKeyboardInset', () => {
    const originalOS = Platform.OS;
    let vv: FakeVisualViewport;

    beforeEach(() => {
        Platform.OS = 'web';
        vv = new FakeVisualViewport();
        Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
        Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation(((cb: any) => {
            cb(0);
            return 1;
        }) as any);
    });

    afterEach(() => {
        Platform.OS = originalOS;
        jest.restoreAllMocks();
    });

    it('reports no inset while the keyboard is closed', async () => {
        const { result } = await renderHook(() => useWebKeyboardInset());
        expect(result.current).toBe(0);
    });

    it('reports the keyboard overlap when the visual viewport shrinks', async () => {
        const { result } = await renderHook(() => useWebKeyboardInset());

        await act(() => {
            vv.resizeTo(480);
        });

        expect(result.current).toBe(320);
    });

    it('accounts for a panned visual viewport', async () => {
        const { result } = await renderHook(() => useWebKeyboardInset());

        await act(() => {
            vv.resizeTo(480, 40);
        });

        expect(result.current).toBe(280);
    });

    // Сворачивание адресной строки браузера тоже уменьшает visual viewport —
    // на такое реагировать нельзя, иначе композер прыгает при скролле.
    it('ignores a small shrink such as the browser URL bar', async () => {
        const { result } = await renderHook(() => useWebKeyboardInset());

        await act(() => {
            vv.resizeTo(744);
        });

        expect(result.current).toBe(0);
    });

    it('drops back to zero when the keyboard closes', async () => {
        const { result } = await renderHook(() => useWebKeyboardInset());

        await act(() => {
            vv.resizeTo(480);
        });
        await act(() => {
            vv.resizeTo(800);
        });

        expect(result.current).toBe(0);
    });

    it('pinch zoom alone does not move the composer even when an input has focus', async () => {
        expect(resolveWebKeyboardOverlap({ layoutHeight: 800, viewportHeight: 400, offsetTop: 0, scale: 2, editableFocus: false })).toBe(0);
        expect(resolveWebKeyboardOverlap({ layoutHeight: 800, viewportHeight: 400, offsetTop: 30, scale: 2, editableFocus: true })).toBe(0);
        expect(resolveWebKeyboardOverlap({ layoutHeight: 800, viewportHeight: 240, offsetTop: 40, scale: 2, editableFocus: true })).toBe(320);
        const { result } = await renderHook(() => useWebKeyboardInset());
        vv.scale = 2;
        await act(() => vv.resizeTo(400));
        expect(result.current).toBe(0);
        vv.scale = 1;
        await act(() => vv.resizeTo(480));
        expect(result.current).toBe(320);
    });

    it('keeps global inset and shared listeners until the last consumer unmounts', async () => {
        const add = jest.spyOn(vv, 'addEventListener');
        const remove = jest.spyOn(vv, 'removeEventListener');
        const first = await renderHook(() => useWebKeyboardInset());
        const second = await renderHook(() => useWebKeyboardInset());
        expect(add.mock.calls.map(call => call[0])).toEqual(['resize', 'scroll']);
        await act(() => vv.resizeTo(480));
        expect(first.result.current).toBe(320);
        expect(second.result.current).toBe(320);
        expect(document.documentElement.style.getPropertyValue(KEYBOARD_INSET_CSS_VAR)).toBe('320px');
        await first.unmount();
        expect(remove).not.toHaveBeenCalled();
        expect(document.documentElement.style.getPropertyValue(KEYBOARD_INSET_CSS_VAR)).toBe('320px');
        await act(() => vv.resizeTo(800));
        expect(second.result.current).toBe(0);
        await act(() => vv.resizeTo(480));
        expect(second.result.current).toBe(320);
        await second.unmount();
        expect(remove.mock.calls.map(call => call[0])).toEqual(['resize', 'scroll']);
        expect(document.documentElement.style.getPropertyValue(KEYBOARD_INSET_CSS_VAR)).toBe('0px');
    });

    it('stays inert on native', async () => {
        Platform.OS = 'android';
        const { result } = await renderHook(() => useWebKeyboardInset());

        await act(() => {
            vv.resizeTo(480);
        });

        expect(result.current).toBe(0);
    });
});
