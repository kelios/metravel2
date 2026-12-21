// Очередь сообщений читателей о доступе к точкам статей (#4357, бэкенд #4415).
// Показывается на экране администратора; кто вправе её видеть, решает сервер:
// 401/403 скрывают панель, 404 — приём выключен флагом, панели тоже нет.
// Решение «Проверено»/«Отклонить» только меняет статус записи: статья не правится.

import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  fetchTravelPointAccessContext,
  fetchTravelPointAccessQueue,
  resolveTravelPointAccessReport,
  travelPointAccessQueueKeys,
  type TravelPointAccessDecision,
  type TravelPointAccessQueueRow,
} from '@/api/travelPointAccessReportQueue'
import AppStatsSection from '@/components/admin/appStats/AppStatsSection'
import Button from '@/components/ui/Button'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { formatDate, formatDateTime, formatInteger, translate as i18nT } from '@/i18n'
import { readRetryOnce } from '@/utils/queryRetryPolicy'
import { buildTravelPathFromTravel } from '@/utils/routePaths'

const CONTEXT_STALE_MS = 10 * 60 * 1000

const issueLabel = (issue: TravelPointAccessQueueRow['issue']) => {
  switch (issue) {
    case 'closed':
      return i18nT('appStatsStatic:pointAccess.issueClosed')
    case 'access_unclear':
      return i18nT('appStatsStatic:pointAccess.issueAccessUnclear')
    case 'missing_sign':
      return i18nT('appStatsStatic:pointAccess.issueMissingSign')
  }
}

const observationLabel = (row: TravelPointAccessQueueRow) => {
  const [year, month, day] = row.observationDate.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return row.observationPrecision === 'day'
    ? formatDate(date, { dateStyle: 'long' })
    : formatDate(date, { month: 'long', year: 'numeric' })
}

export default function TravelPointAccessQueuePanel() {
  const colors = useThemedColors()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [notice, setNotice] = useState<'already' | 'failed' | null>(null)
  const queue = useQuery({
    queryKey: travelPointAccessQueueKeys.page(page),
    queryFn: ({ signal }) => fetchTravelPointAccessQueue(page, signal),
    retry: readRetryOnce,
  })
  const resolve = useMutation({
    mutationFn: ({ id, decision }: { id: number; decision: TravelPointAccessDecision }) =>
      resolveTravelPointAccessReport(id, decision),
    onSuccess: (resolved) => {
      setNotice(resolved ? null : 'already')
      void queryClient.invalidateQueries({ queryKey: travelPointAccessQueueKeys.all() })
    },
    onError: () => setNotice('failed'),
  })

  // DRF отвечает 404 и на номер страницы за концом очереди: последнюю запись
  // страницы 2 разобрали — это не «приём выключен», а возврат к первой странице.
  const pageOutOfRange = page > 1 && queue.data?.access === 'disabled'
  useEffect(() => {
    if (pageOutOfRange) setPage(1)
  }, [pageOutOfRange])

  const data = pageOutOfRange ? undefined : queue.data
  if (data && data.access !== 'granted') return null
  if (!data && !queue.isError) {
    return (
      <AppStatsSection testID="travel-point-access-queue-loading" title={i18nT('appStatsStatic:pointAccess.title')}>
        <Text style={{ color: colors.textMuted }}>{i18nT('appStatsStatic:pointAccess.loading')}</Text>
      </AppStatsSection>
    )
  }
  if (!data) {
    return (
      <AppStatsSection testID="travel-point-access-queue-error" title={i18nT('appStatsStatic:pointAccess.title')}>
        <Text style={{ color: colors.danger }}>{i18nT('appStatsStatic:pointAccess.loadFailed')}</Text>
        <Button
          label={i18nT('appStatsStatic:states.retry')}
          onPress={() => void queue.refetch()}
          variant="secondary"
          size="sm"
          style={styles.alignStart}
          testID="travel-point-access-queue-retry"
        />
      </AppStatsSection>
    )
  }

  return (
    <AppStatsSection testID="travel-point-access-queue" title={i18nT('appStatsStatic:pointAccess.title')}>
      <Text style={{ color: colors.textMuted }}>
        {data.count > 0
          ? i18nT('appStatsStatic:pointAccess.pending', { value1: formatInteger(data.count) })
          : i18nT('appStatsStatic:pointAccess.empty')}
      </Text>
      {notice ? (
        <Text style={{ color: notice === 'failed' ? colors.danger : colors.textMuted }} accessibilityRole="alert">
          {notice === 'failed'
            ? i18nT('appStatsStatic:pointAccess.resolveFailed')
            : i18nT('appStatsStatic:pointAccess.alreadyResolved')}
        </Text>
      ) : null}
      {data.rows.map((row) => (
        <QueueRow
          key={row.id}
          row={row}
          pendingDecision={resolve.isPending && resolve.variables?.id === row.id ? resolve.variables.decision : null}
          disabled={resolve.isPending}
          onResolve={(decision) => resolve.mutate({ id: row.id, decision })}
        />
      ))}
      {data.previousPage || data.nextPage ? (
        <View style={styles.actions}>
          {data.previousPage ? (
            <Button
              label={i18nT('appStatsStatic:pointAccess.previousPage')}
              onPress={() => setPage(data.previousPage ?? 1)}
              variant="ghost"
              size="sm"
              testID="travel-point-access-queue-previous"
            />
          ) : null}
          {data.nextPage ? (
            <Button
              label={i18nT('appStatsStatic:pointAccess.nextPage')}
              onPress={() => setPage(data.nextPage ?? page)}
              variant="ghost"
              size="sm"
              testID="travel-point-access-queue-next"
            />
          ) : null}
        </View>
      ) : null}
    </AppStatsSection>
  )
}

