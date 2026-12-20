import type React from 'react';
import type { Root } from 'react-dom/client';

// Map keyboard contract in real React Native Web DOM:
// #3651 layers switches + popover Escape, #3602 fullscreen photo focus,
// #3594 marker popup focus/Escape.

let act: typeof import('react').act;
let createElement: typeof import('react').createElement;
let useState: typeof import('react').useState;
let createRoot: typeof import('react-dom/client').createRoot;
let SwitchPressable: typeof import('@/components/ui/SwitchPressable').default;
let MapMobilePopover: typeof import('@/components/MapPage/MapMobile/MapMobilePopover').MapMobilePopover;
let FullscreenImageViewer: typeof import('@/components/MapPage/Map/PlacePopupCard/FullscreenImageViewer').default;
let useMapPopupKeyboardFocus: typeof import('@/components/MapPage/Map/useMapPopupKeyboardFocus').useMapPopupKeyboardFocus;
let getThemedColors: typeof import('@/constants/designSystem').getThemedColors;

beforeAll(() => {
  // Load real RNW into a fresh registry; setup.ts otherwise caches native mocks.
  jest.resetModules();
  jest.doMock('react-native', () => jest.requireActual('react-native-web'));
  jest.doMock('@expo/vector-icons/Feather', () => ({ __esModule: true, default: () => null }));
  jest.doMock('@/i18n', () => ({ translate: (key: string) => key }));
  jest.doMock('@/components/ui/ImageCardMedia', () => ({ __esModule: true, default: () => null }));
  jest.doMock('@/utils/imageOptimization', () => ({ optimizeImageUrl: (url: string) => url }));
  jest.doMock('@/hooks/useSafeAreaInsetsSafe', () => ({
    useSafeAreaInsetsSafe: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  }));
  ({ act, createElement, useState } = require('react'));
  ({ createRoot } = require('react-dom/client'));
  SwitchPressable = require('@/components/ui/SwitchPressable').default;
  ({ MapMobilePopover } = require('@/components/MapPage/MapMobile/MapMobilePopover'));
  FullscreenImageViewer = require('@/components/MapPage/Map/PlacePopupCard/FullscreenImageViewer').default;
  ({ useMapPopupKeyboardFocus } = require('@/components/MapPage/Map/useMapPopupKeyboardFocus'));
  ({ getThemedColors } = require('@/constants/designSystem'));
});

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

const key = async (node: Element, value: string, init: KeyboardEventInit = {}, type: 'keydown' | 'keyup' = 'keydown') => {
  const event = new KeyboardEvent(type, { key: value, bubbles: true, cancelable: true, ...init });
  await act(async () => { node.dispatchEvent(event); });
  return event;
};

