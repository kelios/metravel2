import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Image } from 'react-native';
import { Button as PaperButton, Card } from '@/ui/paper';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { Heading } from '@/components/ui/Typography';
import { useIsFocused, useRouter } from 'expo-router';
import { confirmAccount } from '@/api/auth';
import { useAuth } from '@/context/AuthContext';
import { beginAccountConfirmationPublication } from '@/stores/authStore';
import { useThemedColors } from '@/hooks/useTheme';
import { useSecretLinkParam } from '@/hooks/useSecretLinkParam';
import InstantSEO from '@/components/seo/LazyInstantSEO';
import { buildCanonicalUrl } from '@/utils/seo';
import { useTranslation } from '@/i18n/LocaleProvider';
import { queueAnalyticsEvent } from '@/utils/analytics'
import { parseQuestHandoff } from '@/utils/questGuestHandoff'
import { staticRouteMetadata } from '@/utils/seoRoutes/routeMetadata'
import { describeRateLimit, getRetryAfterSeconds, isRateLimitedError } from '@/api/authShared'
import { showToast } from '@/utils/toast'

// Сервер не сообщил `Retry-After`: окно лимита подтверждения — минута.
const RATE_LIMIT_FALLBACK_WAIT_SEC = 60
// Пояснение к установке пароля длиннее обычного тоста: его читают уже на форме.
const PASSWORD_SETUP_NOTICE_MS = 9000


