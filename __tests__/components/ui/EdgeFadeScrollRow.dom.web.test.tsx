/** @jest-environment jsdom */
let React: typeof import('react');
let act: typeof import('react').act;
let createRoot: typeof import('react-dom/client').createRoot;
let EdgeFadeScrollRow: typeof import('@/components/ui/EdgeFadeScrollRow').default;

// The shared setup already loaded the native mock, so the web one needs a fresh registry.
beforeAll(() => {
  jest.resetModules();
  jest.doMock('react-native', () => {
    const ReactModule = require('react');
    // Only the DOM contract matters here: a scroller node and a bubbling focus event.
    const View = ({ children, onFocus, testID }: any) =>
      ReactModule.createElement('div', { onFocus, 'data-testid': testID }, children);
    const ScrollView = ReactModule.forwardRef(({ children, testID }: any, ref: any) => {
      const node = ReactModule.useRef(null);
      ReactModule.useImperativeHandle(ref, () => ({ getScrollableNode: () => node.current }));
      return ReactModule.createElement('div', { ref: node, 'data-testid': testID }, children);
    });
    return { Platform: { OS: 'web' }, StyleSheet: { create: (value: unknown) => value }, View, ScrollView };
  });
  jest.doMock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
  jest.doMock('@expo/vector-icons/Feather', () => ({ __esModule: true, default: () => null }));
  jest.doMock('@/hooks/useHorizontalScrollEdges', () => ({
    useHorizontalScrollEdges: () => ({ canScrollLeft: false, canScrollRight: false, edgeScrollProps: {} }),
  }));
  jest.doMock('@/hooks/useTheme', () => ({
    useThemedColors: () => ({ surface: '#ffffff', background: '#fdfcfb', textMuted: '#666666' }),
  }));
  React = require('react');
  act = React.act;
  createRoot = require('react-dom/client').createRoot;
  EdgeFadeScrollRow = require('@/components/ui/EdgeFadeScrollRow').default;
});

const ROW = { left: 10, right: 380, width: 370 };

function mountRow(item: { left: number; right: number }) {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  act(() => root.render(
    <EdgeFadeScrollRow testID="rail" fadeWidth={24}><a href="/last">Last</a></EdgeFadeScrollRow>,
  ));
  const scroller = host.querySelector<HTMLElement>('[data-testid="rail"]')!;
  const link = host.querySelector('a')!;
  scroller.getBoundingClientRect = () => ({ ...ROW }) as DOMRect;
  link.getBoundingClientRect = () => ({ ...item, width: item.right - item.left }) as DOMRect;
  scroller.scrollLeft = 300;
  return { scroller, link, unmount: () => { act(() => root.unmount()); host.remove(); } };
}

describe('EdgeFadeScrollRow keyboard focus on web', () => {
  it.each([
    ['cut off on the right', { left: 361, right: 526 }, true, 300 + 526 - 380 + 24],
    ['cut off on the left', { left: -20, right: 80 }, true, 300 - 20 - 10 - 24],
    ['fully visible', { left: 100, right: 200 }, true, 300],
    ['pressed with a pointer', { left: 361, right: 526 }, false, 300],
  ])('%s', (_name, item, keyboard, expected) => {
    const row = mountRow(item);
    row.link.matches = (selector: string) => selector === ':focus-visible' && keyboard;
    act(() => row.link.focus());
    expect(row.scroller.scrollLeft).toBe(expected);
    row.unmount();
  });
});
