// app/login.tsx (или соответствующий путь)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    type TextInputInstance,
    type ViewInstance,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
    Image,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { useIsFocused } from 'expo-router';
import { Link, useLocalSearchParams, usePathname, useRouter } from 'expo-router';

import InstantSEO from '@/components/seo/LazyInstantSEO';
import { useAuth } from '@/context/AuthContext';
import { loginSchema } from '@/utils/validation';
import { useYupForm } from '@/hooks/useYupForm';
import FormFieldWithValidation from '@/components/forms/FormFieldWithValidation';
import PasswordRecoveryForm from '@/components/auth/PasswordRecoveryForm';
import AuthEntryCancel from '@/components/auth/AuthEntryCancel';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { globalFocusStyles } from '@/styles/globalFocus';
import {
    trackAuthGateSucceeded,
    trackAuthGateViewed,
    trackLoginSucceeded,
    trackRegisterCtaClicked,
} from '@/utils/growthFunnelAnalytics';
import { notifyAuthProgressSaved } from '@/utils/authProgressToast';
import { useThemedColors } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import type { AppleCredentialPayload } from '@/api/appleAuth';
import AppleSignInButton from '@/components/auth/AppleSignInButton';
import GoogleSignInButton from '@/components/auth/GoogleSignInButton';
import FacebookAuthFlow from '@/components/auth/FacebookAuthFlow';
import AuthTermsGate, { useAuthTermsAcceptance } from '@/components/auth/AuthTermsGate';
import { resolveAuthIntentCopy } from '@/utils/authIntentCopy';
import { usePreferAppleSignIn } from '@/hooks/usePreferAppleSignIn';
import { useHydrationReady } from '@/hooks/useHydrationReady';
import { webTouchScrollStyle } from '@/utils';
import { buildExplicitLoginHref, buildRegistrationHref, isArticleSaveAuthChoice, readAuthEntryRedirect, resolvePostAuthPath } from '@/utils/authNavigation';
import { goBackOrReplace } from '@/utils/backNavigation';
import { isLoginRecoveryMode, loginHrefWithRecoveryMode, loginScreenHref } from '@/utils/loginRecoveryRoute';
import { translate as i18nT } from '@/i18n'
import { getUserFriendlyNetworkError, isNetworkError } from '@/utils/networkErrorHandler';
import { authFailureText } from '@/utils/authFailure';
import { webAccessibilityProps } from '@/utils/webProps';


// A client navigation can show the choice on the first frame; a direct load
// still matches the generic pre-rendered login shell before hydration.
const subscribeToAuthChoiceClient = () => () => {};
const readAuthChoiceClient = () => true;
const readAuthChoiceServer = () => false;

interface LoginFormValues {
    email: string;
    password: string;
}

export const resolveLoginKeyboardAvoidingBehavior = (platform: typeof Platform.OS) =>
    platform === 'ios' ? 'height' as const : undefined;

const getErrorMessage = (error: unknown, fallback: string): string => {
    if (error instanceof Error && typeof error.message === 'string' && error.message.trim()) {
        return error.message;
    }
    return fallback;
};

// #1943: сетевой сбой при входе показывается с диагностическим тегом
// [host · вид · время] и, если iOS отдал код, строкой
// `NSURLError -1001 (timedOut) @ host` плюс X-Request-ID.
const authErrorMessage = (error: unknown, fallback: string): string =>
    isNetworkError(error) ? getUserFriendlyNetworkError(error) : getErrorMessage(error, fallback);

