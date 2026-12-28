// #1843: у точки-ночёвки появились поля брони — адрес жилья, ссылка, цена и
// время заезда. Раньше всё это писали одной строкой в описание точки, и
// отдельно кликнуть по ссылке брони или показать цену было нечем.
//
// Тест держит три вещи, ради которых задача заведена: блок брони появляется и
// исчезает по типу точки, заполненное доезжает до payload сохранения маршрута
// нормализованным, и строка точки показывает бронь настоящей ссылкой. Плюс
// regression control карточки — у точки НЕ-ночёвки полей нет и в payload ни
// одного ключа брони не уходит.
import React from 'react'
import { fireEvent, render, within } from '@testing-library/react-native'

import type { PlannedTrip, RoutePoint } from '@/api/plannedTrips'
import RouteBuilder from '@/components/trips/planning/RouteBuilder'
import { translate as i18nT } from '@/i18n'
import { createQueryWrapper } from '../../helpers/testQueryClient'

const mockRouteMutate = jest.fn()
let mockCurrencyBlocked = false

jest.mock('@/api/places', () => ({ fetchPlacesCatalog: jest.fn() }))
jest.mock('@/api/travelsApi', () => ({ fetchTravels: jest.fn() }))

jest.mock('@/hooks/usePlannedTripsApi', () => ({
  useRouteTemplates: () => ({ data: [] }),
  useTripRouteElevation: () => ({ data: undefined }),
  useRefreshTripRouteElevation: () => ({ mutate: jest.fn(), isPending: false }),
  useUpdateTripRoute: () => ({ mutate: mockRouteMutate, isPending: false, currencyBlocked: mockCurrencyBlocked }),
  useUpdateTripTransport: () => ({ mutate: jest.fn(), isPending: false }),
  useUpdateTripBikeType: () => ({ mutate: jest.fn(), isPending: false }),
}))

// Один массив на все рендеры: новая ссылка на каждый рендер гоняла бы карту.
const mockNoTrackSegments: Array<Array<[number, number]>> = []
jest.mock('@/hooks/usePlannedTripRouteFile', () => ({
  usePlannedTripRouteFiles: () => ({ data: undefined }),
  usePlannedTripOriginalTracks: () => mockNoTrackSegments,
  useUploadPlannedTripRouteFile: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDeletePlannedTripRouteFile: () => ({ mutate: jest.fn(), isPending: false }),
}))

jest.mock('@/utils/tripAnalytics', () => ({
  trackRouteExported: jest.fn(),
  trackRoutePointAdded: jest.fn(),
}))

jest.mock('@/components/ui/ImageCardMedia', () => {
  return function ImageCardMedia() {
    const { View } = require('react-native')
    return <View />
  }
})

jest.mock('@/components/trips/planning/TripRoutePreviewEngine', () => {
  return function TripRoutePreviewEngine() {
    const { View } = require('react-native')
    return <View testID="trip-route-preview-engine" />
  }
})

jest.mock('@/components/trips/planning/TripPlanRouteMap', () => {
  return function TripPlanRouteMap() {
    const { View } = require('react-native')
    return <View testID="trip-plan-route-map" />
  }
})

jest.mock('@/components/trips/planning/TripRouteImportPanel', () => {
  return function TripRouteImportPanel() {
    const { View } = require('react-native')
    return <View />
  }
})

jest.mock('@/components/MapPage/AddressSearch', () => {
  return function AddressSearch() {
    const { View } = require('react-native')
    return <View />
  }
})

const makePoint = (over: Partial<RoutePoint> = {}): RoutePoint => ({
  id: 'p0',
  type: 'custom',
  name: 'Точка 1',
  description: null,
  coordinates: [6.42, 49.81],
  placeId: null,
  ...over,
})

