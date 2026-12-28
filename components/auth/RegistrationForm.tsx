import type { TextStyle } from 'react-native';
// app/registration.tsx (или соответствующий путь)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    type TextInputInstance, type ViewInstance,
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
import { useKeyboardFieldReveal } from '@/hooks/useKeyboardFieldReveal';
import { useYupForm } from '@/hooks/useYupForm';
import { useIsFocused, useLocalSearchParams, usePathname, useRouter } from 'expo-router';

import InstantSEO from '@/components/seo/LazyInstantSEO';
import { registration } from '@/api/auth';
import RegistrationInbox from './RegistrationInbox';
import type { FormValues } from '@/types/types';
import { registrationEmailSchema } from '@/utils/validation';
import { getRegistrationPasswordStrengthMeta } from '@/utils/registrationPasswordStrength';
import { deriveUsernameFromEmail } from '@/utils/deriveUsername';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { globalFocusStyles } from '@/styles/globalFocus';
import FormFieldWithValidation from '@/components/forms/FormFieldWithValidation';
import AuthBenefits from '@/components/auth/AuthBenefits';
import AuthEntryCancel from '@/components/auth/AuthEntryCancel';
import {
    trackAuthGateSucceeded,
    trackRegistrationFailed,
    trackRegistrationSubmitted,
    trackRegistrationSucceeded,
    trackRegistrationViewed,
} from '@/utils/growthFunnelAnalytics';
import { notifyAuthProgressSaved } from '@/utils/authProgressToast';
import { showToastMessage } from '@/utils/toast';
import { useThemedColors } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { useAuth } from '@/context/AuthContext';
import type { AppleCredentialPayload } from '@/api/appleAuth';
import AppleSignInButton from '@/components/auth/AppleSignInButton';
import GoogleSignInButton from '@/components/auth/GoogleSignInButton';
import FacebookAuthFlow from '@/components/auth/FacebookAuthFlow';
import AuthTermsGate, { useAuthTermsAcceptance } from '@/components/auth/AuthTermsGate';
import { resolveAuthIntentCopy } from '@/utils/authIntentCopy';
import { usePreferAppleSignIn } from '@/hooks/usePreferAppleSignIn';
import { useHydrationReady } from '@/hooks/useHydrationReady';
import { webTouchScrollStyle } from '@/utils';
import { webAccessibilityProps } from '@/utils/webProps';
import { buildExplicitLoginHref, readAuthEntryRedirect, resolvePostAuthPath } from '@/utils/authNavigation';
import { translate as i18nT } from '@/i18n'
import { authFailureFromError, authFailureText } from '@/utils/authFailure';
import { isQuestHandoffPath, prepareQuestGuestHandoff } from '@/utils/questGuestHandoff';
import { prepareAdventGuestHandoff } from '@/utils/advent/adventGuestHandoff';
import { prepareGameGuestHandoff } from '@/utils/games/gameGuestHandoff';

// INV2-07: streamlined form collects only email + password. Username is derived
// from the email at submit time and the confirm-password field is removed.
interface RegistrationFormValues {
    email: string;
    password: string;
}

// The static web route and its hydrated navigator tree can have different
// React useId namespaces. Give the active registration screen durable DOM
// targets; retained, unfocused registrations claim no copies of these IDs.
const REGISTRATION_WEB_FIELD_IDS = {
    emailError: 'registration-email-error',
    passwordError: 'registration-password-error',
    passwordHelp: 'registration-password-help',
} as const;

