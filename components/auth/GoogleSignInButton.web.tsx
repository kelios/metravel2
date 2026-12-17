import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsFocused } from 'expo-router';
import { StyleSheet, Text, View, ActivityIndicator } from 'react-native';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useTheme, useThemedColors } from '@/hooks/useTheme';
import { getGoogleSignInButtonTheme } from './googleSignInButtonTheme';
import { getLocaleDefinition, translate as i18nT, type SupportedLocale } from '@/i18n'
import { useLocale } from '@/i18n/LocaleProvider';
import { useHydrationReady } from '@/hooks/useHydrationReady';
import { useExternalScript } from '@/hooks/useExternalScript';


interface GoogleSignInButtonProps {
    onSuccess: (credential: string) => void;
    onError?: (error: string) => void;
    disabled?: boolean;
}

declare global {
    interface Window {
        google?: {
            accounts: {
                id: {
                    initialize: (config: {
                        client_id: string;
                        callback: (response: { credential?: string }) => void;
                        itp_support?: boolean;
                        use_fedcm_for_prompt?: boolean;
                    }) => void;
                    renderButton: (
                        parent: HTMLElement,
                        options: {
                            type?: 'standard' | 'icon';
                            theme?: 'outline' | 'filled_blue' | 'filled_black' | 'outline_dark';
                            size?: 'large' | 'medium' | 'small';
                            text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
                            shape?: 'rectangular' | 'pill' | 'circle' | 'square';
                            logo_alignment?: 'left' | 'center';
                            width?: string | number;
                            locale?: string;
                        }
                    ) => void;
                };
            };
        };
    }
}

const GOOGLE_GSI_SCRIPT_ID = 'google-gsi-client-script';
const GOOGLE_GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
// Locale the currently installed GSI client was loaded for. Survives unmount
// so a second auth form does not keep a client pinned to the previous language.
let loadedGsiLocale: SupportedLocale | null = null;

type GoogleIdentity = NonNullable<Window['google']>['accounts']['id'];
type GoogleCredentialResponse = { credential?: string };
type GoogleIdentitySession = {
    clientId: string;
    receive: ((response: GoogleCredentialResponse) => void) | null;
};
let identitySessions = new WeakMap<GoogleIdentity, GoogleIdentitySession>();

function getIdentitySession(identity: GoogleIdentity, clientId: string): GoogleIdentitySession {
    const existing = identitySessions.get(identity);
    if (existing?.clientId === clientId) return existing;

    const session: GoogleIdentitySession = { clientId, receive: null };
    identity.initialize({
        client_id: clientId,
        itp_support: true,
        use_fedcm_for_prompt: true,
        callback: (response) => session.receive?.(response),
    });
    identitySessions.set(identity, session);
    return session;
}


/**
 * GSI language code for a site locale. Short ISO 639 codes match the `hl`
 * example in Google's button guide (`?hl=fr`) and our `htmlLang` registry.
 * Without `hl` and `renderButton({ locale })`, the widget follows the browser
 * or the Google session — a Polish browser shows «Zaloguj się przez Google»
 * on a Russian form (#3624).
 */
export function getGoogleGsiLocale(locale: SupportedLocale): string {
    return getLocaleDefinition(locale).htmlLang;
}

export function getGoogleGsiScriptSrc(locale: SupportedLocale): string {
    return `${GOOGLE_GSI_SCRIPT_SRC}?hl=${getGoogleGsiLocale(locale)}`;
}

export function buildGoogleSignInButtonOptions(
    isDark: boolean,
    width: number,
    locale: SupportedLocale,
) {
    return {
        type: 'standard' as const,
        theme: getGoogleSignInButtonTheme(isDark),
        size: 'large' as const,
        text: 'signin_with' as const,
        shape: 'pill' as const,
        logo_alignment: 'center' as const,
        width,
        locale: getGoogleGsiLocale(locale),
    };
}

export function resetGoogleGsiSession(): void {
    loadedGsiLocale = null;
    identitySessions = new WeakMap();
}
// Matches the Facebook button block (minHeight 48) so the two social buttons
// read as one pair; also pins the host against GSI's 44->80px resize (#1299).
const GOOGLE_GSI_BUTTON_HEIGHT = 48;
// GSI clamps `width` to this range and never renders narrower than its localized
// label needs (measured: 233px for RU "Вход через аккаунт Google"). Inside the
// range it honours the request exactly, so we ask for the column width.
const GSI_MIN_SUPPORTED_WIDTH = 200;
const GSI_MAX_SUPPORTED_WIDTH = 400;
const LOOPBACK_WEB_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

