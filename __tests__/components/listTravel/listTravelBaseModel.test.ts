import {
  applyListDensity,
  getCatalogCardMediaLoading,
  getListTravelViewportState,
  hasListTravelLeftCleanCatalog,
  resolveListTravelRawWidth,
  shouldSidebarIncludeSort,
} from '@/components/listTravel/listTravelBaseModel'
import { getModernFiltersActiveCount } from '@/components/listTravel/filters/filterSelectionDefaults'
import {
  getRightColumnVirtualizationConfig,
  WEB_ROW_HEIGHT_DESKTOP,
  WEB_ROW_HEIGHT_MOBILE,
} from '@/components/listTravel/rightColumnModel'
import type { FilterState } from '@/components/listTravel/utils/listTravelTypes'
import { INITIAL_FILTER } from '@/components/listTravel/utils/listTravelConstants'

describe('shared active filter count', () => {
  it('counts the all-authors unpublished filter only while enabled', () => {
    expect(getModernFiltersActiveCount({ allAuthorsUnpublishedOnly: true })).toBe(1)
    expect(getModernFiltersActiveCount({ allAuthorsUnpublishedOnly: false })).toBe(0)
    expect(getModernFiltersActiveCount({})).toBe(0)
  })

  it('counts distinct values and scalar conditions including zero', () => {
    expect(getModernFiltersActiveCount({ countries: [160, 3, 160], categories: [1], year: '2025', sort: 'new', moderation: 0 })).toBe(6)
    expect(getModernFiltersActiveCount({ countries: [], year: '  ', sort: undefined, draftsOnly: false })).toBe(0)
  })

  it('counts differences from roulette defaults as resettable selections', () => {
    const defaults = { countries: [3, 160] }
    expect(getModernFiltersActiveCount({ countries: ['160', '3', '3'] }, defaults)).toBe(0)
    expect(getModernFiltersActiveCount({ countries: [160], year: '2025' }, defaults)).toBe(2)
    expect(getModernFiltersActiveCount({ countries: [] }, defaults)).toBe(2)
  })
})

describe('applyListDensity', () => {
  const base = { gridColumns: 3, isCardsSingleColumn: false, imageHeight: 300 }

  it('returns the base layout unchanged for comfortable density', () => {
    expect(applyListDensity(base, 'comfortable')).toEqual(base)
  })

  it('switches single-column mobile to a 2-up compact grid', () => {
    const result = applyListDensity(
      { gridColumns: 1, isCardsSingleColumn: true, imageHeight: 220 },
      'compact',
    )
    expect(result.gridColumns).toBe(2)
    expect(result.isCardsSingleColumn).toBe(false)
    expect(result.imageHeight).toBeLessThan(220)
  })

  it('adds one column (capped at 4) and shrinks media on multi-column compact', () => {
    expect(applyListDensity(base, 'compact').gridColumns).toBe(4)
    expect(applyListDensity({ ...base, gridColumns: 4 }, 'compact').gridColumns).toBe(4)
    expect(applyListDensity(base, 'compact').imageHeight).toBeLessThan(base.imageHeight)
  })
})

// #1400: eager (вместе с fetchPriority=high через isFirst) остаётся только у
// начального видимого ряда; остальные обложки стартуют по нативному lazy, чтобы
// быстрый скролл не запускал загрузки, которые рециклинг тут же отменяет.
describe('getCatalogCardMediaLoading', () => {
  it('keeps the whole first row eager and everything below lazy', () => {
    const gridColumns = 3
    expect(getCatalogCardMediaLoading(0, gridColumns)).toBe('eager')
    expect(getCatalogCardMediaLoading(2, gridColumns)).toBe('eager')
    expect(getCatalogCardMediaLoading(3, gridColumns)).toBe('lazy')
    expect(getCatalogCardMediaLoading(30, gridColumns)).toBe('lazy')
  })

  it('matches the isFirst boundary on a single-column mobile list', () => {
    expect(getCatalogCardMediaLoading(0, 1)).toBe('eager')
    expect(getCatalogCardMediaLoading(1, 1)).toBe('lazy')
  })

  // Ремоунт первого ряда на развороте быстрой прокрутки не должен заново
  // стартовать eager-загрузку: разворот вниз тут же её отменяет.
  it('demotes the first row to lazy after the user has scrolled', () => {
    expect(getCatalogCardMediaLoading(0, 3, true)).toBe('lazy')
    expect(getCatalogCardMediaLoading(2, 3, true)).toBe('lazy')
    expect(getCatalogCardMediaLoading(0, 1, true)).toBe('lazy')
  })
})

