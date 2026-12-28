import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Text,
  View,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import type { createSettingsStyles } from '@/components/screens/settings/settings.styles';
import { useTranslation } from '@/i18n/LocaleProvider';
import type { useThemedColors } from '@/hooks/useTheme';
import {
  activatePushRegistrationSession,
  getPushRegistrationResult,
  requestAndRegisterPushNotifications,
  retryPendingPushRegistration,
  subscribePushRegistration,
  syncPushRegistration,
  type PushRegistrationResult,
} from '@/services/pushRegistration.native';
import { openSystemSettings } from '@/utils/externalLinks';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { checkLocalNotification, type LocalNotificationCheck } from '@/services/notifications';
import { getVerifiedOwnerSession, useVerifiedOwnerSession } from '@/utils/verifiedOwnerSession';
import PushPreferenceCategories from './PushPreferenceCategories.native';

type Styles = ReturnType<typeof createSettingsStyles>;
type Colors = ReturnType<typeof useThemedColors>;

interface NotificationSettingsSectionProps {
  styles: Styles;
  colors: Colors;
}

export default function NotificationSettingsSection(props: NotificationSettingsSectionProps) {
  const session = useVerifiedOwnerSession();
  return session ? <NotificationSettings key={session} {...props} session={session} /> : null;
}

function NotificationSettings({ styles, colors, session }: NotificationSettingsSectionProps & { session: string }) {
  const { t } = useTranslation();
  const [result, setResult] = useState<PushRegistrationResult>(getPushRegistrationResult);
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<LocalNotificationCheck | null>(null);
  const current = useCallback(() => session === getVerifiedOwnerSession(), [session]);

  useEffect(() => {
    if (!current()) return;
    activatePushRegistrationSession(session);
    const unsubscribe = subscribePushRegistration(setResult);
    setResult(getPushRegistrationResult());
    void syncPushRegistration();
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && current()) {
        setCheck(null);
        void syncPushRegistration();
      }
    });
    return () => {
      unsubscribe();
      appStateSubscription.remove();
    };
  }, [session, current]);

  const handleAction = useCallback(async () => {
    if (!current()) return;
    if (result.status === 'denied' || check === 'denied') {
      await openSystemSettings();
      return;
    }
    if (result.status === 'notDetermined') await requestAndRegisterPushNotifications();
    else await retryPendingPushRegistration();
  }, [result.status, check, current]);

  const handleTest = useCallback(async () => {
    if (!current()) return;
    setChecking(true);
    setCheck(null);
    const next = await checkLocalNotification(current);
    if (!current()) return;
    setChecking(false);
    setCheck(next);
  }, [current]);

  const copy = {
    enabled: {
      title: t('profile:components.settings.NotificationSettingsSection.enabledTitle'),
      meta: t('profile:components.settings.NotificationSettingsSection.enabledMeta'),
    },
    provisional: {
      title: t('profile:components.settings.NotificationSettingsSection.provisionalTitle'),
      meta: t('profile:components.settings.NotificationSettingsSection.provisionalMeta'),
    },
    notDetermined: {
      title: t('profile:components.settings.NotificationSettingsSection.notDeterminedTitle'),
      meta: t('profile:components.settings.NotificationSettingsSection.notDeterminedMeta'),
    },
    denied: {
      title: t('profile:components.settings.NotificationSettingsSection.deniedTitle'),
      meta: t('profile:components.settings.NotificationSettingsSection.deniedMeta'),
    },
    unavailable: {
      title: t('profile:components.settings.NotificationSettingsSection.unavailableTitle'),
      meta: t('profile:components.settings.NotificationSettingsSection.unavailableMeta'),
    },
    syncing: {
      title: t('profile:components.settings.NotificationSettingsSection.syncingTitle'),
      meta: t('profile:components.settings.NotificationSettingsSection.syncingMeta'),
    },
    offline: {
      title: t('profile:components.settings.NotificationSettingsSection.offlineTitle'),
      meta: t('profile:components.settings.NotificationSettingsSection.offlineMeta'),
    },
  }[check === 'denied' ? 'denied' : result.status];

  const canTest = check !== 'denied' && (result.permission === 'enabled' || result.permission === 'provisional');
  const feedback = check === 'accepted' ? t('profile:components.settings.NotificationSettingsSection.testAccepted')
    : check === 'limited' ? t('profile:components.settings.NotificationSettingsSection.testLimited')
    : check === 'unavailable' ? t('profile:components.settings.NotificationSettingsSection.testFailed') : null;
  const actionLabel = result.status === 'notDetermined'
    ? t('profile:components.settings.NotificationSettingsSection.enableAction')
    : result.status === 'denied' || check === 'denied'
      ? t('profile:components.settings.NotificationSettingsSection.openSettingsAction')
      : result.status === 'offline' || result.status === 'unavailable'
        ? t('profile:components.settings.NotificationSettingsSection.retryAction')
        : null;

  return (
    <>
      <Text style={styles.sectionTitle}>
        {t('profile:components.settings.NotificationSettingsSection.sectionTitle')}
      </Text>
      <View style={styles.card} testID="notification-settings-section">
        <View style={styles.cardRow}>
          <View style={styles.cardIcon}>
            <Feather name="bell" size={18} color={colors.primaryDark} />
          </View>
          <View style={styles.cardText} accessibilityLiveRegion="polite">
            <Text style={styles.cardTitle}>{copy.title}</Text>
            <Text style={styles.cardMeta}>{copy.meta}</Text>
          </View>
          {result.status === 'syncing' ? (
            <ActivityIndicator
              color={colors.primaryDark}
              accessibilityLabel={t('profile:components.settings.NotificationSettingsSection.syncingA11y')}
            />
          ) : null}
        </View>

        {canTest && (
          <Text style={styles.cardMeta}>{t('profile:components.settings.NotificationSettingsSection.testHint')}</Text>
        )}
        <ButtonGroup size="sm">
          {canTest && (
            <Button
              label={t('profile:components.settings.NotificationSettingsSection.testAction')}
              accessibilityLabel={t('profile:components.settings.NotificationSettingsSection.testA11y')}
              variant={actionLabel ? 'secondary' : 'primary'}
              loading={checking}
              disabled={result.status === 'syncing' || checking}
              onPress={handleTest}
            />
          )}
          {actionLabel && (
            <Button label={actionLabel} variant="primary" disabled={checking} onPress={handleAction} />
          )}
        </ButtonGroup>
        {feedback && (
          <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.cardMeta}>{feedback}</Text>
        )}
      </View>
      <PushPreferenceCategories styles={styles} colors={colors} />
    </>
  );
}
