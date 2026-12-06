import { act, fireEvent, render, within } from '@testing-library/react'
import '@testing-library/jest-dom'
import * as L from 'leaflet'

import { EmbeddedLeafletZoomLabels } from '@/components/MapPage/Map/EmbeddedLeafletZoomLabels'
import { i18n } from '@/i18n'

it('updates the live Leaflet buttons on locale change and keeps their behavior and focus', async () => {
  const mapElement = document.createElement('div')
  document.body.appendChild(mapElement)
  const map = L.map(mapElement, { center: [53.9, 27.56], zoom: 12, zoomAnimation: false })
  const originalLocale = i18n.language

  try {
    await i18n.changeLanguage('ru')
    render(<EmbeddedLeafletZoomLabels map={map} />)

    const zoomIn = within(mapElement).getByRole('button', { name: 'Приблизить карту' })
    const zoomOut = within(mapElement).getByRole('button', { name: 'Отдалить карту' })
    expect(zoomIn).toHaveAttribute('title', 'Приблизить карту')
    expect(zoomOut).toHaveAttribute('title', 'Отдалить карту')
    fireEvent.click(zoomIn)
    expect(map.getZoom()).toBe(13)
    fireEvent.click(zoomOut)
    expect(map.getZoom()).toBe(12)

    zoomIn.focus()
    await act(async () => { await i18n.changeLanguage('pl') })

    expect(within(mapElement).getByRole('button', { name: 'Powiększ mapę' })).toBe(zoomIn)
    expect(within(mapElement).getByRole('button', { name: 'Pomniejsz mapę' })).toBe(zoomOut)
    expect(zoomIn).toHaveAttribute('title', 'Powiększ mapę')
    expect(zoomOut).toHaveAttribute('title', 'Pomniejsz mapę')
    expect(zoomIn).toHaveFocus()
  } finally {
    map.remove()
    mapElement.remove()
    await act(async () => { await i18n.changeLanguage(originalLocale) })
  }
})
