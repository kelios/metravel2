import { getOnlyHost } from '@/__tests__/helpers/hostQueries'
import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { createRootRegistry } from '@/__tests__/helpers/rawRootLifecycle';

const renderer = createRootRegistry();

const mockImageCardMedia = jest.fn((props: any) => React.createElement('mock-image-card-media', props));
// Мок повторяет контракт RelatedTravelActionStack (сам стек закрыт своим тестом):
// с `placeSave` ♥ — переключатель ЭТОЙ точки (testID `place-save-heart`), статус
// — только при статье.
const mockRelatedTravelActionStack = jest.fn((props: any) =>
  React.createElement(
    'related-travel-action-stack',
    props,
    props.placeSave
      ? React.createElement('place-save-heart', {
          testID: 'place-save-heart',
          accessibilityState: {
            checked: props.placeSave.isSaved,
            disabled: Boolean(props.placeSave.disabled),
            busy: Boolean(props.placeSave.busy),
          },
          onPress: () => {
            if (props.placeSave.disabled || props.placeSave.busy) return;
            void props.placeSave.onToggle();
          },
        })
      : null,
    props.relatedTravelUrl
      ? props.variant === 'inline' ? 'Был / Хочу / Планирую' : 'overlay status'
      : null,
  ),
);

jest.mock('react-dom', () => ({
  createPortal: (node: any) => node,
}));

jest.mock('@/components/ui/ImageCardMedia', () => ({
  __esModule: true,
  isIOSSafariUserAgent: (userAgent: string, maxTouchPoints = 0) => {
    const normalizedUserAgent = String(userAgent || '');
    const isIOSDevice = /iPad|iPhone|iPod/i.test(normalizedUserAgent) || (
      /Macintosh/i.test(normalizedUserAgent) && maxTouchPoints > 1
    );
    const isSafari = /Safari/i.test(normalizedUserAgent) && !/(Chrome|CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA|Chromium|Firefox)/i.test(normalizedUserAgent);
    return isIOSDevice && isSafari;
  },
  default: (props: any) => mockImageCardMedia(props),
}));

jest.mock('@/components/ui/CardActionPressable', () => {
  const React = require('react');
  const { Pressable } = require('react-native');
  return {
    __esModule: true,
    default: ({ children, ...props }: any) => React.createElement(Pressable, props, children),
  };
});

jest.mock('@/components/travel/RelatedTravelActionStack', () => ({
  __esModule: true,
  default: (props: any) => mockRelatedTravelActionStack(props),
}));

const PlacePopupCard = require('@/components/MapPage/Map/PlacePopupCard').default;
const mockColors = {
  text: '#111',
  textMuted: '#666',
  textOnDark: '#fff',
  primary: '#2f6f62',
  backgroundSecondary: '#f3f4f6',
  surface: '#fff',
  borderLight: '#ddd',
};

const findHeroPressable = (tree: any) => tree.container.queryAll((node: any) => (
  node.props?.accessibilityLabel === 'Открыть фото на весь экран' &&
  typeof node.props?.onPress === 'function'
))[0];

const findHeroExpandButton = (tree: any) => tree.container.queryAll((node: any) => (
  node.type === 'span' &&
  node.props?.['data-card-action'] === 'true' &&
  node.props?.['aria-hidden'] === 'true'
))[0];

const ancestorsOf = (node: any) => {
  const chain: any[] = [];
  let parent = node?.parent;
  while (parent) {
    chain.push(parent);
    parent = parent.parent;
  }
  return chain;
};

const nearestSharedAncestor = (a: any, b: any) => {
  const seen = new Set(ancestorsOf(a));
  return ancestorsOf(b).find((node) => seen.has(node)) ?? null;
};

const findRelatedTravelStack = (tree: any) =>
  tree.container.queryAll((node: any) => node.type === 'related-travel-action-stack')[0];

const findTextNode = (tree: any, text: string) =>
  tree.container.queryAll((node: any) => node.props?.children === text)[0];

const findPlaceSaveHeart = (tree: any) =>
  tree.container.queryAll((node: any) => node.type === 'place-save-heart')[0];

// Отдельной кнопки сохранения в ряду действий больше нет (08.11.2026): ни лейбла
// «Сохранить/Сохранено/Мои точки», ни checkbox-чипа.
const expectNoSeparateSaveChip = (tree: any) => {
  for (const label of ['Сохранить', 'Сохранено', 'Мои точки', 'В точках']) {
    expect(tree.container.queryAll((node: any) => node.props?.children === label)).toHaveLength(0);
    expect(
      tree.container.queryAll((node: any) => node.props?.accessibilityLabel === label, { includeSelf: true }),
    ).toHaveLength(0);
  }
  expect(
    tree.container.queryAll((node: any) => node.props?.accessibilityRole === 'checkbox', { includeSelf: true }),
  ).toHaveLength(0);
};

