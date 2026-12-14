import React from 'react'
import { Platform } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'

import type { PlaceRequest } from '@/api/placeRequests'
import PlaceRequestCard from '@/components/places/PlaceRequestCard'
import { i18n } from '@/i18n'
import { openExternalUrl } from '@/utils/externalLinks'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('@expo/vector-icons/Feather', () => () => null)
jest.mock('@/hooks/useTrackedImpression', () => ({
  useTrackedImpression: () => ({ ref: undefined, onLayout: undefined }),
}))
jest.mock('@/utils/placeContributionAnalytics', () => ({ trackPlaceContribution: jest.fn() }))
jest.mock('@/utils/externalLinks', () => ({
  ...jest.requireActual('@/utils/externalLinks'),
  openExternalUrl: jest.fn(),
}))

const request: PlaceRequest = {
  id: '89b3aaf4-7590-5e29-af5a-ecb918dd96f1',
  status: 'open',
  placeId: '3b9fd4c1-12f7-5792-ba43-1e08e334a358',
  name: 'Дворец Булгаков в Жиличах',
  address: 'Жиличи',
  countryId: 3,
  region: 'mogilev',
  categoryId: 33,
  categoryName: 'Дворец',
  lat: 53.155767,
  lng: 29.689178,
  prompt: 'Что запомнилось во дворце?',
  description: 'Дворец построен в стиле классицизма.',
  preview: null,
  publicTravelUrl: null,
}

beforeEach(() => mockPush.mockReset())

it.each([
  ['web', 'mogilev', 'mogilev'], ['web', null, null], ['web', '../mogilev', null], ['ios', 'mogilev', null],
])('passes only the selected valid list region to the web map (%s, %s)', async (platform, selectedRegion, expected) => {
  const prior = Platform.OS
  Object.defineProperty(Platform, 'OS', { configurable: true, value: platform })
  try {
    const view = await render(<PlaceRequestCard
      request={{ ...request, region: 'brest' }}
      regionLabel="Брестская область"
      source="author_page"
      selectedRegion={selectedRegion}
    />)
    await fireEvent.press(view.getByRole('button', { name: /на карте/i }))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/map',
      params: {
        place_request_id: request.id,
        ...(expected ? { place_request_region: expected } : {}),
      },
    })
  } finally {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: prior })
  }
})

it('clamps the place history in a collection and opens the place view on demand', async () => {
  const readMoreHref = `/places/help?source=places&request=${request.id}`
  const view = await render(
    <PlaceRequestCard request={request} regionLabel="Могилёвская область" source="places" readMoreHref={readMoreHref} />,
  )
  expect(view.getByText(request.description).props.numberOfLines).toBe(4)
  await fireEvent.press(view.getByTestId(`place-request-read-more-${request.id}`))
  expect(mockPush).toHaveBeenCalledWith(readMoreHref)
})

it('shows the full history in the place view and leads with the full trip story', async () => {
  const view = await render(<PlaceRequestCard request={request} regionLabel="Жиличи" source="map" />)
  expect(view.getByText(request.description).props.numberOfLines).toBeUndefined()
  expect(view.queryByTestId(`place-request-read-more-${request.id}`)).toBeNull()
  expect(view.queryByText('Что нам интересно узнать')).toBeNull()
  expect(view.queryByText(request.prompt)).toBeNull()
  expect(view.queryByText('Короткая заметка с фото')).toBeNull()
  await fireEvent.press(view.getByText('Рассказать о поездке'))
  expect(mockPush).toHaveBeenCalledWith(`/travel/new?place_request_id=${request.id}&contribution_source=map`)
})

it('keeps the invitation usable before the history is filled in', async () => {
  const view = await render(
    <PlaceRequestCard request={{ ...request, description: '' }} regionLabel="Жиличи" source="places" readMoreHref="/places/help?source=places" />,
  )
  expect(view.queryByText('О месте')).toBeNull()
  expect(view.queryByText('Что нам интересно узнать')).toBeNull()
  expect(view.queryByText(request.prompt)).toBeNull()
  expect(view.queryByText('Короткая заметка с фото')).toBeNull()
  expect(view.getByText('Рассказать о поездке')).toBeTruthy()
})

