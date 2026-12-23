import React from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import i18n from '@/i18n/instance'
import type { Travel } from '@/types/types'
import PracticalPrintSheet from '@/components/travel/practicalPrint/PracticalPrintSheet'
import { buildPracticalMemo, renderPracticalMemoHtml, selectPracticalMemo } from '@/components/travel/practicalPrint/practicalPrintModel'

const mockPrint = jest.fn(async (_html: string) => 'printed')
const mockCancel = jest.fn()
jest.mock('@/utils/printHtml', () => ({
  beginPrint: () => ({ available: true, print: (html: string) => mockPrint(html), cancel: mockCancel }),
}))
jest.mock('@/utils/travelSeo', () => ({ getTravelCanonicalUrl: () => 'https://metravel.by/travels/synthetic-springs' }))

const travel = {
  id: 9014582, slug: 'synthetic-springs', name: 'Spring & <source>', publish: true, moderation: true,
  content_locale: null, description: '<p>Story, no inferred facts</p>',
  recommendation: '<p>Bring a clean bottle.</p>',
  travelAddress: [
    { id: 1, address: 'Spring A', coord: '52.1, 21.3', place_description: 'private place text', description: 'hidden caption' },
    { id: 2, address: 'Spring B', coord: ',21.3' },
    { id: 3, address: 'Point at zero', coord: '0,21.3' },
    { id: 4, address: 'Unknown location', coord: '0,0' },
  ],
} as unknown as Travel

