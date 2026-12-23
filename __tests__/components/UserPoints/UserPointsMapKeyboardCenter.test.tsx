/** @jest-environment jsdom */
import React from 'react'
import { render } from '@testing-library/react'
import { WebMapKeyboardCenterPicker } from '@/components/UserPoints/UserPointsMapWebHelpers'

it('labels the Leaflet focusable container and reads its live center only while mounted', () => {
  const container = document.createElement('div')
  container.tabIndex = 0 // Leaflet initializes keyboard focus for maps
  document.body.append(container)
  let center = { lat: 1, lng: 2 }
  const map = { getCenter: () => center, getContainer: () => container }
  const useMap = () => map
  const onReady = jest.fn()
  const ui = render(<WebMapKeyboardCenterPicker useMap={useMap} label="Synthetic map" onReady={onReady} />)
  const read = onReady.mock.calls[0][0]
  expect(container.getAttribute('aria-label')).toBe('Synthetic map')
  expect(container.getAttribute('role')).toBe('region')
  expect(container.tabIndex).toBe(0)
  expect(read()).toEqual({ lat: 1, lng: 2 })
  center = { lat: 3, lng: 4 }
  expect(read()).toEqual({ lat: 3, lng: 4 })
  center = { lat: 3, lng: 181 }
  expect(read()).toEqual({ lat: 3, lng: -179 })
  ui.unmount()
  expect(read()).toBeNull()
  expect(onReady).toHaveBeenLastCalledWith(null)
  expect(container.hasAttribute('aria-label')).toBe(false)
  expect(container.hasAttribute('role')).toBe(false)
  container.remove()
})