describe('place-specific accessible action names (#4197)', () => {
  beforeEach(async () => { await i18n.changeLanguage('pl') })
  afterEach(async () => { await i18n.changeLanguage('ru') })

  it('distinguishes two Polish invitations while keeping their visible labels and targets', async () => {
    const places = [
      { ...request, name: 'Pałac w Żyliczach' },
      { ...request, id: '063ec898-444f-4295-b012-b365b19d5874', name: 'Zamek w Nieświeżu' },
    ]
    const readMoreHref = (id: string) => `/places/help?source=author_page&request=${id}`
    const view = await render(
      <>
        {places.map(place => (
          <PlaceRequestCard
            key={place.id}
            request={place}
            regionLabel="Białoruś"
            source="author_page"
            readMoreHref={readMoreHref(place.id)}
          />
        ))}
      </>,
    )

    expect(view.getAllByText('Opowiedz o podróży')).toHaveLength(2)
    expect(view.getAllByText('Na mapie')).toHaveLength(2)
    expect(view.getAllByText('Więcej o miejscu')).toHaveLength(2)
    expect(view.queryByRole('button', { name: 'Opowiedz o podróży' })).toBeNull()
    expect(view.queryByRole('button', { name: 'Na mapie' })).toBeNull()
    for (const { id, name } of places) {
      await fireEvent.press(view.getByRole('button', { name: `Opowiedz o podróży: ${name}` }))
      expect(mockPush).toHaveBeenLastCalledWith(`/travel/new?place_request_id=${id}&contribution_source=author_page`)
      await fireEvent.press(view.getByRole('button', { name: `Na mapie: ${name}` }))
      expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/map', params: { place_request_id: id } })
      await fireEvent.press(view.getByRole('link', { name: `Więcej o miejscu: ${name}` }))
      expect(mockPush).toHaveBeenLastCalledWith(readMoreHref(id))
    }
    expect(mockPush).toHaveBeenCalledTimes(6)
  })

  it('also includes the place name on the published story action', async () => {
    const name = 'Pałac w Żyliczach'
    const publicTravelUrl = '/travels/palac-w-zyliczach'
    const view = await render(
      <PlaceRequestCard request={{ ...request, name, status: 'fulfilled', publicTravelUrl }} regionLabel="Białoruś" source="author_page" />,
    )

    expect(view.getByText('Przeczytaj relację')).toBeTruthy()
    await fireEvent.press(view.getByRole('button', { name: `Przeczytaj relację: ${name}` }))
    expect(mockPush).toHaveBeenLastCalledWith(publicTravelUrl)
  })
})

describe('generated illustration versus its external reference (#4151, #4152)', () => {
  const preview = {
    url: 'https://metravel.by/assets/images/place-contributions/zhilichi-ai-v1.webp',
    credit: 'Иллюстрация, созданная ИИ · референс Andrey Kukharenko',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:DJI_0419-HDR_(51396820925).jpg',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  }

  afterEach(async () => { await i18n.changeLanguage('ru') })

  it.each([
    ['pl', 'Ilustracja wygenerowana przez AI · zdjęcie referencyjne: Andrey Kukharenko', 'Źródło zdjęcia referencyjnego', 'Licencja'],
    ['en', 'AI-generated illustration · reference photo: Andrey Kukharenko', 'Reference photo source', 'Licence'],
  ] as const)('localizes the %s illustration and names the reference link separately', async (locale, credit, source, license) => {
    await i18n.changeLanguage(locale)
    const view = await render(<PlaceRequestCard request={{ ...request, preview }} regionLabel="Mogilev" source="places" />)
    expect(view.getByText(credit)).toBeTruthy()
    await fireEvent.press(view.getByRole('link', { name: source }))
    expect(openExternalUrl).toHaveBeenLastCalledWith(preview.sourceUrl)
    await fireEvent.press(view.getByRole('link', { name: license }))
    expect(openExternalUrl).toHaveBeenLastCalledWith(preview.licenseUrl)
    expect(view.queryByText(preview.credit)).toBeNull()
  })

  it('distinguishes lake and description-based credits and leaves an unknown credit verbatim', async () => {
    await i18n.changeLanguage('pl')
    const view = await render(<PlaceRequestCard request={{
      ...request, preview: { ...preview, credit: 'Иллюстрация, созданная ИИ · озеро, референс Друпаў Аляксей, 2010' },
    }} regionLabel="Mogilev" source="places" />)
    expect(view.getByText('Ilustracja wygenerowana przez AI · zdjęcie referencyjne jeziora: Друпаў Аляксей, 2010')).toBeTruthy()
    await view.rerender(<PlaceRequestCard request={{
      ...request, preview: { ...preview, credit: 'Иллюстрация, созданная ИИ по описанию здания' },
    }} regionLabel="Mogilev" source="places" />)
    expect(view.getByText('Ilustracja wygenerowana przez AI na podstawie opisu budynku')).toBeTruthy()
    expect(view.getByRole('link', { name: 'Źródło opisu' })).toBeTruthy()
    expect(view.queryByRole('link', { name: 'Źródło zdjęcia referencyjnego' })).toBeNull()
    await view.rerender(<PlaceRequestCard request={{
      ...request, preview: { ...preview, credit: 'Jan Kowalski, 2010 (CC BY-SA)' },
    }} regionLabel="Mogilev" source="places" />)
    expect(view.getByText('Jan Kowalski, 2010 (CC BY-SA)')).toBeTruthy()
    expect(view.getByRole('link', { name: 'Źródło zdjęcia' })).toBeTruthy()
  })
})
