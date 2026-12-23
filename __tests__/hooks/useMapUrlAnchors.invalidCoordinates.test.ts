import { renderHook, waitFor } from '@testing-library/react-native';
import { useMapUrlAnchors } from '@/hooks/map/useMapUrlAnchors';

let mockParams: Record<string, string> = {};
const mockShowToast = jest.fn();
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams }));
jest.mock('@/utils/placeRequestsConfig', () => ({ isPlaceRequestsPilotEnabled: () => true }));
jest.mock('@/utils/toast', () => ({ showToast: (...args: unknown[]) => mockShowToast(...args) }));

describe('map URL invalid coordinate fallback', () => {
  beforeEach(() => mockShowToast.mockClear());
  it.each([
    { lat: '', lng: '19.9' },
    { lat: '  ', lng: '19.9' },
    { lat: '50', lng: '  ' },
    { lng: '19.9' },
    { lat: '0' },
    { lat: '91', lng: '0' },
    { lat: '0', lng: '181' },
  ])('fails closed without a marker for %j', async (coords) => {
    mockParams = { ...coords, placeTitle: 'Synthetic place', focusPlace: '1' } as Record<string, string>;
    const { result, rerender } = await renderHook(useMapUrlAnchors);
    expect(result.current.urlCoordinates).toBeNull();
    expect(result.current.urlSelectedPlace).toBeNull();
    await waitFor(() => expect(mockShowToast).toHaveBeenCalledTimes(1));
    await rerender();
    expect(mockShowToast).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['0', '19.9', 0, 19.9], ['50,1', '0', 50.1, 0],
  ])('keeps literal zero and decimal comma (%s, %s)', async (lat, lng, expectedLat, expectedLng) => {
    mockParams = { lat: String(lat), lng: String(lng), placeTitle: 'Synthetic place', focusPlace: '1' };
    const { result } = await renderHook(useMapUrlAnchors);
    expect(result.current.urlCoordinates).toEqual({ latitude: expectedLat, longitude: expectedLng });
    expect(result.current.urlSelectedPlace?.coord).toBe(`${expectedLat},${expectedLng}`);
    expect(mockShowToast).not.toHaveBeenCalled();
  });
});
