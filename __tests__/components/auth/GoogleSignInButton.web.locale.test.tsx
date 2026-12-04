/**
 * @jest-environment jsdom
 */

import { render } from '@testing-library/react-native';

import GoogleSignInButton, {
    buildGoogleSignInButtonOptions,
    getGoogleGsiLocale,
    getGoogleGsiScriptSrc,
    resetGoogleGsiSession,
} from '@/components/auth/GoogleSignInButton.web';
import type { SupportedLocale } from '@/i18n';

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
