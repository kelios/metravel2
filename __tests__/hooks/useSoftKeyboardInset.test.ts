import { resolveSoftKeyboardInsets } from '@/hooks/useSoftKeyboardInset'

describe('resolveSoftKeyboardInsets', () => {
  it('restores the Android navigation inset for the root overlap', () => {
    expect(
      resolveSoftKeyboardInsets({
        nativeKeyboardHeight: 300,
        platform: 'android',
        safeAreaBottom: 24,
        webKeyboardOverlap: 0,
      }),
    ).toEqual({
      rootBottomOverlap: 324,
    })
  })

  it('uses visualViewport overlap on mobile web', () => {
    expect(
      resolveSoftKeyboardInsets({
        nativeKeyboardHeight: 0,
        platform: 'web',
        safeAreaBottom: 0,
        webKeyboardOverlap: 280,
      }),
    ).toEqual({
      rootBottomOverlap: 280,
    })
  })

  it('reports the raw keyboard height on iOS', () => {
    expect(
      resolveSoftKeyboardInsets({
        nativeKeyboardHeight: 280,
        platform: 'ios',
        safeAreaBottom: 20,
        webKeyboardOverlap: 0,
      }),
    ).toEqual({
      rootBottomOverlap: 280,
    })
  })

  it('returns zero for hidden or invalid keyboard measurements', () => {
    expect(
      resolveSoftKeyboardInsets({
        nativeKeyboardHeight: Number.NaN,
        platform: 'android',
        safeAreaBottom: 24,
        webKeyboardOverlap: 0,
      }),
    ).toEqual({
      rootBottomOverlap: 0,
    })
  })
})