/**
 * Width to ask GSI for: the column width, clamped to the range GSI honours.
 * Returns null while the host has no layout yet (measuring 0 would pin the
 * button to the 200px floor and leave it narrower than the Facebook button).
 *
 * Floors rather than rounds: half a pixel more than the column has is already
 * an overflow, and the host used to answer an overflow with a horizontal
 * scrollbar. Feed it a fractional rect width, not the rounded `clientWidth`.
 */
export function resolveGsiRenderWidth(availableWidth: number): number | null {
    if (!Number.isFinite(availableWidth) || availableWidth <= 0) return null;
    return Math.max(
        GSI_MIN_SUPPORTED_WIDTH,
        Math.min(GSI_MAX_SUPPORTED_WIDTH, Math.floor(availableWidth)),
    );
}

/**
 * Width GSI actually drew inside the container, or null while it has not
 * painted yet.
 *
 * Takes the widest of `scrollWidth` and the direct children's boxes instead of
 * trusting `firstElementChild`: GSI's first child is its hidden credential
 * holder, which stays zero-width forever, so reading only that child reports
 * "nothing painted" for every real overflow and the compensation below never
 * fires. `scrollWidth` alone is not enough either — it rounds to an integer and
 * lands a pixel short of a fractional button width, which still clips.
 */
export function measureGsiRenderedWidth(container: {
    children: ArrayLike<Element>;
    scrollWidth: number;
}): number | null {
    if (container.children.length === 0) return null;
    let widest = container.scrollWidth;
    for (let i = 0; i < container.children.length; i += 1) {
        const width = container.children[i].getBoundingClientRect().width;
        if (Number.isFinite(width) && width > widest) widest = width;
    }
    const rendered = Math.ceil(widest);
    return rendered > 0 ? rendered : null;
}

/**
 * Container min-width once GSI has drawn. Compared against the width we
 * REQUESTED, never the live clientWidth: applying the min-width grows
 * clientWidth, so comparing against it would clear the value on the next
 * check and oscillate.
 */
export function resolveGsiOverflowWidth(
    renderedWidth: number,
    requestedWidth: number,
): number | null {
    // Wider than GSI can render at all is not the button: an absolutely
    // positioned helper node inflating scrollWidth. Widening the container to
    // that would push the button out of the card; overflowX:hidden already
    // keeps such a stray node invisible.
    if (renderedWidth > GSI_MAX_SUPPORTED_WIDTH) return null;
    return renderedWidth > requestedWidth ? renderedWidth : null;
}

export function getGoogleAvailability(hasClientId: boolean, hydrationReady: boolean) {
    if (!hasClientId) {
        return {
            enabled: false,
            fallbackText: i18nT('auth:components.auth.GoogleSignInButton.google_sign_in_ne_nastroen_e2df8d6f'),
        };
    }

    // Keep SSR and the first hydration render identical. Host-specific policy is
    // applied immediately after this component commits via useSyncExternalStore.
    if (!hydrationReady || typeof window === 'undefined') {
        return { enabled: true, fallbackText: '' };
    }

    const hostname = String(window.location.hostname || '').toLowerCase();
    const isLoopbackHost = LOOPBACK_WEB_HOSTS.has(hostname);
    if (!isLoopbackHost) {
        return { enabled: true, fallbackText: '' };
    }

    const localOverride = String(process.env.EXPO_PUBLIC_ENABLE_GOOGLE_SIGN_IN_LOCAL || '').trim().toLowerCase() === 'true';
    const hasInjectedGoogle = Boolean(window.google?.accounts?.id);
    if (localOverride || hasInjectedGoogle) {
        return { enabled: true, fallbackText: '' };
    }

    return {
        enabled: false,
        fallbackText: i18nT('auth:components.auth.GoogleSignInButton.google_sign_in_nedostupen_na_localhost_ispol_9023147b'),
    };
}

