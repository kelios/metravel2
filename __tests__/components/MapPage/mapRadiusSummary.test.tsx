import { fireEvent, render, within } from '@testing-library/react-native'
import { Platform, StyleSheet } from 'react-native'

import { MapMobileRadiusPopover } from '@/components/MapPage/MapMobile/MapMobileRadiusPopover'
import { formatMapRadiusSummary, MapRadiusSummary } from '@/components/MapPage/MapRadiusSummary'
import { getThemedColors } from '@/constants/designSystem'
import { mapGenerated3 as beMap } from '@/i18n/locales/be/generated/map_03'
import { mapGenerated3 as enMap } from '@/i18n/locales/en/generated/map_03'
import { mapGenerated3 as plMap } from '@/i18n/locales/pl/generated/map_03'
import { mapGenerated3 as ruMap } from '@/i18n/locales/ru/generated/map_03'
import { mapGenerated3 as ukMap } from '@/i18n/locales/uk/generated/map_03'
import { useMapPanelStore } from '@/stores/mapPanelStore'

describe('Map radius summary', () => {
  const platform = Platform.OS

  beforeEach(() => {
    Platform.OS = 'web'
  })

  afterEach(() => {
    Platform.OS = platform
  })

  it.each([
    ['default', '60 км · окрестности Минска'],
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

  it.each([
    ['ru', ruMap],
    ['be', beMap],
    ['uk', ukMap],
    ['pl', plMap],
    ['en', enMap],
  ] as const)('names the default area around Minsk in %s', (_locale, resources) => {
    const resourceMap = resources as Record<string, string>
    expect(resourceMap['radiusSummary.minskArea']).toContain('{{distance}}')
    expect(resourceMap['radiusSummary.minskArea']).toMatch(/Минск|Мінск|Мінськ|Mińsk|Minsk/i)
    expect(resourceMap['radiusSummary.origin']).toBe('{{distance}} · {{city}}')
  })

  it('opens the existing city editor from the starting-area button', async () => {
    const state = useMapPanelStore.getState()
    try {
      const { getByRole } = await render(
        <MapRadiusSummary label={formatMapRadiusSummary('60', 'default')} colors={getThemedColors(false)} />,
      )
      await fireEvent.press(getByRole('button', { name: /60 км · окрестности Минска/ }))
      expect(useMapPanelStore.getState()).toMatchObject({
        command: { kind: 'open', tab: 'filters' },
        pendingDepartureOriginEditor: true,
        commandNonce: state.commandNonce + 1,
      })
    } finally {
      useMapPanelStore.setState(state)
    }
  })

  it('keeps the existing native summary passive and compact', async () => {
    Platform.OS = 'ios'
    const label = formatMapRadiusSummary('60', 'default')
    const { getByTestId, queryByRole } = await render(
      <MapRadiusSummary label={label} colors={getThemedColors(false)} />,
    )

    expect(label).toBe('60 км от центра карты')
    const summary = getByTestId('map-radius-summary')
    expect(summary.props.pointerEvents).toBe('none')
    expect(StyleSheet.flatten(summary.props.style).height).toBe(32)
    expect(queryByRole('button')).toBeNull()
  })

  // Поповер радиуса узкий (десктоп — 260, телефон 320 — 300): подпись области в
  // нём переносится второй строкой, а не режется до «60 км · окр…».
  it('wraps the area label inside the radius popover instead of truncating it', async () => {
    const { getByText } = await render(
      <MapMobileRadiusPopover
        colors={getThemedColors(false)}
        top={10}
        minWidth={260}
        maxWidth={260}
        options={[{ id: '60', name: '60 км' }]}
        currentValue="60"
        summary={formatMapRadiusSummary('60', 'default')}
        onSelect={jest.fn()}
        onRequestClose={jest.fn()}
      />,
    )

    expect(getByText('60 км · окрестности Минска').props.numberOfLines).toBe(2)
  })

  it('lets the multi-line pill grow: no fixed height, only the 44 floor', async () => {
    const { getByTestId } = await render(
      <MapRadiusSummary label="50 км от последнего местоположения" colors={getThemedColors(false)} numberOfLines={2} />,
    )
    const pill = getByTestId('map-radius-summary')
    const style = StyleSheet.flatten(
      typeof pill.props.style === 'function' ? pill.props.style({ pressed: false }) : pill.props.style,
    )

    expect(style.height).toBeUndefined()
    expect(style.minHeight).toBe(44)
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

    expect(popover.getByText('60 км · окрестности Минска')).toBeTruthy()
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

it('#4507 applies a custom whole radius only on confirmation and preserves presets', async () => {
  const onSelect = jest.fn(), onRequestClose = jest.fn()
  const view = await render(<MapMobileRadiusPopover colors={getThemedColors(false)} top={10}
    options={[{ id: '25', name: '25' }, { id: '50', name: '50' }]} currentValue="25"
    onSelect={onSelect} onRequestClose={onRequestClose} />)
  const input = view.getByTestId('map-custom-radius-input')
  const apply = view.getByTestId('map-custom-radius-apply')
  for (const invalid of ['', '0', '-1', '35.5', '501', '3e1']) {
    await fireEvent.changeText(input, invalid)
    await fireEvent.press(apply)
    expect(onSelect).not.toHaveBeenCalled()
    expect(view.getByText('Введите целое число от 1 до 500 км.')).toBeTruthy()
  }
  await fireEvent.changeText(input, '35')
  expect(onSelect).not.toHaveBeenCalled()
  await fireEvent.press(apply)
  expect(onSelect).toHaveBeenCalledWith('35')
  expect(onRequestClose).toHaveBeenCalledTimes(1)
  expect(view.getByTestId('map-mobile-radius-option-50')).toBeTruthy()
})