function QueueRow({
  row,
  pendingDecision,
  disabled,
  onResolve,
}: {
  row: TravelPointAccessQueueRow
  pendingDecision: TravelPointAccessDecision | null
  disabled: boolean
  onResolve: (decision: TravelPointAccessDecision) => void
}) {
  const colors = useThemedColors()
  const router = useRouter()
  // Одна статья на несколько строк — один запрос: ключ общий.
  const context = useQuery({
    queryKey: travelPointAccessQueueKeys.travel(row.travelId),
    queryFn: ({ signal }) => fetchTravelPointAccessContext(row.travelId, signal),
    staleTime: CONTEXT_STALE_MS,
    retry: readRetryOnce,
  })
  const title = context.data?.title
  const address = context.data?.addresses.get(row.pointId)
  const travelPath = buildTravelPathFromTravel({ slug: context.data?.slug, id: row.travelId })
  return (
    <View
      testID={`travel-point-access-queue-row-${row.id}`}
      style={[styles.row, { borderColor: colors.border, backgroundColor: colors.backgroundSecondary }]}
    >
      <Text style={[styles.issue, { color: colors.text }]}>{issueLabel(row.issue)}</Text>
      <Text style={{ color: colors.text }}>
        {i18nT('appStatsStatic:pointAccess.observed', { value1: observationLabel(row) })}
      </Text>
      {title ? (
        <Text style={{ color: colors.text }}>{i18nT('appStatsStatic:pointAccess.article', { value1: title })}</Text>
      ) : null}
      {address ? (
        <Text style={{ color: colors.text }}>{i18nT('appStatsStatic:pointAccess.point', { value1: address })}</Text>
      ) : null}
      <Text style={{ color: colors.textMuted }}>
        {i18nT('appStatsStatic:pointAccess.target', { travel: String(row.travelId), point: String(row.pointId) })}
      </Text>
      <Text style={{ color: colors.textMuted }}>
        {i18nT('appStatsStatic:pointAccess.received', { value1: formatDateTime(row.createdAt) })}
      </Text>
      <View style={styles.actions}>
        <Button
          label={i18nT('appStatsStatic:pointAccess.openTravel')}
          onPress={travelPath ? () => router.push(travelPath as Parameters<typeof router.push>[0]) : undefined}
          disabled={!travelPath}
          variant="ghost"
          size="sm"
          testID={`travel-point-access-queue-open-${row.id}`}
        />
        <Button
          label={i18nT('appStatsStatic:pointAccess.markReviewed')}
          onPress={() => onResolve('reviewed')}
          variant="primary"
          size="sm"
          disabled={disabled}
          loading={pendingDecision === 'reviewed'}
          testID={`travel-point-access-queue-reviewed-${row.id}`}
        />
        <Button
          label={i18nT('appStatsStatic:pointAccess.dismiss')}
          onPress={() => onResolve('dismissed')}
          variant="secondary"
          size="sm"
          disabled={disabled}
          loading={pendingDecision === 'dismissed'}
          testID={`travel-point-access-queue-dismissed-${row.id}`}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  alignStart: {
    alignSelf: 'flex-start',
  },
  row: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: DESIGN_TOKENS.radii.md,
    padding: DESIGN_TOKENS.spacing.sm,
    gap: DESIGN_TOKENS.spacing.xs,
  },
  issue: {
    fontSize: DESIGN_TOKENS.typography.sizes.md,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DESIGN_TOKENS.spacing.sm,
  },
})
