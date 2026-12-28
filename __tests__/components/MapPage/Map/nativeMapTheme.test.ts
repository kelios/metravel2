import * as leafletNamespace from 'leaflet'
import { getThemedColors } from '@/hooks/useTheme'
import { buildNativeMapHtml } from '@/components/MapPage/Map/nativeMapHtml'
import { buildNativeThemeCommand } from '@/components/MapPage/Map/nativeMapTheme'

const L = (leafletNamespace as { default?: typeof leafletNamespace }).default ?? leafletNamespace

it('#5409 recolors current and subsequent Canvas strokes, preserving non-themed strokes and icons', () => {
  const initial = { ...getThemedColors(false), surface: '#eee', warningDark: '#888', accentDark: '#abc' }
  const next = { ...initial, surface: '#111', warningDark: '#ff0', accentDark: '#cab', success: '#0f0' }
  const html = buildNativeMapHtml({ themeColors: initial, markerShadowColor: '#111' })
  const code = html.slice(html.indexOf('const ROUTE_COLOR ='), html.indexOf('// Сообщаем RN'))
  const route = L.layerGroup()
  const points = L.layerGroup()
  const features = L.layerGroup()
  const fixed = L.polyline([], { color: initial.warningDark })
  const map = {
    fitBounds: jest.fn(),
    eachLayer: jest.fn((visit: (layer: leafletNamespace.Layer) => void) => {
      for (const layer of [route, points, features]) layer.eachLayer(visit)
      visit(fixed)
    }),
  }
  const root = document.createElement('div')
  const bridge = {}
  const draw = new Function('L', 'map', 'routeLayer', 'window', 'document', 'MAP_LANGUAGE',
    code + `
    return function(points, features) {
      const line = [[50, 20], [51, 21]];
      window.__metravelSetRoute({mode:'route', routeLine:line, routeApproximate:true, originalTrackSegments:[line]});
      const data = {elements:[{type:'node', lat:50, lon:20}]};
      renderOverpassPoints(points, data, '#123');
      renderOverpassFeatures(features, data, '#123');
      return routePointIcon(null, 0, true, false).options.html;
    }`)(L, map, route, bridge, { documentElement: root }, 'ru')
  const colors = () => [route, points, features].flatMap(group =>
    group.getLayers().map(layer => (layer as leafletNamespace.Path).options.color))
  const icon = draw(points, features)
  expect(icon).toContain('var(--map-start)')
  expect(icon).toContain('var(--map-surface)')
  expect(colors()).toEqual(['#888', '#abc', '#eee', '#eee'])
  const apply = new Function('window', buildNativeThemeCommand(next, '#444'))
  apply(bridge)
  apply(bridge)
  expect(map.eachLayer).toHaveBeenCalledTimes(1)
  expect(fixed.options.color).toBe('#888')
  expect(root.style.getPropertyValue('--map-start')).toBe('#0f0')
  expect(colors()).toEqual(['#ff0', '#cab', '#111', '#111'])
  draw(points, features)
  expect(colors()).toEqual(['#ff0', '#cab', '#111', '#111'])
})
