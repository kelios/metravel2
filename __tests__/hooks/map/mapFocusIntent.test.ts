import { renderHook } from '@testing-library/react-native';
import { decodeMapFocusIntent, useMapFocusIntent, type MapFocusIntent } from '@/hooks/map/mapFocusIntent';

const point = { id: '42', coord: '52,21', address: 'First label', urlTravel: '/travel/42' };
const api = {};

describe('map deep-link focus intent', () => {
  it('uses stable identity, validates coords, allows exact zero and optional popup key', () => {
    const intent = decodeMapFocusIntent(point, true);
    expect(intent?.popupKey).toBeUndefined();
    expect(decodeMapFocusIntent({ ...point, address: 'Translated label' }, true)?.key).toBe(intent?.key);
    expect(decodeMapFocusIntent({ ...point, urlTravel: '/travel/43' }, true)?.key).not.toBe(intent?.key);
    expect(decodeMapFocusIntent({ ...point, urlPopupKey: 'point:42' }, true)?.popupKey).toBe('point:42');
    for (const coord of ['', ',21', 'Infinity,0', '50,180.1', '52,21,0']) {
      expect(decodeMapFocusIntent({ ...point, coord }, true)).toBeNull();
    }
    expect(decodeMapFocusIntent({ ...point, coord: '0,0' }, true)).not.toBeNull();
    expect(decodeMapFocusIntent(point, false)).toBeNull();
  });

  it('consumes only acknowledged current dispatch, gates inactive/invitation/loading and revokes stale callback', async () => {
    const intent = decodeMapFocusIntent(point, true)!;
    const dispatch = jest.fn<boolean, [MapFocusIntent, () => boolean]>().mockReturnValueOnce(false).mockReturnValue(true);
    const onDispatched = jest.fn();
    type Props = { intent: MapFocusIntent | null; active: boolean; ready: boolean; api: object };
    const initial: Props = { intent, active: false, ready: false, api };
    const view = await renderHook((props: Props) =>
      useMapFocusIntent(props.intent, props.active, props.ready, props.api, dispatch, onDispatched),
      { initialProps: initial });
    expect(dispatch).not.toHaveBeenCalled();
    await view.rerender({ ...initial, active: true });
    expect(dispatch).not.toHaveBeenCalled();
    await view.rerender({ ...initial, active: true, ready: true });
    expect(onDispatched).not.toHaveBeenCalled();
    const firstGuard = dispatch.mock.calls[0][1];
    const replacementApi = {};
    await view.rerender({ ...initial, active: true, ready: true, api: replacementApi });
    expect(firstGuard()).toBe(false);
    expect(onDispatched).toHaveBeenCalledTimes(1);
    const acceptedGuard = dispatch.mock.calls[1][1];
    const next = decodeMapFocusIntent({ ...point, address: 'Translated' }, true)!;
    await view.rerender({ ...initial, intent: next, active: true, ready: true, api: replacementApi });
    expect(acceptedGuard()).toBe(true);
    expect(onDispatched).toHaveBeenCalledTimes(1);
    await view.rerender({ ...initial, intent: decodeMapFocusIntent({ ...point, coord: '53,21' }, true), active: true, api: replacementApi });
    expect(acceptedGuard()).toBe(false);
    expect(dispatch).toHaveBeenCalledTimes(2);
    await view.rerender({ ...initial, active: true, ready: true });
    expect(onDispatched).toHaveBeenCalledTimes(2);
  });
});