// FlashList v2 держит буфер `drawDistance * 2` и делит его по направлению
// скролла 0.3 назад / 0.7 вперёд, то есть реальный запас — `0.6 × drawDistance`
// назад и `1.4 × drawDistance` вперёд (`RVEngagedIndicesTrackerImpl`).
const BUFFER_BEHIND_RATIO = 0.6
const BUFFER_AHEAD_RATIO = 1.4

describe('search result virtualization budget', () => {
  // Инвариант выводится из заявленной высоты строки, а не из самого значения
  // lookahead: если строка станет выше, а запас не подтянут, тест упадёт.
  // Одна полная строка позади — возврат на шаг не роняет уже отрисованную
  // обложку; две впереди — следующая успевает декодировать до входа в кадр.
  it.each<[string, boolean, number]>([
    ['desktop', false, WEB_ROW_HEIGHT_DESKTOP],
    ['mobile', true, WEB_ROW_HEIGHT_MOBILE],
  ])('keeps one web row behind and two ahead on %s', (_label, isMobile, rowHeight) => {
    const { drawDistance } = getRightColumnVirtualizationConfig(true, isMobile)

    expect(drawDistance * BUFFER_BEHIND_RATIO).toBeGreaterThanOrEqual(rowHeight)
    expect(drawDistance * BUFFER_AHEAD_RATIO).toBeGreaterThanOrEqual(rowHeight * 2)
  })

  // Окно обязано остаться ограниченным: запас, сопоставимый со страницей выдачи,
  // смонтировал бы всю страницу разом и утянул байты низкоприоритетных обложек.
  it.each<[string, boolean, number]>([
    ['desktop', false, WEB_ROW_HEIGHT_DESKTOP],
    ['mobile', true, WEB_ROW_HEIGHT_MOBILE],
  ])('keeps the %s lookahead bounded to a few rows', (_label, isMobile, rowHeight) => {
    const { drawDistance } = getRightColumnVirtualizationConfig(true, isMobile)

    expect(drawDistance * BUFFER_AHEAD_RATIO).toBeLessThanOrEqual(rowHeight * 4)
  })

  it('prepares a wider window on desktop, where rows are taller', () => {
    expect(getRightColumnVirtualizationConfig(true, false).drawDistance).toBeGreaterThan(
      getRightColumnVirtualizationConfig(true, true).drawDistance,
    )
  })

  // Native рециклит ячейки: FlashList делит буфер `drawDistance * 2` как 0.3
  // назад / 0.7 вперёд, а карточка поиска на телефоне занимает ~300 dp. Запас
  // назад (0.6 × drawDistance) обязан покрывать целую карточку, иначе возврат на
  // один шаг рециклит ячейку и `expo-image` перерисовывает фото с плейсхолдера.
  it('keeps the native lookahead wider than one card in both directions', () => {
    // #1487: квадратный медиа-бокс поднял карточку до ~420–470 dp
    // (медиа = ширина карточки 330–380 dp + ~90 dp контента). Верхняя оценка —
    // инвариант держится и для самых широких телефонов.
    const CARD_HEIGHT_DP = 470
    const { drawDistance } = getRightColumnVirtualizationConfig(false, true)

    // Пин точный, а не только по инварианту: web-правки не должны тихо
    // трогать native-ветку (прецедент — device-verify #1263 на Pixel 10 Pro).
    expect(drawDistance).toBe(800)
    expect(drawDistance * BUFFER_BEHIND_RATIO).toBeGreaterThanOrEqual(CARD_HEIGHT_DP)
    expect(drawDistance * BUFFER_AHEAD_RATIO).toBeGreaterThanOrEqual(CARD_HEIGHT_DP * 2)
    expect(getRightColumnVirtualizationConfig(false, false).drawDistance).toBe(drawDistance)
  })
})

