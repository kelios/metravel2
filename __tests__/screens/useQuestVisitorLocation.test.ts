import { act, renderHook } from '@testing-library/react-native';

import { useQuestVisitorLocation } from '@/screens/tabs/useQuestVisitorLocation';

const mockLocate = jest.fn();
jest.mock('@/screens/tabs/questCatalogLocation', () => ({
    ...jest.requireActual('@/screens/tabs/questCatalogLocation'),
    requestQuestCatalogLocation: (...args: unknown[]) => mockLocate(...args),
}));

const COORDS = { lat: 53.9, lng: 27.5, accuracyMeters: 5 };
const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });

beforeEach(() => mockLocate.mockReset());

it('«my location» on the map joins a running «nearby» request instead of cancelling it (#5467)', async () => {
    let answer: (value: unknown) => void = () => {};
    mockLocate.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const { result } = await renderHook(() => useQuestVisitorLocation());

    const nearby = result.current.request('manual');
    await flush();
    const map = result.current.requestForMap();
    await flush();
    await act(async () => { answer({ coords: COORDS }); });

    await expect(nearby).resolves.toEqual({ coords: COORDS });
    await act(async () => { await map; });
    expect(mockLocate).toHaveBeenCalledTimes(1);
    expect(result.current.userLoc).toEqual(COORDS);
});

it('asks again after the previous request has finished, and reports a refusal', async () => {
    mockLocate.mockResolvedValueOnce({ failure: 'denied' }).mockResolvedValueOnce({ coords: COORDS });
    const { result } = await renderHook(() => useQuestVisitorLocation());

    await act(async () => { await expect(result.current.requestForMap()).rejects.toThrow('denied'); });
    await act(async () => { await result.current.requestForMap(); });
    expect(mockLocate).toHaveBeenCalledTimes(2);
    expect(result.current.userLoc).toEqual(COORDS);
});
