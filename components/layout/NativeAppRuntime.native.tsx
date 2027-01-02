import { Fragment, useEffect } from 'react';
import { offlineCatalog } from '@/services/offline/offlineCatalog';

import { usePushNotifications } from '@/hooks/usePushNotifications';
import { useIncomingAppLinks } from '@/hooks/useIncomingAppLinks.native';
import { usePrivateShareRetirement } from '@/hooks/usePrivateShareRetirement.native';
import { useResumeActiveQuest } from '@/hooks/useResumeActiveQuest.native';
import BiometricGate from '@/components/layout/BiometricGate';
import OnboardingScreen from '@/components/onboarding/OnboardingScreen';
import AppTelemetryConsentPrompt from '@/components/settings/AppTelemetryConsentPrompt';
import { useAppTelemetryConsent } from '@/hooks/useAppTelemetryConsent';
// Гейт согласия для попыток ответов в квестах — до любого экрана квеста.
import '@/utils/questAnswerTelemetryConsent.native';

export default function NativeAppRuntime() {
  useIncomingAppLinks();
  useEffect(() => { void offlineCatalog.runStartupMaintenance(); }, []);
  usePushNotifications();
  usePrivateShareRetirement();
  // Возврат в квест, если ОС выгрузила приложение посреди прохождения.
  useResumeActiveQuest();
  const telemetryConsent = useAppTelemetryConsent();

  // BiometricGate renders an absolute-fill overlay above app content when armed.
  // Until the telemetry question is answered, its prompt takes the first-run
  // overlay slot; onboarding follows the answer, so the two never stack.
  // All overlays no-op (return null) when not needed, so the home tab stays interactive.
  return (
    <Fragment>
      {telemetryConsent === 'unknown' ? <AppTelemetryConsentPrompt /> : null}
      {telemetryConsent !== null && telemetryConsent !== 'unknown' ? <OnboardingScreen /> : null}
      <BiometricGate />
    </Fragment>
  );
}
