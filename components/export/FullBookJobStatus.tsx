// #2357 F2: статус серверной полной книги — этап, реальные счётчики и действия.
// Процент и ETA не выдумываются: полоса появляется только там, где сервер знает
// ожидаемое число (expected), иначе показывается только сделанное.

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import type { BookExportV2Counter, BookExportV2Job, BookExportV2JobStatus } from '@/api/bookExportApi';
import UIButton from '@/components/ui/Button';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import {
  fullBookErrorCode,
  isFullBookJobActive,
  isFullBookJobDownloadable,
  type FullBookExportController,
} from '@/hooks/useFullBookExport';
import { useThemedColors } from '@/hooks/useTheme';
import { formatDateTime, formatInteger, formatRelativeTime, translate as i18nT } from '@/i18n';
import { formatFileSize } from '@/utils/fileSize';

// #4237: текст отказа действия над заданием книги (создать, повторить,
// отменить). Бэкенд (#4232) ограничивает задания 10 в час: DRF отвечает `429` с
// `Retry-After` (секунды; `ApiError` несёт его сырым в `retryAfterHeader`) и
// телом «Expected available in N seconds». Такой отказ показывается со временем
// повтора, остальные ошибки — текстом экрана. Живёт здесь, а не общим модулем с
// разбором лимита входа (`api/authShared.ts`): общий модуль страниц входа и
// экспорта сборщик вынес бы в новый общий чанк, а отдельный файл сдвинул бы
// номера модулей стартовых чанков, ограниченных бюджетом (#4237).
// DRF ScopedRateThrottle: "Request was throttled. Expected available in 42 seconds."
const DRF_THROTTLE_WAIT = /expected available in\s+(\d+(?:\.\d+)?)\s+second/i
const MINUTE = 60
const HOUR = 60 * MINUTE
// Лимит экспорта — час; сутки — запас против ошибочного заголовка.
const MAX_WAIT_SEC = 24 * HOUR

type RateLimitedError = {
  status?: unknown
  retryAfterHeader?: unknown
  data?: { detail?: unknown } | null
}

/** Секунды повтора: из `Retry-After` (DRF отдаёт секунды), из тела DRF; иначе `null`. */
const retryAfterSeconds = ({ retryAfterHeader, data }: RateLimitedError): number | null => {
  const detail = data?.detail
  const fromBody = typeof detail === 'string' ? DRF_THROTTLE_WAIT.exec(detail)?.[1] : undefined
  for (const value of [retryAfterHeader, fromBody]) {
    const seconds = Number(value)
    if (seconds > 0) return Math.min(Math.ceil(seconds), MAX_WAIT_SEC)
  }
  return null
}

const formatWait = (seconds: number): string =>
  seconds < MINUTE
    ? formatRelativeTime(seconds, 'second', { numeric: 'always' })
    : seconds < HOUR
      ? formatRelativeTime(Math.ceil(seconds / MINUTE), 'minute', { numeric: 'always' })
      : formatRelativeTime(Math.ceil(seconds / HOUR), 'hour', { numeric: 'always' })

/** Отказ по лимиту — со временем повтора (если известно), иначе — `fallback`. */
export const describeBookJobFailure = (error: unknown, fallback: string): string => {
  if ((error as RateLimitedError | null)?.status !== 429) return fallback
  const seconds = retryAfterSeconds(error as RateLimitedError)
  return seconds === null
    ? i18nT('errorsStatic:api.client.tooManyRequests')
    : i18nT('errorsStatic:api.rateLimit.retryIn', { value1: formatWait(seconds) })
}

const statusLabel = (status: BookExportV2JobStatus): string => {
  switch (status) {
    case 'queued':
      return i18nT('export:components.export.FullBookExport.status.queued');
    case 'running':
      return i18nT('export:components.export.FullBookExport.status.running');
    case 'retry_wait':
      return i18nT('export:components.export.FullBookExport.status.retryWait');
    case 'cancel_requested':
      return i18nT('export:components.export.FullBookExport.status.cancelRequested');
    case 'cancelled':
      return i18nT('export:components.export.FullBookExport.status.cancelled');
    case 'done':
      return i18nT('export:components.export.FullBookExport.status.done');
    case 'failed':
      return i18nT('export:components.export.FullBookExport.status.failed');
    case 'expired':
      return i18nT('export:components.export.FullBookExport.status.expired');
    default:
      return i18nT('export:components.export.FullBookExport.stage.unknown');
  }
};

// Среда сборки (#2388, AWS Lambda) добавляет к фазе свои имена: `awaiting_lambda`
// — то же ожидание сборщика, `lambda_<фаза>` — та же фаза. Подпись и полоса
// работают по фазе, чтобы новое имя среды не превращалось в «Обработка».
const stagePhase = (stage: string): string =>
  stage === 'awaiting_lambda' ? 'awaiting_renderer' : stage.replace(/^lambda_/, '');

