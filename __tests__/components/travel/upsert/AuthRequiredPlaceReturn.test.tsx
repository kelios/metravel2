import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'

import UpsertTravelView from '@/components/travel/upsert/UpsertTravelView'
import type { UpsertTravelController } from '@/components/travel/upsert/useUpsertTravelController'

const mockPush = jest.fn()

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
}))
jest.mock('@/utils/growthFunnelAnalytics', () => ({
  trackContentCreateAuthGateViewed: jest.fn(),
  trackContentCreateCtaClicked: jest.fn(),
  trackRouteCreateStarted: jest.fn(),
}))
jest.mock('@/utils/placeContributionAnalytics', () => ({
  consumePlaceContributionAuth: jest.fn(),
  rememberPlaceContributionAuth: jest.fn(),
  trackPlaceContribution: jest.fn(),
}))

const requestId = '89b3aaf4-7590-5e29-af5a-ecb918dd96f1'

function controller(placeRequest: boolean): UpsertTravelController {
  return {
    isInitialLoading: false,
    loadError: null,
    isNew: true,
    hasAccess: true,
    isAuthenticated: false,
    autosave: { isOnline: true },
    colors: { background: '#fff', text: '#111', textMuted: '#666', primary: '#064', danger: '#900' },
    wizard: {
      currentStep: 0,
      totalSteps: 1,
      handleStepSelect: jest.fn(),
      handleExit: jest.fn(),
      handleBack: jest.fn(),
      handleNext: jest.fn(),
      focusAnchorId: null,
      handleAnchorHandled: jest.fn(),
    },
    formData: {},
    handleManualSave: jest.fn(),
    currentStepMeta: null,
    progress: 0,
    autosaveBadge: null,
    isManualSaveInFlight: false,
    createHref: `/travel/new?place_request_id=${requestId}&contribution_source=author_page`,
    shareTripContext: null,
    publicationMode: 'full',
    placeRequestContext: placeRequest ? { requestId, source: 'author_page' } : undefined,
  } as unknown as UpsertTravelController
}

describe('guest place-request auth gate (#4160)', () => {
  beforeEach(() => mockPush.mockClear())

  it('offers a return to the place list without removing login or registration', async () => {
    const { getByText, getByTestId } = await render(<UpsertTravelView controller={controller(true)} />)
    expect(getByText('Войти')).toBeTruthy()
    expect(getByText('Зарегистрироваться')).toBeTruthy()
    await fireEvent.press(getByTestId('travel-upsert.back-to-places'))
    expect(mockPush).toHaveBeenCalledWith(
      `/places/help?source=author_page&focus=${requestId}`,
    )
  })

  it('does not add a place-list return on the ordinary travel gate', async () => {
    const { queryByTestId, getByText } = await render(<UpsertTravelView controller={controller(false)} />)
    expect(getByText('Войти')).toBeTruthy()
    expect(queryByTestId('travel-upsert.back-to-places')).toBeNull()
  })
})
