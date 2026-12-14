import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { MapPlaceRequestsControls } from '@/components/MapPage/MapPlaceRequestsControls.web'
import type { MapPlaceRequestsState } from '@/hooks/map/useMapPlaceRequests'

let mockLegend: HTMLButtonElement
const mockPush = jest.fn()
beforeEach(() => mockPush.mockReset())

jest.mock('react-dom', () => ({ createPortal: (children: React.ReactNode) => children }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('@/components/places/PlaceRequestCard', () => () => null)
jest.mock('@/components/MapPage/WeatherLegend', () => () => null)
jest.mock('@/components/ui/BottomSheet', () => {
  const { Pressable } = jest.requireActual('react-native')
  return ({ onClose, children }: { onClose: () => void; children: React.ReactNode }) =>
    <><Pressable testID="close-map-request" onPress={onClose} />{children}</>
})
jest.mock('@/components/ui/Button', () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual('react')
  const { Pressable, Text } = jest.requireActual('react-native')
  return forwardRef(({ onPress, label }: { onPress?: () => void; label: string }, ref: React.Ref<HTMLButtonElement>) => {
    useImperativeHandle(ref, () => mockLegend)
    return <Pressable accessibilityRole="button" onPress={onPress}><Text>{label}</Text></Pressable>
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


const requestId = '89b3aaf4-7590-5e29-af5a-ecb918dd96f1'
const otherId = 'e89f62f5-46aa-4ac0-a6cd-9a9eaff24184'
it.each([
  [`place_request_id=${requestId}&place_request_region=mogilev`, '&region=mogilev'],
  [`place_request_id=${requestId}&place_request_region=brest`, '&region=brest'],
  [`place_request_id=${requestId}&place_request_region=known-pilot-region`, '&region=known-pilot-region'],
  [`place_request_id=${requestId}`, ''],
  ['place_request_region=mogilev', ''],
  ['place_request_id=invalid&place_request_region=mogilev', ''],
  [`place_request_id=${otherId}&place_request_region=mogilev`, ''],
  [`place_request_id=${requestId}&place_request_region=unknown`, ''],
  [`place_request_id=${requestId}&place_request_id=${otherId}&place_request_region=mogilev`, ''],
  [`place_request_id=${requestId}&place_request_region=mogilev&place_request_region=brest`, ''],
])('returns using only confirmed invitation map context (%s)', async (query, regionSuffix) => {
  const oldUrl = window.location.href
  const oldState = window.history.state
  try {
    window.history.replaceState(oldState, '', '/map?' + query)
    const close = jest.fn()
    const state = {
      layer: { markers: [
        { id: requestId, status: 'open', region: 'mogilev', name: 'Жиличи' },
        { id: '59711411-7541-4ad0-a70e-3c66351931f4', status: 'open', region: 'known-pilot-region', name: 'Ещё место' },
      ] },
      panel: 'list',
      close,
    } as unknown as MapPlaceRequestsState
    const view = await render(<MapPlaceRequestsControls state={state} isMobile />)
    await fireEvent.press(view.getByRole('button', { name: /подборке мест|списку мест|back|list|listy/i }))
    expect(close).toHaveBeenCalledTimes(1)
    expect(mockPush).toHaveBeenCalledWith('/places/help?source=map' + regionSuffix)
  } finally {
    window.history.replaceState(oldState, '', oldUrl)
  }
})