const stageLabel = (stage: string): string => {
  switch (stagePhase(stage)) {
    case 'queued':
      return i18nT('export:components.export.FullBookExport.stage.queued');
    case 'snapshot':
      return i18nT('export:components.export.FullBookExport.stage.snapshot');
    case 'awaiting_renderer':
      return i18nT('export:components.export.FullBookExport.stage.awaitingRenderer');
    case 'render':
      return i18nT('export:components.export.FullBookExport.stage.render');
    case 'merge':
      return i18nT('export:components.export.FullBookExport.stage.merge');
    case 'verify':
      return i18nT('export:components.export.FullBookExport.stage.verify');
    case 'done':
      return i18nT('export:components.export.FullBookExport.stage.done');
    default:
      return i18nT('export:components.export.FullBookExport.stage.unknown');
  }
};

const failureHint = (job: BookExportV2Job): string => {
  switch (job.error_code) {
    case 'TRAVEL_ACCESS_DENIED':
      return i18nT('export:components.export.FullBookExport.error.accessDenied');
    case 'REVISION_CONFLICT':
      return i18nT('export:components.export.FullBookExport.error.revisionConflict');
    case 'REBUILD_REQUIRED':
      return i18nT('export:components.export.FullBookExport.error.rebuildRequired');
    default:
      return i18nT('export:components.export.FullBookExport.error.failed');
  }
};

const formatCounter = (counter: BookExportV2Counter): string =>
  counter.expected === null
    ? formatInteger(counter.completed)
    : i18nT('export:components.export.FullBookExport.counterOf', {
        value1: formatInteger(counter.completed),
        value2: formatInteger(counter.expected),
      });

// Полоса — только по известному ожидаемому числу текущего этапа.
const progressCounter = (job: BookExportV2Job): BookExportV2Counter | null => {
  const phase = stagePhase(job.stage);
  const counter = phase === 'snapshot' ? job.counters.travels : phase === 'render' ? job.counters.pages : null;
  if (!counter || counter.expected === null || counter.expected <= 0) return null;
  return counter;
};

export type FullBookJobStatusController = Pick<FullBookExportController,
  'job' | 'isJobMissing' | 'isObservingJob' | 'isReconnecting' | 'isCancelling' | 'cancelError' | 'cancel' |
  'isRetrying' | 'retryError' | 'retry' | 'isDownloading' | 'downloadError' | 'download' | 'dismiss'>;

type Props = {
  controller: FullBookJobStatusController;
  dismissLabel?: string;
  showErrorCode?: boolean;
};

