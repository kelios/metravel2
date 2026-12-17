/**
 * @jest-environment jsdom
 */

import { createContext } from 'react';
import { act, render } from '@testing-library/react-native';

import GoogleSignInButton, {
    buildGoogleSignInButtonOptions,
    getGoogleGsiLocale,
    getGoogleGsiScriptSrc,
    resetGoogleGsiSession,
} from '@/components/auth/GoogleSignInButton.web';
import { translate, type SupportedLocale } from '@/i18n';

const mockFocusContext = createContext(true);
jest.mock('expo-router', () => ({
    useIsFocused: () => require('react').useContext(mockFocusContext),
}));

const mockLocaleState: { locale: SupportedLocale; isHydrated: boolean } = {
    locale: 'ru',
    isHydrated: false,
};

jest.mock('@/hooks/useHydrationReady', () => ({
    useHydrationReady: () => true,
}));

jest.mock('@/hooks/useTheme', () => ({
    useTheme: () => ({ isDark: false }),
    useThemedColors: () => ({
        text: '#111111',
        textMuted: '#666666',
    }),
}));

jest.mock('@/i18n/LocaleProvider', () => ({
    useLocale: () => mockLocaleState,
}));

const SCRIPT_ID = 'google-gsi-client-script';
const readScriptSrc = () => document.getElementById(SCRIPT_ID)?.getAttribute('src') ?? null;

