import React from 'react'
import { fireEvent, render as rtlRender } from '@testing-library/react-native'
import { createQueryWrapper } from '../../helpers/testQueryClient'
import { Platform } from 'react-native'

jest.mock('@expo/vector-icons', () => ({ Feather: 'Feather' }))
jest.mock('@expo/vector-icons/Feather', () => 'Feather')
jest.mock('@/api/consent', () => ({ postConsentRecord: jest.fn().mockResolvedValue(undefined) }))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => new Proxy({}, { get: (_t, key) => String(key) }),
}))

jest.mock('@/components/ui/ImageCardMedia', () => 'ImageCardMedia')
jest.mock('@/utils/externalLinks', () => ({
  ...jest.requireActual('@/utils/externalLinks'),
  openExternalUrl: jest.fn(),
}))
jest.mock('@/utils/tripAnalytics', () => ({ trackTripViewed: jest.fn() }))
jest.mock('expo-router', () => ({
  useFocusEffect: (cb: () => void | (() => void)) => require('react').useEffect(cb, [cb]),
  useRouter: () => ({ push: jest.fn() }),
  Link: ({ children }: { children: React.ReactNode }) => children,
}))

const mockUsePublicTrip = jest.fn()
const mockUseTripApplications = jest.fn()
const mockUseMyTripApplications = jest.fn()
const mockSubmitApplicationMutate = jest.fn()
jest.mock('@/hooks/usePublicTripsApi', () => ({
  usePublicTrip: (...a: unknown[]) => mockUsePublicTrip(...a),
  useMyTripApplications: (...a: unknown[]) => mockUseMyTripApplications(...a),
  useTripApplications: (...a: unknown[]) => mockUseTripApplications(...a),
  useDecideApplication: () => ({ mutate: jest.fn() }),
  useSubmitApplication: () => ({ mutate: mockSubmitApplicationMutate, isPending: false }),
}))
jest.mock('@/stores/authStore', () => ({
  useAuthStore: (selector: (s: { isAuthenticated: boolean }) => unknown) =>
    selector({ isAuthenticated: true }),
}))
// TripTelegramGroupCard (внутри PublicTripDetail) использует React Query —
// мокаем хуки группы, чтобы не требовать QueryClientProvider в тесте.
jest.mock('@/hooks/useTripTelegramGroupApi', () => ({
  useTripTelegramGroup: () => ({ data: null, isLoading: false, isError: false }),
  useCreateTripTelegramGroup: () => ({ mutate: jest.fn(), isPending: false }),
  useFetchTripInviteLink: () => ({ mutate: jest.fn(), mutateAsync: jest.fn().mockResolvedValue(undefined), isPending: false }),
}))

import PublicTripDetail from '@/components/trips/PublicTripDetail'
import OrganizerApplicationsPanel from '@/components/trips/OrganizerApplicationsPanel'
import TripApplyForm from '@/components/trips/TripApplyForm'
import { ApiError } from '@/api/client'
import { CONSENT_TYPES, hasActionConsent, readActionConsentsSync } from '@/utils/actionConsent'

// #2133: меню жалобы в рендере зовёт мутации блокировки — нужен QueryClient, как в приложении.
const render = async (ui: Parameters<typeof rtlRender>[0]) =>
  rtlRender(ui, { wrapper: createQueryWrapper().Wrapper })

const baseTrip = {
  id: 1,
  title: 'Поездка',
  description: 'Описание',
  region: 'Минск',
  coverUrl: '',
  status: 'open',
  featured: false,
  tripType: null,
  organizer: { id: 9, name: 'Орг' },
  myApplicationStatus: 'approved',
  isOwner: false,
  meetingPoint: 'У вокзала, 10:00',
  contactNote: 'Telegram @org',
}

