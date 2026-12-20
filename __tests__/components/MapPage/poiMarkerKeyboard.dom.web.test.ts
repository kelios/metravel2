/** @jest-environment jsdom */
import { applyPoiMarkerAccessibility } from '@/components/MapPage/Map/clusterAccessibleName'

function makeMarker() {
  const parent = document.createElement('div')
  const icon = document.createElement('div')
  icon.setAttribute('role', 'button')
  icon.tabIndex = 0
  parent.appendChild(icon)
  document.body.appendChild(parent)
  return { parent, icon, marker: { options: {}, getElement: () => icon } }
}

function keydown(icon: HTMLElement, key: string, repeat = false) {
  const event = new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true })
  icon.dispatchEvent(event)
  return event
}

afterEach(() => {
  document.body.replaceChildren()
})

it.each(['Enter', ' '])('activates the named individual marker once for %j, without bubbling the key', (key) => {
  const { parent, icon, marker } = makeMarker()
  const clicked = jest.fn()
  const bubbled = jest.fn()
  icon.addEventListener('click', clicked)
  parent.addEventListener('keydown', bubbled)
  applyPoiMarkerAccessibility(marker, 'Cerkiew')
  applyPoiMarkerAccessibility(marker, 'Kościół')
  icon.focus()

  expect(icon.getAttribute('aria-label')).toBe('Kościół')
  expect(keydown(icon, key).defaultPrevented).toBe(true)
  expect(keydown(icon, key, true).defaultPrevented).toBe(true)
  expect(clicked).toHaveBeenCalledTimes(1)
  expect(bubbled).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(icon)
})

it('preserves ordinary pointer clicks and navigation keys', () => {
  const { parent, icon, marker } = makeMarker()
  const clicked = jest.fn()
  const bubbled = jest.fn()
  icon.addEventListener('click', clicked)
  parent.addEventListener('keydown', bubbled)
  applyPoiMarkerAccessibility(marker, 'Музей')

  expect(keydown(icon, 'Tab').defaultPrevented).toBe(false)
  for (const modifiers of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) {
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...modifiers })
    icon.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  }
  expect(bubbled).toHaveBeenCalledTimes(5)
  expect(clicked).not.toHaveBeenCalled()
  icon.click()
  expect(clicked).toHaveBeenCalledTimes(1)
})
