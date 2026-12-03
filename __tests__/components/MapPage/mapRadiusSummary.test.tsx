import { fireEvent, render, within } from '@testing-library/react-native'

import { MapMobileRadiusPopover } from '@/components/MapPage/MapMobile/MapMobileRadiusPopover'
import { formatMapRadiusSummary } from '@/components/MapPage/MapRadiusSummary'
import { getThemedColors } from '@/constants/designSystem'
import { mapGenerated3 as beMap } from '@/i18n/locales/be/generated/map_03'
import { mapGenerated3 as enMap } from '@/i18n/locales/en/generated/map_03'
import { mapGenerated3 as plMap } from '@/i18n/locales/pl/generated/map_03'
import { mapGenerated3 as ruMap } from '@/i18n/locales/ru/generated/map_03'
import { mapGenerated3 as ukMap } from '@/i18n/locales/uk/generated/map_03'

describe('Map radius summary', () => {
  it.each([
    ['default', '60 км от центра карты'],
    ['geolocation', '60 км от вас'],
    ['manual', '60 км от выбранной точки'],
    ['cache', '60 км от последнего местоположения'],
  ] as const)('formats the radius for the %s anchor', (source, label) => {
    expect(formatMapRadiusSummary('60', source)).toBe(label)
  })

  // #3567: выбранный город называется как есть, без склонения.
  it('names the chosen departure city', () => {
    expect(formatMapRadiusSummary('50', 'origin', 'Kraków')).toBe('50 км · Kraków')
    expect(formatMapRadiusSummary('50', 'origin', '  ')).toBe('50 км от выбранной точки')
  })

  // #3567: без геопозиции и без выбора человек Минск не выбирал — подпись не
  // называет запасной центр карты городом ни в одной локали.
  it.each([
    ['ru', ruMap],
    ['be', beMap],
    ['uk', ukMap],
    ['pl', plMap],
    ['en', enMap],
  ] as const)('does not call the default anchor Minsk in %s', (_locale, resources) => {
    const resourceMap = resources as Record<string, string>
    expect(resourceMap['radiusSummary.mapCenter']).toContain('{{distance}}')
    expect(resourceMap['radiusSummary.mapCenter']).not.toMatch(/Минск|Мінск|Мінськ|Mińsk|Minsk/i)
    expect(resourceMap['radiusSummary.minsk']).toBeUndefined()
    expect(resourceMap['radiusSummary.origin']).toBe('{{distance}} · {{city}}')
  })

  it.each(['60', '60.9'])('shows the query radius once for ?radius=%s', async (radius) => {
    const onSelect = jest.fn()
    const onRequestClose = jest.fn()
    const { getByTestId } = await render(
      <MapMobileRadiusPopover
        colors={getThemedColors(false)}
        top={10}
        options={[{ id: '50', name: '50 км' }]}
        currentValue={radius}
        summary={formatMapRadiusSummary(radius, 'default')}
        onSelect={onSelect}
        onRequestClose={onRequestClose}
      />,
    )
    const popover = within(getByTestId('map-mobile-radius-popover'))

    expect(popover.getByText('60 км от центра карты')).toBeTruthy()
    expect(popover.getByRole('radio', { name: '60 км', checked: true })).toBeTruthy()
    await fireEvent.press(popover.getByRole('radio', { name: '50 км', checked: false }))

    expect(onSelect).toHaveBeenCalledWith('50')
    expect(onRequestClose).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['0.5', '0 км', '0.5'],
    ['invalid', '50 км', '50'],
  ])('selects the effective fallback option for URL radius %s', async (radius, label, optionId) => {
    const onSelect = jest.fn()
    const { getByRole } = await render(
      <MapMobileRadiusPopover
        colors={getThemedColors(false)}
        top={10}
        options={[]}
        currentValue={radius}
        onSelect={onSelect}
        onRequestClose={jest.fn()}
      />,
    )

    await fireEvent.press(getByRole('radio', { name: label, checked: true }))

    expect(onSelect).toHaveBeenCalledWith(optionId)
  })
})
