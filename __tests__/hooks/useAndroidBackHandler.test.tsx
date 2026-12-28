import React from 'react';
import { BackHandler, Platform, ToastAndroid } from 'react-native';
import { render } from '@testing-library/react-native';

const mockRouter = {
  canGoBack: jest.fn(() => true),
  back: jest.fn(),
  replace: jest.fn(),
  push: jest.fn(),
};
let mockPathname = '/profile';
const mockFocus = { focused: true };

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  usePathname: () => mockPathname,
  // Mirrors expo-router: the effect runs while the screen is focused and its
  // cleanup runs on blur. Focus is toggled through `mockFocus` + rerender.
  useFocusEffect: (effect: () => undefined | (() => void)) => {
    const ReactLib = require('react');
    const focused = mockFocus.focused;
    ReactLib.useEffect(() => {
      if (!focused) return undefined;
      return effect();
    }, [effect, focused]);
  },
}));

import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';

type ScreenProps = { onDismiss?: () => boolean; resolveBack?: () => boolean };

function Screen({ onDismiss, resolveBack }: ScreenProps) {
  useAndroidBackHandler(onDismiss, resolveBack ? { resolveBack } : undefined);
  return null;
}

type BackPressHandler = () => boolean;

describe('useAndroidBackHandler (NAV-1: focus-scoped subscription)', () => {
  const originalPlatform = Platform.OS;
  const remove = jest.fn();
  let addListener: jest.SpyInstance;

  const lastHandler = (): BackPressHandler =>
    addListener.mock.calls[addListener.mock.calls.length - 1][1] as BackPressHandler;

  beforeEach(() => {
    (Platform as { OS: string }).OS = 'android';
    mockPathname = '/profile';
    mockFocus.focused = true;
    mockRouter.canGoBack.mockReturnValue(true);
    mockRouter.back.mockClear();
    mockRouter.replace.mockClear();
    remove.mockClear();
    addListener = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation(() => ({ remove }));
    jest.spyOn(ToastAndroid, 'show').mockImplementation(() => undefined);
  });

  afterEach(() => {
    (Platform as { OS: string }).OS = originalPlatform;
    jest.restoreAllMocks();
  });

  it('subscribes once while focused and does not re-subscribe when the route or callbacks change', async () => {
    const { rerender } = await render(<Screen onDismiss={() => false} />);
    expect(addListener).toHaveBeenCalledTimes(1);

    mockPathname = '/messages';
    await rerender(<Screen onDismiss={() => false} />);
    await rerender(<Screen onDismiss={() => false} />);

    expect(addListener).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });

  it('reads the latest route inside the long-lived handler', async () => {
    const { rerender } = await render(<Screen />);
    const handler = lastHandler();

    // Not home: delegate to the router.
    expect(handler()).toBe(true);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);

    // Navigated to home without re-subscribing: the first press shows the
    // "press again to exit" toast and is consumed, the second one exits.
    mockPathname = '/';
    await rerender(<Screen />);
    expect(addListener).toHaveBeenCalledTimes(1);
    expect(handler()).toBe(true);
    expect(ToastAndroid.show).toHaveBeenCalledTimes(1);
    expect(handler()).toBe(false);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('does not listen while the screen is not focused and starts listening on focus', async () => {
    mockFocus.focused = false;
    const { rerender } = await render(<Screen />);
    expect(addListener).not.toHaveBeenCalled();

    mockFocus.focused = true;
    await rerender(<Screen />);
    expect(addListener).toHaveBeenCalledTimes(1);

    mockFocus.focused = false;
    await rerender(<Screen />);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  // #5433: после /login нижний док монтируется заново и получает «Назад» раньше экрана.
  it('closes a panel of an older layer before the newest layer navigates back', async () => {
    let open = true;
    const closePanel = jest.fn(() => {
      const wasOpen = open;
      open = false;
      return wasOpen;
    });
    await render(<Screen onDismiss={closePanel} />);
    await render(<Screen onDismiss={() => false} />);
    const dockHandler = lastHandler();

    expect(dockHandler()).toBe(true);
    expect(closePanel).toHaveBeenCalledTimes(1);
    expect(mockRouter.back).not.toHaveBeenCalled();

    expect(dockHandler()).toBe(true);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  // Android walks the subscribers from the newest one until somebody returns true.
  it('asks every layer once per press and lets the second press on home exit', async () => {
    const handlers: BackPressHandler[] = [];
    addListener.mockImplementation((_event: string, handler: BackPressHandler) => {
      handlers.push(handler);
      return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
    });
    const press = () => [...handlers].reverse().some((handler) => handler());
    mockPathname = '/';
    const resolveBack = jest.fn(() => false);
    await render(<Screen resolveBack={resolveBack} />);
    const dock = await render(<Screen onDismiss={() => false} />);
    expect(handlers).toHaveLength(2);

    expect(press()).toBe(true);
    expect(ToastAndroid.show).toHaveBeenCalledTimes(1);
    expect(press()).toBe(false);
    expect(ToastAndroid.show).toHaveBeenCalledTimes(1);
    expect(resolveBack).toHaveBeenCalledTimes(2);

    // The older layer takes over once the newest one is gone.
    await dock.unmount();
    mockPathname = '/profile';
    await render(<React.Fragment />);
    expect(press()).toBe(true);
  });

  it('uses the explicit target of an older layer and ignores a hidden one', async () => {
    const resolveBack = jest.fn(() => true);
    const { rerender } = await render(<Screen resolveBack={resolveBack} />);
    await render(<Screen />);
    const dockHandler = lastHandler();

    expect(dockHandler()).toBe(true);
    expect(resolveBack).toHaveBeenCalledTimes(1);
    expect(mockRouter.back).not.toHaveBeenCalled();

    mockFocus.focused = false;
    await rerender(<Screen resolveBack={resolveBack} />);
    expect(dockHandler()).toBe(true);
    expect(resolveBack).toHaveBeenCalledTimes(1);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('removes the subscription on unmount', async () => {
    const { unmount } = await render(<Screen />);
    await unmount();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('prefers a dismissed sheet, then the explicit back target, then the router', async () => {
    const onDismiss = jest.fn(() => true);
    const resolveBack = jest.fn(() => true);
    const { rerender } = await render(<Screen onDismiss={onDismiss} resolveBack={resolveBack} />);
    const handler = lastHandler();

    expect(handler()).toBe(true);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(resolveBack).not.toHaveBeenCalled();

    onDismiss.mockReturnValue(false);
    await rerender(<Screen onDismiss={onDismiss} resolveBack={resolveBack} />);
    expect(handler()).toBe(true);
    expect(resolveBack).toHaveBeenCalledTimes(1);
    expect(mockRouter.back).not.toHaveBeenCalled();

    resolveBack.mockReturnValue(false);
    mockRouter.canGoBack.mockReturnValue(false);
    await rerender(<Screen onDismiss={onDismiss} resolveBack={resolveBack} />);
    expect(handler()).toBe(false);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  // #3535: вкладка «Маршруты» не «домашняя» — Back уходит назад без тоста выхода.
  it.each(['/search', '/(tabs)/search'])('treats %s as a regular screen, not home', async (path) => {
    mockPathname = path;
    await render(<Screen />);
    const handler = lastHandler();

    expect(handler()).toBe(true);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(ToastAndroid.show).not.toHaveBeenCalled();

    // Без истории (холодный старт по ссылке) — на главную, а не выход.
    mockRouter.canGoBack.mockReturnValue(false);
    expect(handler()).toBe(true);
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
    expect(ToastAndroid.show).not.toHaveBeenCalled();
  });

  it.each(['/', '/index', '/(tabs)', '/(tabs)/index'])('keeps double-press exit on home path %s', async (path) => {
    mockPathname = path;
    await render(<Screen />);
    const handler = lastHandler();

    expect(handler()).toBe(true);
    expect(ToastAndroid.show).toHaveBeenCalledTimes(1);
    expect(handler()).toBe(false);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('does nothing off Android', async () => {
    (Platform as { OS: string }).OS = 'ios';
    await render(<Screen />);
    expect(addListener).not.toHaveBeenCalled();
  });
});
