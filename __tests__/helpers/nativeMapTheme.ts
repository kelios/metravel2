import * as leafletNamespace from 'leaflet'

const L = (leafletNamespace as { default?: typeof leafletNamespace }).default ?? leafletNamespace

// Execute the native page's Leaflet startup and data channels, without the tile
// loader or outbound messages. Replacing source.html creates a fresh document.
function nativeMapPage(html: string) {
  const host = document.createElement('div')
  Object.defineProperties(host, { clientWidth: { value: 390 }, clientHeight: { value: 760 } })
  const bridge = { requestAnimationFrame: () => 1 }
  const startup = html.slice(html.indexOf('const map = L.map('), html.indexOf("map.on('click'"))
  const layers = html.slice(html.indexOf('const markersLayer ='), html.indexOf('// Сообщаем RN'))
  const map: leafletNamespace.Map = new Function('L', 'window', 'document', startup + layers + '\nreturn map;')({
    ...L,
    map: (_: string, options: leafletNamespace.MapOptions) => L.map(host, { ...options, zoomAnimation: false }),
  }, bridge, { documentElement: host })
  return {
    html,
    surface: () => host.style.getPropertyValue('--map-surface'),
    map,
    inject(script: string) { new Function('window', script)(bridge) },
    view: () => [map.getCenter().lat, map.getCenter().lng, map.getZoom()],
  }
}


export async function checkNativeMapTheme(component: {
  inject: jest.Mock
  html: () => string
  load: () => PromiseLike<void>
  switchTheme: (surface: string) => Promise<void>
}) {
  let page = nativeMapPage(component.html())
  component.inject.mockImplementation((script: string) => page.inject(script))
  try {
    await component.load()
    const views = []
    const paints = []
    const surfaces = ['#101014', '#ffffff', '#101014', '#ffffff']
    for (const surface of surfaces) {
      page.map.setView([50.06, 19.94], 15, { animate: false })
      await component.switchTheme(surface)
      if (page.html !== component.html()) {
        page.map.remove()
        page = nativeMapPage(component.html())
        await component.load()
      }
      views.push(page.view())
      paints.push(page.surface())
    }
    expect(views).toEqual(Array(4).fill([50.06, 19.94, 15]))
    expect(paints).toEqual(surfaces)
  } finally {
    page.map.remove()
    component.inject.mockReset()
  }
}