export default function AccountConfirmation() {
    const { t } = useTranslation();
    const [loading, setLoading] = useState(false);
    // `passwordSetupToken` — исход 202 (#4242): ссылка активации уже израсходована,
    // поэтому токен установки пароля держим, пока пользователь не перешёл к форме.
    const [result, setResult] = useState<{ hash: string; error: string | null; passwordSetupToken?: string; invalidLink?: boolean } | null>(null);
    const isFocused = useIsFocused();
    const colors = useThemedColors();
    const styles = useMemo(() => createStyles(colors), [colors]);

    // Секрет уходит из адресной строки сразу после посадки (#2145).
    const hash = useSecretLinkParam('/accountconfirmation', 'hash');
    const router = useRouter();
    const { applyConfirmedAccountSession } = useAuth();
    const requestInFlight = useRef(false);
    const activeHash = useRef<string | null>(null);

    useEffect(() => {
        activeHash.current = isFocused ? hash : null;
        return () => { activeHash.current = null; };
    }, [hash, isFocused]);

    const retryUnlockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => () => {
        if (retryUnlockTimer.current) clearTimeout(retryUnlockTimer.current);
    }, []);
    const scheduleRetryUnlock = (approvedHash: string, retryAfterSec: number | null) => {
        if (retryUnlockTimer.current) clearTimeout(retryUnlockTimer.current);
        retryUnlockTimer.current = setTimeout(() => {
            retryUnlockTimer.current = null;
            setResult((current) => (current?.hash === approvedHash ? null : current));
        }, (retryAfterSec ?? RATE_LIMIT_FALLBACK_WAIT_SEC) * 1000);
    };

    const openPasswordSetup = (passwordSetupToken: string) => {
        router.replace({
            pathname: '/set-password',
            params: { password_reset_token: passwordSetupToken },
        });
    };

    const confirm = async (approvedHash: string) => {
        if (requestInFlight.current || result?.hash === approvedHash) return;
        const publication = beginAccountConfirmationPublication();
        if (!publication) {
            void showToast({ type: 'error', text1: t('authStatic:accountConfirmation.failed', { details: '' }) });
            return;
        }
        requestInFlight.current = true;
        setLoading(true);
        let published = false;
        try {
            await publication.prepare();
            const response = await confirmAccount(approvedHash, publication.isCurrent);
            if (!publication.isCurrent()) throw new Error(t('authStatic:accountConfirmation.failed', { details: '' }));
            // #4242: ссылку открыли не там, где регистрировались — сессии нет,
            // аккаунт ещё не активирован, пароль регистранта сброшен: владелец
            // почты задаёт пароль сам. Токен уходит в обычную ссылку установки
            // пароля, а её экран сразу убирает его из адресной строки
            // (`useSecretLinkParam`). Ушедшему с экрана остаются пояснение и кнопка.
            const passwordSetupToken = response.code === 'password_setup_required'
                ? response.password_reset_token?.trim()
                : '';
            if (passwordSetupToken) {
                setResult({ hash: approvedHash, error: null, passwordSetupToken });
                if (activeHash.current === approvedHash) {
                    void showToast({
                        type: 'info',
                        text1: t('authStatic:accountConfirmation.passwordSetupRequired'),
                        visibilityTime: PASSWORD_SETUP_NOTICE_MS,
                    });
                    openPasswordSetup(passwordSetupToken);
                }
                return;
            }

            const confirmedUserId = response.userId;
            if ((!response.userToken && !response.cookieSession) || confirmedUserId == null || String(confirmedUserId).trim() === '') {
                setResult({
                    hash: approvedHash,
                    error: response.invalidLink === true
                        ? t('auth:app.tabs.accountconfirmation.ssylka_podtverzhdeniya_nedeystvitelna_ili_us_529ee053')
                        : t('authStatic:accountConfirmation.failed', { details: '' }),
                    invalidLink: response.invalidLink === true,
                });
                return;
            }

            // The approved request can install credentials even if the route
            // changes while it runs. Keep the app identity in sync either way.
            applyConfirmedAccountSession({ userId: confirmedUserId, userName: response.userName });
            published = true;
            if (!(await publication.finish(true))) throw new Error(t('authStatic:accountConfirmation.failed', { details: '' }));
            setResult({ hash: approvedHash, error: null });
            const questHandoff = parseQuestHandoff(response.quest_handoff);
            if (questHandoff) {
                queueAnalyticsEvent('quest_guest_progress_migrated', {
                    quest_id: questHandoff.questId,
                    answered: questHandoff.answered,
                    source: 'server_handoff',
                });
            }
            if (activeHash.current === approvedHash) {
                router.replace((questHandoff?.redirectPath ?? '/') as never);
            }
        } catch (error) {
            if (isRateLimitedError(error)) {
                // #4237: лимит попыток (5 в минуту) — не «ссылка неверна». Время
                // повтора из `Retry-After` показываем, а кнопка подтверждения
                // возвращается сама, когда это время прошло; раньше — нет.
                const retryAfterSec = getRetryAfterSeconds(error);
                setResult({ hash: approvedHash, error: describeRateLimit(retryAfterSec) });
                scheduleRetryUnlock(approvedHash, retryAfterSec);
                return;
            }
            setResult({
                hash: approvedHash,
                error: t('authStatic:accountConfirmation.error', { details: error instanceof Error ? error.message : '' }),
            });
        } finally {
            await publication.finish(published);
            requestInFlight.current = false;
            setLoading(false);
        }
    };

    const currentError = hash === ''
        ? t('auth:app.tabs.accountconfirmation.ssylka_podtverzhdeniya_nedeystvitelna_ili_us_529ee053')
        : hash === result?.hash ? result.error : null;
    const needsActivationHelp = hash === '' || (hash === result?.hash && result.invalidLink === true);
    const pendingPasswordSetupToken = hash === result?.hash ? result.passwordSetupToken : undefined;

    return (
        <View style={styles.container}>
            {isFocused && (
                <InstantSEO
                    headKey="account-confirmation"
                    title={t('auth:app.tabs.accountconfirmation.podtverzhdenie_akkaunta_metravel_61934574')}
                    description={t('auth:app.tabs.accountconfirmation.podtverzhdenie_uchetnoy_zapisi_0b22626c')}
                    canonical={buildCanonicalUrl('/accountconfirmation')}
                    robots="noindex, nofollow"
                />
            )}
            <Image
                source={require('@/assets/images/media/slider/about.jpg')}
                style={styles.backgroundImage}
                resizeMode="cover"
            />
            <View style={styles.backgroundScrim} />
            <View style={styles.contentContainer}>
                <Card style={styles.card}>
                    <Heading level={1} align="center" style={{ marginBottom: 12 }}>{t('auth:app.tabs.accountconfirmation.podtverzhdenie_uchetnoy_zapisi_0b22626c')}</Heading>
                    {hash === null || loading ? (
                        <ActivityIndicator size="large" color={colors.primaryDark} />
                    ) : currentError ? (
                        <View>
                            <Text style={styles.errorText}>{currentError}</Text>
                            {needsActivationHelp ? (
                                <>
                                    <Text style={styles.confirmationText}>{t('authStatic:accountConfirmation.expiredLinkHelp')}</Text>
                                    <ButtonGroup align="center" testID="activation-error-actions">
                                        <Button
                                            variant="secondary"
                                            label={t('authStatic:accountConfirmation.loginToRenew')}
                                            onPress={() => router.replace('/login')}
                                            testID="activation-help-login"
                                        />
                                        <Button
                                            variant="primary"
                                            label={t('auth:app.tabs.accountconfirmation.na_glavnuyu_80e75d20')}
                                            onPress={() => router.replace('/')}
                                        />
                                    </ButtonGroup>
                                </>
                            ) : (
                                <PaperButton
                                    mode="contained"
                                    onPress={() => router.replace('/')}
                                    style={styles.button}
                                    contentStyle={styles.buttonContent}
                                >
                                    {t('auth:app.tabs.accountconfirmation.na_glavnuyu_80e75d20')}
                                </PaperButton>
                            )}
                        </View>
                    ) : hash && hash !== result?.hash ? (
                        <View>
                            <Text style={styles.confirmationText}>{t('authStatic:accountConfirmation.signInNotice')}</Text>
                            <PaperButton
                                mode="contained"
                                onPress={() => void confirm(hash)}
                                style={styles.button}
                                contentStyle={styles.buttonContent}
                            >
                                {t('authStatic:accountConfirmation.confirmAndSignIn')}
                            </PaperButton>
                        </View>
                    ) : pendingPasswordSetupToken ? (
                        <View>
                            <Text style={styles.confirmationText}>{t('authStatic:accountConfirmation.passwordSetupRequired')}</Text>
                            <PaperButton
                                mode="contained"
                                onPress={() => openPasswordSetup(pendingPasswordSetupToken)}
                                style={styles.button}
                                contentStyle={styles.buttonContent}
                            >
                                {t('authStatic:accountConfirmation.setPassword')}
                            </PaperButton>
                        </View>
                    ) : (
                        <Text style={styles.successText}>{t('auth:app.tabs.accountconfirmation.uchetnaya_zapis_uspeshno_podtverzhdena_cf1db801')}</Text>
                    )}
                </Card>
            </View>
        </View>
    );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: colors.background,
    },
    backgroundImage: {
        width: '100%',
        height: '100%',
        position: 'absolute',
        top: 0,
        left: 0,
    },
    backgroundScrim: {
        ...StyleSheet.absoluteFill,
        backgroundColor: 'rgba(0,0,0,0.45)',
    },
    contentContainer: {
        width: '90%',
        maxWidth: 480,
        position: 'absolute',
        top: '30%',
        alignItems: 'center',
    },
    card: {
        width: '100%',
        padding: 20,
        borderRadius: 8,
        backgroundColor: colors.surface,
        ...colors.shadows.medium,
    },
    confirmationText: {
        color: colors.text,
        marginBottom: 20,
        textAlign: 'center',
    },
    errorText: {
        color: colors.dangerDark,
        marginBottom: 20,
        textAlign: 'center',
    },
    successText: {
        color: colors.success,
        marginBottom: 20,
        textAlign: 'center',
        fontWeight: 'bold',
    },
    button: {
        backgroundColor: colors.primary,
        borderRadius: 5,
    },
    buttonContent: {
        paddingVertical: 10,
    },
});

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); значения — общая таблица
// utils/seoRoutes/staticRoutes.js, та же, что у SSG-генератора.
export function generateMetadata() {
  return staticRouteMetadata('/accountconfirmation')
}