describe('PlacePopupCard', () => {
  const originalPlatform = Platform.OS;
  const originalWindowDimensions = require('react-native').useWindowDimensions;
  const originalUserAgent = window.navigator.userAgent;
  const originalMaxTouchPoints = window.navigator.maxTouchPoints;

  beforeEach(() => {
    (Platform as any).OS = 'web';
    mockImageCardMedia.mockClear();
    mockRelatedTravelActionStack.mockClear();
    require('react-native').useWindowDimensions = jest.fn(() => ({ width: 1024, height: 768, scale: 1, fontScale: 1 }));
  });

  afterEach(async () => {
    await renderer.cleanup();
    (Platform as any).OS = originalPlatform;
    require('react-native').useWindowDimensions = originalWindowDimensions;
    Object.defineProperty(window.navigator, 'userAgent', {
      value: originalUserAgent,
      configurable: true,
    });
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
      value: originalMaxTouchPoints,
      configurable: true,
    });
  });

  it('keeps the games row reserve fixed across pending, ready and empty results (#4412)', async () => {
    const tree = renderer.createRoot();
    const card = (gamesSlot?: React.ReactNode) => (
      <PlacePopupCard colors={mockColors} title="Тестовое место" popupSplit gamesSlot={gamesSlot} />
    );
    const reserve = () => getOnlyHost(tree.container, (node: any) => node.props?.testID === 'place-popup-games-reserve');
    for (const result of [null, 'В дорогу: раскраска', null]) {
      await React.act(async () => tree.render(card(<>{result}</>)));
      expect(StyleSheet.flatten(reserve().props.style)).toEqual(expect.objectContaining({ height: 44, flexShrink: 0 }));
    }
    await React.act(async () => tree.render(card()));
    expect(tree.container.queryAll((node: any) => node.props?.testID === 'place-popup-games-reserve')).toHaveLength(0);
  });

  it('passes actual popup hero dimensions to ImageCardMedia on web with contain fit and blur backdrop', async () => {
    await React.act(() => {
      renderer.createRoot().render(
        <PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          width={560}
        />
      );
    });

    expect(mockImageCardMedia).toHaveBeenCalled();
    const props = mockImageCardMedia.mock.calls[0]?.[0];
    expect(props).toBeTruthy();
    expect(props.fit).toBe('contain');
    expect(props.style).toEqual(StyleSheet.absoluteFill);
    expect(props.blurBackground).toBe(true);
    expect(props.allowCriticalWebBlur).toBe(true);
  });

  /**
   * #1221: попап отдавал в `<img>` conversion-URL точки как есть. Ownership-роуты идут
   * мимо кэша nginx (`X-Cache-Status: BYPASS`), поэтому без `?w=` бэкенд отвечает
   * МАСТЕРОМ с `no-store` — заново на каждое открытие точки. Замер прода 2026-08-03:
   * `address-image/355/conversions/…webp` — 288 202 B на слот 299 CSS.
   *
   * URL строится настоящим `optimizeImageUrl` (не моком): дефект был именно в том,
   * КАК собирается адрес, поэтому проверять это на подменённом билдере бессмысленно.
   */
  it('requests a stored derivative width for the popup hero instead of the bare conversion URL', async () => {
    await React.act(() => {
      renderer.createRoot().render(
        <PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://metravel.by/address-image/355/conversions/462e31db74f043c5884fa3f3803132f7.webp"
          width={560}
        />
      );
    });

    const src = String(mockImageCardMedia.mock.calls[0]?.[0]?.src ?? '');
    const width = Number(new URL(src).searchParams.get('w'));

    expect({ hasWidth: Number.isFinite(width) && width > 0 }).toEqual({ hasWidth: true });
    // Потолок производных семейства `address-image`: `w=960` → 200, `w=1280` → 400.
    expect({ width, withinFamilyCeiling: width <= 960 }).toEqual({ width, withinFamilyCeiling: true });
  });

  it('switches popup hero to compact layout on narrow viewport to keep it inside the screen', async () => {
    require('react-native').useWindowDimensions = jest.fn(() => ({ width: 360, height: 740, scale: 1, fontScale: 1 }));

    await React.act(() => {
      renderer.createRoot().render(
        <PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          width={560}
        />
      );
    });

    expect(mockImageCardMedia).toHaveBeenCalled();
    const props = mockImageCardMedia.mock.calls[0]?.[0];
    expect(props).toBeTruthy();
    expect(props.style).toEqual(StyleSheet.absoluteFill);
  });

  it('uses a compact hero on travel details popup layout', async () => {
    await React.act(() => {
      renderer.createRoot().render(
        <PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          width={560}
          compactLayout
        />
      );
    });

    expect(mockImageCardMedia).toHaveBeenCalled();
    const props = mockImageCardMedia.mock.calls[0]?.[0];
    expect(props).toBeTruthy();
    expect(props.style).toEqual(StyleSheet.absoluteFill);
  });

  it('reveals the bottom-card hero after load without a composited blur on iPhone Safari', async () => {
    require('react-native').useWindowDimensions = jest.fn(() => ({ width: 390, height: 844, scale: 1, fontScale: 1 }));
    Object.defineProperty(window.navigator, 'userAgent', {
      value:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      configurable: true,
    });
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
      value: 5,
      configurable: true,
    });

    await React.act(() => {
      renderer.createRoot().render(
        <PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          width={560}
          compactLayout
        />
      );
    });

    const props = mockImageCardMedia.mock.calls[0]?.[0];
    expect(props).toBeTruthy();
    expect(props.revealOnLoadOnly).toBe(true);
    expect(props.blurBackground).toBe(false);
    expect(props.allowCriticalWebBlur).toBe(false);
  });

  it('keeps popup hero on the existing immediate path outside iPhone Safari', async () => {
    await React.act(() => {
      renderer.createRoot().render(
        <PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          width={560}
        />
      );
    });

    const props = mockImageCardMedia.mock.calls[0]?.[0];
    expect(props).toBeTruthy();
    expect(props.revealOnLoadOnly).toBe(false);
  });

  it('opens FullscreenImageViewer when hero image is pressed', async () => {
    const FullscreenImageViewerModule = require('@/components/MapPage/Map/PlacePopupCard/FullscreenImageViewer');
    const fullscreenSpy = jest.spyOn(FullscreenImageViewerModule, 'default');

    let tree: any;
    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          width={560}
        />);
    });

    // Initially fullscreen viewer is rendered with visible=false
    const initialCalls = fullscreenSpy.mock.calls.map((args: any[]) => args[0]?.visible);
    expect(initialCalls.some((v: any) => v === false)).toBe(true);

    // Find the hero Pressable by accessibilityLabel and fire onPress
    const heroPressable = findHeroPressable(tree);
    expect(heroPressable).toBeTruthy();
    await React.act(() => {
      heroPressable.props.onPress();
    });

    // After press, viewer should have been called with visible=true
    const lastCall = fullscreenSpy.mock.calls[fullscreenSpy.mock.calls.length - 1]?.[0];
    expect(lastCall?.visible).toBe(true);
    fullscreenSpy.mockRestore();
  });

  it('stops web map events when opening the fullscreen image viewer', async () => {
    let tree: any;
    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          width={560}
        />);
    });

    const heroPressable = findHeroPressable(tree);
    expect(heroPressable).toBeTruthy();
    expect(heroPressable.props.dataSet).toEqual({ cardAction: 'true' });

    const stopPropagation = jest.fn();
    await React.act(() => {
      heroPressable.props.onMouseDown({ stopPropagation });
      heroPressable.props.onPress({ stopPropagation });
    });

    expect(stopPropagation).toHaveBeenCalledTimes(2);
  });

  it('opens the fullscreen image viewer from the visible expand button capture handler', async () => {
    const FullscreenImageViewerModule = require('@/components/MapPage/Map/PlacePopupCard/FullscreenImageViewer');
    const fullscreenSpy = jest.spyOn(FullscreenImageViewerModule, 'default');

    let tree: any;
    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          width={560}
        />);
    });

    const expandButton = findHeroExpandButton(tree);
    expect(expandButton).toBeTruthy();

    const stopPropagation = jest.fn();
    const preventDefault = jest.fn();
    await React.act(() => {
      expandButton.props.onPointerDownCapture({ stopPropagation, preventDefault });
    });

    const lastCall = fullscreenSpy.mock.calls[fullscreenSpy.mock.calls.length - 1]?.[0];
    expect(stopPropagation).toHaveBeenCalled();
    expect(preventDefault).toHaveBeenCalled();
    expect(lastCall?.visible).toBe(true);
    fullscreenSpy.mockRestore();
  });

  it('renders related travel status inline with visible text in bottom-card layout', async () => {
    require('react-native').useWindowDimensions = jest.fn(() => ({ width: 390, height: 844, scale: 1, fontScale: 1 }));

    let tree: any;
    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          relatedTravelUrl="/travel/42"
          width={390}
          compactLayout
        />);
    });

    expect(mockRelatedTravelActionStack).toHaveBeenCalledTimes(1);
    expect(mockRelatedTravelActionStack.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({
        variant: 'inline',
      }),
    );
    expect(JSON.stringify(tree.container.toJSON())).toContain('Был / Хочу / Планирую');
  });

  it('threads the explicit related travel id into the ♥/status stack and re-renders it on change (#1960)', async () => {
    const renderCard = (relatedTravelId: number | null) => (
      <PlacePopupCard
        colors={mockColors as any}
        title="Национальная библиотека"
        imageUrl="https://example.com/photo.jpg"
        relatedTravelUrl="https://metravel.by/travels/iz-mozyrya-v-mikashevichi"
        relatedTravelId={relatedTravelId}
      />
    );

    let tree: any;
    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(renderCard(389));
    });

    expect(mockRelatedTravelActionStack.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        relatedTravelUrl: 'https://metravel.by/travels/iz-mozyrya-v-mikashevichi',
        relatedTravelId: 389,
        variant: 'overlay',
      }),
    );

    // Id входит в deps мемоизированного стека: смена точки с тем же url не должна
    // оставить на ♥/статусе id предыдущей статьи.
    await React.act(() => {
      tree.render(renderCard(646));
    });

    expect(mockRelatedTravelActionStack.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({ relatedTravelId: 646 }),
    );
  });

  it('uses shared bottom-card action geometry on web and Android', () => {
    const { getStyles } = require('@/components/MapPage/Map/PlacePopupCard/styles');
    const originalOs = Platform.OS;

    try {
      (Platform as any).OS = 'web';
      const webStyles = getStyles(mockColors as any, 'compact', 390, 220, true, false, true);
      const webBubble = StyleSheet.flatten(webStyles.iconActionBubble);
      const webLabel = StyleSheet.flatten(webStyles.iconActionLabel);
      const webNavGrid = StyleSheet.flatten(webStyles.navGrid);
      const webNavItem = StyleSheet.flatten(webStyles.navGridItem);

      (Platform as any).OS = 'android';
      const androidStyles = getStyles(mockColors as any, 'compact', 390, 220, true, false, true);
      const androidBubble = StyleSheet.flatten(androidStyles.iconActionBubble);
      const androidLabel = StyleSheet.flatten(androidStyles.iconActionLabel);
      const androidNavGrid = StyleSheet.flatten(androidStyles.navGrid);
      const androidNavItem = StyleSheet.flatten(androidStyles.navGridItem);

      expect(androidBubble.width).toBe(webBubble.width);
      expect(androidBubble.height).toBe(webBubble.height);
      expect(androidBubble.width).toBeGreaterThanOrEqual(44);
      expect(androidLabel.fontSize).toBe(webLabel.fontSize);
      expect(androidLabel.lineHeight).toBe(webLabel.lineHeight);
      expect(androidNavGrid.rowGap).toBe(webNavGrid.rowGap);
      expect(androidNavGrid.paddingTop).toBe(webNavGrid.paddingTop);
      expect(androidNavItem.gap).toBe(webNavItem.gap);
      expect(androidNavItem.paddingVertical).toBe(webNavItem.paddingVertical);
    } finally {
      (Platform as any).OS = originalOs;
    }
  });

  it('opens the fullscreen image viewer from capture handlers before Leaflet popup event guards', async () => {
    const FullscreenImageViewerModule = require('@/components/MapPage/Map/PlacePopupCard/FullscreenImageViewer');
    const fullscreenSpy = jest.spyOn(FullscreenImageViewerModule, 'default');

    let tree: any;
    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          width={560}
        />);
    });

    const heroPressable = tree.container.queryAll((node: any) => (
      node.props?.dataSet?.cardAction === 'true' &&
      typeof node.props?.onClickCapture === 'function' &&
      typeof node.props?.onTouchEndCapture === 'function'
    ))[0];
    expect(heroPressable).toBeTruthy();
    expect(typeof heroPressable.props.onClickCapture).toBe('function');
    expect(typeof heroPressable.props.onTouchEndCapture).toBe('function');

    const stopPropagation = jest.fn();
    await React.act(() => {
      heroPressable.props.onClickCapture({ stopPropagation });
    });

    const lastCall = fullscreenSpy.mock.calls[fullscreenSpy.mock.calls.length - 1]?.[0];
    expect(stopPropagation).toHaveBeenCalled();
    expect(lastCall?.visible).toBe(true);
    fullscreenSpy.mockRestore();
  });

  it('renders the fallback Google action and opens navigation options in the picker sheet', async () => {
    // The «Навигация» toggle now opens the ActionListSheet picker (a selectable list)
    // on every surface — including the desktop popup — instead of expanding an inline
    // grid that pushed the height-capped card into an awkward internal scroll.
    let tree: any;

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          coord="53.9, 27.56"
          onOpenGoogleMaps={jest.fn()}
          onOpenAppleMaps={jest.fn()}
          onOpenOrganicMaps={jest.fn()}
          onOpenWaze={jest.fn()}
          onOpenYandexMaps={jest.fn()}
          onOpenYandexNavi={jest.fn()}
          onOpenOpenStreetMap={jest.fn()}
          onAddPoint={jest.fn()}
        />);
    });

    const findLabel = (label: string) =>
      tree.container.queryAll((node: any) => node.props?.children === label);

    expect(findLabel('Google Maps').length).toBeGreaterThan(0);

    const googleAction = getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Открыть точку в Google Maps');
    expect(googleAction).toBeTruthy();

    // Toggle carries the sheet-open affordance (not the old inline show/hide label).
    const moreAction = getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Открыть способы навигации');
    await React.act(() => {
      moreAction.props.onPress();
    });

    // The picker sheet lists every navigator to choose from.
    expect(findLabel('Organic').length).toBeGreaterThan(0);
    expect(findLabel('Apple').length).toBeGreaterThan(0);
    expect(findLabel('Waze').length).toBeGreaterThan(0);
    expect(findLabel('Яндекс Карты').length).toBeGreaterThan(0);
    expect(findLabel('Яндекс Нави').length).toBeGreaterThan(0);
    expect(findLabel('OSM').length).toBeGreaterThan(0);
  });

  it('runs the Google navigation handler when the popup action is pressed', async () => {
    const onOpenGoogleMaps = jest.fn();
    let tree: any;

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          coord="53.9, 27.56"
          onOpenGoogleMaps={onOpenGoogleMaps}
        />);
    });

    const googleAction = getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Открыть точку в Google Maps');

    await React.act(() => {
      googleAction.props.onPress();
    });

    expect(onOpenGoogleMaps).toHaveBeenCalledTimes(1);
  });

  it('toggles the point save through the ♥ (onAddPoint) and renders no separate save chip', async () => {
    const onAddPoint = jest.fn();
    let tree: any;

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          coord="53.9, 27.56"
          relatedTravelUrl="/travels/krakow"
          onAddPoint={onAddPoint}
        />);
    });

    // ♥ стека получает toggle ЭТОЙ точки, а не статьи-источника.
    expect(mockRelatedTravelActionStack.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        relatedTravelUrl: '/travels/krakow',
        placeSave: expect.objectContaining({ isSaved: false, onToggle: onAddPoint, busy: false, disabled: false }),
      }),
    );
    const heart = findPlaceSaveHeart(tree);
    expect(heart.props.accessibilityState.checked).toBe(false);

    await React.act(() => {
      heart.props.onPress();
    });

    expect(onAddPoint).toHaveBeenCalledTimes(1);
    expectNoSeparateSaveChip(tree);
  });

  it('renders a ♥-only stack (point save) when the place has no related article', async () => {
    const onAddPoint = jest.fn();
    let tree: any;

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          coord="53.9, 27.56"
          onAddPoint={onAddPoint}
        />);
    });

    const stackProps = mockRelatedTravelActionStack.mock.calls.at(-1)?.[0];
    expect(stackProps).toEqual(expect.objectContaining({ variant: 'overlay' }));
    expect(stackProps.relatedTravelUrl).toBeFalsy();
    expect(findPlaceSaveHeart(tree)).toBeTruthy();
    expect(JSON.stringify(tree.container.toJSON())).not.toContain('overlay status');
    expectNoSeparateSaveChip(tree);
  });

  it('does not render the ♥/status stack when there is neither an article nor a point save', async () => {
    await React.act(() => {
      renderer.createRoot().render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          coord="53.9, 27.56"
        />);
    });

    expect(mockRelatedTravelActionStack).not.toHaveBeenCalled();
  });

  it('keeps the article ♥ when the card cannot save the point (no onAddPoint)', async () => {
    await React.act(() => {
      renderer.createRoot().render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          relatedTravelUrl="/travels/krakow"
        />);
    });

    expect(mockRelatedTravelActionStack.mock.calls.at(-1)?.[0].placeSave).toBeUndefined();
  });

  it('renders an explicit popup close button when an onClose handler is provided', async () => {
    const onClose = jest.fn();
    let tree: any;

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          imageUrl="https://example.com/photo.jpg"
          onClose={onClose}
        />);
    });

    const closeButton = getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Закрыть попап');

    expect(closeButton).toBeTruthy();
    await React.act(() => {
      closeButton.props.onPress();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('disables the ♥ point save when addDisabled is true', async () => {
    const onAddPoint = jest.fn();
    let tree: any;

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          coord="53.9, 27.56"
          onAddPoint={onAddPoint}
          addDisabled
        />);
    });

    const heart = findPlaceSaveHeart(tree);
    expect(heart.props.accessibilityState.disabled).toBe(true);
    await React.act(() => {
      heart.props.onPress();
    });
    expect(onAddPoint).not.toHaveBeenCalled();
  });

  it('shows the filled ♥ on the bottom card when the point is saved and toggles it off', async () => {
    const onAddPoint = jest.fn();
    let tree: any;

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          coord="53.9, 27.56"
          onAddPoint={onAddPoint}
          isSaved
          compactLayout
        />);
    });

    expect(mockRelatedTravelActionStack.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({ variant: 'inline', placeSave: expect.objectContaining({ isSaved: true }) }),
    );
    const heart = findPlaceSaveHeart(tree);
    expect(heart.props.accessibilityState.checked).toBe(true);
    expect(heart.props.accessibilityState.disabled).toBe(false);

    await React.act(() => {
      heart.props.onPress();
    });
    expect(onAddPoint).toHaveBeenCalledTimes(1);
    expectNoSeparateSaveChip(tree);
  });

  it('marks the bottom-card ♥ as busy/disabled while a save is in flight', async () => {
    let tree: any;

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          coord="53.9, 27.56"
          onAddPoint={jest.fn()}
          isAdding
          addDisabled
          compactLayout
        />);
    });

    const heart = findPlaceSaveHeart(tree);
    expect(heart.props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true, busy: true }),
    );
  });

  it('puts the ♥ point save into the fullscreen mobile overlay footer (only save entry there)', async () => {
    require('react-native').useWindowDimensions = jest.fn(() => ({ width: 390, height: 844, scale: 1, fontScale: 1 }));
    const onAddPoint = jest.fn();
    let tree: any;

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          coord="53.9, 27.56"
          imageUrl="https://example.com/photo.jpg"
          relatedTravelUrl="/travels/krakow"
          onAddPoint={onAddPoint}
          compactLayout
          fullscreenOnMobile
        />);
    });

    expect(mockRelatedTravelActionStack.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({ variant: 'inline' }),
    );
    const heart = findPlaceSaveHeart(tree);
    expect(heart).toBeTruthy();
    await React.act(() => {
      heart.props.onPress();
    });
    expect(onAddPoint).toHaveBeenCalledTimes(1);
    expectNoSeparateSaveChip(tree);
  });

  it('opens the page through the popup handler when the page action is pressed', async () => {
    const onOpenArticle = jest.fn();
    let tree: any;

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          articleHref="/travels/test-route"
          coord="53.9, 27.56"
          onBuildRoute={jest.fn()}
          onOpenArticle={onOpenArticle}
        />);
    });

    const linkAction = getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Читать статью');

    await React.act(() => {
      linkAction.props.onPress();
    });

    expect(onOpenArticle).toHaveBeenCalledTimes(1);
  });

  // #3583: режим «Маршрут» — «Старт/Финиш здесь» занимает слот «Маршрут от меня».
  it.each([
    ['start', 'Сделать это место стартом маршрута', 'Старт здесь'],
    ['end', 'Сделать это место финишем маршрута', 'Финиш здесь'],
  ] as const)('renders the route %s action in the route slot', async (kind, a11yLabel, label) => {
    const onPress = jest.fn();
    let tree: any;

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          coord="53.9, 27.56"
          routeEndpointAction={{ kind, onPress }}
        />);
    });

    const action = getOnlyHost(tree.container, (node: any) => node.props?.testID === 'popup-route-endpoint-action');
    expect(action.props.accessibilityLabel).toBe(a11yLabel);
    expect(tree.container.queryAll((node: any) => node.props?.children === label).length).toBeGreaterThan(0);
    // Слот один: запасная основная кнопка не дублирует действие.
    expect(tree.container.queryAll((node: any) => node.props?.testID === 'popup-primary-action')).toHaveLength(0);

    await React.act(() => {
      action.props.onPress();
    });
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders a page action for article routes', async () => {
    let tree: any;

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          articleHref="/article/test-post"
          coord="53.9, 27.56"
          onBuildRoute={jest.fn()}
          onOpenArticle={jest.fn()}
        />);
    });

    const articleAction = getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Читать статью');
    expect(articleAction).toBeTruthy();
    // #3603 — the hover tooltip repeats the visible label, not the old «Открыть статью по точке».
    expect(articleAction.props.title).toBe('Читать статью');
    expect(
      tree.container.queryAll((node: any) => node.props?.children === 'Читать статью').length,
    ).toBeGreaterThan(0);
  });

  it('keeps mobile bottom-card actions labeled and preserves article accessibility', async () => {
    require('react-native').useWindowDimensions = jest.fn(() => ({ width: 390, height: 844, scale: 1, fontScale: 1 }));

    let tree: any;

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Test point"
          articleHref="/article/test-post"
          coord="53.9, 27.56"
          imageUrl="https://example.com/photo.jpg"
          onOpenArticle={jest.fn()}
          onAddPoint={jest.fn()}
          bottomSheetSplit
          compactLayout
        />);
    });

    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Читать статью')).toBeTruthy();
    expect(
      tree.container.queryAll((node: any) => node.props?.children === 'Читать статью').length,
    ).toBeGreaterThan(0);
    expect(
      tree.container.queryAll((node: any) => node.props?.children === 'Открыть страницу').length,
    ).toBe(0);
  });

  it('does not render an article primary action without a valid article href', async () => {
    require('react-native').useWindowDimensions = jest.fn(() => ({ width: 390, height: 844, scale: 1, fontScale: 1 }));

    let tree: any;
    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Travel point"
          coord="53.9, 27.56"
          imageUrl="https://example.com/photo.jpg"
          onOpenArticle={jest.fn()}
          onOpenGoogleMaps={jest.fn()}
          bottomSheetSplit
          compactLayout
        />);
    });

    expect(tree.container.queryAll((node: any) => node.props?.["accessibilityLabel"] === 'Открыть статью о точке', { includeSelf: true })).toHaveLength(0);
    expect(tree.container.queryAll((node: any) => node.props?.["accessibilityLabel"] === 'Читать статью', { includeSelf: true })).toHaveLength(0);
  });

  it('keeps the mobile bottom-card photo compact enough for actions and exposes map/share actions', async () => {
    require('react-native').useWindowDimensions = jest.fn(() => ({ width: 390, height: 844, scale: 1, fontScale: 1 }));

    let tree: any;
    const longTitle = 'Очень длинный адрес точки, который раньше занимал несколько строк и перекрывал действия';
    const longSubtitle = 'Podzamcze, Old Town, Stare Miasto, Краков, Малопольское воеводство, Польша';

    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title={longTitle}
          subtitle={longSubtitle}
          coord="53.9, 27.56"
          imageUrl="https://example.com/photo.jpg"
          onOpenGoogleMaps={jest.fn()}
          onOpenAppleMaps={jest.fn()}
          onOpenOrganicMaps={jest.fn()}
          onOpenWaze={jest.fn()}
          onOpenYandexMaps={jest.fn()}
          onOpenYandexNavi={jest.fn()}
          onOpenOpenStreetMap={jest.fn()}
          onShareTelegram={jest.fn()}
          onCopyCoord={jest.fn()}
          bottomSheetSplit
          compactLayout
        />);
    });

    // Hero-caption layout: the photo has no max-height cap anymore — it absorbs
    // the space freed by moving the title/coords onto the photo (flexGrow:1).
    const hero = tree.container.queryAll((node: any) => {
      const style = StyleSheet.flatten(node.props?.style);
      return style?.flexBasis === '58%' && style?.flexGrow === 1 && style?.minHeight === '46%';
    })[0];

    expect(hero).toBeTruthy();
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Скопировать координаты')).toBeTruthy();
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Открыть точку в Google Maps')).toBeTruthy();
    const navToggle = getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Открыть способы навигации');
    expect(navToggle.props.accessibilityState).toEqual({ expanded: false });

    await React.act(() => {
      navToggle.props.onPress();
    });

    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Открыть способы навигации').props.accessibilityState).toEqual({ expanded: true });
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Apple Maps')).toBeTruthy();
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Organic Maps')).toBeTruthy();
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Waze')).toBeTruthy();
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Яндекс Карты')).toBeTruthy();
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Яндекс Навигатор')).toBeTruthy();
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'OpenStreetMap')).toBeTruthy();
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Поделиться в Telegram')).toBeTruthy();
    // #4082: на web подложка листа только для указателя, с клавиатуры закрывают Escape и ✕.
    expect(getOnlyHost(tree.container, (node: any) => node.props?.testID === 'bottom-sheet-backdrop').props['aria-hidden']).toBe(true);
    expect(tree.container.queryAll((node: any) => node.props?.["accessibilityLabel"] === 'Показать способы навигации', { includeSelf: true })).toHaveLength(0);
    expect(tree.container.queryAll((node: any) => node.props?.children === 'Навигация и действия').length).toBeGreaterThan(0);
    expect(tree.container.queryAll((node: any) => node.props?.children === 'Apple').length).toBeGreaterThan(0);
    expect(tree.container.queryAll((node: any) => node.props?.children === 'Organic').length).toBeGreaterThan(0);
    expect(tree.container.queryAll((node: any) => node.props?.children === 'Яндекс Карты').length).toBeGreaterThan(0);
    expect(
      tree.container.queryAll((node: any) => node.props?.children === longTitle && node.props?.numberOfLines === 2).length,
    ).toBeGreaterThan(0);
  });

  // #1779 — карточка места на телефоне тратила три подряд полноширинных ряда на
  // координаты, пару ♥/«Был здесь» и ряд действий. Оба теста ниже фиксируют, что
  // рядов стало на один меньше в каждой из двух конфигураций точки, а все
  // действия остались на месте (сохранение точки с 08.11.2026 — это ♥ стека).
  it('draws the travel actions on the hero photo instead of a separate row below it (#1779)', async () => {
    require('react-native').useWindowDimensions = jest.fn(() => ({ width: 375, height: 812, scale: 1, fontScale: 1 }));

    let tree: any;
    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Живой музей обважанка (Żywe Muzeum Obwarzanka)"
          subtitle="Краков, Малопольское воеводство, Польша"
          coord="50.06659, 19.94098"
          imageUrl="https://example.com/photo.jpg"
          relatedTravelUrl="/travel/42"
          articleHref="/travels/test"
          onOpenArticle={jest.fn()}
          onBuildRoute={jest.fn()}
          onAddPoint={jest.fn()}
          onCopyCoord={jest.fn()}
          onOpenGoogleMaps={jest.fn()}
          width={375}
          compactLayout
        />);
    });

    const stack = findRelatedTravelStack(tree);
    expect(stack).toBeTruthy();
    // Подпись статуса остаётся видимой — на скрим она переехала целиком, а не
    // выродилась в иконку без текста (`compact` на мобильном прячет текст).
    // Сам лейбл — контракт RelatedTravelActionStack, он закрыт его собственным
    // тестом; здесь проверяем только что вариант не подменили на compact.
    expect(stack.props.variant).toBe('inline');

    // ♥/статус живут внутри подписи героя (absolute, прижата к низу фото),
    // а не отдельным рядом в потоке карточки.
    const caption = ancestorsOf(stack).find((node: any) => {
      const style = StyleSheet.flatten(node.props?.style);
      return style?.position === 'absolute' && style?.bottom === 0 && style?.left === 0 && style?.right === 0;
    });
    expect(caption).toBeTruthy();

    // Координаты тоже на фото: под героем их строки нет.
    const coordText = findTextNode(tree, '50.06659, 19.94098');
    expect(coordText).toBeTruthy();
    expect(
      ancestorsOf(coordText).some((node: any) => {
        const style = StyleSheet.flatten(node.props?.style);
        return style?.position === 'absolute' && style?.bottom === 0;
      }),
    ).toBe(true);

    // Все действия на месте (сохранение точки — ♥ на фото).
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Скопировать координаты')).toBeTruthy();
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Построить маршрут от моего местоположения')).toBeTruthy();
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Читать статью')).toBeTruthy();
    // Сохранение точки — ♥ в том же стеке, отдельной кнопки в ряду нет.
    expect(findPlaceSaveHeart(tree)).toBeTruthy();
    expectNoSeparateSaveChip(tree);
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Открыть способы навигации')).toBeTruthy();
  });

  it('shares one row between the coordinates and the travel actions when the point has no photo (#1779)', async () => {
    require('react-native').useWindowDimensions = jest.fn(() => ({ width: 375, height: 812, scale: 1, fontScale: 1 }));

    let tree: any;
    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard
          colors={mockColors as any}
          title="Река Ислочь"
          coord="53.98326, 26.98798"
          relatedTravelUrl="/travel/42"
          articleHref="/travels/test"
          onOpenArticle={jest.fn()}
          onBuildRoute={jest.fn()}
          onAddPoint={jest.fn()}
          onCopyCoord={jest.fn()}
          onOpenGoogleMaps={jest.fn()}
          width={375}
          compactLayout
        />);
    });

    const coordText = findTextNode(tree, '53.98326, 26.98798');
    const stack = findRelatedTravelStack(tree);
    expect(coordText).toBeTruthy();
    expect(stack).toBeTruthy();

    // Ближайший общий предок — один горизонтальный ряд: раньше это были два
    // независимых полноширинных блока в колонке футера.
    const shared = nearestSharedAncestor(coordText, stack);
    expect(shared).toBeTruthy();
    expect(StyleSheet.flatten(shared.props?.style)).toEqual(
      expect.objectContaining({ flexDirection: 'row', alignItems: 'center' }),
    );

    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Скопировать координаты')).toBeTruthy();
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Построить маршрут от моего местоположения')).toBeTruthy();
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Читать статью')).toBeTruthy();
    // Сохранение точки — ♥ в том же стеке, отдельной кнопки в ряду нет.
    expect(findPlaceSaveHeart(tree)).toBeTruthy();
    expectNoSeparateSaveChip(tree);
    expect(getOnlyHost(tree.container, (node: any) => node.props?.["accessibilityLabel"] === 'Открыть способы навигации')).toBeTruthy();
  });
});


it.each([false, true])('#2482 renders title and subtitle markup for popup hero=%s while media keeps string alt', async (bottomSheetSplit) => {
  const originalOS = Platform.OS;
  Platform.OS = 'web';
  try {
    let tree: any;
    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<PlacePopupCard colors={mockColors as any} title="Тайны дворца" subtitle="Гомель, Беларусь" imageUrl="https://example.com/cover.jpg"
        bottomSheetSplit={bottomSheetSplit} renderText={(text: string) => <span lang="ru">{text}</span>} />);
    });
    const parts = tree.container.queryAll((node: any) => node.type === 'span', { includeSelf: true }).filter((node: any) => node.props.lang === 'ru');
    expect(parts.some((node: any) => node.props.children === 'Тайны дворца')).toBe(true);
    expect(parts.some((node: any) => node.props.children === 'Гомель, Беларусь')).toBe(true);
    expect(mockImageCardMedia.mock.calls.at(-1)?.[0].alt).toBe('Тайны дворца');
  } finally { Platform.OS = originalOS; }
});