describe('shouldSidebarIncludeSort (#2755)', () => {
  const ReactNative = require('react-native')
  const originalOS = ReactNative.Platform.OS
  const setOS = (os: string) =>
    Object.defineProperty(ReactNative.Platform, 'OS', { value: os, configurable: true })

  afterEach(() => setOS(originalOS))

  it('drops sort from the docked desktop web sidebar, where the search row sorts', () => {
    setOS('web')
    expect(shouldSidebarIncludeSort({ usesOverlaySidebar: false, isExport: false })).toBe(false)
    expect(shouldSidebarIncludeSort({ usesOverlaySidebar: true, isExport: false })).toBe(true)
    expect(shouldSidebarIncludeSort({ usesOverlaySidebar: false, isExport: true })).toBe(true)
  })

  it.each(['android', 'ios'])('keeps sort in the docked %s sidebar (tablet / landscape)', (os) => {
    setOS(os)
    expect(shouldSidebarIncludeSort({ usesOverlaySidebar: false, isExport: false })).toBe(true)
  })
})

describe('resolveListTravelRawWidth (#2759)', () => {
  const ReactNative = require('react-native')
  const originalOS = ReactNative.Platform.OS
  const setOS = (os: string) =>
    Object.defineProperty(ReactNative.Platform, 'OS', { value: os, configurable: true })

  afterEach(() => setOS(originalOS))

  it('uses the parent route width on web until the lazy boundary reports its own', () => {
    setOS('web')
    expect(resolveListTravelRawWidth(0, 1440)).toBe(1440)
    expect(resolveListTravelRawWidth(1280, 1440)).toBe(1280)
    expect(resolveListTravelRawWidth(0, undefined)).toBe(0)
    expect(resolveListTravelRawWidth(0, 0)).toBe(0)
  })

  it.each(['android', 'ios'])('keeps filters in the overlay below 360 on %s', (os) => {
    setOS(os)
    const flags = { isDesktopSize: false, isPhone: false, isLargePhone: false, isPortrait: true, isTabletSize: false }
    for (const rawWidth of [320, 359]) {
      expect(getListTravelViewportState({ ...flags, rawWidth })).toMatchObject({
        isMobileDevice: true, usesOverlaySidebar: true, gridColumns: 1,
      })
    }
    const tablet = { ...flags, rawWidth: 1024, isTabletSize: true }
    expect(getListTravelViewportState(tablet).usesOverlaySidebar).toBe(true)
    expect(getListTravelViewportState({ ...tablet, isPortrait: false }).usesOverlaySidebar).toBe(false)
  })

  it('ignores the parent width on native', () => {
    setOS('ios')
    expect(resolveListTravelRawWidth(0, 1440)).toBe(0)
  })
})

// #3335: указатель /search?page=N снимается при любом отходе от чистого каталога.
// `Required<FilterState>` держит перечень полным: новый ключ типа не соберётся,
// пока его не добавят сюда.
const FILTER_VALUE_BY_KEY: Required<FilterState> = {
  year: '2024',
  sort: 'new',
  moderation: 0,
  draftsOnly: true,
  publishedOnly: true,
  allAuthorsUnpublishedOnly: true,
  countries: [3],
  categories: [1],
  categoryTravelAddress: [84],
  transports: [2],
  companions: [1],
  complexity: [1],
  month: [7],
  over_nights_stay: [1],
}

describe('hasListTravelLeftCleanCatalog', () => {
  it('keeps the initial catalogue clean (first frame of /search?page=N)', () => {
    expect(hasListTravelLeftCleanCatalog(INITIAL_FILTER, '')).toBe(false)
    expect(hasListTravelLeftCleanCatalog({}, '   ')).toBe(false)
  })

  it.each(Object.entries(FILTER_VALUE_BY_KEY))('leaves the clean catalogue once %s is set', (key, value) => {
    expect(hasListTravelLeftCleanCatalog({ [key]: value } as FilterState, '')).toBe(true)
  })

  it('treats a typed search as leaving the catalogue', () => {
    expect(hasListTravelLeftCleanCatalog({}, 'Минск')).toBe(true)
  })

  it('ignores cleared values that onSelect/applyFilter would drop', () => {
    expect(hasListTravelLeftCleanCatalog({ countries: [], year: '', sort: undefined, draftsOnly: false }, '')).toBe(false)
  })

  // #3702: счётчик и «ушли с чистого каталога» — одно правило; одна страна
  // включает «Сбросить все фильтры и поиск».
  it('counts the country filter like any other condition', () => {
    expect(getModernFiltersActiveCount({ countries: [160] })).toBe(1)
    expect(hasListTravelLeftCleanCatalog({ countries: [160] }, '')).toBe(true)
  })

  it.each(Object.entries(FILTER_VALUE_BY_KEY))('counts %s as an active condition on its own', (key, value) => {
    expect(getModernFiltersActiveCount({ [key]: value })).toBeGreaterThan(0)
  })
})