describe('PublicTripDetail — contact-exchange acknowledgment (#441)', () => {
  beforeEach(() => {
    ;(Platform as { OS: string }).OS = 'web'
    window.localStorage.clear()
    mockUsePublicTrip.mockReturnValue({ data: baseTrip, isLoading: false, isError: false })
    mockUseTripApplications.mockReturnValue({ data: [], isLoading: false, isError: false })
    mockUseMyTripApplications.mockReturnValue({ data: [], isLoading: false, isError: false })
    mockSubmitApplicationMutate.mockReset()
  })

  it('gates approved-participant contacts behind a «Понятно» ack, then reveals', async () => {
    const { getByTestId, queryByTestId, findByTestId } = await render(<PublicTripDetail tripId={1} />)

    // Contacts hidden until acknowledged.
    expect(getByTestId('trip-contact-ack')).toBeTruthy()
    expect(queryByTestId('trip-reveal')).toBeNull()

    await fireEvent.press(getByTestId('trip-contact-ack-confirm'))

    // Reveal shows and consent is recorded (grant() resolves async).
    expect(await findByTestId('trip-reveal')).toBeTruthy()
    expect(queryByTestId('trip-contact-ack')).toBeNull()
    expect(
      hasActionConsent(readActionConsentsSync(), CONSENT_TYPES.CONTACT_EXCHANGE),
    ).toBe(true)
  })

  it('shows owner their own meeting point without an ack gate', async () => {
    mockUsePublicTrip.mockReturnValue({
      data: { ...baseTrip, isOwner: true, myApplicationStatus: null },
      isLoading: false,
      isError: false,
    })
    const { getByTestId, queryByTestId } = await render(<PublicTripDetail tripId={1} />)

    expect(getByTestId('trip-reveal')).toBeTruthy()
    expect(queryByTestId('trip-contact-ack')).toBeNull()
  })

  it('uses the current user application list to show existing application status', async () => {
    mockUsePublicTrip.mockReturnValue({
      data: { ...baseTrip, myApplicationStatus: null, isOwner: false },
      isLoading: false,
      isError: false,
    })
    mockUseMyTripApplications.mockReturnValue({
      data: [{ id: 77, tripId: 1, status: 'new' }],
      isLoading: false,
      isError: false,
    })

    const { getByText, queryByTestId } = await render(<PublicTripDetail tripId={1} />)

    expect(getByText('Ваша заявка')).toBeTruthy()
    expect(queryByTestId('trip-apply-form')).toBeNull()
  })
})

