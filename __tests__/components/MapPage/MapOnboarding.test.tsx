import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native');
  return {
    ...RN,
    Platform: {
      ...RN.Platform,
      OS: 'web',
      select: (obj: any) => obj.web ?? obj.default,
    },
  };
});

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    primary: '#6f9488',
    primaryLight: '#eef5f2',
    surface: '#ffffff',
    text: '#222222',
    textMuted: '#666666',
    border: '#d9d9d9',
    boxShadows: { heavy: '0 8px 24px rgba(0,0,0,0.14)' },
    shadows: { heavy: {} },
  }),
}));

jest.mock('@expo/vector-icons/Feather', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return ({ name }: { name: string }) => React.createElement(Text, null, name);
});

jest.mock('@/components/ui/Button', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');
  return function MockButton({ label, onPress, testID }: { label: string; onPress?: () => void; testID?: string }) {
    return React.createElement(
      Pressable,
      { onPress, testID },
      React.createElement(Text, null, label),
    );
  };
});

// setup.ts has already loaded RN; establish the platform before the tour's
// module-time IS_WEB read instead of replacing a cached module factory.
const cachedRN = require('react-native')
const initialPlatform = cachedRN.Platform.OS
cachedRN.Platform.OS = 'web'
const { MapOnboarding, measureInFrame, restartMapOnboarding, tooltipPosition } =
  require('@/components/MapPage/MapOnboarding') as typeof import('@/components/MapPage/MapOnboarding')
afterAll(() => { cachedRN.Platform.OS = initialPlatform })
afterEach(() => jest.useRealTimers())

