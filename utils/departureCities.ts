import { translate as i18nT } from '@/i18n'

/**
 * #3918: популярные города отправления для «Расстояния от». Подсказки по ним
 * появляются сразу при вводе и без сети: публичный Nominatim запрещает
 * автодополнение, поэтому геокодер остаётся только явным поиском «другого
 * города». Названия — локализованный справочник приложения; `aliases` — формы
 * для сопоставления ввода на других языках и в латинице, на экран не выводятся.
 */
export type DepartureCity = {
  id: string
  lat: number
  lng: number
  readonly name: string
  readonly country: string
  aliases: readonly string[]
}

const BELARUS = () => i18nT('travel:components.listTravel.departureCities.countryBelarus')
const POLAND = () => i18nT('travel:components.listTravel.departureCities.countryPoland')
const LITHUANIA = () => i18nT('travel:components.listTravel.departureCities.countryLithuania')
const LATVIA = () => i18nT('travel:components.listTravel.departureCities.countryLatvia')

/** Порядок — порядок показа: первые `POPULAR_LIMIT` видны до ввода. */
export const DEPARTURE_CITIES: readonly DepartureCity[] = [
  {
    id: 'minsk', lat: 53.9023, lng: 27.5619, aliases: ['Минск', 'Мінск', 'Minsk', 'Mińsk'],
    get name() { return i18nT('travel:components.listTravel.departureCities.minsk') },
    get country() { return BELARUS() },
  },
  {
    id: 'brest', lat: 52.0976, lng: 23.7341, aliases: ['Брест', 'Брэст', 'Brest', 'Brześć'],
    get name() { return i18nT('travel:components.listTravel.departureCities.brest') },
    get country() { return BELARUS() },
  },
  {
    id: 'grodno', lat: 53.6779, lng: 23.8298, aliases: ['Гродно', 'Гродна', 'Grodno', 'Hrodna'],
    get name() { return i18nT('travel:components.listTravel.departureCities.grodno') },
    get country() { return BELARUS() },
  },
  {
    id: 'warsaw', lat: 52.2297, lng: 21.0122, aliases: ['Варшава', 'Warszawa', 'Warsaw'],
    get name() { return i18nT('travel:components.listTravel.departureCities.warsaw') },
    get country() { return POLAND() },
  },
  {
    id: 'krakow', lat: 50.0614, lng: 19.9366, aliases: ['Краков', 'Кракаў', 'Краків', 'Kraków', 'Krakow', 'Cracow'],
    get name() { return i18nT('travel:components.listTravel.departureCities.krakow') },
    get country() { return POLAND() },
  },
  {
    id: 'vilnius', lat: 54.6872, lng: 25.2797, aliases: ['Вильнюс', 'Вільнюс', 'Вільня', 'Vilnius', 'Wilno'],
    get name() { return i18nT('travel:components.listTravel.departureCities.vilnius') },
    get country() { return LITHUANIA() },
  },
  {
    id: 'vitebsk', lat: 55.1904, lng: 30.2049, aliases: ['Витебск', 'Віцебск', 'Vitebsk', 'Viciebsk', 'Witebsk'],
    get name() { return i18nT('travel:components.listTravel.departureCities.vitebsk') },
    get country() { return BELARUS() },
  },
  {
    id: 'gomel', lat: 52.4345, lng: 30.9754, aliases: ['Гомель', 'Gomel', 'Homiel', 'Homel'],
    get name() { return i18nT('travel:components.listTravel.departureCities.gomel') },
    get country() { return BELARUS() },
  },
  {
    id: 'mogilev', lat: 53.9168, lng: 30.3449, aliases: ['Могилёв', 'Магілёў', 'Mogilev', 'Mahilyow', 'Mohylew'],
    get name() { return i18nT('travel:components.listTravel.departureCities.mogilev') },
    get country() { return BELARUS() },
  },
  {
    id: 'wroclaw', lat: 51.1079, lng: 17.0385, aliases: ['Вроцлав', 'Вроцлаў', 'Wrocław', 'Wroclaw'],
    get name() { return i18nT('travel:components.listTravel.departureCities.wroclaw') },
    get country() { return POLAND() },
  },
  {
    id: 'gdansk', lat: 54.352, lng: 18.6466, aliases: ['Гданьск', 'Гданськ', 'Gdańsk', 'Gdansk'],
    get name() { return i18nT('travel:components.listTravel.departureCities.gdansk') },
    get country() { return POLAND() },
  },
  {
    id: 'riga', lat: 56.9496, lng: 24.1052, aliases: ['Рига', 'Рыга', 'Rīga', 'Riga', 'Ryga'],
    get name() { return i18nT('travel:components.listTravel.departureCities.riga') },
    get country() { return LATVIA() },
  },
]

/** Нижний регистр без диакритики: «Kraków» и «krakow», «Могилёв» и «могилев» совпадают. */
export function normalizeDepartureCityText(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ł/g, 'l')
    .trim()
}

const DEFAULT_LIMIT = 6
/** До ввода — одна-две строки чипов, а не пол-экрана на 390 px. */
export const POPULAR_LIMIT = 6

/**
 * Пустой ввод — первые популярные города; иначе города, у которых название
 * или одна из форм начинается с введённого (с любого слова названия).
 */
export function matchDepartureCities(query: string, limit = DEFAULT_LIMIT): DepartureCity[] {
  const needle = normalizeDepartureCityText(query)
  if (!needle) return DEPARTURE_CITIES.slice(0, POPULAR_LIMIT)
  const matches = DEPARTURE_CITIES.filter((city) =>
    [city.name, ...city.aliases].some((form) =>
      normalizeDepartureCityText(form)
        .split(/[\s-]+/)
        .some((_, index, words) => words.slice(index).join(' ').startsWith(needle)),
    ),
  )
  return matches.slice(0, limit)
}

/** «Краков, Польша» — та же форма, что у подписи ответа геокодера. */
export function departureCityLabel(city: DepartureCity): string {
  return i18nT('travel:components.listTravel.departureCities.cityInCountry', { city: city.name, country: city.country })
}

/**
 * Подпись ответа геокодера в одну короткую строку: первое звено — сам город,
 * последнее — страна. «Krackow, Löcknitz-Penkun, …, 17329, Германия» →
 * «Krackow, Германия».
 */
export function shortGeocoderCityLabel(label: string): string {
  const parts = String(label ?? '').split(',').map((part) => part.trim()).filter(Boolean)
  if (parts.length === 0) return ''
  if (parts.length === 1) return parts[0]
  return i18nT('travel:components.listTravel.departureCities.cityInCountry', {
    city: parts[0],
    country: parts[parts.length - 1],
  })
}