export default function Login() {
    /* ---------- state ---------- */
    const [msg, setMsg] = useState<{ text: string; error: boolean }>({ text: '', error: false });
    const [showPassword, setShowPassword] = useState(false);
    // Держим кнопки заблокированными до фактической навигации после успеха,
    // чтобы окно до router.replace не позволяло повторную/конкурирующую авторизацию.
    const [submitted, setSubmitted] = useState(false);
    const [googleBusy, setGoogleBusy] = useState(false);
    const [facebookBusy, setFacebookBusy] = useState(false);
    const [appleBusy, setAppleBusy] = useState(false);
    const emailRef = useRef<TextInputInstance>(null);
    const passwordRef = useRef<TextInputInstance>(null);
    const [invalidField, setInvalidField] = useState<{ name: keyof LoginFormValues } | null>(null);
    const web = Platform.OS === 'web';
    const onInvalidSubmit = useCallback((fieldErrors: Partial<Record<keyof LoginFormValues, string>>) => {
        const name = fieldErrors.email ? 'email' : fieldErrors.password ? 'password' : null;
        if (name) setInvalidField({ name });
    }, []);
    useEffect(() => {
        if (invalidField) (invalidField.name === 'email' ? emailRef : passwordRef).current?.focus();
    }, [invalidField]);
    const forgotPasswordRef = useRef<ViewInstance>(null);
    const restoreForgotFocus = useRef(false);
    const openedRecoveryFromLogin = useRef(false);
    const mountedRef = useRef(true);

    useEffect(() => {
        return () => {
            mountedRef.current = false;
        };
    }, []);

    /* ---------- helpers ---------- */
    const router = useRouter();
    const { login, loginWithGoogle, loginWithApple, sendPassword, isAuthenticated } = useAuth();
    // #2898: на web согласие даётся действием входа (уведомление рядом с кнопками),
    // native оставляет явную галку #2132 до решения по App Review.
    const terms = useAuthTermsAcceptance({ consentByAction: Platform.OS === 'web' });
    const { redirect: routerRedirect, intent, subject, choose, mode } = useLocalSearchParams<{
        redirect?: string;
        intent?: string;
        subject?: string;
        choose?: string;
        mode?: string | string[];
    }>();
    const redirect = readAuthEntryRedirect('/login', routerRedirect);
    // Статический HTML /login собран без query. И намерение, и шаг восстановления
    // (`?mode=recover`) появляются после гидратации, иначе h1 расходится с SSR (#418).
    const hydrationReady = useHydrationReady();
    // Адрес — источник шага: push даёт отдельную запись истории (refresh и Back),
    // а не локальный флаг, который F5 стирает.
    const recoveryRequested = isLoginRecoveryMode(mode);
    const showPasswordRecovery = recoveryRequested && hydrationReady;
    useEffect(() => {
        if (!showPasswordRecovery) openedRecoveryFromLogin.current = false;
        if (!showPasswordRecovery && restoreForgotFocus.current) {
            restoreForgotFocus.current = false;
            forgotPasswordRef.current?.focus();
        }
    }, [showPasswordRecovery]);
    const openPasswordRecovery = () => {
        const search = typeof window !== 'undefined' ? window.location.search : '';
        const href = loginHrefWithRecoveryMode(search, true) as Parameters<typeof router.push>[0];
        openedRecoveryFromLogin.current = true;
        router.push(href);
    };
    const closePasswordRecovery = () => {
        restoreForgotFocus.current = true;
        const search = typeof window !== 'undefined' ? window.location.search : '';
        const href = Platform.OS === 'web'
            ? loginHrefWithRecoveryMode(search, false)
            : loginScreenHref({ redirect, intent, subject, choose }, false);
        if (openedRecoveryFromLogin.current) goBackOrReplace(router, href);
        else router.replace(href as Parameters<typeof router.replace>[0]);
    };
    const authChoiceClient = React.useSyncExternalStore(subscribeToAuthChoiceClient, readAuthChoiceClient, readAuthChoiceServer);
    const showArticleChoice = authChoiceClient && Platform.OS === 'web' && !recoveryRequested && choose === '1'
        && isArticleSaveAuthChoice(intent, redirect);
    const intentCopy = useMemo(
        () => (hydrationReady || showArticleChoice ? resolveAuthIntentCopy(intent, subject, redirect) : null),
        [hydrationReady, showArticleChoice, intent, subject, redirect],
    );
    const preferApple = usePreferAppleSignIn();

    const isFocused = useIsFocused();
    const pathname = usePathname();
    const { buildCanonicalUrl, buildOgImageUrl, DEFAULT_OG_IMAGE_PATH } = require('@/utils/seo');
    const canonical = buildCanonicalUrl(pathname || '/login');
    const colors = useThemedColors();
    const { isMobile } = useResponsive();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const hasReturnContext = Boolean(intent || redirect);

    const showMsg = (text: string, error = false) => {
        if (!mountedRef.current) return;
        setMsg({ text, error });
    };
    const replaceAfterAuth = () => {
        router.replace(resolvePostAuthPath({ redirect, intent }) as any);
    };

    React.useEffect(() => {
        if (!isFocused) return;
        trackAuthGateViewed({ intent });
    }, [intent, isFocused]);

    // Native fix (#670): /login is a tab route, so on native the screen stays
    // MOUNTED after a successful login navigates away (router.replace never
    // unmounts a tab screen). The `submitted`/`googleBusy` latches — which are
    // set on success and intentionally never reset (they rely on unmount) — then
    // stay `true`. After logout the user returns to the same mounted instance and
    // every auth button is permanently disabled/loading ("Подождите…"), and the
    // Google handler early-returns on `submitted`. Clear the latches whenever the
    // screen regains focus while unauthenticated, so a second login can proceed.
    // On web this is a harmless no-op: the component remounts fresh on navigation.
    React.useEffect(() => {
        if (isFocused && !isAuthenticated) {
            setSubmitted(false);
            setGoogleBusy(false);
            setFacebookBusy(false);
            setAppleBusy(false);
        }
    }, [isFocused, isAuthenticated]);

    /* ---------- actions ---------- */
    const handleResetPassword = async (email: string) => {
        // ✅ ИСПРАВЛЕНИЕ: Валидация email перед отправкой запроса
        const trimmedEmail = email.trim();

        if (!trimmedEmail) {
            showMsg(i18nT('auth:components.auth.LoginForm.vvedite_email_adres_51fd4d2d'), true);
            return;
        }

        // Проверка формата email
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(trimmedEmail)) {
            showMsg(i18nT('auth:components.auth.LoginForm.vvedite_korrektnyy_email_adres_04386f4a'), true);
            return;
        }

        try {
            // #2042: ошибку решает статус ответа, а не регулярка по русскому тексту:
            // в EN/BE/UK/PL она не срабатывала и красила отказ как успех.
            const outcome = await sendPassword(trimmedEmail);
            showMsg(outcome.message, !outcome.ok);
        } catch (error) {
            showMsg(authErrorMessage(error, i18nT('auth:components.auth.LoginForm.oshibka_pri_sbrose_parolya_2500a38a')), true);
        }
    };

    const handleLogin = async (
        values: LoginFormValues,
        { setSubmitting }: { setSubmitting: (v: boolean) => void }
    ) => {
        // #2132: Enter в поле пароля тоже ведёт сюда — без согласия не отправляем.
        if (!terms.accepted) {
            setSubmitting(false);
            return;
        }
        try {
            showMsg('');
            const outcome = await login(values.email.trim(), values.password, terms.termsVersion);
            if (outcome.ok) {
                trackLoginSucceeded({ method: 'email', intent });
                trackAuthGateSucceeded({ flow: 'login', method: 'email', intent });
                // Держим форму заблокированной до фактической навигации (finally вызовет
                // setSubmitting(false), но submitted оставляет кнопки disabled).
                setSubmitted(true);
                notifyAuthProgressSaved(hasReturnContext);
                replaceAfterAuth();
            } else {
                // #1944: текст берёт слой api по причине отказа. Про пароль пишем
                // только когда сервер действительно отказал в учётных данных.
                showMsg(authFailureText(outcome, {
                    rejected: i18nT('auth:components.auth.LoginForm.nevernyy_email_ili_parol_18c8d999'),
                    failed: i18nT('auth:components.auth.LoginForm.oshibka_pri_vhode_e41ad402'),
                }), true);
            }
        } catch (error) {
            showMsg(authErrorMessage(error, i18nT('auth:components.auth.LoginForm.oshibka_pri_vhode_e41ad402')), true);
        } finally {
            setSubmitting(false);
        }
    };

    const handleGoogleSignIn = async (credential: string) => {
        if (googleBusy || facebookBusy || appleBusy || submitted || !terms.accepted) return;
        setGoogleBusy(true);
        let navigating = false;
        try {
            showMsg('');
            const outcome = await loginWithGoogle(credential, terms.termsVersion);
            if (outcome.ok) {
                trackLoginSucceeded({ method: 'google', intent });
                trackAuthGateSucceeded({ flow: 'login', method: 'google', intent });
                navigating = true;
                setSubmitted(true);
                notifyAuthProgressSaved(hasReturnContext);
                replaceAfterAuth();
            } else {
                // У Google нет «пароля», поэтому запасной текст один на все причины.
                const googleFailed = i18nT('auth:components.auth.LoginForm.ne_udalos_voyti_cherez_google_0930989b');
                showMsg(authFailureText(outcome, { rejected: googleFailed, failed: googleFailed }), true);
            }
        } catch (error) {
            showMsg(authErrorMessage(error, i18nT('auth:components.auth.LoginForm.oshibka_pri_vhode_cherez_google_e89e4a9b')), true);
        } finally {
            // На успехе оставляем заблокированным до размонтирования (идёт навигация).
            if (!navigating && mountedRef.current) setGoogleBusy(false);
        }
    };

    const handleGoogleError = (error: string) => {
        showMsg(error, true);
    };

    // IOS-05: Apple отдаёт credential, серверную проверку делает #1412.
    const handleAppleSignIn = async (credential: AppleCredentialPayload) => {
        if (googleBusy || facebookBusy || appleBusy || submitted || !terms.accepted) return;
        setAppleBusy(true);
        let navigating = false;
        try {
            showMsg('');
            const result = await loginWithApple(credential, terms.termsVersion);
            if (result.status === 'authenticated') {
                trackLoginSucceeded({ method: 'apple', intent });
                trackAuthGateSucceeded({ flow: 'login', method: 'apple', intent });
                navigating = true;
                setSubmitted(true);
                notifyAuthProgressSaved(hasReturnContext);
                replaceAfterAuth();
            } else {
                showMsg(result.message || i18nT('authStatic:apple.signInFailed'), true);
            }
        } catch (error) {
            showMsg(authErrorMessage(error, i18nT('authStatic:apple.signInFailed')), true);
        } finally {
            // На успехе оставляем заблокированным до размонтирования (идёт навигация).
            if (!navigating && mountedRef.current) setAppleBusy(false);
        }
    };

    const handleAppleError = (error: string) => {
        showMsg(error, true);
    };

    const handleFacebookAuthenticated = () => {
        trackLoginSucceeded({ method: 'facebook', intent });
        trackAuthGateSucceeded({ flow: 'login', method: 'facebook', intent });
        setSubmitted(true);
        notifyAuthProgressSaved(hasReturnContext);
        replaceAfterAuth();
    };

    const {
        values,
        errors,
        touched,
        isSubmitting,
        handleChange,
        handleBlur,
        handleSubmit,
    } = useYupForm<LoginFormValues>({
        initialValues: { email: '', password: '' },
        validationSchema: loginSchema,
        onSubmit: handleLogin,
        onInvalidSubmit: web ? onInvalidSubmit : undefined,
        revalidateInvalidOnChange: web,
    });
    const emailError = touched.email ? errors.email : undefined;
    const passwordError = touched.password ? errors.password : undefined;
    const webFieldIds = web && isFocused ? { email: 'login-email-error', password: 'login-password-error' } : undefined;

    const title = recoveryRequested
        ? `${i18nT('authStatic:passwordRecovery.title')} | MeTravel`
        : i18nT('auth:components.auth.LoginForm.vhod_v_metravel_akkaunt_marshruty_i_hochu_po_bf2420aa');
    const description = recoveryRequested
        ? i18nT('authStatic:passwordRecovery.instructions')
        : i18nT('auth:components.auth.LoginForm.voydite_v_akkaunt_metravel_chtoby_sohranyat__2df803f3');
    const busy = isSubmitting || submitted || googleBusy || facebookBusy || appleBusy;
    // #2132: без согласия с условиями все способы входа видимы, но неактивны.
    const authLocked = busy || !terms.accepted;
    const authChoiceParams = { redirect, intent, subject };

    /* ---------- render ---------- */
    return (
        <>
            {isFocused ? (
                <InstantSEO
                    headKey={recoveryRequested ? 'login-recovery' : 'login'}
                    title={title}
                    description={description}
                    canonical={canonical}
                    image={buildOgImageUrl(DEFAULT_OG_IMAGE_PATH)}
                    ogType="website"
                    robots="noindex, nofollow"
                />
            ) : null}

            <KeyboardAvoidingView
                testID="login-keyboard-avoiding-view"
                style={styles.container}
                behavior={resolveLoginKeyboardAvoidingBehavior(Platform.OS)}
            >
                {Platform.OS === 'web' && !isMobile && (
                    <Image
                        source={require('../../assets/travel/roulette-map-bg.jpg')}
                        style={styles.mapBackground}
                        resizeMode="cover"
                    />
                )}
                <ScrollView
                    testID="login-scroll-view"
                    style={[styles.scrollView, webTouchScrollStyle]}
                    contentContainerStyle={styles.scrollViewContent}
                    keyboardShouldPersistTaps="handled"
                    automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
                >
                    <View testID="login-scroll-content" style={styles.bg}>
                        <View style={styles.inner}>
                            <View style={styles.card}>
                                {showArticleChoice ? (
                                    <View testID="article-auth-choice">
                                        {React.createElement('h1', {
                                            style: { margin: 0, marginBottom: 6, color: colors.text },
                                        }, intentCopy?.title ?? i18nT('authStatic:authScreen.login.title'))}
                                        {intentCopy?.subtitle ? <Text style={styles.subtitle}>{intentCopy.subtitle}</Text> : null}
                                        <ButtonGroup>
                                            <Button
                                                label={i18nT('authStatic:authScreen.guest.createAccount')}
                                                variant="outline"
                                                onPress={() => {
                                                    trackRegisterCtaClicked({ source: 'article_auth_choice', intent, authState: 'guest' });
                                                    router.replace(buildRegistrationHref(authChoiceParams) as never);
                                                }}
                                                testID="article-auth-choice-register"
                                            />
                                            <Button
                                                label={i18nT('authStatic:authScreen.guest.signIn')}
                                                onPress={() => router.replace(buildExplicitLoginHref(authChoiceParams) as never)}
                                                testID="article-auth-choice-login"
                                            />
                                        </ButtonGroup>
                                        <AuthEntryCancel redirect={redirect} />
                                    </View>
                                ) : showPasswordRecovery ? (
                                    <PasswordRecoveryForm
                                        initialEmail={values.email}
                                        requestReset={sendPassword}
                                        onBack={closePasswordRecovery}
                                    />
                                ) : <>
                                {/* ---------- header ---------- */}
                                {Platform.OS === 'web' ? (
                                    React.createElement(
                                        'h1',
                                        { style: { margin: 0, marginBottom: 6, fontSize: 24, lineHeight: '30px', fontWeight: 800, color: colors.text } as any },
                                        intentCopy?.title ?? i18nT('authStatic:authScreen.login.title'),
                                    )
                                ) : (
                                    <Text style={styles.heading}>
                                        {intentCopy?.title ?? i18nT('authStatic:authScreen.login.title')}
                                    </Text>
                                )}
                                <Text style={styles.subtitle} testID="login-subtitle">
                                    {intentCopy?.subtitle ?? i18nT('authStatic:authScreen.login.subtitle')}
                                </Text>

                                {msg.text !== '' && (
                                    <Text
                                        style={[
                                            styles.message,
                                            msg.error ? styles.err : styles.ok,
                                        ]}
                                        accessibilityLiveRegion="polite"
                                    >
                                        {msg.text}
                                    </Text>
                                )}

                                {terms.consentByAction ? null : (
                                    <AuthTermsGate accepted={terms.accepted} onChange={terms.setAccepted} />
                                )}

                                {/* ---------- social first ---------- */}
                                <View style={styles.socialActions}>
                                    {/* #2898: первичная кнопка по платформе — Apple на iOS/Safari
                                        (там HIG требует её не менее заметной), Google на Android и
                                        в остальных браузерах. */}
                                    {preferApple ? (
                                        <AppleSignInButton
                                            onSuccess={handleAppleSignIn}
                                            onError={handleAppleError}
                                            disabled={authLocked}
                                        />
                                    ) : null}
                                    <GoogleSignInButton
                                        onSuccess={handleGoogleSignIn}
                                        onError={handleGoogleError}
                                        disabled={authLocked}
                                    />
                                    {preferApple ? null : (
                                        <AppleSignInButton
                                            onSuccess={handleAppleSignIn}
                                            onError={handleAppleError}
                                            disabled={authLocked}
                                        />
                                    )}
                                    <FacebookAuthFlow
                                        onAuthenticated={handleFacebookAuthenticated}
                                        onBusyChange={setFacebookBusy}
                                        termsVersion={terms.termsVersion}
                                        disabled={isSubmitting || submitted || googleBusy || appleBusy || !terms.accepted}
                                    />
                                </View>
                                {terms.consentByAction ? (
                                    <AuthTermsGate accepted consentByAction onChange={terms.setAccepted} />
                                ) : null}

                                <View style={styles.dividerContainer}>
                                    <View style={styles.dividerLine} />
                                    <Text style={styles.dividerText}>{i18nT('authStatic:authScreen.dividerEmail')}</Text>
                                    <View style={styles.dividerLine} />
                                </View>

                                {/* ---------- email + password ---------- */}
                                <FormFieldWithValidation
                                    label={i18nT('auth:components.auth.LoginForm.email_c5e1625d')}
                                    error={emailError}
                                    errorId={webFieldIds?.email}
                                    required
                                >
                                    <TextInput
                                        ref={emailRef}
                                        {...(web ? webAccessibilityProps({
                                            'aria-label': i18nT('auth:components.auth.LoginForm.email_c5e1625d'),
                                            'aria-invalid': !!emailError,
                                            'aria-describedby': emailError ? webFieldIds?.email : undefined,
                                        }) : {})}
                                        style={[
                                            styles.input,
                                            touched.email && errors.email && styles.inputError,
                                            globalFocusStyles.focusable,
                                        ]}
                                        aria-required={Platform.OS === 'web' ? true : undefined}
                                        placeholder={i18nT('auth:components.auth.LoginForm.email_c5e1625d')}
                                        value={values.email}
                                        onChangeText={handleChange('email')}
                                        onBlur={handleBlur('email')}
                                        keyboardType="email-address"
                                        autoCapitalize="none"
                                        autoCorrect={false}
                                        spellCheck={false}
                                        autoComplete="email"
                                        textContentType="emailAddress"
                                        placeholderTextColor={colors.textMuted}
                                        returnKeyType="next"
                                        blurOnSubmit={false}
                                        onSubmitEditing={() => passwordRef.current?.focus()}
                                    />
                                </FormFieldWithValidation>

                                <FormFieldWithValidation
                                    label={i18nT('auth:components.auth.LoginForm.parol_288eb6a9')}
                                    error={passwordError}
                                    errorId={webFieldIds?.password}
                                    required
                                >
                                    <View style={styles.passwordContainer}>
                                        <TextInput
                                            ref={passwordRef}
                                            {...(web ? webAccessibilityProps({
                                                'aria-label': i18nT('auth:components.auth.LoginForm.parol_288eb6a9'),
                                                'aria-invalid': !!passwordError,
                                                'aria-describedby': passwordError ? webFieldIds?.password : undefined,
                                            }) : {})}
                                            style={[
                                                styles.input,
                                                styles.passwordInput,
                                                touched.password && errors.password && styles.inputError,
                                                globalFocusStyles.focusable,
                                            ]}
                                            aria-required={Platform.OS === 'web' ? true : undefined}
                                            placeholder={i18nT('auth:components.auth.LoginForm.parol_288eb6a9')}
                                            value={values.password}
                                            onChangeText={handleChange('password')}
                                            onBlur={handleBlur('password')}
                                            secureTextEntry={!showPassword}
                                            autoCapitalize="none"
                                            autoCorrect={false}
                                            spellCheck={false}
                                            autoComplete="current-password"
                                            textContentType="password"
                                            placeholderTextColor={colors.textMuted}
                                            returnKeyType="done"
                                            onSubmitEditing={() => { if (terms.accepted) handleSubmit(); }}
                                        />
                                        <Pressable
                                            onPress={() => setShowPassword((v) => !v)}
                                            style={[styles.eyeButton, globalFocusStyles.focusable]}
                                            accessibilityRole="button"
                                            accessibilityLabel={showPassword ? i18nT('auth:components.auth.LoginForm.skryt_parol_406391d8') : i18nT('auth:components.auth.LoginForm.pokazat_parol_cfedfb8e')}
                                            hitSlop={8}
                                        >
                                            <Feather
                                                name={showPassword ? 'eye-off' : 'eye'}
                                                size={20}
                                                color={colors.textMuted}
                                            />
                                        </Pressable>
                                    </View>
                                </FormFieldWithValidation>

                                <Button
                                    label={i18nT('auth:components.auth.LoginForm.voyti_608953ec')}
                                    onPress={() => handleSubmit()}
                                    disabled={authLocked}
                                    loading={isSubmitting || submitted}
                                    variant="primary"
                                    size="md"
                                    style={styles.btn}
                                    accessibilityLabel={isSubmitting || submitted ? i18nT('auth:components.auth.LoginForm.podozhdite_113cf4cf') : i18nT('auth:components.auth.LoginForm.voyti_608953ec')}
                                />

                                <Pressable
                                    ref={forgotPasswordRef}
                                    onPress={Platform.OS === 'web'
                                        ? openPasswordRecovery
                                        : () => void handleResetPassword(values.email)}
                                    disabled={busy}
                                    style={({ pressed }) => [
                                        styles.forgotButton,
                                        pressed && { opacity: 0.7 },
                                        globalFocusStyles.focusable,
                                    ]}
                                    accessibilityRole="button"
                                    accessibilityLabel={Platform.OS === 'web'
                                        ? i18nT('auth:components.auth.LoginForm.zabyli_parol_05f81115')
                                        : i18nT('auth:components.auth.LoginForm.sbrosit_parol_ec9af7c3')}
                                >
                                    <Text style={styles.forgot}>{i18nT('auth:components.auth.LoginForm.zabyli_parol_05f81115')}</Text>
                                </Pressable>

                                <View style={styles.registerContainer}>
                                    <Text style={styles.registerText}>{i18nT('auth:components.auth.LoginForm.net_akkaunta_6dd7f1de')}</Text>
                                    <Link
                                        href={
                                            (redirect && typeof redirect === 'string')
                                                ? (buildRegistrationHref({ redirect, intent, subject }) as any)
                                                : (`/registration${intent ? `?intent=${encodeURIComponent(intent)}` : ''}` as any)
                                        }
                                        style={styles.registerLink}
                                        disabled={busy}
                                        onPress={() => {
                                            trackRegisterCtaClicked({
                                                source: 'login_form',
                                                intent,
                                                authState: 'guest',
                                            });
                                        }}
                                    >
                                        {i18nT('auth:components.auth.LoginForm.zaregistriruytes_2bd038aa')}</Link>
                                </View>
                                {hydrationReady ? <AuthEntryCancel redirect={redirect} disabled={busy} /> : null}
                                </>}
                            </View>
                        </View>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </>
    );
}