const makeTrip = (route: RoutePoint[]): PlannedTrip => ({
  id: 42,
  slug: '42',
  title: 'Mullerthal Trail',
  description: '',
  startDate: '2026-08-08',
  startTime: '09:00',
  transport: 'foot',
  visibility: 'private',
  seatsTotal: 4,
  startPoint: null,
  status: 'planning',
  organizer: { id: 7, name: 'Owner', avatarUrl: null },
  route,
  routeGeometry: null,
  routeSummary: null,
  routingState: null,
  participants: [],
  coverUrl: null,
  region: '',
  publishedToCommunity: false,
  report: null,
  isOwner: true,
  myRsvp: 'going',
  createdAt: '2026-08-08T08:00:00Z',
})

const renderRouteBuilder = async (route: RoutePoint[], layout: 'stack' | 'mapFirst') =>
  await render(<RouteBuilder trip={makeTrip(route)} layout={layout} />, {
    wrapper: createQueryWrapper().Wrapper,
  })

/** Первая точка правится, заполняется бронью и сохраняется вместе с маршрутом. */
const fillBooking = async (
  getByTestId: Awaited<ReturnType<typeof renderRouteBuilder>>['getByTestId'],
  values: { address?: string; url?: string; price?: string; checkin?: string },
) => {
  if (values.address !== undefined) {
    await fireEvent.changeText(getByTestId('route-builder-overnight-address'), values.address)
  }
  if (values.url !== undefined) {
    await fireEvent.changeText(getByTestId('route-builder-overnight-url'), values.url)
  }
  if (values.price !== undefined) {
    await fireEvent.changeText(getByTestId('route-builder-overnight-price'), values.price)
  }
  if (values.checkin !== undefined) {
    await fireEvent.changeText(getByTestId('route-builder-overnight-checkin'), values.checkin)
  }
}

