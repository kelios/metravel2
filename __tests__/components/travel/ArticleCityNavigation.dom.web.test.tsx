import type React from 'react'

it('renders all seven keyboard links and queues only fixed article/city dimensions', async () => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => require('@/constants/designSystem').getThemedColors(false) }))
  let impression: (() => void) | undefined
  jest.doMock('@/hooks/useTrackedImpression', () => ({ useTrackedImpression: (_: string, callback: () => void) => { impression = callback; return { ref: () => {}, onLayout: () => {} } } }))
  const queue = jest.fn()
  const track = jest.fn()
  jest.doMock('@/utils/growthFunnelAnalytics', () => ({ trackArticleAnswerImpression: track }))
  jest.doMock('@/utils/analytics', () => ({ queueAnalyticsEvent: queue }))
  const {act,createElement} = require('react')
  const {createRoot} = require('react-dom/client')
  const {renderToString} = require('react-dom/server')
  const { TravelArticleAnswer } = require('@/components/travel/details/TravelArticleAnswer') as {TravelArticleAnswer:React.ComponentType<any>}
  const {CITY_NAV_IDS} = require('@/components/travel/details/travelArticleAnswerMarkup')
  const host = document.createElement('div');document.body.appendChild(host)
  const root=createRoot(host); const onChoice=jest.fn()
  const element=createElement(TravelArticleAnswer,{travelId:816,answer:{kind:'city-navigation',heading:'Выбрать город',note:'Проверено 17 декабря 2026.',choices:CITY_NAV_IDS.map((id:string)=>({id,text:id}))},onChoice})
  try {
    const ssr=renderToString(element); expect(ssr).toContain('travel-article-city-navigation')
    for (const id of CITY_NAV_IDS) expect(ssr).toContain(`href="#${id}"`)
    expect(queue).not.toHaveBeenCalled()
    await act(async()=>root.render(element))
    const links=[...host.querySelectorAll('a')]; expect(links.every(a => a.style.minHeight === '44px')).toBe(true); expect(links.map(a=>a.getAttribute('href'))).toEqual(CITY_NAV_IDS.map((id:string)=>`#${id}`))
    expect(queue).not.toHaveBeenCalled();impression?.();expect(track).not.toHaveBeenCalled();expect(queue).toHaveBeenCalledWith('article_city_nav_impression',{travel_id:816})
    await act(async()=>links[2].dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,button:0})))
    expect(queue).toHaveBeenLastCalledWith('article_city_nav_click',{travel_id:816,city:'krakow-2026'})
    expect(onChoice).toHaveBeenCalledWith('krakow-2026',links[2])
  } finally {await act(async()=>root.unmount());host.remove()}
})
