import React from 'react'
import { render } from '@testing-library/react-native'
import { Text } from 'react-native'
import { placesCatalogViewParams, validPlacesMapParameters } from '@/utils/placesCatalogView'
import { resolvePlacesCategorySelection } from '@/screens/tabs/PlacesScreen.helpers'

const { resolveHref } = require('expo-router/build/link/href') as { resolveHref: (href: { pathname: string; params: Record<string, string> }) => string }
const { getStateFromPath } = require('expo-router/build/fork/getStateFromPath') as {
  getStateFromPath: (path: string, config: { screens: Record<string, string> }) => { routes: Array<{ params: Record<string, unknown> }> }
}
const { LocalRouteParamsContext } = require('expo-router/build/Route') as {
  LocalRouteParamsContext: React.Context<Record<string, unknown>>
}
const { useLocalSearchParams } = require('expo-router/build/hooks/useLocalSearchParams') as {
  useLocalSearchParams: () => Record<string, unknown>
}

function ParamsProbe() {
  const params = useLocalSearchParams()
  return <Text testID="params">{JSON.stringify({
    valid: validPlacesMapParameters(params), view: params.view, q: params.q, country: params.country, sort: params.sort, categories: resolvePlacesCategorySelection(params.category),
  })}</Text>
}

it('keeps literal escape sequences and safe category tokens through the real Expo parser and hook', async () => {
  const scope = {
    q: 'Krynica %2F & 100%', categories: ['193', 'Лес парк', '%2C', '100%'],
    country: 'by', sort: 'rating_count',
  } as const
  const params = placesCatalogViewParams(scope.q, scope.country, scope.categories, scope.sort)
  if (!params) throw new Error('Supported transport rejected')
  for (const view of ['map', undefined]) {
    const href = resolveHref({ pathname: '/places', params: view ? { ...params, view } : params })
    const parsed = getStateFromPath(href, { screens: { places: 'places' } }).routes.at(-1)?.params
    if (!parsed) throw new Error('Expo did not parse the URL')
    const ui = await render(<LocalRouteParamsContext.Provider value={parsed}>
      <ParamsProbe />
    </LocalRouteParamsContext.Provider>)
    expect(JSON.parse(ui.getByTestId('params').props.children)).toEqual({ valid: true, view, ...scope })
    await ui.unmount()
  }
})

it('rejects literal comma category tokens even after actual Expo decoding, rather than broadening BE split',async()=>{
  expect(placesCatalogViewParams('piwo','pl',['Лес, парк'],'rating_count')).toBeNull()
  const href=resolveHref({pathname:'/places',params:{view:'map',category:encodeURIComponent(encodeURIComponent('Лес, парк'))}})
  const parsed=getStateFromPath(href,{screens:{places:'places'}}).routes.at(-1)?.params
  const ui=await render(<LocalRouteParamsContext.Provider value={parsed!}><ParamsProbe/></LocalRouteParamsContext.Provider>)
  expect(JSON.parse(ui.getByTestId('params').props.children)).toMatchObject({valid:false,categories:['Лес, парк']})
  await ui.unmount()
})