/* ---------- styles ---------- */
const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.backgroundSecondary,
    },
    scrollView: {
        // KeyboardAvoidingView changes its height on iOS. The child viewport
        // must flex so it actually shrinks above the keyboard.
        ...Platform.select({ ios: { flex: 1 }, default: {} }),
    },
    mapBackground: {
        ...StyleSheet.absoluteFill,
        width: '100%',
        height: '100%',
    },
    scrollViewContent: {
        flexGrow: 1,
        ...Platform.select({
            ios: {
                justifyContent: 'flex-start',
            },
            web: {
                justifyContent: 'center',
                paddingBottom: 'var(--mt-consent-h, 0px)' as any,
            },
            default: {
                justifyContent: 'center',
            },
        }),
    },
    bg: {
        justifyContent: 'center',
        alignItems: 'center',
        width: '100%',
        ...Platform.select({
            // `flex: 1` shrinks the iOS ScrollView content to its viewport,
            // so the lower fields only overflow visually and cannot be
            // scrolled above the keyboard. Grow to at least the viewport but
            // keep the intrinsic card height in the scroll content size.
            ios: { flexGrow: 1 },
            default: { flex: 1 },
        }),
    },
    inner: {
        width: '100%',
        maxWidth: 440,
        paddingHorizontal: 16,
        paddingVertical: 24,
    },
    card: {
        backgroundColor: colors.surface,
        borderRadius: DESIGN_TOKENS.radii.xl,
        padding: 24,
        ...Platform.select({
            ios: {
                shadowColor: colors.shadows.heavy.shadowColor,
                shadowOffset: { width: 0, height: 14 },
                shadowOpacity: 0.16,
                shadowRadius: 24,
            },
            android: {
                elevation: 6,
            },
            web: {
                boxShadow: colors.boxShadows.modal,
            },
        }),
    },
    heading: {
        fontSize: 24,
        lineHeight: 30,
        fontWeight: '800',
        color: colors.text,
        marginBottom: 6,
    },
    subtitle: {
        fontSize: DESIGN_TOKENS.typography.sizes.sm,
        lineHeight: 20,
        color: colors.textMuted,
        marginBottom: DESIGN_TOKENS.spacing.lg,
    },
    input: {
        marginBottom: 0, // ✅ Отступ управляется FormFieldWithValidation
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: DESIGN_TOKENS.radii.md,
        paddingHorizontal: 14,
        paddingVertical: 12,
        fontSize: 16,
        backgroundColor: colors.surface,
        color: colors.text,
        minHeight: 48,
        ...Platform.select({
            web: {
                transition: 'border-color 0.18s ease, box-shadow 0.18s ease',
            },
        }),
    },
    btn: {
        backgroundColor: colors.primary,
        borderRadius: DESIGN_TOKENS.radii.lg,
        marginTop: 8,
    },
    passwordContainer: {
        position: 'relative' as const,
        width: '100%',
    },
    passwordInput: {
        paddingRight: 48,
    },
    eyeButton: {
        position: 'absolute' as const,
        right: 4,
        top: 0,
        bottom: 0,
        justifyContent: 'center' as const,
        alignItems: 'center' as const,
        width: 44,
        minHeight: 44,
        ...Platform.select({
            web: {
                cursor: 'pointer' as any,
            },
        }),
    },
    forgotButton: {
        alignSelf: 'center' as const,
        marginTop: 16,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: 6,
        minHeight: 44,
        justifyContent: 'center' as const,
        ...Platform.select({
            web: {
                cursor: 'pointer' as any,
                transition: 'opacity 0.15s ease' as any,
            },
        }),
    },
    forgot: {
        color: colors.primaryText,
        fontSize: 14,
        fontWeight: '500' as const,
    },
    socialActions: {
        gap: 12,
    },
    registerContainer: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        // Разделитель вопроса и ссылки — отступ раскладки, а не пробел в переводе (#2237).
        columnGap: 4,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 20,
        paddingTop: 20,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },
    registerText: {
        fontSize: 14,
        color: colors.textMuted,
    },
    registerLink: {
        fontSize: 14,
        color: colors.primaryText,
        fontWeight: '600',
        textDecorationLine: 'underline',
    },
    message: {
        marginBottom: 15,
        textAlign: 'center',
        fontSize: 16,
        padding: 12,
        borderRadius: 8,
        fontWeight: '500',
    },
    err: {
        color: colors.dangerDark,
        backgroundColor: colors.dangerSoft,
        borderLeftWidth: 3,
        borderLeftColor: colors.danger,
    },
    ok: {
        color: colors.success,
        backgroundColor: colors.successSoft,
        borderLeftWidth: 3,
        borderLeftColor: colors.success,
    },
    inputError: {
        borderColor: colors.danger,
        borderWidth: 2,
        backgroundColor: colors.dangerSoft,
    },
    dividerContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        marginVertical: 20,
    },
    dividerLine: {
        flex: 1,
        height: 1,
        backgroundColor: colors.border,
    },
    dividerText: {
        marginHorizontal: 16,
        fontSize: 14,
        color: colors.textMuted,
        fontWeight: '500',
    },
});