describe('MapOnboarding', () => {
  const setViewportWidth = (width: number) => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: width,
    });
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      writable: true,
      value: width,
    });
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: /max-width:\s*767px/.test(query) ? width <= 767 : false,
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }));
  };

  beforeEach(() => {
    jest.useFakeTimers();
    setViewportWidth(1280);
    localStorage.clear();
    localStorage.setItem('metravel_consent_v1', JSON.stringify({ necessary: true, analytics: false, date: 'test' }));
    document.body.removeAttribute('data-consent-banner-open');
    document.body.removeAttribute('data-consent-choice-made');
    document.documentElement.removeAttribute('data-consent-banner-open');
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it('does not auto-open on desktop web', async () => {
    const { queryByText, queryByTestId } = await render(<MapOnboarding mobileWebCoachmark={false} />);

    await act(async () => {
      jest.advanceTimersByTime(1200);
    });

    expect(queryByText('Карта путешествий')).toBeNull();
    expect(queryByTestId('onboarding-next')).toBeNull();
  });

  it('auto-opens a lightweight coachmark on mobile web', async () => {
    setViewportWidth(390);

    const { getByText, getByTestId } = await render(<MapOnboarding mobileWebCoachmark />);

    await act(async () => {
      await Promise.resolve();
    });

    await act(() => {
      jest.advanceTimersByTime(1200);
    });

    await act(async () => {
      await Promise.resolve();
    });

    // #2303 — the phone tour: the intro step, then steps on the phone toolbar.
    expect(getByText('Карта путешествий')).toBeTruthy();
    expect(getByTestId('onboarding-next')).toBeTruthy();
  });

  it('#4506 suppresses only automatic teaching for a target link, keeps manual help and ordinary first visit', async () => {
    setViewportWidth(390)
    const { queryByTestId, unmount } = await render(<MapOnboarding mobileWebCoachmark skipAutomaticTour />)
    await act(async () => { await Promise.resolve(); jest.advanceTimersByTime(1200) })
    expect(queryByTestId('onboarding-next')).toBeNull()
    await act(async () => { restartMapOnboarding() })
    expect(queryByTestId('onboarding-next')).toBeTruthy()
    // Leaving the targeted visit does not mark onboarding complete.
    await unmount()
    expect(localStorage.getItem('metravel_map_onboarding_completed')).toBeNull()
    const ordinary = await render(<MapOnboarding mobileWebCoachmark />)
    await act(async () => { await Promise.resolve() })
    await act(() => { jest.advanceTimersByTime(1200) })
    expect(ordinary.queryByTestId('onboarding-next')).toBeTruthy()
    await ordinary.rerender(<MapOnboarding mobileWebCoachmark skipAutomaticTour />)
    expect(ordinary.queryByTestId('onboarding-next')).toBeNull()
    expect(localStorage.getItem('metravel_map_onboarding_completed')).toBeNull()
  })

  it('defers mobile web coachmark while the consent banner is open', async () => {
    setViewportWidth(390);

    const { getByText, queryByTestId, rerender } = await render(
      <MapOnboarding mobileWebCoachmark suspendAutoOpen />,
    );

    await act(async () => {
      await Promise.resolve();
    });

    await act(() => {
      jest.advanceTimersByTime(1200);
    });

    expect(queryByTestId('onboarding-next')).toBeNull();

    await act(async () => {
      await rerender(<MapOnboarding mobileWebCoachmark suspendAutoOpen={false} />);
      await Promise.resolve();
    });

    await act(() => {
      jest.advanceTimersByTime(1200);
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(getByText('Карта путешествий')).toBeTruthy();
  });

  it('waits for the choice before a delayed cookie banner mounts and resumes even without storage', async () => {
    setViewportWidth(390)
    localStorage.removeItem('metravel_consent_v1')
    const { queryByTestId, getByTestId } = await render(<MapOnboarding mobileWebCoachmark />)

    await act(async () => { await Promise.resolve() })
    await act(() => { jest.advanceTimersByTime(1200) })
    expect(queryByTestId('onboarding-next')).toBeNull()

    await act(async () => {
      document.body.setAttribute('data-consent-choice-made', 'true')
      await Promise.resolve()
    })
    await act(() => { jest.advanceTimersByTime(1200) })
    expect(getByTestId('onboarding-next')).toBeTruthy()
  })

  it('still opens when restarted manually', async () => {
    const { getByText, getByTestId } = await render(<MapOnboarding mobileWebCoachmark={false} />);

    await act(async () => {
      restartMapOnboarding();
    });

    expect(getByText('Карта путешествий')).toBeTruthy();
    expect(getByTestId('onboarding-next')).toBeTruthy();
  });

  // #2251 — the tour mounts late (`shouldLoadOnboarding`): a «Подсказки» press
  // before that is replayed on mount instead of being dropped.
  it('a restart pressed before the tour mounts opens it on mount', async () => {
    restartMapOnboarding();

    const { getByText } = await render(<MapOnboarding mobileWebCoachmark={false} />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(getByText('Карта путешествий')).toBeTruthy();
  });

  it('a restart pressed before the tour mounts under the cookie banner shows once it closes', async () => {
    setViewportWidth(390);
    restartMapOnboarding();

    const { queryByTestId, getByTestId, rerender } = await render(
      <MapOnboarding mobileWebCoachmark suspendAutoOpen />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(queryByTestId('onboarding-next')).toBeNull();

    await act(async () => {
      await rerender(<MapOnboarding mobileWebCoachmark suspendAutoOpen={false} />);
      await Promise.resolve();
    });

    expect(getByTestId('onboarding-next')).toBeTruthy();
  });

  // #2251 — overlays show one at a time (#607, #1008): a manual restart while
  // the cookie banner is open waits for the banner to close.
  it('a manual restart while the cookie banner is open shows once the banner closes', async () => {
    setViewportWidth(390);

    const { queryByTestId, getByTestId, rerender } = await render(
      <MapOnboarding mobileWebCoachmark suspendAutoOpen />,
    );
    await act(async () => {
      restartMapOnboarding();
    });

    expect(queryByTestId('onboarding-next')).toBeNull();

    await act(async () => {
      await rerender(<MapOnboarding mobileWebCoachmark suspendAutoOpen={false} />);
      await Promise.resolve();
    });

    expect(getByTestId('onboarding-next')).toBeTruthy();
  });

  // #2263 — the tour overlay is not the viewport: on desktop web it starts under
  // the 64 px site header. Prod probe (1180×820): tab bottom 191 in the viewport,
  // card `top` 203 inside an overlay at y=64 → card at 267, 76 under the tab.
  // The target is measured in the overlay's coordinates, so the card stands
  // TOOLTIP_GAP_PX (12) under it wherever the overlay starts.
  it.each([0, 64])('the card stands 12 under its target with the overlay at y=%i', (frameTop) => {
    const tab = { top: 147, left: 40, width: 102, height: 44 };
    const frame = { top: frameTop, left: 0, width: 1180, height: 820 - frameTop };

    const local = measureInFrame(tab, frame);
    const pos = tooltipPosition(local, 'bottom');
    const cardTopInViewport = frame.top + (pos.top as number);
    const spotlightTopInViewport = frame.top + local.top;

    expect(cardTopInViewport - (tab.top + tab.height)).toBe(12);
    expect(spotlightTopInViewport).toBe(tab.top);
    expect(pos.left).toBe(tab.left);
  });
});

describe('deferred restart lifetime (#2305)', () => {
  it('consumes a delayed mount intent once and cancellation prevents a later visit reopening', async () => {
    const { cancelMapOnboardingRestart } = require('@/components/MapPage/mapOnboardingCommands')
    restartMapOnboarding()
    cancelMapOnboardingRestart()
    const cancelled = await render(<MapOnboarding mobileWebCoachmark={false} />)
    await act(async () => Promise.resolve())
    expect(cancelled.queryByTestId('onboarding-card')).toBeNull()
    await cancelled.unmount()
    restartMapOnboarding()
    const first = await render(<MapOnboarding mobileWebCoachmark={false} />)
    await act(async () => Promise.resolve())
    expect(first.getByTestId('onboarding-card')).toBeTruthy()
    await first.unmount()
    const second = await render(<MapOnboarding mobileWebCoachmark={false} />)
    await act(async () => Promise.resolve())
    expect(second.queryByTestId('onboarding-card')).toBeNull()
  })
})

describe('web tour follows rendered target movement (#2305)', () => {
  it('remeasures the actual DOM target on resize and captured scroll without remounting', async () => {
    expect(cachedRN.Platform.OS).toBe('web')
    jest.useFakeTimers()
    const target = document.createElement('div')
    target.setAttribute('data-testid', 'map-panel-tab-filters')
    document.body.appendChild(target)
    let targetTop = 150, frameTop = 64
    target.getBoundingClientRect = () => ({ top: targetTop, left: 24, width: 102, height: 44 } as DOMRect)
    Object.defineProperty((require('react-native').View as any).prototype, 'getBoundingClientRect', { configurable: true, value: () => ({ top: frameTop, left: 0, width: 1180, height: 756 }) })
    const query = jest.spyOn(document, 'querySelector')
    const view = await render(<MapOnboarding layout="desktop" mobileWebCoachmark={false} />)
    await act(async () => restartMapOnboarding())
    await fireEvent.press(view.getByTestId('onboarding-next'))
    await act(() => jest.advanceTimersByTime(30))
    expect(query).toHaveBeenCalledWith('[data-testid="map-panel-tab-filters"]')
    const spotlightTop = () => StyleSheet.flatten(
      view.getByTestId('onboarding-spotlight', { includeHiddenElements: true }).props.style,
    ).top
    expect(spotlightTop()).toBe(82)
    targetTop = 260
    await act(() => { window.dispatchEvent(new Event('resize')); jest.advanceTimersByTime(30) })
    expect(spotlightTop()).toBe(192)
    frameTop = 100
    await act(() => { window.dispatchEvent(new Event('scroll')); jest.advanceTimersByTime(30) })
    expect(spotlightTop()).toBe(156)
    await view.unmount()
    target.remove()
    query.mockRestore()
    delete (require('react-native').View as any).prototype.getBoundingClientRect
    jest.useRealTimers()
  })
})
