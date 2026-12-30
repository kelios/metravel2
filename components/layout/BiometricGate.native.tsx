// Native cold-start gate (#2142, #5304). An opaque native modal prevents
// touches and accessibility navigation to the underlying mounted router tree.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import LaunchCover from '@/components/layout/LaunchCover';
import { isBiometricGateLaunchSettled, resolveBiometricGateView, type BiometricGatePhase, type BiometricGateSession } from '@/components/layout/biometricGateModel';
import { useThemedColors } from '@/hooks/useTheme';
import { useBiometricAuth } from '@/hooks/useBiometricAuth';
import { useAuth } from '@/context/AuthContext';
import { useLaunchReadinessStore } from '@/stores/launchReadinessStore';
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope';
import { useTranslation } from '@/i18n/LocaleProvider';

const PROMPT_RECOVERY_MS = 12000;
const preventHardwareBack = () => {};
type Activation = { key: string; autoPrompted: boolean };
type Prompt = { activation: Activation; retired?: boolean; timer: ReturnType<typeof setTimeout> | null };

export default function BiometricGate() {
  const { t } = useTranslation();
  const colors = useThemedColors();
  const { isAuthenticated, authReady, logout, checkAuthentication } = useAuth();
  const { preference, hardware, authenticate, recheck } = useBiometricAuth();
  const scopeKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope);
  const session: BiometricGateSession = !authReady || !scopeKey ? 'unknown' : isAuthenticated ? 'authenticated' : 'guest';
  const failsafeExpired = useLaunchReadinessStore(s => s.failsafeExpired);
  const markLaunchConditionReady = useLaunchReadinessStore(s => s.markLaunchConditionReady);
  const [launchResolved, setLaunchResolved] = useState(false);
  const [attempt, setAttempt] = useState<{ activation: Activation; phase: BiometricGatePhase } | null>(null);
  const activationRef = useRef<Activation | null>(null);
  const mountedRef = useRef(true);
  const promptRef = useRef<Prompt | null>(null);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [timedOut, setTimedOut] = useState<Prompt | null>(null);
  const recoveringRef = useRef(false);
  const [recovering, setRecovering] = useState(false);
  const logoutRef = useRef(false);
  const [logoutStatus, setLogoutStatus] = useState<'idle' | 'pending' | 'failed'>('idle');
  const logoutPending = logoutStatus === 'pending';

  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (promptRef.current?.timer) clearTimeout(promptRef.current.timer);
      // Do not release the OS prompt lease before the native promise settles.
      // The hook keeps it across component instances.
    };
  }, []);
  useLayoutEffect(() => {
    if (!scopeKey) { activationRef.current = null; return; }
    const activation: Activation = { key: scopeKey, autoPrompted: false };
    activationRef.current = activation;
    setAttempt({ activation, phase: 'idle' });
    return () => { if (activationRef.current === activation) activationRef.current = null; };
  }, [scopeKey]);

  const runAuth = useCallback(async () => {
    const activation = activationRef.current;
    if (!activation || promptRef.current || session !== 'authenticated' || preference !== 'enabled' || hardware !== 'ready' ||
      getCatalogMatchScopeKey() !== activation.key) return;
    activation.autoPrompted = true;
    const current: Prompt = { activation, timer: null };
    promptRef.current = current;
    setPrompt(current);
    setTimedOut(null);
    setAttempt({ activation, phase: 'prompting' });
    current.timer = setTimeout(() => {
      if (mountedRef.current && promptRef.current === current) setTimedOut(current);
    }, PROMPT_RECOVERY_MS);
    let ok = false;
    try {
      ok = await authenticate(t('navigation:components.layout.BiometricGate.razblokiruyte_metravel_e8f80743'));
    } catch { /* same recovery as cancellation */ }
    finally {
      if (current.timer) clearTimeout(current.timer);
      if (promptRef.current === current) promptRef.current = null;
      if (mountedRef.current) {
        setPrompt(previous => previous === current ? null : previous);
        setTimedOut(previous => previous === current ? null : previous);
        // A→B→A, logout, credential refresh or StrictMode retirement cannot
        // accept a previous activation's successful OS answer.
        if (!current.retired && activationRef.current === activation && getCatalogMatchScopeKey() === activation.key) {
          setAttempt({ activation, phase: ok ? 'unlocked' : 'failed' });
          if (ok) setLaunchResolved(true);
        }
      }
    }
  }, [authenticate, hardware, preference, session, t]);

  const phase = attempt && attempt.activation === activationRef.current && attempt.activation.key === scopeKey ? attempt.phase : 'idle';
  // The root toast sits behind this modal. Keep its controls available and
  // never auto-prompt on the new scope published after an unsuccessful logout.
  const view = logoutStatus !== 'idle' ? 'locked' : resolveBiometricGateView({ phase, session, preference, hardware, failsafeExpired,
    launchResolved, promptTimedOut: prompt !== null && timedOut === prompt,
    otherPromptInFlight: prompt !== null && prompt.activation !== activationRef.current });

  useEffect(() => {
    if (view === 'open' && !launchResolved && session !== 'unknown' && getCatalogMatchScopeKey() === scopeKey) setLaunchResolved(true);
    if (view === 'prompting' && phase === 'idle' && !promptRef.current && activationRef.current && !activationRef.current.autoPrompted) void runAuth();
    if (isBiometricGateLaunchSettled(view)) markLaunchConditionReady('biometricGate');
  }, [view, phase, session, launchResolved, scopeKey, runAuth, markLaunchConditionReady]);

  const retry = useCallback(async () => {
    if (promptRef.current || recoveringRef.current || logoutRef.current) return;
    setLogoutStatus('idle');
    if (session === 'authenticated' && preference === 'enabled' && hardware === 'ready') { await runAuth(); return; }
    recoveringRef.current = true;
    setRecovering(true);
    try {
      await Promise.all([recheck(), session === 'unknown' ? checkAuthentication() : Promise.resolve()]);
    } catch { /* remain securely locked with retry/logout */ }
    finally { recoveringRef.current = false; if (mountedRef.current) setRecovering(false); }
  }, [checkAuthentication, hardware, preference, recheck, runAuth, session]);
  const leave = useCallback(async () => {
    if (logoutRef.current) return;
    logoutRef.current = true;
    if (promptRef.current) promptRef.current.retired = true;
    setLogoutStatus('pending');
    let complete = false;
    try { complete = await logout({ inlineFailure: true }); } catch { /* allow another attempt */ }
    finally {
      logoutRef.current = false;
      if (mountedRef.current) setLogoutStatus(complete ? 'idle' : 'failed');
    }
  }, [logout]);

  if (view === 'open') return null;
  const styles = createStyles(colors);
  const canPrompt = session === 'authenticated' && preference === 'enabled' && hardware === 'ready';
  const retryLogout = logoutStatus === 'failed' && !canPrompt;
  return (
    <Modal testID="biometric-native-modal" visible animationType="none" transparent={false} presentationStyle="fullScreen" onRequestClose={preventHardwareBack}>
      <View style={styles.modal} accessibilityViewIsModal importantForAccessibility="yes" testID="biometric-modal">
        {view === 'pending' || view === 'prompting' ? <LaunchCover /> : (
          <View style={styles.overlay} pointerEvents="auto">
            <View style={styles.card}>
              <Feather name="lock" size={48} color={colors.primaryDark} />
              <Text style={styles.title} accessibilityRole="header">{t('navigation:components.layout.BiometricGate.metravel_zablokirovan_8dcb0074')}</Text>
              <Text style={styles.subtitle} accessibilityLiveRegion="polite">
                {logoutStatus === 'failed' ? t('errorsStatic:api.auth.cleanupIncomplete')
                  : canPrompt ? t('navigation:components.layout.BiometricGate.podtverdite_vhod_s_pomoschyu_biometrii_chtob_3fa03608')
                  : t('errors:utils.userFriendlyErrors.proizoshla_oshibka_poprobuyte_esche_raz_ili__2a263152')}
              </Text>
              <ButtonGroup align="center" style={styles.actions}>
                {!retryLogout && (
                  <Button label={t('navigation:components.layout.BiometricGate.vyyti_iz_akkaunta_22641000')}
                    onPress={() => void leave()} disabled={logoutPending} variant="ghost" />
                )}
                <Button label={canPrompt ? t('navigation:components.layout.BiometricGate.razblokirovat_f1634eec')
                  : t('errors:app.error.poprobovat_snova_86f28e83')}
                  onPress={() => void (retryLogout ? leave() : retry())}
                  disabled={logoutPending || (!retryLogout && (Boolean(prompt) || recovering))} variant="primary"
                  icon={!retryLogout ? <Feather name="unlock" size={18} color={colors.textOnPrimary} /> : undefined} />
              </ButtonGroup>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    modal: { flex: 1, backgroundColor: colors.background },
    overlay: {
      ...StyleSheet.absoluteFill,
      zIndex: 9999,
      elevation: 9999,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 24,
      backgroundColor: colors.background,
    },
    card: {
      width: '100%',
      maxWidth: 360,
      alignItems: 'center',
      gap: 12,
      paddingVertical: 28,
    },
    title: {
      color: colors.text,
      fontSize: 20,
      fontWeight: '900',
      textAlign: 'center',
    },
    subtitle: {
      color: colors.textMuted,
      fontSize: 15,
      lineHeight: 22,
      textAlign: 'center',
    },
    actions: {
      marginTop: 12,
    },
  });
