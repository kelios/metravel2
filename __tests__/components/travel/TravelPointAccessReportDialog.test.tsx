/**
 * #4357: диалог «Сообщить об изменении доступа» к точке статьи.
 * Отмена не отправляет; отправка только после подтверждения; ошибки 401/404/429/5xx
 * понятны читателю; в аналитику уходит только тип.
 */

import React, { createRef } from 'react'
import { fireEvent, render, waitFor } from '@testing-library/react-native'
import { QueryClientProvider } from '@tanstack/react-query'

import { TravelPointAccessReportError } from '@/api/travelPointAccessReports'
import TravelPointAccessReportDialog from '@/components/travel/details/sections/TravelPointAccessReportDialog'

import { createTestQueryClient } from '../../helpers/testQueryClient'

const mockSubmit = jest.fn()
const mockAnalytics = jest.fn()

jest.mock('@/api/travelPointAccessReports', () => {
  const actual = jest.requireActual<typeof import('@/api/travelPointAccessReports')>('@/api/travelPointAccessReports')
  return { ...actual, submitTravelPointAccessReport: (...args: unknown[]) => mockSubmit(...args) }
})

jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: (...args: unknown[]) => mockAnalytics(...args),
}))

// Ловушка фокуса работает только в DOM; здесь проверяем, что ей передаётся.
const mockFocusTrap = jest.fn()
jest.mock('@/hooks/useFocusTrap', () => ({
  useFocusTrap: (...args: unknown[]) => mockFocusTrap(...args),
}))

const renderDialog = async (overrides: Partial<React.ComponentProps<typeof TravelPointAccessReportDialog>> = {}) => {
  const onClose = jest.fn()
  const onLoginRequired = jest.fn()
  const client = createTestQueryClient()
  const view = await render(
    <QueryClientProvider client={client}>
      <TravelPointAccessReportDialog
        visible
        travelId={41}
        point={{ id: 7, name: 'Замок Гольшаны' }}
        returnFocusRef={createRef<HTMLElement>()}
        onClose={onClose}
        onLoginRequired={onLoginRequired}
        {...overrides}
      />
    </QueryClientProvider>,
  )
  return { view, onClose, onLoginRequired }
}

const fillAndReview = async (view: Awaited<ReturnType<typeof renderDialog>>['view']) => {
  await fireEvent.press(view.getByTestId('travel-point-access-issue-closed'))
  await fireEvent.press(view.getByTestId('travel-point-access-when-thisMonth'))
  await fireEvent.press(view.getByTestId('travel-point-access-report-review'))
}