describe('TripApplyForm — consent before applying (#439)', () => {
  beforeEach(() => {
    ;(Platform as { OS: string }).OS = 'web'
    window.localStorage.clear()
    mockUseMyTripApplications.mockReturnValue({ data: [], isLoading: false, isError: false })
    mockSubmitApplicationMutate.mockReset()
  })

  it('blocks «Отправить заявку» until both consent checkboxes are checked', async () => {
    const trip = { ...baseTrip, myApplicationStatus: null } as never
    const { getByTestId } = await render(<TripApplyForm trip={trip} />)

    const submit = getByTestId('trip-apply-submit')
    await fireEvent.changeText(getByTestId('trip-apply-message'), 'Хочу поехать с вами')

    // Message is valid but consent not given → still disabled.
    expect(submit.props.accessibilityState?.disabled).toBe(true)

    await fireEvent(getByTestId('trip-apply-consent-rules'), 'onToggle', true)
    expect(submit.props.accessibilityState?.disabled).toBe(true)

    await fireEvent(getByTestId('trip-apply-consent-disclaimer'), 'onToggle', true)
    expect(submit.props.accessibilityState?.disabled).toBe(false)
  })

  it('keeps submit enabled after consents and shows validation for a short message', async () => {
    const trip = { ...baseTrip, myApplicationStatus: null } as never
    const { getByTestId, getByText } = await render(<TripApplyForm trip={trip} />)

    await fireEvent.changeText(getByTestId('trip-apply-message'), 'test')
    await fireEvent(getByTestId('trip-apply-consent-rules'), 'onToggle', true)
    await fireEvent(getByTestId('trip-apply-consent-disclaimer'), 'onToggle', true)

    const submit = getByTestId('trip-apply-submit')
    expect(submit.props.accessibilityState?.disabled).toBe(false)

    await fireEvent.press(submit)

    expect(getByText(/минимум 10 символов/i)).toBeTruthy()
  })

  it('associates short message error with input and announces transport error separately', async () => {
    const trip = { ...baseTrip, myApplicationStatus: null } as never
    const ui = await render(<TripApplyForm trip={trip} />)
    const input = () => ui.getByTestId('trip-apply-message')
    expect(input().props.accessibilityLabel).toBe('Сообщение организатору')
    expect(ui.getByTestId('trip-apply-links').props.accessibilityLabel).toBeTruthy()
    await fireEvent(ui.getByTestId('trip-apply-consent-rules'), 'onToggle', true)
    await fireEvent(ui.getByTestId('trip-apply-consent-disclaimer'), 'onToggle', true)
    await fireEvent.changeText(input(), 'short')
    await fireEvent.press(ui.getByTestId('trip-apply-submit'))
    const error = ui.getByTestId('trip-apply-error')
    expect(error.props.accessibilityRole).toBe('alert')
    expect(error.props.accessibilityLiveRegion).toBe('polite')
    expect(input().props['aria-invalid']).toBe(true)
    expect(input().props['aria-describedby']).toBe(error.props.nativeID)
    expect(mockSubmitApplicationMutate).not.toHaveBeenCalled()
    await fireEvent.changeText(input(), 'Synthetic valid request')
    expect(input().props['aria-invalid']).toBe(false)
    expect(input().props['aria-describedby']).toBeUndefined()
    mockSubmitApplicationMutate.mockImplementation((_request, options) => options.onError(new Error('synthetic timeout')))
    await fireEvent.press(ui.getByTestId('trip-apply-submit'))
    expect(mockSubmitApplicationMutate).toHaveBeenCalledTimes(1)
    expect(ui.getByTestId('trip-apply-error').props.accessibilityRole).toBe('alert')
    expect(input().props['aria-invalid']).toBe(false)
  })

  it('shows a duplicate-application message from backend validation', async () => {
    const trip = { ...baseTrip, myApplicationStatus: null } as never
    mockSubmitApplicationMutate.mockImplementation((_input, options) => {
      options.onError(
        new ApiError(400, 'trip: application already exists for this trip', {
          trip: ['application already exists for this trip'],
        }),
      )
    })
    const { getAllByText, getByTestId } = await render(<TripApplyForm trip={trip} />)

    await fireEvent.changeText(getByTestId('trip-apply-message'), 'Хочу поехать с вами')
    await fireEvent(getByTestId('trip-apply-consent-rules'), 'onToggle', true)
    await fireEvent(getByTestId('trip-apply-consent-disclaimer'), 'onToggle', true)
    await fireEvent.press(getByTestId('trip-apply-submit'))

    expect(getAllByText(/Заявка уже отправлена/i).length).toBeGreaterThan(0)
    expect(getByTestId('trip-apply-submit').props.accessibilityState?.disabled).toBe(true)
  })
})

describe('OrganizerApplicationsPanel — unverified socials warning (#442)', () => {
  it('warns that MeTravel does not verify applicant social accounts', async () => {
    mockUseTripApplications.mockReturnValue({
      data: [
        {
          id: 5,
          status: 'new',
          message: 'Хочу поехать',
          socialLinks: ['https://instagram.com/user'],
          applicant: { name: 'Гость', activitySummary: '', badges: [] },
        },
      ],
      isLoading: false,
      isError: false,
    })
    const { getByTestId, getByText } = await render(<OrganizerApplicationsPanel tripId={1} />)

    expect(getByTestId('trip-socials-unverified')).toBeTruthy()
    expect(getByText(/не проверяет подлинность аккаунтов/i)).toBeTruthy()
  })
})