describe('map keyboard a11y (web DOM)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    document.body.innerHTML = '';
  });

  const render = async (element: React.ReactElement) => {
    await act(async () => root.render(element));
  };

  describe('SwitchPressable (#3651)', () => {
    it.each([' ', 'Spacebar'])('toggles a focused switch once with %j and prevents scrolling', async (value) => {
      const onToggle = jest.fn();
      await render(createElement(SwitchPressable, { onToggle, accessibilityState: { checked: false } }));
      const node = container.querySelector<HTMLElement>('[role="switch"]')!;
      expect(node.getAttribute('aria-checked')).toBe('false');
      node.focus();
      expect((await key(node, value)).defaultPrevented).toBe(true);
      expect((await key(node, value, { repeat: true })).defaultPrevented).toBe(true);
      await key(node, value, {}, 'keyup');
      expect(onToggle).toHaveBeenCalledTimes(1);
    });

    it('keeps Enter and pointer activation on RNW and ignores a disabled switch', async () => {
      const onToggle = jest.fn();
      await render(createElement(SwitchPressable, { onToggle }));
      let node = container.querySelector<HTMLElement>('[role="switch"]')!;
      node.focus();
      await key(node, 'Enter');
      await key(node, 'Enter', {}, 'keyup');
      expect(onToggle).toHaveBeenCalledTimes(1);
      await act(async () => node.click());
      expect(onToggle).toHaveBeenCalledTimes(2);

      await render(createElement(SwitchPressable, { onToggle, disabled: true }));
      node = container.querySelector<HTMLElement>('[role="switch"]')!;
      node.focus();
      await key(node, ' ');
      expect(onToggle).toHaveBeenCalledTimes(2);
    });

    it('supports the checkbox role with the same keyboard model', async () => {
      const onToggle = jest.fn();
      await render(createElement(SwitchPressable, { onToggle, role: 'checkbox' }));
      const node = container.querySelector<HTMLElement>('[role="checkbox"]')!;
      node.focus();
      await key(node, ' ');
      expect(onToggle).toHaveBeenCalledTimes(1);
    });
  });

  describe('MapMobilePopover Escape (#3651)', () => {
    const Harness = ({ onClose }: { onClose: jest.Mock }) => {
      const [open, setOpen] = useState(false);
      return createElement(
        'div',
        null,
        createElement('button', { type: 'button', 'data-testid': 'opener', onClick: () => setOpen(true) }, 'Layers'),
        open
          ? createElement(
              MapMobilePopover,
              {
                colors: getThemedColors(false),
                top: 0,
                onRequestClose: () => {
                  onClose();
                  setOpen(false);
                },
                testID: 'layers',
                accessibleRegionName: 'Map layers',
              },
              createElement(SwitchPressable, { onToggle: () => undefined, testID: 'satellite' }),
            )
          : null,
      );
    };

    it('closes on Escape from a layer switch and returns focus to the opener', async () => {
      const onClose = jest.fn();
      await render(createElement(Harness, { onClose }));
      const opener = container.querySelector<HTMLElement>('[data-testid="opener"]')!;
      opener.focus();
      await act(async () => opener.click());
      expect(container.querySelector('[data-testid="layers-card"]')?.getAttribute('role')).toBe('region');
      expect(container.querySelector('[data-testid="layers-card"]')?.getAttribute('aria-label')).toBe('Map layers');
      expect(container.querySelector('[data-testid="layers-backdrop"]')?.getAttribute('aria-hidden')).toBe('true');
      const layer = container.querySelector<HTMLElement>('[data-testid="satellite"]')!;
      layer.focus();
      const event = await key(layer, 'Escape');
      expect(event.defaultPrevented).toBe(true);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(container.querySelector('[data-testid="layers-card"]')).toBeNull();
      expect(document.activeElement).toBe(opener);
    });

    it('closes on Escape while focus is still on the opener, ignores Escape elsewhere', async () => {
      const onClose = jest.fn();
      const outside = document.createElement('button');
      document.body.appendChild(outside);
      await render(createElement(Harness, { onClose }));
      const opener = container.querySelector<HTMLElement>('[data-testid="opener"]')!;
      opener.focus();
      await act(async () => opener.click());

      outside.focus();
      expect((await key(outside, 'Escape')).defaultPrevented).toBe(false);
      expect(onClose).not.toHaveBeenCalled();

      opener.focus();
      await key(opener, 'Escape');
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('FullscreenImageViewer focus (#3602)', () => {
    const Harness = () => {
      const [visible, setVisible] = useState(false);
      return createElement(
        'div',
        null,
        createElement('button', { type: 'button', 'data-testid': 'open-photo', onClick: () => setVisible(true) }, 'Open'),
        createElement('button', { type: 'button', 'data-testid': 'map-behind' }, 'Close popup'),
        createElement(FullscreenImageViewer, {
          imageUrl: 'https://example.com/photo.jpg',
          alt: 'Белый Ковель',
          visible,
          onClose: () => setVisible(false),
          colors: getThemedColors(false),
        }),
      );
    };

    it('moves focus to «Close photo», keeps Tab inside and returns focus to the opener on Escape', async () => {
      await render(createElement(Harness));
      const opener = container.querySelector<HTMLElement>('[data-testid="open-photo"]')!;
      opener.focus();
      await act(async () => opener.click());
      await act(async () => { await nextFrame(); });

      const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')!;
      expect(dialog.getAttribute('aria-modal')).toBe('true');
      expect(dialog.getAttribute('aria-label')).toBe('Белый Ковель');
      const close = dialog.querySelector('button')!;
      expect(document.activeElement).toBe(close);

      await key(close, 'Tab');
      expect(document.activeElement).toBe(close);
      await key(close, 'Tab', { shiftKey: true });
      expect(document.activeElement).toBe(close);

      await key(close, 'Escape');
      await act(async () => { await nextFrame(); await nextFrame(); });
      expect(document.body.querySelector('[role="dialog"]')).toBeNull();
      expect(document.activeElement).toBe(opener);
    });
  });

  describe('useMapPopupKeyboardFocus (#3594)', () => {
    type Listener = (event: any) => void;

    const setupMap = () => {
      const mapEl = document.createElement('div');
      const marker = document.createElement('img');
      marker.tabIndex = 0;
      marker.setAttribute('aria-label', 'Белая дача');
      const nextMarker = document.createElement('img');
      nextMarker.tabIndex = 0;
      mapEl.append(marker, nextMarker);
      document.body.appendChild(mapEl);

      const listeners = new Map<string, Set<Listener>>();
      const fire = (type: string, payload: any) => listeners.get(type)?.forEach((fn) => fn(payload));
      const popupEl = document.createElement('div');
      popupEl.innerHTML =
        '<div class="leaflet-popup-content-wrapper"><button type="button">Копировать координаты</button></div>';
      const popup = { getElement: () => popupEl, _source: { getElement: () => marker } };
      const map = {
        on: (type: string, fn: Listener) => {
          if (!listeners.has(type)) listeners.set(type, new Set());
          listeners.get(type)!.add(fn);
        },
        off: (type: string, fn: Listener) => listeners.get(type)?.delete(fn),
        getContainer: () => mapEl,
        closePopup: jest.fn(() => {
          popupEl.remove();
          fire('popupclose', { popup });
        }),
      };
      const open = async () => {
        mapEl.appendChild(popupEl);
        fire('popupopen', { popup });
        await act(async () => { await nextFrame(); });
      };
      return { map, marker, popupEl, open };
    };

    const Probe = ({ map }: { map: any }) => {
      useMapPopupKeyboardFocus(map);
      return null;
    };

    it('focuses the card after a keyboard open and Escape returns focus to the marker', async () => {
      const { map, marker, popupEl, open } = setupMap();
      await render(createElement(Probe, { map }));
      marker.focus();
      await key(marker, 'Enter');
      await open();

      const card = popupEl.querySelector<HTMLElement>('.leaflet-popup-content-wrapper')!;
      expect(document.activeElement).toBe(card);
      expect(card.getAttribute('role')).toBe('dialog');
      expect(card.getAttribute('aria-label')).toBe('Белая дача');

      const copy = card.querySelector('button')!;
      copy.focus();
      expect((await key(copy, 'Escape')).defaultPrevented).toBe(true);
      expect(map.closePopup).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(marker);
    });

    it('closes from the opening marker too', async () => {
      const { map, marker, open } = setupMap();
      await render(createElement(Probe, { map }));
      marker.focus();
      await key(marker, 'Enter');
      await open();
      marker.focus();
      await key(marker, 'Escape');
      expect(map.closePopup).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(marker);
    });

    it('returns focus to a list card that opened the popup from outside the map', async () => {
      const { map, popupEl, open } = setupMap();
      const listCard = document.createElement('button');
      listCard.type = 'button';
      document.body.appendChild(listCard);
      await render(createElement(Probe, { map }));
      listCard.focus();
      await key(listCard, 'Enter');
      await open();

      const card = popupEl.querySelector<HTMLElement>('.leaflet-popup-content-wrapper')!;
      expect(document.activeElement).toBe(card);
      // The dialog is still named after the marker, not after the list card.
      expect(card.getAttribute('aria-label')).toBe('Белая дача');
      await key(card, 'Escape');
      expect(map.closePopup).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(listCard);
    });

    it('keeps pointer behaviour: no focus move into the card and no focus restore', async () => {
      const { map, marker, popupEl, open } = setupMap();
      await render(createElement(Probe, { map }));
      await act(async () => {
        marker.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      });
      await open();
      expect(document.activeElement).not.toBe(popupEl.querySelector('.leaflet-popup-content-wrapper'));

      await act(async () => map.closePopup());
      expect(document.activeElement).not.toBe(marker);
    });

    it('stops listening after unmount', async () => {
      const { map, marker, open } = setupMap();
      await render(createElement(Probe, { map }));
      await act(async () => root.render(createElement('div')));
      marker.focus();
      await key(marker, 'Enter');
      await open();
      await key(marker, 'Escape');
      expect(map.closePopup).not.toHaveBeenCalled();
    });
  });
});