export default function GoogleSignInButton({ onSuccess, onError, disabled }: GoogleSignInButtonProps) {
    const colors = useThemedColors();
    const { isDark } = useTheme();
    const { locale, isHydrated } = useLocale();
    const isFocused = useIsFocused();
    const focusedRef = useRef(isFocused);
    focusedRef.current = isFocused;
    const styles = useMemo(() => createStyles(colors), [colors]);
    const [isGoogleLoaded, setIsGoogleLoaded] = useState(false);
    const [providerFailed, setProviderFailed] = useState(false);
    // INV2-07: render the Google button at the column width so it carries the same
    // visual weight as the full-width Facebook button. If a locale's label cannot
    // fit that width, GSI renders wider than the host; the container's
    // `overflowY:hidden` then forces `overflowX:auto`, which clips the button's
    // rounded sides into two stray lines. `overflowWidth` catches that case and
    // widens the container to the rendered width so there is nothing to clip.
    const [renderWidth, setRenderWidth] = useState<number | null>(null);
    const [overflowWidth, setOverflowWidth] = useState<number | null>(null);
    // Keyed on width, theme, and locale: a bare width guard would skip the
    // repaint on a theme or language flip.
    const lastRenderedKeyRef = useRef<string | null>(null);
    const buttonContainerRef = useRef<HTMLDivElement | null>(null);
    const onSuccessRef = useRef(onSuccess);
    const onErrorRef = useRef(onError);

    useEffect(() => {
        onSuccessRef.current = onSuccess;
        onErrorRef.current = onError;
    });

    const googleClientId = String(process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || '').trim();
    const hasClientId = googleClientId.length > 0;
    const hydrationReady = useHydrationReady();
    const googleAvailability = useMemo(
        () => getGoogleAvailability(hasClientId, hydrationReady),
        [hasClientId, hydrationReady],
    );
    const shouldShowFallback = !googleAvailability.enabled || providerFailed;
    const isButtonDisabled = disabled || !isFocused || !isGoogleLoaded || shouldShowFallback || !hasClientId;
    // The rendered GSI iframe is itself a button. A role on this host makes a
    // second Tab stop (#4006). The host stays the only control while that
    // iframe is absent: loading and the email fallback.
    const officialControlVisible = isGoogleLoaded && !shouldShowFallback;

    const localeRef = useRef(locale);
    localeRef.current = locale;
    const gsiSrc = getGoogleGsiScriptSrc(locale);
    const gsiSrcRef = useRef(gsiSrc);

    const reportProviderFailure = useCallback((message: string) => {
        if (!focusedRef.current) return;
        setProviderFailed(true);
        onErrorRef.current?.(message);
    }, []);

    const handleGoogleScriptError = useCallback(() => {
        reportProviderFailure(i18nT('auth:components.auth.GoogleSignInButton.ne_udalos_zagruzit_google_sign_in_3373f8ec'));
    }, [reportProviderFailure]);

    const markGoogleLoaded = useCallback(() => {
        if (!focusedRef.current) return;
        if (!window.google?.accounts?.id) {
            handleGoogleScriptError();
            return;
        }
        loadedGsiLocale = localeRef.current;
        setIsGoogleLoaded(true);
    }, [handleGoogleScriptError]);

    const hasGoogleSdk = typeof window !== 'undefined' && Boolean(window.google?.accounts?.id);

    useEffect(() => {
        if (!isFocused) return;
        if (!hasClientId) {
            onErrorRef.current?.(i18nT('auth:components.auth.GoogleSignInButton.google_sign_in_ne_nastroen_otsutstvuet_expo__4517e59c'));
            return;
        }
        if (
            googleAvailability.enabled
            && isHydrated
            && hasGoogleSdk
            && loadedGsiLocale === locale
        ) {
            markGoogleLoaded();
        }
    }, [googleAvailability.enabled, hasClientId, hasGoogleSdk, isFocused, isHydrated, locale, markGoogleLoaded]);

    // A retained form may see a new locale after the other form has already
    // installed its SDK. Only the installed locale can make the singleton stale.
    useEffect(() => {
        if (!isFocused) return;
        const srcChanged = gsiSrcRef.current !== gsiSrc;
        const staleSdk = loadedGsiLocale != null && loadedGsiLocale !== locale;
        if (!srcChanged && !staleSdk) return;
        gsiSrcRef.current = gsiSrc;
        lastRenderedKeyRef.current = null;
        setProviderFailed(false);
        if (loadedGsiLocale !== locale) {
            loadedGsiLocale = null;
            setIsGoogleLoaded(false);
            if (typeof window !== 'undefined' && 'google' in window) delete window.google;
        }
        if (buttonContainerRef.current) {
            buttonContainerRef.current.innerHTML = '';
        }
    }, [gsiSrc, isFocused, locale]);

    useExternalScript({
        id: GOOGLE_GSI_SCRIPT_ID,
        src: gsiSrc,
        onReady: markGoogleLoaded,
        onError: handleGoogleScriptError,
        // Wait until LocaleProvider has resolved the preference. The first
        // insert would otherwise be the RU boot default and the widget would
        // keep the browser or Google-session language (#3624, same class as #1975).
        enabled: hasClientId
            && isFocused
            && !shouldShowFallback
            && isHydrated
            && !(isGoogleLoaded && loadedGsiLocale === locale),
    });

    useEffect(() => {
        if (!isFocused || shouldShowFallback || !isGoogleLoaded || !hasClientId || loadedGsiLocale !== locale) return undefined;
        const identity = window.google?.accounts?.id;
        if (!identity) return undefined;

        try {
            const session = getIdentitySession(identity, googleClientId);
            const receive = (response: GoogleCredentialResponse) => {
                if (!focusedRef.current) return;
                if (response.credential) {
                    onSuccessRef.current(response.credential);
                } else {
                    onErrorRef.current?.(i18nT('auth:components.auth.GoogleSignInButton.ne_udalos_poluchit_dannye_ot_google_cf8f67c9'));
                }
            };
            session.receive = receive;
            const container = buttonContainerRef.current;
            return () => {
                if (session.receive === receive) session.receive = null;
                lastRenderedKeyRef.current = null;
                if (container) container.innerHTML = '';
            };
        } catch {
            reportProviderFailure(i18nT('auth:components.auth.GoogleSignInButton.oshibka_initsializatsii_google_sign_in_0e857099'));
            return undefined;
        }
    }, [googleClientId, hasClientId, isFocused, isGoogleLoaded, locale, reportProviderFailure, shouldShowFallback]);

    // Measure the available width (the host View, unaffected by the button's own
    // min-width) and re-render the GSI button when it changes.
    useEffect(() => {
        if (!isFocused || shouldShowFallback || !isGoogleLoaded) return;
        const host = buttonContainerRef.current?.parentElement;
        if (!host) return;

        const measure = () => {
            // Rect width, not clientWidth: clientWidth rounds a fractional column
            // up, and asking GSI for that rounded width overflows the host.
            const next = resolveGsiRenderWidth(host.getBoundingClientRect().width);
            if (next != null) setRenderWidth(next);
        };
        measure();

        if (typeof ResizeObserver === 'undefined') return;
        // Debounce: every distinct integer width would otherwise re-render the
        // button, and re-rendering tears down and recreates GSI's cross-origin
        // iframe — a window drag would do that ~100 times. A timer rather than
        // requestAnimationFrame, because rAF does not fire in a hidden tab and the
        // button would keep a stale width until the tab is looked at again.
        let timer: ReturnType<typeof setTimeout> | null = null;
        const observer = new ResizeObserver(() => {
            if (timer != null) clearTimeout(timer);
            timer = setTimeout(() => {
                timer = null;
                measure();
            }, 50);
        });
        observer.observe(host);
        return () => {
            if (timer != null) clearTimeout(timer);
            observer.disconnect();
        };
    }, [isFocused, isGoogleLoaded, shouldShowFallback]);

    useEffect(() => {
        if (!isFocused || shouldShowFallback || !isGoogleLoaded || !hasClientId) return;
        if (!buttonContainerRef.current || renderWidth == null || loadedGsiLocale !== locale) return;
        const identity = window.google?.accounts?.id;
        if (!identity || identitySessions.get(identity)?.clientId !== googleClientId) return;
        const renderKey = `${renderWidth}:${isDark ? 'dark' : 'light'}:${locale}`;
        if (lastRenderedKeyRef.current === renderKey) return;

        try {
            buttonContainerRef.current.innerHTML = '';
            identity.renderButton(
                buttonContainerRef.current,
                buildGoogleSignInButtonOptions(isDark, renderWidth, locale),
            );
            lastRenderedKeyRef.current = renderKey;
        } catch {
            reportProviderFailure(i18nT('auth:components.auth.GoogleSignInButton.oshibka_otobrazheniya_knopki_google_sign_in_9e8d05a4'));
        }
    }, [googleClientId, hasClientId, isDark, isFocused, isGoogleLoaded, locale, renderWidth, reportProviderFailure, shouldShowFallback]);

    // GSI ignores a `width` narrower than its localized label needs, and paints
    // asynchronously into the container, so the overflow is not measurable on the
    // render tick. Watch for the actual paint and widen the container to whatever
    // the widget really drew. Compared against `renderWidth` (the width we asked
    // for), never the live clientWidth: applying the minWidth grows clientWidth, so
    // comparing against it would clear the value again on the next check.
    useEffect(() => {
        if (!isFocused || shouldShowFallback || !isGoogleLoaded || renderWidth == null) return;
        const container = buttonContainerRef.current;
        if (!container) return;

        const check = () => {
            // Only a drawn, laid-out button is evidence. An empty container means
            // GSI has not painted yet (the render effect clears it before each
            // re-render); treating that as "fits" would drop an already-applied
            // compensation and flash the clipped button.
            const rendered = measureGsiRenderedWidth(container);
            if (rendered == null) return;
            setOverflowWidth(resolveGsiOverflowWidth(rendered, renderWidth));
        };
        check();

        // childList catches the injected button, ResizeObserver catches it settling
        // to its final width afterwards — together they cover an arbitrarily slow
        // paint, which fixed timers cannot.
        const observers: Array<{ disconnect: () => void }> = [];
        if (typeof MutationObserver !== 'undefined') {
            const mutation = new MutationObserver(check);
            mutation.observe(container, { childList: true, subtree: true });
            observers.push(mutation);
        }
        if (typeof ResizeObserver !== 'undefined') {
            const resize = new ResizeObserver(check);
            resize.observe(container);
            observers.push(resize);
        }
        return () => observers.forEach((observer) => observer.disconnect());
    }, [isDark, isFocused, isGoogleLoaded, renderWidth, shouldShowFallback]);

    return (
        <View
            style={[
                styles.button,
                disabled && styles.buttonDisabled,
            ]}
            accessibilityRole={officialControlVisible ? undefined : 'button'}
            accessibilityLabel={officialControlVisible ? undefined : i18nT('auth:components.auth.GoogleSignInButton.voyti_cherez_google_43bd772c')}
            accessibilityState={officialControlVisible ? undefined : { disabled: isButtonDisabled }}
            // RN-web не переносит accessibilityState View в DOM: без явного
            // aria-disabled скринридер и тесты видят активную кнопку (#2132).
            aria-disabled={officialControlVisible ? undefined : isButtonDisabled}
        >
            {shouldShowFallback ? (
                <View style={styles.fallbackContainer}>
                    <Text style={styles.fallbackText} accessibilityLiveRegion="polite">
                        {providerFailed ? i18nT('authStatic:google.unavailableUseEmail') : googleAvailability.fallbackText}
                    </Text>
                </View>
            ) : !isGoogleLoaded && (
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="small" color={colors.text} />
                    <Text style={styles.loadingText}>{i18nT('auth:components.auth.GoogleSignInButton.zagruzka_google_sign_in_33b991c3')}</Text>
                </View>
            )}
            <div
                ref={buttonContainerRef}
                style={{
                    width: '100%',
                    // Only set when the label could not fit the column: keeps the box
                    // at least as wide as the button so the overflowY:hidden quirk has
                    // nothing to clip; the excess sits in the card padding, centered.
                    minWidth: overflowWidth ?? undefined,
                    // GSI may resize its host from 44px to 80px after the iframe
                    // settles; keep the social-auth stack geometry stable (#1299).
                    height: GOOGLE_GSI_BUTTON_HEIGHT,
                    maxHeight: GOOGLE_GSI_BUTTON_HEIGHT,
                    display: isFocused && isGoogleLoaded && !shouldShowFallback ? 'flex' : 'none',
                    alignItems: 'center',
                    justifyContent: 'center',
                    // Both axes, and overflowX spelled out: `overflowY:'hidden'`
                    // alone computes overflowX to `auto`, so any horizontal
                    // overflow raises a real horizontal scrollbar inside the 48px
                    // host. It eats ~15px of the height and squeezes the button
                    // flat; a sign-in button is never meant to be scrolled.
                    overflowX: 'hidden',
                    overflowY: 'hidden',
                    pointerEvents: disabled ? 'none' : 'auto',
                    opacity: disabled ? 0.6 : 1,
                    // GSI-iframe светлый: при color-scheme:dark на html Chrome рисует
                    // под кросс-доменным iframe непрозрачный белый фон
                    colorScheme: 'light',
                }}
            />
        </View>
    );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
    button: {
        backgroundColor: 'transparent',
        borderRadius: DESIGN_TOKENS.radii.lg,
        minHeight: GOOGLE_GSI_BUTTON_HEIGHT,
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
    },
    buttonDisabled: {
        opacity: 0.5,
        cursor: 'not-allowed' as any,
    },
    loadingContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        minHeight: GOOGLE_GSI_BUTTON_HEIGHT,
    },
    loadingText: {
        fontSize: 14,
        color: colors.text,
    },
    fallbackContainer: {
        width: '100%',
        minHeight: GOOGLE_GSI_BUTTON_HEIGHT,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: DESIGN_TOKENS.spacing.sm,
    },
    fallbackText: {
        fontSize: 13,
        color: colors.textMuted,
        textAlign: 'center',
    },
});