describe('practical article print selection #4582', () => {
  beforeEach(() => { mockPrint.mockClear(); mockCancel.mockClear() })

  it('only public selected fields, no fabricated coordinates or unknown authored language', () => {
    const memo = buildPracticalMemo(travel)!
    expect(memo.contentLocale).toBeUndefined()
    expect(memo.points.map(({ detail }) => detail)).toEqual(['52.1, 21.3', undefined, '0, 21.3', undefined])
    const selected = selectPracticalMemo(memo, new Set(['point:0', 'recommendation']))
    const html = renderPracticalMemoHtml(selected)
    expect(html).toContain('Spring A')
    expect(html).toContain('Bring a clean bottle.')
    expect(html).toContain('Spring &amp; &lt;source&gt;')
    expect(html).toContain('https://metravel.by/travels/synthetic-springs')
    expect(html).toContain('lang=""')
    expect(html).not.toMatch(/Spring B|private place text|hidden caption|Story, no inferred facts|Point at zero/)
    expect(buildPracticalMemo({ ...travel, publish: false })).toBeNull()
    expect(buildPracticalMemo({ ...travel, publication_status: 'published', publish: false })).toBeNull()
    expect(buildPracticalMemo({ ...travel, publication_status: 'published', moderation: false })).toBeNull()
    expect(buildPracticalMemo({ ...travel, publication_status: 'published' })).not.toBeNull()
  })

  it('keeps UI language on translated heading and authored language only on author text', () => {
    const memo = buildPracticalMemo({ ...travel, content_locale: 'en' })!
    const html = renderPracticalMemoHtml(selectPracticalMemo(memo, new Set(['point:0', 'recommendation'])))
    expect(html).toContain('<strong lang="ru">Рекомендации</strong>')
    expect(html).toContain('<div lang="en">Bring a clean bottle.</div>')
    expect(html).toContain('<strong lang="en">Spring A</strong>')
    const unknown = renderPracticalMemoHtml(selectPracticalMemo(buildPracticalMemo(travel)!, new Set(['recommendation'])))
    expect(unknown).toContain('<strong lang="ru">Рекомендации</strong>')
    expect(unknown).toContain('<div lang="">Bring a clean bottle.</div>')
  })

  it('point-only is permitted and hidden recommendation markup is omitted', () => {
    const memo = buildPracticalMemo({ ...travel, recommendation: '<p hidden>not visible</p>' })!
    expect(memo.facts).toEqual([])
    const html = renderPracticalMemoHtml(selectPracticalMemo(memo, new Set(['point:1'])))
    expect(html).toContain('Spring B')
    expect(html).not.toContain('not visible')
    expect(html).not.toContain('0, 21.3')
    expect(html).toContain('Практические сведения не выбраны')
  })

  it('uses the existing authored answer table for opt-in practical facts', () => {
    const memo = buildPracticalMemo({ ...travel, recommendation: '', description:
      '<div class="travel-article-answer"><table><tr><th>Hours</th><td>Check before departure</td></tr><tr><th>Ticket</th><td>Author text</td></tr></table></div><p>Article body</p>' })!
    expect(memo.facts).toEqual([
      { key: 'fact:0', label: 'Hours', detail: 'Check before departure' },
      { key: 'fact:1', label: 'Ticket', detail: 'Author text' },
    ])
  })

  it('discards selection and confirmed preview on same-id reordered or changed content without revision date', async () => {
    const view = await render(<PracticalPrintSheet travel={travel} onClose={jest.fn()} />)
    await fireEvent.press(view.getByRole('checkbox', { name: 'Spring A, 52.1, 21.3' }))
    await fireEvent.press(view.getByRole('button', { name: 'Предпросмотр памятки' }))
    await view.rerender(<PracticalPrintSheet travel={{ ...travel, travelAddress: [...travel.travelAddress].reverse() }} onClose={jest.fn()} />)
    expect(view.queryByRole('button', { name: 'Печать' })).toBeNull()
    expect(view.getByRole('button', { name: 'Предпросмотр памятки' })).toBeDisabled()
    expect(view.getByRole('checkbox', { name: 'Spring A, 52.1, 21.3' }).props.accessibilityState.checked).toBe(false)
    await fireEvent.press(view.getByRole('checkbox', { name: 'Spring A, 52.1, 21.3' }))
    await fireEvent.press(view.getByRole('button', { name: 'Предпросмотр памятки' }))
    await view.rerender(<PracticalPrintSheet travel={{ ...travel, recommendation: 'Updated advice', travelAddress: [...travel.travelAddress].reverse() }} onClose={jest.fn()} />)
    expect(view.queryByRole('button', { name: 'Печать' })).toBeNull()
    expect(view.getByRole('button', { name: 'Предпросмотр памятки' })).toBeDisabled()
    expect(mockPrint).not.toHaveBeenCalled()
  })

  it('invalidates an approved preview when the UI language changes', async () => {
    const view = await render(<PracticalPrintSheet travel={travel} onClose={jest.fn()} />)
    await fireEvent.press(view.getByRole('checkbox', { name: 'Spring A, 52.1, 21.3' }))
    await fireEvent.press(view.getByRole('button', { name: 'Предпросмотр памятки' }))
    try {
      await act(async () => { await i18n.changeLanguage('en') })
      expect(view.queryByRole('button', { name: 'Print' })).toBeNull()
      expect(view.getByRole('button', { name: 'Checklist preview' })).toBeDisabled()
      expect(view.getByText('Spring A')).toBeTruthy()
    } finally {
      await act(async () => { await i18n.changeLanguage('ru') })
    }
  })

  it('cancels a pending print when publication changes and ignores late completion', async () => {
    let finish!: (value: string) => void
    mockPrint.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const view = await render(<PracticalPrintSheet travel={travel} onClose={jest.fn()} />)
    await fireEvent.press(view.getByRole('checkbox', { name: 'Spring A, 52.1, 21.3' }))
    await fireEvent.press(view.getByRole('button', { name: 'Предпросмотр памятки' }))
    await fireEvent.press(view.getByRole('button', { name: 'Печать' }))
    expect(mockPrint).toHaveBeenCalledTimes(1)
    await view.rerender(<PracticalPrintSheet travel={{ ...travel, publish: false }} onClose={jest.fn()} />)
    expect(mockCancel).toHaveBeenCalledTimes(1)
    await act(async () => { finish('cancelled') })
    expect(view.queryByRole('button', { name: 'Печать' })).toBeNull()
    expect(view.getByText('Памятка недоступна.')).toBeTruthy()
  })

  it('requires explicit selection and preview, prints exactly the selected rows, never invokes book export', async () => {
    const view = await render(<PracticalPrintSheet travel={travel} onClose={jest.fn()} />)
    expect(view.getByRole('button', { name: 'Предпросмотр памятки' })).toBeDisabled()
    await fireEvent.press(view.getByRole('checkbox', { name: 'Spring A, 52.1, 21.3' }))
    await fireEvent.press(view.getByRole('button', { name: 'Предпросмотр памятки' }))
    expect(view.queryByText('Spring B')).toBeNull()
    expect(mockPrint).not.toHaveBeenCalled()
    await fireEvent.press(view.getByRole('button', { name: 'Печать' }))
    await waitFor(() => expect(mockPrint).toHaveBeenCalledTimes(1))
    expect(mockPrint.mock.calls[0][0]).toContain('Spring A')
    expect(mockPrint.mock.calls[0][0]).not.toMatch(/Spring B|Bring a clean bottle/)
    await fireEvent.press(view.getByRole('button', { name: 'Изменить выбор' }))
    expect(view.getByText('Spring B')).toBeTruthy()
  })
})
