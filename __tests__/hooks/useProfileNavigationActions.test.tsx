import { act, renderHook } from '@testing-library/react-native';
import { useProfileNavigationActions } from '@/hooks/useProfileNavigationActions';
import { subscribedTravelHref } from '@/utils/profileNavigationActions';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

describe('profile subscription result navigation', () => {
  beforeEach(() => mockPush.mockClear());

  it('uses the same internal routes while preserving travel return/source context', async () => {
    const { result } = await renderHook(() => useProfileNavigationActions());
    await act(() => {
      result.current.handleMessageUser(123);
      result.current.handleOpenSubscribedTravel('/travels/sample?from=profile#photos');
      result.current.handleOpenSubscribedProfile(456);
      result.current.handleFindTravels();
    });
    expect(mockPush.mock.calls).toEqual([
      ['/messages?userId=123'], ['/travels/sample?from=profile#photos'], ['/user/456'], ['/search'],
    ]);
  });

  it.each(['https://outside.test/travels/1', '//outside.test/travels/1', '/travel/1', '/travels/null', '/travels/0',
    '/travels/../settings', '/travels/%2E%2E', '/travels/%5Cexample', '/travels/%2Foutside', '/travels/%',
    '/travels/%252e%252e', '/travels/%252f', '/travels/%255c', '/travels/%2500', '/travels/ok?from=profile\n', '/travels/ok#%2500', '/travels/ok?x=%255c'])(
    'rejects malformed or external URL %s from router and card href', async (value) => {
    expect(subscribedTravelHref(value)).toBeNull();
    const { result } = await renderHook(() => useProfileNavigationActions());
    await act(() => result.current.handleOpenSubscribedTravel(value));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it.each(['/travels/Краков', '/travels/caf%C3%A9', '/travels/city%20walk?from=%2Fprofile#photos', '/travels/100%25'])(
    'retains a valid encoded/unicode href exactly: %s', value => {
      expect(subscribedTravelHref(value)).toBe(value);
    },
  );

  it.each([NaN, 0, -1, 1.2, Infinity])('rejects invalid ID %s', async id => {
    const { result } = await renderHook(() => useProfileNavigationActions());
    await act(() => {
      result.current.handleMessageUser(id);
      result.current.handleOpenSubscribedProfile(id);
    });
    expect(mockPush).not.toHaveBeenCalled();
  });
});
