/**
 * @jest-environment jsdom
 */

import React, { act } from 'react';
import * as renderer from 'test-renderer';
import { Platform, View } from 'react-native';

import UnifiedTravelCard from '@/components/ui/UnifiedTravelCard';
const roots = new Set<renderer.Root>()
afterEach(async () => {
  for (const root of roots) await act(() => root.unmount())
  roots.clear()
})


jest.mock('@/components/ui/ImageCardMedia', () => ({
  __esModule: true,
  default: () => null,
}));

describe('UnifiedTravelCard web navigation ownership', () => {
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    Platform.OS = 'web';
  });

  afterEach(() => {
    Platform.OS = originalPlatform;
  });

  it('keeps its own focusable overlay for standalone web consumers, as a button without webHref (#3511)', async () => {
    let tree: renderer.Root;
    await act(() => {
      tree = renderer.createRoot();
      roots.add(tree)
      tree.render(<UnifiedTravelCard title="Standalone route" onPress={() => {}} />)
    });

    expect(
      tree!.container.queryAll(
        (node: any) => node.props?.role === 'button' && node.props?.tabIndex === 0,
      ).length,
    ).toBeGreaterThan(0);
    expect(tree!.container.queryAll((node: any) => node.props?.role === 'link')).toHaveLength(0);
  });

  it('opens the href in a new tab for a modified or middle click on the card body (#3511)', async () => {
    // Слой-ссылка — `pointerEvents: 'none'`: мышь попадает в контейнер, а не в `<a>`.
    const onPress = jest.fn();
    const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
    let tree: renderer.Root;
    await act(() => {
      tree = renderer.createRoot();
      roots.add(tree)
      tree.render(<UnifiedTravelCard title="Linked route" onPress={onPress} webHref="/travels/linked-route" testID="linked-card" />)
    });

    const [card] = tree!.container.queryAll((node: any) => node.props?.testID === 'linked-card' && typeof node.props?.onClick === 'function')
    const click = (extra: Record<string, unknown>) => ({ metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0, defaultPrevented: false, preventDefault: jest.fn(), stopPropagation: jest.fn(), target: {}, ...extra })

    const metaClick = click({ metaKey: true })
    await act(() => card.props.onClick(metaClick))
    expect(openSpy).toHaveBeenLastCalledWith('/travels/linked-route', '_blank', 'noopener')
    expect(metaClick.preventDefault).toHaveBeenCalled()

    await act(() => card.props.onAuxClick(click({ button: 1 })))
    expect(openSpy).toHaveBeenCalledTimes(2)
    await act(() => card.props.onAuxClick(click({ button: 2 })))
    expect(openSpy).toHaveBeenCalledTimes(2)

    // Кнопка внутри карточки свой клик с модификатором не отдаёт карточке.
    await act(() => card.props.onClick(click({ ctrlKey: true, target: { closest: () => ({}) } })))
    expect(openSpy).toHaveBeenCalledTimes(2)
    expect(onPress).not.toHaveBeenCalled()

    await act(() => card.props.onClick(click({})))
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(openSpy).toHaveBeenCalledTimes(2)
    openSpy.mockRestore()
  });

  it('gives the link overlay a real href when the caller passes webHref (#3500)', async () => {
    let tree: renderer.Root;
    await act(() => {
      tree = renderer.createRoot();
      roots.add(tree)
      tree.render(<UnifiedTravelCard title="Linked route" onPress={() => {}} webHref="/travels/linked-route" />)
    });

    const overlays = tree!.container.queryAll(
      (node: any) => node.props?.role === 'link' && node.props?.tabIndex === 0,
    )
    expect(overlays.length).toBeGreaterThan(0)
    expect(overlays.every((node: any) => node.props.href === '/travels/linked-route')).toBe(true)
  });

  it('leaves primary semantics and activation to an external anchor', async () => {
    const onCardPress = jest.fn();
    const onActionPress = jest.fn();
    let tree: renderer.Root;

    await act(() => {
      tree = renderer.createRoot();
      roots.add(tree)
      tree.render(<a
          href="/travels/semantic-route?returnTo=%2Ftravelsby"
          aria-label="Путешествие: Semantic route"
        >
          <UnifiedTravelCard
            title="Semantic route"
            onPress={onCardPress}
            testID="travel-card-semantic-route"
            webNavigationOwner="external"
            rightTopSlot={(
              <View role="button" tabIndex={0} onClick={onActionPress as any}>
                Action
              </View>
            )}
          />
        </a>)
    });

    const anchorMatches = tree!.container.queryAll(node => node.type === 'a')
    expect(anchorMatches).toHaveLength(1)
    const [anchor] = anchorMatches
    expect(anchor.props.href).toBe(
      '/travels/semantic-route?returnTo=%2Ftravelsby',
    );
    expect(
      anchor.queryAll(
        (node: any) => node.props?.role === 'link' && node.props?.tabIndex === 0,
      ),
    ).toHaveLength(0);

    const cardMatches = tree!.container.queryAll(node => Object.entries({ testID: 'travel-card-semantic-route' }).every(([key, value]) => node.props[key] === value))
    expect(cardMatches).toHaveLength(1)
    const [card] = cardMatches
    expect(card.props.onClick).toBeUndefined();
    expect(card.props.onKeyDown).toBeUndefined();

    const actionMatches = tree!.container.queryAll((node: any) => node.props?.role === 'button' && node.props?.tabIndex === 0)
    expect(actionMatches).toHaveLength(1)
    const [action] = actionMatches
    await act(() => action.props.onClick());
    expect(onActionPress).toHaveBeenCalledTimes(1);
    expect(onCardPress).not.toHaveBeenCalled();
  });
});