describe('GoogleSignInButton.web GSI locale (#3624)', () => {
    const previousClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
    const previousLocalOverride = process.env.EXPO_PUBLIC_ENABLE_GOOGLE_SIGN_IN_LOCAL;

    beforeEach(() => {
        process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = 'test-client-id';
        process.env.EXPO_PUBLIC_ENABLE_GOOGLE_SIGN_IN_LOCAL = 'true';
        mockLocaleState.locale = 'ru';
        mockLocaleState.isHydrated = false;
        resetGoogleGsiSession();
        document.getElementById(SCRIPT_ID)?.remove();
        delete window.google;
    });

    afterEach(() => {
        if (typeof previousClientId === 'undefined') {
            delete process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
        } else {
            process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = previousClientId;
        }
        if (typeof previousLocalOverride === 'undefined') {
            delete process.env.EXPO_PUBLIC_ENABLE_GOOGLE_SIGN_IN_LOCAL;
        } else {
            process.env.EXPO_PUBLIC_ENABLE_GOOGLE_SIGN_IN_LOCAL = previousLocalOverride;
        }
        resetGoogleGsiSession();
        document.getElementById(SCRIPT_ID)?.remove();
        delete window.google;
    });

    it('maps each site locale onto the GSI language code', () => {
        const cases = [
            ['ru', 'ru'],
            ['be', 'be'],
            ['uk', 'uk'],
            ['pl', 'pl'],
            ['en', 'en'],
        ] as const;
        cases.forEach(([locale, hl]) => {
            expect(getGoogleGsiLocale(locale)).toBe(hl);
            expect(getGoogleGsiScriptSrc(locale)).toBe(`https://accounts.google.com/gsi/client?hl=${hl}`);
            expect(buildGoogleSignInButtonOptions(false, 320, locale).locale).toBe(hl);
        });
    });

    it('does not insert the GSI client until the site locale is resolved', async () => {
        await render(<GoogleSignInButton onSuccess={jest.fn()} />);
        expect(readScriptSrc()).toBeNull();
    });

    it('loads the resolved locale instead of keeping the Russian boot default', async () => {
        const view = await render(<GoogleSignInButton onSuccess={jest.fn()} />);
        expect(readScriptSrc()).toBeNull();

        mockLocaleState.locale = 'en';
        mockLocaleState.isHydrated = true;
        await view.rerender(<GoogleSignInButton onSuccess={jest.fn()} />);

        expect(readScriptSrc()).toBe(getGoogleGsiScriptSrc('en'));
        expect(readScriptSrc()).not.toContain('hl=ru');
    });

    it.each(['ru', 'be', 'uk', 'pl', 'en'] as const)(
        'loads hl=%s when that locale is already hydrated',
        async (locale) => {
            mockLocaleState.locale = locale;
            mockLocaleState.isHydrated = true;
            await render(<GoogleSignInButton onSuccess={jest.fn()} />);
            expect(readScriptSrc()).toBe(getGoogleGsiScriptSrc(locale));
        },
    );

    it('moves one initialized SDK callback between retained login and registration forms', async () => {
        mockLocaleState.isHydrated = true;
        const login = jest.fn();
        const register = jest.fn();
        const renderForms = (activeLogin: boolean) => (
            <>
                <mockFocusContext.Provider value={activeLogin}>
                    <GoogleSignInButton onSuccess={login} />
                </mockFocusContext.Provider>
                <mockFocusContext.Provider value={!activeLogin}>
                    <GoogleSignInButton onSuccess={register} />
                </mockFocusContext.Provider>
            </>
        );
        const screen = await render(renderForms(true));
        const initialize = jest.fn();
        window.google = { accounts: { id: { initialize, renderButton: jest.fn() } } };
        await act(() => { document.getElementById(SCRIPT_ID)?.dispatchEvent(new Event('load')); });
        expect(initialize).toHaveBeenCalledTimes(1);

        const receive = initialize.mock.calls[0][0].callback;
        receive({ credential: 'login-credential' });
        expect(login).toHaveBeenCalledWith('login-credential');
        expect(register).not.toHaveBeenCalled();

        await screen.rerender(renderForms(false));
        expect(initialize).toHaveBeenCalledTimes(1);
        receive({ credential: 'registration-credential' });
        expect(register).toHaveBeenCalledWith('registration-credential');
        expect(login).toHaveBeenCalledTimes(1);

        await screen.rerender(renderForms(true));
        expect(initialize).toHaveBeenCalledTimes(1);
        receive({ credential: 'return-credential' });
        expect(login).toHaveBeenLastCalledWith('return-credential');
        expect(document.querySelectorAll(`#${SCRIPT_ID}`)).toHaveLength(1);
        await screen.unmount();
        receive({ credential: 'closed-credential' });
        expect(login).toHaveBeenCalledTimes(2);
    });

    it('reuses the newly localized SDK when the previously inactive form regains focus', async () => {
        mockLocaleState.isHydrated = true;
        const login = jest.fn();
        const registration = jest.fn();
        const onError = jest.fn();
        const forms = (loginFocused: boolean) => (
            <>
                <mockFocusContext.Provider value={loginFocused}>
                    <GoogleSignInButton onSuccess={login} onError={onError} />
                </mockFocusContext.Provider>
                <mockFocusContext.Provider value={!loginFocused}>
                    <GoogleSignInButton onSuccess={registration} onError={onError} />
                </mockFocusContext.Provider>
            </>
        );
        const view = await render(forms(true));
        const ruInitialize = jest.fn();
        window.google = { accounts: { id: { initialize: ruInitialize, renderButton: jest.fn() } } };
        await act(() => { document.getElementById(SCRIPT_ID)?.dispatchEvent(new Event('load')); });
        expect(ruInitialize).toHaveBeenCalledTimes(1);
        await view.rerender(forms(false));

        mockLocaleState.locale = 'pl';
        await view.rerender(forms(false));
        const plInitialize = jest.fn();
        const plSdk = { accounts: { id: { initialize: plInitialize, renderButton: jest.fn() } } };
        const plScript = document.getElementById(SCRIPT_ID);
        expect(readScriptSrc()).toBe(getGoogleGsiScriptSrc('pl'));
        window.google = plSdk;
        await act(() => { plScript?.dispatchEvent(new Event('load')); });
        expect(plInitialize).toHaveBeenCalledTimes(1);

        await view.rerender(forms(true));
        expect(window.google).toBe(plSdk);
        expect(document.getElementById(SCRIPT_ID)).toBe(plScript);
        expect(plInitialize).toHaveBeenCalledTimes(1);
        expect(onError).not.toHaveBeenCalled();
        plInitialize.mock.calls[0][0].callback({ credential: 'localized-credential' });
        expect(login).toHaveBeenCalledWith('localized-credential');
        expect(registration).not.toHaveBeenCalled();
    });

    it('does not wrap the official Google control in a second button (#4006)', async () => {
        mockLocaleState.isHydrated = true;
        const screen = await render(<GoogleSignInButton onSuccess={jest.fn()} />);
        window.google = { accounts: { id: { initialize: jest.fn(), renderButton: jest.fn() } } };
        await act(() => { document.getElementById(SCRIPT_ID)?.dispatchEvent(new Event('load')); });
        expect(screen.queryByLabelText('Войти через Google')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Войти через Google' })).toBeNull();
    });

    it('offers email and password when the provider script is blocked', async () => {
        mockLocaleState.isHydrated = true;
        const onError = jest.fn();
        const screen = await render(<GoogleSignInButton onSuccess={jest.fn()} onError={onError} />);
        const script = document.getElementById(SCRIPT_ID);
        expect(script).not.toBeNull();
        await act(() => { script?.dispatchEvent(new Event('error')); });
        expect(screen.getByText(translate('authStatic:google.unavailableUseEmail'))).toBeTruthy();
        expect(onError).toHaveBeenCalledTimes(1);
        expect(screen.getByLabelText('Войти через Google').props.accessibilityState.disabled).toBe(true);
    });

    it('offers the same alternative when a loaded client cannot initialize', async () => {
        mockLocaleState.isHydrated = true;
        const onError = jest.fn();
        const initialize = jest.fn(() => { throw new Error('SDK configuration rejected'); });
        const renderButton = jest.fn();
        const screen = await render(<GoogleSignInButton onSuccess={jest.fn()} onError={onError} />);
        window.google = { accounts: { id: { initialize, renderButton } } };
        await act(() => { document.getElementById(SCRIPT_ID)?.dispatchEvent(new Event('load')); });
        expect(screen.getByText(translate('authStatic:google.unavailableUseEmail'))).toBeTruthy();
        expect(onError).toHaveBeenCalledTimes(1);
        expect(renderButton).not.toHaveBeenCalled();
    });

    it('replaces the client and drops the previous SDK when the site language changes', async () => {
        mockLocaleState.isHydrated = true;
        mockLocaleState.locale = 'ru';
        const view = await render(<GoogleSignInButton onSuccess={jest.fn()} />);
        expect(readScriptSrc()).toBe(getGoogleGsiScriptSrc('ru'));
        window.google = {
            accounts: {
                id: {
                    initialize: jest.fn(),
                    renderButton: jest.fn(),
                },
            },
        };

        mockLocaleState.locale = 'pl';
        await view.rerender(<GoogleSignInButton onSuccess={jest.fn()} />);

        expect(readScriptSrc()).toBe(getGoogleGsiScriptSrc('pl'));
        expect(document.querySelectorAll(`#${SCRIPT_ID}`)).toHaveLength(1);
        expect(window.google).toBeUndefined();
    });
});