function FullBookJobStatus({ controller, dismissLabel, showErrorCode = false }: Props) {
  const colors = useThemedColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { job } = controller;

  if (controller.isJobMissing) {
    return (
      <View style={styles.actions}>
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {i18nT('export:components.export.FullBookExport.jobMissing')}
        </Text>
        <UIButton
          label={dismissLabel ?? i18nT('export:components.export.FullBookExport.dismiss')}
          onPress={controller.dismiss}
          variant="ghost"
          size="sm"
        />
      </View>
    );
  }
  if (!job) return controller.isObservingJob ? (
    <Text style={styles.hint} accessibilityLiveRegion="polite">
      {i18nT(controller.isReconnecting
        ? 'export:components.export.FullBookExport.error.observe'
        : 'export:app.tabs.export.zagruzka_7f1a74fb')}
    </Text>
  ) : null;

  const active = isFullBookJobActive(job);
  const downloadCode = fullBookErrorCode(controller.downloadError);
  const downloadable = isFullBookJobDownloadable(job) && !['JOB_EXPIRED', 'REBUILD_REQUIRED'].includes(downloadCode ?? '');
  const progress = active ? progressCounter(job) : null;
  const ratio = progress ? Math.min(1, progress.completed / (progress.expected as number)) : 0;
  // REBUILD_REQUIRED от retry — окончательный ответ: повтор того же задания
  // невозможен, поэтому кнопка «Повторить» скрывается, а причина видна явно.
  const retryRebuildRequired = fullBookErrorCode(controller.retryError) === 'REBUILD_REQUIRED';
  const canRetry = job.status === 'failed' && job.retryable && job.error_code !== 'REBUILD_REQUIRED' && !retryRebuildRequired;
  const actionError = controller.cancelError || (retryRebuildRequired ? null : controller.retryError);
  const iconName = downloadable ? 'check-circle' : job.status === 'failed' ? 'alert-circle' : active ? 'loader' : 'info';
  const iconColor = downloadable ? colors.success : job.status === 'failed' ? colors.danger : colors.textMuted;
  const sizeBytes = job.download?.size_bytes ?? null;

  return (
    <View style={styles.card} accessibilityLabel={i18nT('export:components.export.FullBookExport.statusRegion')}>
      <View style={styles.headerRow}>
        <Feather name={iconName} size={16} color={iconColor} />
        <Text style={styles.status} accessibilityLiveRegion="polite">
          {active
            ? i18nT('export:components.export.FullBookExport.statusWithStage', {
                value1: statusLabel(job.status),
                value2: stageLabel(job.stage),
              })
            : statusLabel(job.status)}
        </Text>
      </View>

      {progress ? (
        <View
          style={styles.track}
          accessible
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: progress.expected as number, now: progress.completed }}
        >
          <View style={[styles.fill, { width: `${Math.round(ratio * 100)}%` }]} />
        </View>
      ) : null}

      <View style={styles.counters}>
        <Text style={styles.counter}>
          {i18nT('export:components.export.FullBookExport.counter.travels', { value1: formatCounter(job.counters.travels) })}
        </Text>
        <Text style={styles.counter}>
          {i18nT('export:components.export.FullBookExport.counter.photos', {
            value1: formatCounter(job.counters.mediaOccurrences),
          })}
        </Text>
        {job.counters.pages.completed > 0 || job.counters.pages.expected !== null ? (
          <Text style={styles.counter}>
            {i18nT('export:components.export.FullBookExport.counter.pages', { value1: formatCounter(job.counters.pages) })}
          </Text>
        ) : null}
      </View>

      {controller.isReconnecting ? (
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {i18nT('export:components.export.FullBookExport.reconnecting')}
        </Text>
      ) : null}
      {job.status === 'failed' ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {retryRebuildRequired
            ? i18nT('export:components.export.FullBookExport.error.rebuildRequired')
            : failureHint(job)}
        </Text>
      ) : null}
      {showErrorCode && job.status === 'failed' && job.error_code ? (
        <Text style={styles.hint}>{i18nT('export:components.export.BookJob.errorCode', { code: job.error_code })}</Text>
      ) : null}
      {job.status === 'expired' ? (
        <Text style={styles.hint}>{i18nT('export:components.export.FullBookExport.expiredHint')}</Text>
      ) : null}
      {downloadable && job.expires_at ? (
        <Text style={styles.hint}>
          {sizeBytes !== null
            ? i18nT('export:components.export.FullBookExport.readyMeta', {
                value1: formatFileSize(sizeBytes),
                value2: formatDateTime(job.expires_at),
              })
            : i18nT('export:components.export.FullBookExport.readyUntil', { value1: formatDateTime(job.expires_at) })}
        </Text>
      ) : null}
      {actionError ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {describeBookJobFailure(actionError, i18nT('export:components.export.FullBookExport.error.action'))}
        </Text>
      ) : null}
      {controller.downloadError ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {i18nT(downloadCode === 'REBUILD_REQUIRED'
            ? 'export:components.export.FullBookExport.error.rebuildRequired'
            : downloadCode === 'JOB_EXPIRED'
              ? 'export:components.export.FullBookExport.expiredHint'
              : 'export:components.export.FullBookExport.error.download')}
        </Text>
      ) : null}

      <View style={styles.actions}>
        {downloadable ? (
          <UIButton
            label={i18nT('export:components.export.FullBookExport.download')}
            onPress={controller.download}
            loading={controller.isDownloading}
            disabled={controller.isDownloading}
            size="sm"
            icon={<Feather name="download" size={15} color={colors.textOnPrimary} />}
          />
        ) : null}
        {active ? (
          <UIButton
            label={i18nT('export:components.export.FullBookExport.cancel')}
            onPress={controller.cancel}
            loading={controller.isCancelling}
            disabled={controller.isCancelling || job.status === 'cancel_requested'}
            variant="outline"
            size="sm"
          />
        ) : null}
        {canRetry ? (
          <UIButton
            label={i18nT('export:components.export.FullBookExport.retry')}
            onPress={controller.retry}
            loading={controller.isRetrying}
            disabled={controller.isRetrying}
            variant="outline"
            size="sm"
          />
        ) : null}
        {!active ? (
          <UIButton
            label={dismissLabel ?? i18nT('export:components.export.FullBookExport.dismiss')}
            onPress={controller.dismiss}
            variant="ghost"
            size="sm"
          />
        ) : null}
      </View>
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    card: {
      gap: DESIGN_TOKENS.spacing.xs,
      padding: DESIGN_TOKENS.spacing.sm,
      borderRadius: DESIGN_TOKENS.radii.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.xs,
    },
    status: {
      flexShrink: 1,
      color: colors.text,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: '600',
    },
    track: {
      height: 6,
      borderRadius: DESIGN_TOKENS.radii.pill,
      backgroundColor: colors.backgroundSecondary,
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      borderRadius: DESIGN_TOKENS.radii.pill,
      backgroundColor: colors.primary,
    },
    counters: {
      gap: DESIGN_TOKENS.spacing.xxs,
    },
    counter: {
      color: colors.textMuted,
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
    },
    hint: {
      color: colors.textMuted,
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
    },
    error: {
      color: colors.danger,
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
    },
    actions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: DESIGN_TOKENS.spacing.xs,
    },
  });

export default React.memo(FullBookJobStatus);
