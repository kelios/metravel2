/**
 * #3606: поиск, место, подборка и вид каталога квестов живут в адресе — ссылка и
 * обновление вкладки восстанавливают ту же выдачу.
 */
import {
  ALL_QUESTS_ID, KIDS_FILTER_ID, NEARBY_ID, QUEST_CATALOG_RESTORED_CLASS, STORAGE_SELECTED_CITY,
  getQuestCatalogRestoredSelectionScript, toCountrySelectionId, QUEST_CATALOG_URL_SLICE_SLUGS,
} from '@/utils/questCatalogSelection'
import {
  buildQuestCatalogUrlParams, getLastWrittenQuestCatalogUrlKey, getQuestCatalogUrlKey,
  resolveQuestCatalogUrlSelection, writeQuestCatalogUrl, QUEST_CATALOG_URL_SLICE_SLUG_KEYS,
  getQuestCatalogParamsFromNavigationUrl,
} from '@/utils/questCatalogUrl'

const OCTOBER = new Date(2026, 9, 15, 12)

describe('условия каталога в адресе (#3606)', () => {
  afterEach(() => {
    window.history.replaceState({}, '', '/')
    window.localStorage.clear()
    document.documentElement.className = ''
  })

  it('обычный /quests и один вид — не условия: выбор остаётся за хранилищем', () => {
    expect(resolveQuestCatalogUrlSelection({})).toBeNull()
    expect(resolveQuestCatalogUrlSelection({ view: 'map' })).toBeNull()
  })

  it('город, подборка и поиск из адреса дают пару выбора и запрос', () => {
    expect(resolveQuestCatalogUrlSelection({ city: 'krakow', slice: 'kids', q: ' Замок ' })).toEqual({
      selectionId: `krakow&${KIDS_FILTER_ID}`, search: 'Замок',
    })
    expect(resolveQuestCatalogUrlSelection({ country: 'pl' })).toEqual({
      selectionId: toCountrySelectionId('PL'), search: '',
    })
  })

  it('условия адреса задают выбор целиком: один запрос — «Все квесты» и поиск', () => {
    expect(resolveQuestCatalogUrlSelection({ q: 'Краков' })).toEqual({ selectionId: ALL_QUESTS_ID, search: 'Краков' })
  })

  it('скрипт первого кадра знает те же подборки, что и адрес', () => {
    expect([...QUEST_CATALOG_URL_SLICE_SLUGS].sort()).toEqual([...QUEST_CATALOG_URL_SLICE_SLUG_KEYS].sort())
  })

  it('ссылка приложения несёт все условия; чужие ссылки и пустой /quests — нет', () => {
    expect(getQuestCatalogParamsFromNavigationUrl('https://metravel.by/quests?city=krakow&theme=detective&q=x'))
      .toEqual({ city: 'krakow', theme: 'detective', q: 'x' })
    expect(getQuestCatalogParamsFromNavigationUrl('metravel://quests/theme/legends')).toEqual({ theme: 'legends' })
    expect(getQuestCatalogParamsFromNavigationUrl('metravel://quests?view=map')).toBeNull()
    expect(getQuestCatalogParamsFromNavigationUrl('https://example.com/quests?city=krakow')).toBeNull()
    expect(getQuestCatalogParamsFromNavigationUrl('https://metravel.by/quests/minsk?city=krakow')).toBeNull()
  })

  it('мусорные значения не становятся условиями', () => {
    expect(resolveQuestCatalogUrlSelection({ city: '__kids__', slice: 'unknown', q: ['a', 'b'] })).toEqual({
      selectionId: ALL_QUESTS_ID, search: '',
    })
    expect(resolveQuestCatalogUrlSelection({ city: 'a&b', country: 'Belarus' })?.selectionId).toBe(ALL_QUESTS_ID)
  })

  it('тема вне сезона снимается, как и раньше (#2377), а место остаётся', () => {
    expect(resolveQuestCatalogUrlSelection({ theme: 'halloween', city: 'minsk' }, OCTOBER)?.selectionId)
      .toBe('minsk&__theme__:halloween')
    expect(resolveQuestCatalogUrlSelection({ theme: 'missing', city: 'minsk' }, OCTOBER)?.selectionId).toBe('minsk')
  })

  it('состояние → параметры → состояние: круг без потерь', () => {
    const params = buildQuestCatalogUrlParams({ selectionId: `krakow&${KIDS_FILTER_ID}`, search: 'замок', viewMode: 'map' })
    expect(params).toEqual({ q: 'замок', city: 'krakow', slice: 'kids', view: 'map' })
    expect(resolveQuestCatalogUrlSelection(params)).toEqual({ selectionId: `krakow&${KIDS_FILTER_ID}`, search: 'замок' })
    expect(buildQuestCatalogUrlParams({ selectionId: toCountrySelectionId('by'), search: '', viewMode: 'list' }))
      .toEqual({ country: 'BY' })
  })

  it('«Все квесты» и «Рядом» адрес не засоряют: геолокация не передаётся ссылкой', () => {
    expect(buildQuestCatalogUrlParams({ selectionId: ALL_QUESTS_ID, search: '  ', viewMode: 'list' })).toEqual({})
    expect(buildQuestCatalogUrlParams({ selectionId: `${NEARBY_ID}&${KIDS_FILTER_ID}`, search: '', viewMode: 'list' }))
      .toEqual({ slice: 'kids' })
  })

  it('запись заменяет только свои параметры, без новой записи истории', () => {
    window.history.replaceState({ key: 'tab' }, '', '/quests?utm_source=tg&q=old&view=map')
    const before = window.history.length
    expect(writeQuestCatalogUrl({ city: 'krakow', slice: 'kids' })).toBe(true)
    expect(`${window.location.pathname}${window.location.search}`).toBe('/quests?utm_source=tg&city=krakow&slice=kids')
    expect(window.history.state).toEqual({ key: 'tab' })
    expect(window.history.length).toBe(before)
    expect(getLastWrittenQuestCatalogUrlKey()).toBe(getQuestCatalogUrlKey({ city: 'krakow', slice: 'kids' }))
  })

  it('очистка условий возвращает чистый /quests', () => {
    window.history.replaceState({}, '', '/quests?q=x&city=krakow')
    writeQuestCatalogUrl({})
    expect(`${window.location.pathname}${window.location.search}`).toBe('/quests')
    expect(writeQuestCatalogUrl({})).toBe(false)
  })

  it.each([
    ['/quests?city=krakow', null, true],
    ['/quests?slice=kids', null, true],
    ['/quests?q=%D0%B7%D0%B0%D0%BC%D0%BE%D0%BA', KIDS_FILTER_ID, false],
    ['/quests?view=map', KIDS_FILTER_ID, true],
    ['/quests?slice=foo', null, false],
    ['/quests?city=__x', null, false],
    ['/quests?country=pl', null, true],
    ['/quests?theme=missing&slice=kids', null, false],
    ['/quests', KIDS_FILTER_ID, true],
  ])('первый кадр %s при сохранённом %s → класс %s', (url, saved, expected) => {
    window.history.replaceState({}, '', url)
    if (saved) window.localStorage.setItem(STORAGE_SELECTED_CITY, saved)
    new Function(getQuestCatalogRestoredSelectionScript())()
    expect(document.documentElement.classList.contains(QUEST_CATALOG_RESTORED_CLASS)).toBe(expected)
  })
})
