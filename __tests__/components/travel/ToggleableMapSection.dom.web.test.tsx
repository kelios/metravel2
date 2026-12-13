import type { Root } from 'react-dom/client'

let React: typeof import('react')
let createRoot: typeof import('react-dom/client').createRoot
let ToggleableMapSection: typeof import('@/components/travel/ToggleableMapSection').default

beforeAll(() => {
    jest.resetModules()
    jest.doMock('react-native', () => jest.requireActual('react-native-web'))
    jest.doMock('@expo/vector-icons/Feather', () => () => null)
    jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => ({}) }))
    jest.doMock('@/i18n', () => ({
        translate: (key: string) => key.includes('skryt_kartu') ? 'Hide map' : 'Show map',
    }))
    React = require('react')
    ;({ createRoot } = require('react-dom/client'))
    ;({ default: ToggleableMapSection } = require('@/components/travel/ToggleableMapSection'))
})

let root: Root
let host: HTMLDivElement

beforeEach(() => {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
})

afterEach(async () => {
    await React.act(async () => root.unmount())
    host.remove()
})

it('#4089 hides retained map controls, restores lost focus to the toggle and reopens the same map', async () => {
    const onOpenChange = jest.fn()
    await React.act(async () => {
        root.render(
            <ToggleableMapSection initiallyOpen keepMounted onOpenChange={onOpenChange}>
                <div className="leaflet-container" tabIndex={0}>
                    <button type="button">Cluster: 5 points</button>
                </div>
            </ToggleableMapSection>,
        )
    })
    const toggle = host.querySelector<HTMLElement>('[role="button"]')!
    const leaflet = host.querySelector<HTMLDivElement>('.leaflet-container')!
    const mapContent = leaflet.parentElement!
    expect(toggle.getAttribute('aria-label')).toBe('Hide map')
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(getComputedStyle(mapContent).display).not.toBe('none')

    leaflet.querySelector('button')!.focus()
    await React.act(async () => toggle.click())
    expect(document.activeElement).toBe(toggle)
    expect(toggle.getAttribute('aria-label')).toBe('Show map')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(getComputedStyle(mapContent).display).toBe('none')
    expect(host.querySelector('.leaflet-container')).toBe(leaflet)

    await React.act(async () => toggle.click())
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(getComputedStyle(mapContent).display).not.toBe('none')
    expect(host.querySelector('.leaflet-container')).toBe(leaflet)
    expect(onOpenChange.mock.calls).toEqual([[false], [true]])
})