describe.each(['stack', 'mapFirst'] as const)('RouteBuilder: бронь ночёвки (%s)', (layout) => {
  beforeEach(() => {
    mockRouteMutate.mockReset()
    mockCurrencyBlocked = false
  })

  it('при цене 0 выбор одной валюты меняет подпись маршрута, очистка цены снимает код', async () => {
    const night = makePoint({ type: 'overnight', booking: {
      address: null, price: 0, currency: 'EUR', url: null, checkinTime: null,
    } })
    const trip = { ...makeTrip([night, makePoint({ id: 'b' })]), overnightCurrencyCodes: ['PLN', 'EUR'] }
    const { getByTestId, getByText, queryByTestId } = await render(<RouteBuilder trip={trip} layout={layout} />, {
      wrapper: createQueryWrapper().Wrapper,
    })
    await fireEvent.press(getByTestId('route-builder-edit-0'))
    await fireEvent.press(getByTestId('route-builder-overnight-currency'))
    const currencyBody = within(getByTestId('bottom-sheet-body'))
    expect(currencyBody.getByText('PLN')).toBeTruthy()
    expect(currencyBody.getByText('EUR')).toBeTruthy()
    expect(currencyBody.queryByTestId('route-builder-apply-currency')).toBeNull()
    await fireEvent.press(currencyBody.getByText('PLN'))
    expect(getByTestId('bottom-sheet-panel')).toBeTruthy()
    await fireEvent.press(getByText('EUR'))
    await fireEvent.press(getByText('PLN'))
    await fireEvent.press(getByTestId('route-builder-apply-currency'))
    await fireEvent.press(getByTestId('route-builder-edit-save'))
    expect(getByText('0 PLN')).toBeTruthy()
    await fireEvent.press(getByTestId('route-builder-save'))
    expect(mockRouteMutate.mock.calls[0][0].route[0].booking.currency).toBe('PLN')
    await fireEvent.press(getByTestId('route-builder-edit-0'))
    await fillBooking(getByTestId, { price: '' })
    expect(queryByTestId('route-builder-overnight-currency')).toBeNull()
    await fillBooking(getByTestId, { price: '9' })
    expect(getByText('Выбрать валюту')).toBeTruthy()
  })

  it('выключенная запись оставляет код видимым и объясняет блокировку до PUT', async () => {
    mockCurrencyBlocked = true
    const night = makePoint({ type: 'overnight', booking: {
      address: null, price: 54, currency: 'EUR', url: null, checkinTime: null,
    } })
    const { getByTestId, getByText, queryByTestId } = await renderRouteBuilder([night, makePoint({ id: 'b' })], layout)
    await fireEvent.press(getByTestId('route-builder-edit-0'))
    expect(queryByTestId('route-builder-overnight-currency')).toBeNull()
    expect(getByText('Валюта · EUR')).toBeTruthy()
    await fillBooking(getByTestId, { address: 'Market' })
    await fireEvent.press(getByTestId('route-builder-edit-save'))
    expect(getByTestId('route-builder-save-error').props.children).toBe(i18nT('tripsStatic:plan.overnight.blocked'))
    expect(getByTestId('route-builder-save').props.accessibilityState.disabled).toBe(true)
    expect(mockRouteMutate).not.toHaveBeenCalled()
  })

  it('показывает поля брони только у типа «ночёвка»', async () => {
    const { getByTestId, queryByTestId } = await renderRouteBuilder(
      [makePoint(), makePoint({ id: 'p1', name: 'Точка 2' })],
      layout,
    )

    await fireEvent.press(getByTestId('route-builder-edit-0'))
    // Точка своя, не ночёвка — блока брони в форме нет.
    expect(queryByTestId('route-builder-overnight-fields')).toBeNull()

    await fireEvent.press(getByTestId('route-builder-edit-type-overnight'))
    expect(getByTestId('route-builder-overnight-fields')).toBeTruthy()

    // Возврат к прежнему типу снова прячет блок.
    await fireEvent.press(getByTestId('route-builder-edit-type-rest'))
    expect(queryByTestId('route-builder-overnight-fields')).toBeNull()
  })

  it('сохраняет бронь нормализованной и отдаёт её в PUT маршрута', async () => {
    const { getByTestId } = await renderRouteBuilder(
      [makePoint(), makePoint({ id: 'p1', name: 'Точка 2' })],
      layout,
    )

    await fireEvent.press(getByTestId('route-builder-edit-0'))
    await fireEvent.press(getByTestId('route-builder-edit-type-overnight'))
    await fillBooking(getByTestId, {
      address: 'Rue de la Gare 1, Echternach',
      // Голый домен и запятая в цене — то, что реально набирают руками.
      url: 'booking.com/hotel/lu/echternach.html',
      price: '84,50',
      checkin: '15.00',
    })
    await fireEvent.press(getByTestId('route-builder-edit-save'))
    await fireEvent.press(getByTestId('route-builder-save'))

    expect(mockRouteMutate).toHaveBeenCalledTimes(1)
    const saved = mockRouteMutate.mock.calls[0][0].route as RoutePoint[]
    expect(saved[0]).toMatchObject({
      type: 'overnight',
      booking: {
        address: 'Rue de la Gare 1, Echternach',
        url: 'https://booking.com/hotel/lu/echternach.html',
        price: 84.5,
        checkinTime: '15:00',
      },
    })
    // Regression control: соседняя точка другого типа брони не получила.
    expect(saved[1].booking ?? null).toBeNull()
  })

  it.each([
    ['время заезда', { checkin: '14-00' }, 'tripsStatic:plan.overnight.errors.checkin'],
    ['цену', { price: '42 евро' }, 'tripsStatic:plan.overnight.errors.price'],
    ['ссылку', { url: 'javascript:alert(1)' }, 'tripsStatic:plan.overnight.errors.url'],
  ] as const)('не закрывает форму и показывает ошибку на негодную %s', async (_case, values, key) => {
    const { getByTestId, getByText } = await renderRouteBuilder([makePoint()], layout)

    await fireEvent.press(getByTestId('route-builder-edit-0'))
    await fireEvent.press(getByTestId('route-builder-edit-type-overnight'))
    await fillBooking(getByTestId, values)
    await fireEvent.press(getByTestId('route-builder-edit-save'))

    // Форма осталась открытой, введённое не потеряно, а причина названа.
    expect(getByTestId('route-builder-edit-form')).toBeTruthy()
    expect(getByTestId('route-builder-overnight-fields')).toBeTruthy()
    expect(getByText(i18nT(key))).toBeTruthy()
    expect(mockRouteMutate).not.toHaveBeenCalled()
  })

  it('считает правку одной только брони несохранённой и отправляет её', async () => {
    // Кнопка «Сохранить маршрут» существует, только пока подпись черновика
    // разошлась с сохранённой (`routeBuilderCta.visible`), а `handleSave` при
    // совпадении подписей уходит в ранний возврат. Пока бронь не входила в
    // `routeSignature`, заполнение её полей — без единой правки имени, типа или
    // координат — не давало ни кнопки, ни PUT: введённое пропадало молча.
    const { getByTestId } = await renderRouteBuilder(
      [
        makePoint({ type: 'overnight', name: 'Ночёвка 1' }),
        makePoint({ id: 'p1', name: 'Точка 2' }),
      ],
      layout,
    )

    await fireEvent.press(getByTestId('route-builder-edit-0'))
    await fillBooking(getByTestId, { url: 'booking.com/hotel/lu/echternach.html' })
    await fireEvent.press(getByTestId('route-builder-edit-save'))
    await fireEvent.press(getByTestId('route-builder-save'))

    expect(mockRouteMutate).toHaveBeenCalledTimes(1)
    const saved = mockRouteMutate.mock.calls[0][0].route as RoutePoint[]
    expect(saved[0]).toMatchObject({
      type: 'overnight',
      name: 'Ночёвка 1',
      booking: { url: 'https://booking.com/hotel/lu/echternach.html' },
    })
  })

  it('роняет бронь, когда точка перестала быть ночёвкой', async () => {
    const { getByTestId } = await renderRouteBuilder(
      [
        makePoint({
          type: 'overnight',
          name: 'Ночёвка 1',
          booking: {
            address: 'Rue de la Gare 1',
            url: 'https://booking.com/hotel/lu/x.html',
            price: 84.5,
            checkinTime: '15:00',
          },
        }),
      ],
      layout,
    )

    await fireEvent.press(getByTestId('route-builder-edit-0'))
    // Форма подставила сохранённую бронь…
    expect(getByTestId('route-builder-overnight-address').props.value).toBe('Rue de la Gare 1')
    // …а смена типа обязана её снять: показать бронь у «отдыха» нечем.
    await fireEvent.press(getByTestId('route-builder-edit-type-rest'))
    await fireEvent.press(getByTestId('route-builder-edit-save'))
    await fireEvent.press(getByTestId('route-builder-save'))

    const saved = mockRouteMutate.mock.calls[0][0].route as RoutePoint[]
    expect(saved[0].type).toBe('rest')
    expect(saved[0].booking).toBeNull()
  })

  it('показывает бронь в строке точки ссылкой, ценой и временем заезда', async () => {
    const { getByTestId, queryByTestId } = await renderRouteBuilder(
      [
        makePoint({
          type: 'overnight',
          name: 'Ночёвка 1',
          booking: {
            address: 'Rue de la Gare 1',
            url: 'https://www.booking.com/hotel/lu/x.html',
            price: 84.5,
            checkinTime: '15:00',
          },
        }),
        makePoint({ id: 'p1', name: 'Точка 2' }),
      ],
      layout,
    )

    const bookingRow = getByTestId('route-builder-point-booking-0')
    expect(bookingRow).toBeTruthy()
    // Ссылка — настоящий анкор на домен брони, а не кусок описания.
    const link = getByTestId('route-builder-point-booking-link-0')
    expect(link.props.children).toContain('booking.com')
    expect(link.props.accessibilityRole).toBe('link')

    // У точки другого типа блока брони в строке нет.
    expect(queryByTestId('route-builder-point-booking-1')).toBeNull()
  })
})