describe('TravelPointAccessReportDialog', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockSubmit.mockResolvedValue({ reportId: 15 })
  })

  it('shows the point context and does not post when cancelled', async () => {
    const { view, onClose } = await renderDialog()

    expect(view.getByText('Место: Замок Гольшаны')).toBeTruthy()
    await fireEvent.press(view.getByTestId('travel-point-access-issue-closed'))
    await fireEvent.press(view.getByTestId('travel-point-access-report-cancel'))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('does not post from the confirmation step when the reader closes it', async () => {
    const { view, onClose } = await renderDialog()
    await fillAndReview(view)
    expect(view.getByTestId('travel-point-access-report-summary')).toBeTruthy()

    await fireEvent.press(view.getByTestId('travel-point-access-report-close'))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('requires the type and the time before the confirmation step', async () => {
    const { view } = await renderDialog()
    await fireEvent.press(view.getByTestId('travel-point-access-report-review'))

    expect(view.getByTestId('travel-point-access-report-error')).toHaveTextContent(
      'Выберите, что изменилось и когда вы это видели.',
    )
    expect(view.queryByTestId('travel-point-access-report-summary')).toBeNull()
  })

  it('rejects a future custom date on the client', async () => {
    const { view } = await renderDialog()
    await fireEvent.press(view.getByTestId('travel-point-access-issue-missing_sign'))
    await fireEvent.press(view.getByTestId('travel-point-access-when-other'))
    await fireEvent.changeText(view.getByTestId('travel-point-access-custom-date'), '2999-01')
    await fireEvent.press(view.getByTestId('travel-point-access-report-review'))

    expect(view.getByTestId('travel-point-access-report-error')).toHaveTextContent(
      'Дата наблюдения не может быть в будущем.',
    )
  })

  it('sends after explicit confirmation and reports only the issue type to analytics', async () => {
    const { view } = await renderDialog()
    await fillAndReview(view)
    expect(mockSubmit).not.toHaveBeenCalled()

    await fireEvent.press(view.getByTestId('travel-point-access-report-send'))

    await waitFor(() => expect(view.getByTestId('travel-point-access-report-sent')).toBeTruthy())
    expect(mockSubmit).toHaveBeenCalledTimes(1)
    expect(mockSubmit.mock.calls[0][0]).toEqual({
      travelId: 41,
      pointId: 7,
      issue: 'closed',
      observation: { precision: 'month', value: expect.stringMatching(/^\d{4}-\d{2}$/) },
    })
    expect(mockAnalytics).toHaveBeenCalledWith('travel_point_access_report_sent', { issue: 'closed' })
  })

  it.each([
    ['not_found', 'Сообщения об этой точке сейчас не принимаются.'],
    ['rate_limited', 'Слишком много сообщений подряд. Попробуйте немного позже.'],
    ['server', 'Не удалось отправить сообщение. Попробуйте ещё раз чуть позже.'],
    ['network', 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.'],
  ] as const)('explains a %s failure and sends no analytics', async (kind, text) => {
    mockSubmit.mockRejectedValue(new TravelPointAccessReportError(kind))
    const { view } = await renderDialog()
    await fillAndReview(view)
    await fireEvent.press(view.getByTestId('travel-point-access-report-send'))

    await waitFor(() => expect(view.getByTestId('travel-point-access-report-error')).toHaveTextContent(text))
    expect(view.queryByTestId('travel-point-access-report-sent')).toBeNull()
    expect(mockAnalytics).not.toHaveBeenCalled()
  })

  it('closes on Escape through a stable handler that never closes mid-send', async () => {
    let finishSubmit: (value: { reportId: number }) => void = () => {}
    mockSubmit.mockImplementation(() => new Promise((resolve) => { finishSubmit = resolve }))
    const { view, onClose } = await renderDialog()
    const escapeHandlers = () => mockFocusTrap.mock.calls.map(([, options]) => options.onEscape)
    await fillAndReview(view)
    await fireEvent.press(view.getByTestId('travel-point-access-report-send'))
    await waitFor(() => expect(view.getByTestId('travel-point-access-report-send')).toBeDisabled())

    // Смена `sending` не перезапускает ловушку: иначе фокус ушёл бы из открытого диалога.
    expect(new Set(escapeHandlers()).size).toBe(1)
    escapeHandlers()[0]()
    expect(onClose).not.toHaveBeenCalled()

    finishSubmit({ reportId: 15 })
    await waitFor(() => expect(view.getByTestId('travel-point-access-report-sent')).toBeTruthy())
    escapeHandlers()[0]()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('offers to log in again after 401 instead of retrying', async () => {
    mockSubmit.mockRejectedValue(new TravelPointAccessReportError('auth'))
    const { view, onLoginRequired } = await renderDialog()
    await fillAndReview(view)
    await fireEvent.press(view.getByTestId('travel-point-access-report-send'))

    await waitFor(() => expect(view.getByTestId('travel-point-access-report-login')).toBeTruthy())
    expect(view.getByTestId('travel-point-access-report-error')).toHaveTextContent(
      'Сессия истекла. Войдите и отправьте сообщение ещё раз.',
    )
    expect(view.queryByTestId('travel-point-access-report-send')).toBeNull()
    await fireEvent.press(view.getByTestId('travel-point-access-report-login'))
    expect(onLoginRequired).toHaveBeenCalledTimes(1)
  })
})
