import { StyleSheet } from 'react-native'
import { render } from '@testing-library/react-native'

import PlaceRatingBadge from '@/components/places/PlaceRatingBadge'
import { getThemedColors } from '@/constants/designSystem'
import { MODERN_MATTE_PALETTE, MODERN_MATTE_PALETTE_DARK } from '@/constants/modernMattePalette'
import type { PlaceRating } from '@/utils/placesCatalog'

const channel = (hex: string, offset: number) => {
  const value = parseInt(hex.slice(offset, offset + 2), 16) / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

const contrast = (foreground: string, background: string) => {
  const luminance = (hex: string) =>
    0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5)
  const lighter = Math.max(luminance(foreground), luminance(background))
  const darker = Math.min(luminance(foreground), luminance(background))
  return (lighter + 0.05) / (darker + 0.05)
}

const rating = (overrides: Partial<PlaceRating> = {}): PlaceRating => ({
  value: 4.6,
  count: 128,
  sources: [
    { provider: '2gis', value: 4.7, count: 90, url: 'https://2gis.by/x' },
    { provider: 'tripadvisor', value: 4.5, count: 38, url: null },
  ],
  ...overrides,
})

describe('PlaceRatingBadge', () => {
  it('renders the score, primary provider label and review count', async () => {
    const { getByText, getByTestId } = await render(<PlaceRatingBadge rating={rating()} />)

    // #1459: дробную часть оценки печатает локаль (дефолт — русский)
    expect(getByText('4,6')).toBeTruthy()
    expect(getByText('2GIS')).toBeTruthy()
    expect(getByText('(128)')).toBeTruthy()
    // Accessible label carries the human-readable rating for screen readers.
    expect(getByTestId('place-rating-badge').props.accessibilityLabel).toContain('4,6')
  })

  it('renders nothing without an aggregate score', async () => {
    const { queryByTestId, rerender } = await render(<PlaceRatingBadge rating={null} />)
    expect(queryByTestId('place-rating-badge')).toBeNull()

    await rerender(<PlaceRatingBadge rating={rating({ value: null })} />)
    expect(queryByTestId('place-rating-badge')).toBeNull()
  })

  it('hides the source label for the own MeTravel rating', async () => {
    const { getByText, queryByText } = await render(
      <PlaceRatingBadge
        rating={rating({
          sources: [{ provider: 'metravel', value: 4.6, count: 128, url: null }],
        })}
      />,
    )
    expect(getByText('4,6')).toBeTruthy()
    expect(queryByText('MeTravel')).toBeNull()
    expect(queryByText('·')).toBeNull()
  })

  it('falls back to the first source when the primary has no score', async () => {
    const { getByText } = await render(
      <PlaceRatingBadge
        rating={rating({
          sources: [{ provider: 'tripadvisor', value: null, count: 12, url: null }],
        })}
      />,
    )
    expect(getByText('TripAdvisor')).toBeTruthy()
  })

  it('paints the star for the permanent dark scrim, not the themed warning', async () => {
    const { getByText } = await render(<PlaceRatingBadge rating={rating()} />)
    const star = MODERN_MATTE_PALETTE.ratingStarOnScrim
    const light = getThemedColors(false)
    const dark = getThemedColors(true)

    expect(star).toBe(MODERN_MATTE_PALETTE_DARK.ratingStarOnScrim)
    expect(star).not.toBe(MODERN_MATTE_PALETTE.warning)
    expect(star).not.toBe(MODERN_MATTE_PALETTE_DARK.warning)
    // Худшая плашка: scrim 0.58 поверх белого и замер приёмки #6a6b6b.
    expect(contrast(star, '#6b6b6b')).toBeGreaterThanOrEqual(3)
    expect(contrast(star, '#6a6b6b')).toBeGreaterThanOrEqual(3)
    expect(light.ratingStarOnScrim).toContain(star)
    expect(dark.ratingStarOnScrim).toContain(star)
    expect(light.ratingStarOnScrim).not.toContain(MODERN_MATTE_PALETTE.warning)
    expect(StyleSheet.flatten(getByText('★').props.style).color).toBe(light.ratingStarOnScrim)
    // Соседи плашки уже светлые: значение без прозрачности, счётчик не warning.
    expect(StyleSheet.flatten(getByText('4,6').props.style).color).toBe(light.textOnDark)
    expect(StyleSheet.flatten(getByText('(128)').props.style).color).toBe(light.textOnDark)
    expect(contrast('#ffffff', '#6a6b6b')).toBeGreaterThanOrEqual(3)
    expect(contrast('#dadada', '#6a6b6b')).toBeGreaterThanOrEqual(3)
  })
})
