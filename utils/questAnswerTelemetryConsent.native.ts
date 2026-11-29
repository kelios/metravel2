// Гейт согласия для попыток ответов в квестах — только native (iOS и Android).
// Решение владельца 29.11.2026: попытки — аналитика трения, они идут по тому же
// согласию «Помогать улучшать приложение?», что события и отчёты о сбоях
// (utils/appTelemetry). Проверка ответа от них не зависит.
//
// Модуль импортирует native-точка старта (components/layout/NativeAppRuntime.native.tsx),
// поэтому гейт стоит до любого экрана квеста. Пары для web нет: на web
// utils/questAnswerTelemetry.ts работает по прежнему контракту, а его граф
// модулей не меняется.

import {
  getAppTelemetryConsent,
  getAppTelemetryConsentSnapshot,
  isAppTelemetryCollectionAllowed,
  registerTelemetryConsentHooks,
} from '@/utils/appTelemetry'
import {
  clearQuestAnswerTelemetry,
  flushQuestAnswerAttempts,
  installQuestAttemptConsentGate,
} from '@/utils/questAnswerTelemetry'

const consentHooks = {
  // «Нет» стирает очередь, сессию прохождения и карантин.
  onDenied: () => clearQuestAnswerTelemetry(),
  // «Да» досылает накопленное до ответа.
  onGranted: () => flushQuestAnswerAttempts(),
}

/**
 * Ставит гейт и подписки. При старте с уже сохранённым «Нет» (в том числе
 * '0' из 1.0.5 после миграции) стирает остатки очереди квестов.
 */
export function installQuestAnswerTelemetryConsent(): Promise<void> {
  installQuestAttemptConsentGate({
    read: () => getAppTelemetryConsentSnapshot() ?? getAppTelemetryConsent(),
    isSendAllowed: isAppTelemetryCollectionAllowed,
    isDenied: () => getAppTelemetryConsentSnapshot() === 'denied',
  })
  registerTelemetryConsentHooks(consentHooks)
  return getAppTelemetryConsent()
    .then((consent) => (consent === 'denied' ? clearQuestAnswerTelemetry() : undefined))
    .catch(() => undefined)
}

void installQuestAnswerTelemetryConsent()
