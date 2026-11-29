// Ответ на запрос «Помогать улучшать приложение?» для native UI: запрос при
// запуске и выключатель в настройках читают одно состояние из utils/appTelemetry.
// Импортируется только native-файлами: на web телеметрии приложения нет.

import { useEffect, useSyncExternalStore } from 'react'

import {
  getAppTelemetryConsent,
  getAppTelemetryConsentSnapshot,
  subscribeAppTelemetryConsent,
  type AppTelemetryConsent,
} from '@/utils/appTelemetry'

/** null — хранилище ещё не прочитано. */
export function useAppTelemetryConsent(): AppTelemetryConsent | null {
  const consent = useSyncExternalStore(
    subscribeAppTelemetryConsent,
    getAppTelemetryConsentSnapshot,
    getAppTelemetryConsentSnapshot,
  )
  useEffect(() => {
    void getAppTelemetryConsent()
  }, [])
  return consent
}
