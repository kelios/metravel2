import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { MapPlaceRequestsControls } from '@/components/MapPage/MapPlaceRequestsControls.web'
import type { MapPlaceRequestsState } from '@/hooks/map/useMapPlaceRequests'

let mockLegend: HTMLButtonElement

jest.mock('react-dom', () => ({ createPortal: (children: React.ReactNode) => children }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('@/components/places/PlaceRequestCard', () => () => null)
jest.mock('@/components/MapPage/WeatherLegend', () => () => null)
jest.mock('@/components/ui/BottomSheet', () => {
  const { Pressable } = jest.requireActual('react-native')
  return ({ onClose }: { onClose: () => void }) =>
    <Pressable testID="close-map-request" onPress={onClose} />
})
jest.mock('@/components/ui/Button', () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual('react')
  return forwardRef((_props: unknown, ref: React.Ref<HTMLButtonElement>) => {
    useImperativeHandle(ref, () => mockLegend)
    return null
  })
})

it.each([false, true])('recovers the legend focus on close only when it was lost (kept=%s)', async (kept) => {
  jest.useFakeTimers()
  mockLegend = document.createElement('button')
  const anotherControl = document.createElement('button')
  document.body.append(mockLegend, anotherControl)
  const close = jest.fn()
  const state = {
    layer: { markers: [] },
    legendHost: mockLegend.parentElement,
    panel: 'list',
    close,
  } as unknown as MapPlaceRequestsState
  try {
    const { getByTestId } = await render(<MapPlaceRequestsControls state={state} isMobile={false} />)
    if (kept) anotherControl.focus()
    await fireEvent.press(getByTestId('close-map-request'))
    await act(() => jest.advanceTimersToNextFrame())
    expect(close).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(kept ? anotherControl : mockLegend)
  } finally {
    anotherControl.remove()
    mockLegend.remove()
    jest.useRealTimers()
  }
})