export default function RegisterForm() {
    const keyboard = useKeyboardFieldReveal();
    const emailGroupRef = useRef<ViewInstance>(null);
    const passwordGroupRef = useRef<ViewInstance>(null);
    const [inboxEmail, setInboxEmail] = useState<string | null>(null);
    const [coolingDown, setCoolingDown] = useState(false);
    useEffect(() => {
        if (!coolingDown) return;
        const timer = setTimeout(() => setCoolingDown(false), 2000);
        return () => clearTimeout(timer);
    }, [coolingDown]);
    const [showPass, setShowPass] = useState(false);
    const [generalMsg, setMsg] = useState<{ text: string; error: boolean }>({ text: '', error: false });
    // Держим кнопки заблокированными до фактической навигации после успеха,
    // чтобы за 1с окна до router.replace нельзя было повторно отправить форму.
    const [submitted, setSubmitted] = useState(false);
    const [googleBusy, setGoogleBusy] = useState(false);
    const [facebookBusy, setFacebookBusy] = useState(false);
    const [appleBusy, setAppleBusy] = useState(false);
    const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        return () => {
            if (navTimerRef.current) {
                clearTimeout(navTimerRef.current);
                navTimerRef.current = null;
            }
        };
    }, []);
    const { redirect: routerRedirect, intent, subject } = useLocalSearchParams<{ redirect?: string; intent?: string; subject?: string }>();
    const redirect = readAuthEntryRedirect('/registration', routerRedirect);
    // Статический HTML /login и /registration собран без query: заголовок по намерению —
    // только после гидратации, иначе текст h1 расходится с SSR (#418).
    const hydrationReady = useHydrationReady();
    const intentCopy = useMemo(
        () => (hydrationReady ? resolveAuthIntentCopy(intent, subject, redirect) : null),
        [hydrationReady, intent, subject, redirect],
    );
    const preferApple = usePreferAppleSignIn();
    const isFocused = useIsFocused();
    const router = useRouter();
    const { loginWithGoogle, loginWithApple } = useAuth();
    // #2898: на web согласие даётся действием (уведомление под кнопками), native — галка #2132.
    const terms = useAuthTermsAcceptance({ consentByAction: Platform.OS === 'web' });
    const colors = useThemedColors();
    const { isMobile } = useResponsive();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const hasReturnContext = Boolean(intent || redirect);

    const pathname = usePathname();
    const { buildCanonicalUrl, buildOgImageUrl, DEFAULT_OG_IMAGE_PATH } = require('@/utils/seo');
    const canonical = buildCanonicalUrl(pathname || '/registration');
    const replaceAfterAuth = () => {
        router.replace(resolvePostAuthPath({ redirect, intent }) as any);
    };

    useEffect(() => {
        if (!isFocused) return;
        trackRegistrationViewed({ source: 'registration', intent, redirect });
    }, [intent, isFocused, redirect]);

    const onSubmit = async (
        values: RegistrationFormValues,
        { resetForm }: { resetForm: () => void },
    ) => {
        // #2132: Enter в поле пароля тоже ведёт сюда — без согласия не отправляем.
        if (!terms.accepted || submitted || coolingDown || inboxEmail) return;
        setMsg({ text: '', error: false });
        trackRegistrationSubmitted({ source: 'registration', intent, redirect, method: 'email' });
        try {
            const email = values.email.trim();
            const questPath = typeof redirect === 'string' ? redirect.split(/[?#]/)[0] : undefined;
            const fromQuest = intent === 'quest' || isQuestHandoffPath(questPath);
            // Backend RegisterSerializer still requires username + confirmPassword;
            // derive the display name from the email and mirror the password so
            // the streamlined 2-field UI stays compatible with the API contract.
            const payload: FormValues = {
                username: deriveUsernameFromEmail(email),
                email,
                password: values.password,
                confirmPassword: values.password,
            };
            // #2739/#2939/#4404: снимки гостевого квеста, адвента и игр уходят до
            // регистрации и должны ЗАВЕРШИТЬСЯ до её POST — ссылку из письма часто
            // открывает другой браузер, где локальной копии нет, а несохранённый
            // снимок сервер по ключу не найдёт. Сбой снимка регистрацию не
            // блокирует: помощники отдают `null`.
            const [questHandoffSessionKey, adventHandoffSessionKey, gamesHandoffSessionKey] = await Promise.all([
                fromQuest ? prepareQuestGuestHandoff(questPath) : Promise.resolve(null),
                prepareAdventGuestHandoff(),
                prepareGameGuestHandoff(),
            ]);
            const res = await registration(payload, terms.termsVersion, {
                questHandoffSessionKey,
                adventHandoffSessionKey,
                gamesHandoffSessionKey,
            });
            if (!res.ok) {
                trackRegistrationFailed({
                    source: 'registration', intent, redirect, method: 'email', reason: 'api', code: res.reason,
                });
                if (res.reason !== 'email_exists') {
                    setMsg({ text: res.message || i18nT('authStatic:registration.failed'), error: true });
                    return;
                }
            } else {
                trackRegistrationSucceeded({ source: 'registration', intent, redirect, method: 'email' });
                trackAuthGateSucceeded({ flow: 'registration', method: 'email', intent });
            }

            // #4224. No session yet. Never return the guest to the quest gate on a timer.
            resetForm();
            setShowPass(false);
            if (fromQuest || !res.ok) {
                setInboxEmail(email);
                return;
            }

            // Other intents retain the existing redirect and confirmation toast (#4237).
            const checkEmailText = res.message || i18nT('errorsStatic:api.auth.registrationRequested');
            setMsg({ text: checkEmailText, error: false });
            void showToastMessage({ type: 'success', text1: checkEmailText, visibilityTime: 8000 });
            setSubmitted(true);
            navTimerRef.current = setTimeout(() => {
                navTimerRef.current = null;
                replaceAfterAuth();
            }, 1000);
        } catch (error) {
            const failure = authFailureFromError(error, i18nT('authStatic:registration.failed'));
            trackRegistrationFailed({
                source: 'registration', intent, redirect, method: 'email', reason: 'exception',
                code: failure.reason === 'network' ? 'network' : 'server',
            });
            setMsg({ text: failure.message, error: true });
        } finally {
            // useYupForm already locks synchronously before validation, including Enter.
            setCoolingDown(true);
        }
    };

    const handleGoogleSignIn = async (credential: string) => {
        if (googleBusy || facebookBusy || appleBusy || submitted || !terms.accepted) return;
        setGoogleBusy(true);
        let navigating = false;
        try {
            setMsg({ text: '', error: false });
            trackRegistrationSubmitted({ source: 'registration', intent, redirect, method: 'google' });
            const outcome = await loginWithGoogle(credential, terms.termsVersion);
            if (outcome.ok) {
                trackRegistrationSucceeded({ source: 'registration', intent, redirect, method: 'google' });
                trackAuthGateSucceeded({ flow: 'registration', method: 'google', intent });
                navigating = true;
                setSubmitted(true);
                notifyAuthProgressSaved(hasReturnContext);
                replaceAfterAuth();
            } else {
                trackRegistrationFailed({
                    source: 'registration',
                    intent,
                    redirect,
                    method: 'google',
                    reason: 'api',
                });
                // #1944: тот же паттерн, что в LoginForm — при обрыве связи форма
                // показывает сетевой текст с тегом, а не общий «не удалось войти».
                const googleFailed = i18nT('auth:components.auth.RegistrationForm.ne_udalos_voyti_cherez_google_549109b3');
                setMsg({
                    text: authFailureText(outcome, { rejected: googleFailed, failed: googleFailed }),
                    error: true,
                });
            }
        } catch (e: any) {
            trackRegistrationFailed({
                source: 'registration',
                intent,
                redirect,
                method: 'google',
                reason: 'exception',
            });
            setMsg({ text: e?.message || i18nT('authStatic:google.signInFailed'), error: true });
        } finally {
            // На успехе оставляем заблокированным до размонтирования (идёт навигация).
            if (!navigating) setGoogleBusy(false);
        }
    };

    const handleGoogleError = (error: string) => {
        trackRegistrationFailed({
            source: 'registration',
            intent,
            redirect,
            method: 'google',
            reason: 'provider',
        });
        setMsg({ text: error, error: true });
    };

    // IOS-05: Apple отдаёт credential, серверную проверку делает #1412.
    const handleAppleSignIn = async (credential: AppleCredentialPayload) => {
        if (googleBusy || facebookBusy || appleBusy || submitted || !terms.accepted) return;
        setAppleBusy(true);
        let navigating = false;
        try {
            setMsg({ text: '', error: false });
            trackRegistrationSubmitted({ source: 'registration', intent, redirect, method: 'apple' });
            const result = await loginWithApple(credential, terms.termsVersion);
            if (result.status === 'authenticated') {
                trackRegistrationSucceeded({ source: 'registration', intent, redirect, method: 'apple' });
                trackAuthGateSucceeded({ flow: 'registration', method: 'apple', intent });
                navigating = true;
                setSubmitted(true);
                notifyAuthProgressSaved(hasReturnContext);
                replaceAfterAuth();
            } else {
                trackRegistrationFailed({
                    source: 'registration',
                    intent,
                    redirect,
                    method: 'apple',
                    reason: 'api',
                });
                setMsg({ text: result.message || i18nT('authStatic:apple.signInFailed'), error: true });
            }
        } catch (e: any) {
            trackRegistrationFailed({
                source: 'registration',
                intent,
                redirect,
                method: 'apple',
                reason: 'exception',
            });
            setMsg({ text: e?.message || i18nT('authStatic:apple.signInFailed'), error: true });
        } finally {
            // На успехе оставляем заблокированным до размонтирования (идёт навигация).
            if (!navigating) setAppleBusy(false);
        }
    };

    const handleAppleError = (error: string) => {
        trackRegistrationFailed({
            source: 'registration',
            intent,
            redirect,
            method: 'apple',
            reason: 'provider',
        });
        setMsg({ text: error, error: true });
    };

    const handleFacebookAttempt = () => {
        setMsg({ text: '', error: false });
        trackRegistrationSubmitted({ source: 'registration', intent, redirect, method: 'facebook' });
    };

    const handleFacebookAuthenticated = () => {
        trackRegistrationSucceeded({ source: 'registration', intent, redirect, method: 'facebook' });
        trackAuthGateSucceeded({ flow: 'registration', method: 'facebook', intent });
        setSubmitted(true);
        notifyAuthProgressSaved(hasReturnContext);
        replaceAfterAuth();
    };

    const handleFacebookFailure = (reason: string) => {
        trackRegistrationFailed({
            source: 'registration',
            intent,
            redirect,
            method: 'facebook',
            // The Facebook flow exposes detailed internal error codes (for
            // example completion_start). Growth analytics intentionally keeps a
            // small stable taxonomy, so only the provider category passes
            // through and all handled backend-flow failures normalize to api.
            reason: reason === 'provider' ? 'provider' : 'api',
        });
    };

    const emailRef = useRef<TextInputInstance>(null);
    const passwordRef = useRef<TextInputInstance>(null);
    const [invalidField, setInvalidField] = useState<{ name: keyof RegistrationFormValues } | null>(null);
    const web = Platform.OS === 'web';
    const webFieldIds = web && isFocused ? REGISTRATION_WEB_FIELD_IDS : undefined;
    const onInvalidSubmit = useCallback((fieldErrors: Partial<Record<keyof RegistrationFormValues, string>>) => {
        const name = fieldErrors.email ? 'email' : fieldErrors.password ? 'password' : null;
        if (name) setInvalidField({ name });
    }, []);
    useEffect(() => {
        if (!invalidField) return;
        (invalidField.name === 'email' ? emailRef : passwordRef).current?.focus();
    }, [invalidField]);

    const {
        values,
        errors,
        touched,
        isSubmitting,
        handleChange,
        handleBlur,
        handleSubmit,
    } = useYupForm<RegistrationFormValues>({
        initialValues: { email: '', password: '' },
        validationSchema: registrationEmailSchema,
        onSubmit,
        onInvalidSubmit: web ? onInvalidSubmit : undefined,
        revalidateInvalidOnChange: web,
    });
    const emailError = touched.email ? errors.email : undefined;
    const passwordError = touched.password ? errors.password : undefined;
    const passwordStrengthMeta = useMemo(
        () => getRegistrationPasswordStrengthMeta(values.password),
        [values.password],
    );

    const title = i18nT('auth:components.auth.RegistrationForm.registratsiya_v_metravel_akkaunt_i_marshruty_94d7b8e7');
    const description =
        i18nT('auth:components.auth.RegistrationForm.sozdayte_akkaunt_v_metravel_chtoby_publikova_7610c3f7');
    const busy = isSubmitting || submitted || googleBusy || facebookBusy || appleBusy;
    // #2132: без согласия с условиями все способы регистрации видимы, но неактивны.
    const authLocked = busy || !terms.accepted;

    const loginHref = redirect && typeof redirect === 'string'
        ? buildExplicitLoginHref({ redirect, intent, subject })
        : `/login${intent ? `?intent=${encodeURIComponent(intent)}` : ''}`;

    return (
        <>
            {isFocused ? (
                <InstantSEO
                    headKey="register"
                    title={title}
                    description={description}
                    canonical={canonical}
                    image={buildOgImageUrl(DEFAULT_OG_IMAGE_PATH)}
                    ogType="website"
                    robots="noindex, nofollow"
                />
            ) : null}

            <View style={{ flex: 1, backgroundColor: colors.backgroundSecondary }}>
                {Platform.OS === 'web' && !isMobile && (
                    <Image
                        source={require('../../assets/travel/roulette-map-bg.jpg')}
                        style={styles.mapBackground}
                        resizeMode="cover"
                    />
                )}
                <ScrollView
                    testID="registration-scroll-view"
                    style={[webTouchScrollStyle, Platform.OS === 'web' ? null : { flex: 1 }]}
                    contentContainerStyle={{ flexGrow: 1, ...(keyboard.keyboardOverlap > 0 ? { paddingBottom: keyboard.keyboardOverlap } : null) }}
                    keyboardShouldPersistTaps="handled"
                    {...keyboard.scrollProps}
                >
                    <View ref={keyboard.contentRef} testID="registration-scroll-content" style={styles.bg}>
                        <View style={styles.center}>
                            <View style={styles.card}>
                                {inboxEmail ? (
                                    <RegistrationInbox
                                        email={inboxEmail}
                                        onLogin={() => router.replace(loginHref as never)}
                                        onChangeEmail={() => setInboxEmail(null)}
                                    />
                                ) : <>
                                {/* ---------- header ---------- */}
                                {Platform.OS === 'web' ? (
                                    React.createElement(
                                        'h1',
                                        { style: { margin: 0, marginBottom: 6, fontSize: 24, lineHeight: '30px', fontWeight: 800, color: colors.text } as any },
                                        intentCopy?.title ?? i18nT('authStatic:authScreen.register.title'),
                                    )
                                ) : (
                                    <Text style={styles.heading}>
                                        {intentCopy?.title ?? i18nT('authStatic:authScreen.register.title')}
                                    </Text>
                                )}
                                <Text style={styles.subtitle} testID="registration-subtitle">
                                    {intentCopy?.subtitle ?? i18nT('authStatic:authScreen.register.subtitle')}
                                </Text>

                                <View style={styles.loginContainer}>
                                    <Text style={styles.loginText}>{i18nT('auth:components.auth.RegistrationForm.uzhe_est_akkaunt_3eaf8790')}</Text>
                                    <Pressable
                                        style={[styles.loginTarget, globalFocusStyles.focusable]}
                                        testID="registration-existing-account"
                                        onPress={() => router.push(loginHref as never)}
                                        // On web the pre-rendered button has no navigator yet.
                                        // Don't offer a click that silently drops the user's only action.
                                        disabled={busy || (web && !hydrationReady)}
                                        accessibilityRole="button"
                                        accessibilityLabel={i18nT('auth:components.auth.RegistrationForm.voyti_v_akkaunt_c9c50168')}
                                    >
                                        <Text style={styles.loginLink}>{i18nT('auth:components.auth.RegistrationForm.voyti_4b1b46b3')}</Text>
                                    </Pressable>
                                </View>


                                {generalMsg.text !== '' && (
                                    <Text
                                        style={[
                                            styles.msg,
                                            generalMsg.error ? styles.err : styles.ok,
                                        ]}
                                        accessibilityLiveRegion="polite"
                                    >
                                        {generalMsg.text}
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
                                            mode="sign_up"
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
                                            mode="sign_up"
                                        />
                                    )}
                                    <FacebookAuthFlow
                                        onAttempt={handleFacebookAttempt}
                                        onAuthenticated={handleFacebookAuthenticated}
                                        onFailure={handleFacebookFailure}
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
                                <View ref={emailGroupRef} onFocus={() => keyboard.focusGroup(emailGroupRef.current)} onBlur={() => keyboard.focusGroup(null)}>
                                    <FormFieldWithValidation
                                        label={i18nT('auth:components.auth.RegistrationForm.email_7e1a2f1e')}
                                        error={emailError}
                                        errorId={webFieldIds?.emailError}
                                        required
                                    >
                                        <View style={[
                                            styles.inputWrap,
                                            touched.email && errors.email && styles.inputWrapError,
                                        ]}>
                                            <Feather
                                                name="mail"
                                                size={20}
                                                color={touched.email && errors.email
                                                    ? colors.danger
                                                    : colors.textMuted
                                                }
                                            />
                                            <TextInput
                                                ref={emailRef}
                                                style={[styles.input, globalFocusStyles.focusable]}
                                                {...(web ? webAccessibilityProps({
                                                    'aria-label': i18nT('auth:components.auth.RegistrationForm.email_7e1a2f1e'),
                                                    'aria-invalid': !!emailError,
                                                    'aria-describedby': emailError ? webFieldIds?.emailError : undefined,
                                                }) : {})}
                                                aria-required={web ? true : undefined}
                                                placeholder={i18nT('auth:components.auth.RegistrationForm.email_7e1a2f1e')}
                                                placeholderTextColor={colors.textMuted}
                                                value={values.email}
                                                onChangeText={handleChange('email')}
                                                onBlur={handleBlur('email')}
                                                keyboardType="email-address"
                                                autoCapitalize="none"
                                                autoCorrect={false}
                                                spellCheck={false}
                                                autoComplete="email"
                                                textContentType="emailAddress"
                                                returnKeyType="next"
                                                onSubmitEditing={web ? () => passwordRef.current?.focus() : undefined}
                                            />
                                        </View>
                                    </FormFieldWithValidation>
                                </View>

                                <View ref={passwordGroupRef} onFocus={() => keyboard.focusGroup(passwordGroupRef.current)} onBlur={() => keyboard.focusGroup(null)}>
                                    <FormFieldWithValidation
                                        label={i18nT('auth:components.auth.RegistrationForm.parol_cf3a7cd2')}
                                        error={passwordError}
                                        errorId={webFieldIds?.passwordError}
                                        inlineHint={web}
                                        inlineHintId={webFieldIds?.passwordHelp}
                                        hint={web ? i18nT('authStatic:registration.passwordRequirements') : i18nT('auth:components.auth.RegistrationForm.minimum_8_simvolov_luchshe_ispolzovat_bukvy__47013a93')}
                                        required
                                    >
                                        <View style={[
                                            styles.inputWrap,
                                            touched.password && errors.password && styles.inputWrapError,
                                        ]}>
                                            <Feather
                                                name="lock"
                                                size={20}
                                                color={touched.password && errors.password
                                                    ? colors.danger
                                                    : colors.textMuted
                                                }
                                            />
                                            <TextInput
                                                ref={passwordRef}
                                                style={[styles.input, globalFocusStyles.focusable]}
                                                {...(web ? webAccessibilityProps({
                                                    'aria-label': i18nT('auth:components.auth.RegistrationForm.parol_cf3a7cd2'),
                                                    'aria-invalid': !!passwordError,
                                                    'aria-describedby': webFieldIds && (passwordError
                                                        ? `${webFieldIds.passwordError} ${webFieldIds.passwordHelp}`
                                                        : webFieldIds.passwordHelp),
                                                }) : {})}
                                                aria-required={web ? true : undefined}
                                                placeholder={i18nT('auth:components.auth.RegistrationForm.parol_cf3a7cd2')}
                                                placeholderTextColor={colors.textMuted}
                                                value={values.password}
                                                onChangeText={handleChange('password')}
                                                onBlur={handleBlur('password')}
                                                secureTextEntry={!showPass}
                                                autoCapitalize="none"
                                                autoCorrect={false}
                                                spellCheck={false}
                                                autoComplete="new-password"
                                                textContentType="newPassword"
                                                returnKeyType="done"
                                                onSubmitEditing={() => { if (!authLocked && !coolingDown) handleSubmit(); }}
                                            />
                                            <Pressable
                                                onPress={() => setShowPass(v => !v)}
                                                hitSlop={8}
                                                style={styles.eyeButton}
                                                accessibilityRole="button"
                                                accessibilityLabel={showPass ? i18nT('auth:components.auth.RegistrationForm.skryt_parol_69667518') : i18nT('auth:components.auth.RegistrationForm.pokazat_parol_63d309f3')}
                                            >
                                                <Feather
                                                    name={showPass ? 'eye-off' : 'eye'}
                                                    size={20}
                                                    color={colors.textMuted}
                                                />
                                            </Pressable>
                                        </View>
                                        {passwordStrengthMeta && (
                                            <View
                                                style={styles.strengthContainer}
                                                accessibilityRole="progressbar"
                                                accessibilityValue={{
                                                    min: 0,
                                                    max: 100,
                                                    now: passwordStrengthMeta.progress,
                                                    text: i18nT('auth:components.auth.RegistrationForm.nadezhnost_parolya_value1_d7238316', { value1: passwordStrengthMeta.label }),
                                                }}
                                                accessibilityLabel={i18nT('auth:components.auth.RegistrationForm.nadezhnost_parolya_da369b84')}
                                            >
                                                <View style={styles.strengthBarBg}>
                                                    <View
                                                        style={[
                                                            styles.strengthBarFill,
                                                            {
                                                                width: passwordStrengthMeta.width,
                                                                backgroundColor: colors[passwordStrengthMeta.colorToken],
                                                            },
                                                        ]}
                                                    />
                                                </View>
                                                <Text
                                                    style={[
                                                        styles.strengthLabel,
                                                        { color: colors[passwordStrengthMeta.colorToken] },
                                                    ]}
                                                >
                                                    {passwordStrengthMeta.label}
                                                </Text>
                                            </View>
                                        )}
                                    </FormFieldWithValidation>
                                </View>

                                {/* ---------- button ---------- */}
                                <Button
                                    label={i18nT('auth:components.auth.RegistrationForm.zaregistrirovatsya_3ca6aeb7')}
                                    onPress={() => handleSubmit()}
                                    disabled={authLocked || coolingDown}
                                    loading={isSubmitting || submitted}
                                    variant="primary"
                                    size="md"
                                    style={styles.btn}
                                    accessibilityLabel={isSubmitting || submitted ? i18nT('auth:components.auth.RegistrationForm.podozhdite_c6f74920') : i18nT('auth:components.auth.RegistrationForm.zaregistrirovatsya_3ca6aeb7')}
                                />

                                {/* Keep email and social registration above the nonessential introduction. */}
                                <View testID="registration-benefits-after-form" style={styles.postFormBenefits}>
                                    <AuthBenefits />
                                </View>
                                {hydrationReady ? <AuthEntryCancel redirect={redirect} disabled={busy} /> : null}
                                </>}
                            </View>
                        </View>
                    </View>
                </ScrollView>
            </View>
        </>
    );
}

/* ---------- styles ---------- */
const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
    bg: {
        // On native `flex: 1` shrinks the content to the viewport, and the lower fields cannot be scrolled to.
        ...Platform.select({ web: { flex: 1 }, default: { flexGrow: 1 } }),
        justifyContent: 'center',
        alignItems: 'center',
    },
    mapBackground: {
        ...StyleSheet.absoluteFill,
        width: '100%',
        height: '100%',
    },
    center: {
        width: '100%',
        maxWidth: 440,
        paddingHorizontal: 16,
        paddingVertical: 24,
    },
    card: {
        padding: 24,
        borderRadius: DESIGN_TOKENS.radii.xl,
        backgroundColor: colors.surface,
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
    inputWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: DESIGN_TOKENS.radii.sm,
        backgroundColor: colors.surface,
        paddingHorizontal: 12,
        marginBottom: 0,
        minHeight: 44,
        ...Platform.select({
            web: {
                transition: 'border-color 0.2s ease',
            },
        }),
    },
    inputWrapError: {
        borderColor: colors.danger,
        borderWidth: 2,
        backgroundColor: colors.dangerSoft,
    },
    input: {
        flex: 1,
        paddingVertical: 10,
        fontSize: 16,
        color: colors.text,
        minHeight: 44,
        ...Platform.select({
            web: {
                outlineStyle: 'none' as TextStyle['outlineStyle'],
            },
        }),
    },
    eyeButton: {
        padding: 4,
        minWidth: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
    },
    err: { color: colors.dangerDark, marginBottom: 6, textAlign: 'left' },
    ok: {
        color: colors.success,
        marginBottom: 20,
        textAlign: 'center',
        fontWeight: 'bold',
        padding: 12,
        borderRadius: 8,
        backgroundColor: colors.successSoft,
        borderLeftWidth: 3,
        borderLeftColor: colors.success,
    },
    msg: {
        marginBottom: 20,
        textAlign: 'center',
        fontSize: 16,
        padding: 12,
        borderRadius: 8,
        fontWeight: '500',
    },
    strengthContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginTop: 6,
    },
    strengthBarBg: {
        flex: 1,
        height: 4,
        borderRadius: 2,
        backgroundColor: colors.border,
        overflow: 'hidden',
    },
    strengthBarFill: {
        height: '100%',
        borderRadius: 2,
        ...Platform.select({
            web: {
                transition: 'width 0.3s ease, background-color 0.3s ease',
            },
        }),
    },
    strengthLabel: {
        fontSize: 11,
        fontWeight: '600',
        minWidth: 56,
        textAlign: 'right',
    },
    socialActions: {
        gap: 12,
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
    loginContainer: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        // Разделитель вопроса и ссылки — отступ раскладки, а не пробел в переводе (#2237).
        columnGap: 4,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 8,
    },
    loginTarget: {
        minWidth: 44,
        minHeight: 44,
        paddingHorizontal: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    postFormBenefits: { marginTop: DESIGN_TOKENS.spacing.lg },
    loginText: {
        fontSize: 14,
        color: colors.textMuted,
    },
    loginLink: {
        fontSize: 14,
        color: colors.primaryText,
        fontWeight: '600',
        textDecorationLine: 'underline',
    },
    btn: {
        backgroundColor: colors.primary,
        borderRadius: DESIGN_TOKENS.radii.lg,
        marginTop: 8,
    },
});
