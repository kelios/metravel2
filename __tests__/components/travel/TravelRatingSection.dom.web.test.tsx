/** @jest-environment jsdom */
import type { Root } from 'react-dom/client'

it('links a guest to login and returns to rating without automatically rating (#4097)', async () => {
    jest.resetModules()
    let signedIn = false
    const handleRate = jest.fn()
    const push = jest.fn()
    jest.doMock('react-native', () => jest.requireActual('react-native-web'))
    jest.doMock('expo-router', () => ({ useRouter: () => ({ push }) }))
    jest.doMock('@expo/vector-icons/Feather', () => () => null)
    jest.doMock('@/context/AuthContext', () => ({
        useAuth: (select?: (state: { isAuthenticated: boolean; authReady: boolean }) => unknown) => {
            const state = { isAuthenticated: signedIn, authReady: true }
            return select ? select(state) : state
        },
    }))
    jest.doMock('@/hooks/useTravelRating', () => ({
        useTravelRating: () => ({
            rating: 0, ratingCount: 0, userRating: null,
            isLoading: false, isSubmitting: false, canRate: signedIn, handleRate,
        }),
    }))
    jest.doMock('@/hooks/useTheme', () => ({
        useThemedColors: () => require('@/constants/designSystem').getThemedColors(false),
    }))
    const { act, createElement } = require('react')
    const { createRoot } = require('react-dom/client')
    const { within } = require('@testing-library/dom')
    const { resolvePostAuthPath } = require('@/utils/authNavigation')
    const TravelRatingSection = require('@/components/travel/TravelRatingSection').default
    const from = '/travels/velichka?returnTo=%2Fplaces%3Fsort%3Drating'
    window.history.replaceState(null, '', from + '#comments')
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root: Root = createRoot(host)
    try {
        await act(async () => root.render(createElement(TravelRatingSection, { travelId: 999 })))
        const link = within(host).getByRole('link', { name: 'Войдите, чтобы оценить маршрут' }) as HTMLAnchorElement
        link.focus()
        expect(document.activeElement).toBe(link)
        const login = new URL(link.href)
        expect(login.pathname).toBe('/login')
        expect(login.searchParams.get('intent')).toBe('rate')
        const postAuth = resolvePostAuthPath({
            redirect: login.searchParams.get('redirect'),
            intent: login.searchParams.get('intent'),
        })
        expect(postAuth).toBe(from + '#rating')
        await act(async () => link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
        expect(push).toHaveBeenCalledWith(link.getAttribute('href'))

        signedIn = true
        window.history.replaceState(null, '', postAuth)
        await act(async () => root.render(createElement(TravelRatingSection, { travelId: 999, testID: 'after-login' })))
        expect(within(host).queryByRole('link', { name: 'Войдите, чтобы оценить маршрут' })).toBeNull()
        expect(within(host).getByLabelText('Оценить на 5 из 5')).toBeTruthy()
        expect(handleRate).not.toHaveBeenCalled()
    } finally {
        await act(async () => root.unmount())
        host.remove()
        window.history.replaceState(null, '', '/')
    }
}, 15_000)
