// #5350: стили hero главной читали `DESIGN_TOKENS.colors.*` напрямую. На web это
// живая CSS-переменная, а на native — литерал светлой палитры. Сама книга hero
// сейчас рисуется только на web, поэтому тест держит контракт фабрики стилей, а
// не воспроизводит видимый на телефоне дефект.
// Цвет обязан приходить из тематических `colors`, которые фабрика уже получает.

import { Platform, StyleSheet } from 'react-native'

import { DESIGN_TOKENS, getThemedColors } from '@/constants/designSystem'
import { createHomeHeroStyles } from '@/components/home/homeHeroStyles'

const buildStyles = (isDark: boolean) =>
  createHomeHeroStyles({
    colors: getThemedColors(isDark) as any,
    isMobile: true,
    isSmallPhone: false,
    isNarrowLayout: true,
    isTablet: false,
    isDesktop: false,
    viewportWidth: 390,
    showSideSlider: false,
    sliderHeight: 320,
  })

const flat = (style: unknown) => StyleSheet.flatten(style as any) as Record<string, unknown>

/** Стиль hero → [свойство, тематический токен], который оно обязано нести. */
const THEMED_HERO_STYLES = [
  ['sliderContainer', 'backgroundColor', 'overlay'],
  ['pageNote', 'backgroundColor', 'surfaceAlpha40'],
  ['pageNoteHover', 'borderColor', 'brandAlpha40'],
  ['pageNoteActive', 'backgroundColor', 'brand'],
  ['pageNoteActive', 'borderColor', 'brand'],
  ['pageNoteIcon', 'backgroundColor', 'brandAlpha30'],
  ['pageNoteIconActive', 'backgroundColor', 'overlayLight'],
  ['pageNoteTextActive', 'color', 'textOnPrimary'],
  ['pageNoteMetaActive', 'color', 'textOnPrimary'],
] as const

describe('homeHeroStyles: тёмная тема на native (#5350)', () => {
  it('тест идёт на native — там токен заморожен литералом светлой палитры', () => {
    expect(Platform.OS).not.toBe('web')
    expect(DESIGN_TOKENS.colors.brand).not.toContain('var(')
  })

  it.each(THEMED_HERO_STYLES)('%s.%s в тёмной теме берёт тёмный %s', (styleName, property, token) => {
    const dark = getThemedColors(true) as Record<string, unknown>
    const light = getThemedColors(false) as Record<string, unknown>
    const styles = buildStyles(true) as Record<string, unknown>

    // Палитры обязаны расходиться, иначе проверка ничего не различает.
    expect(dark[token]).not.toBe(light[token])
    expect(flat(styles[styleName])[property]).toBe(dark[token])
  })

  it.each(THEMED_HERO_STYLES)('%s.%s в светлой теме не изменился', (styleName, property, token) => {
    const styles = buildStyles(false) as Record<string, unknown>

    expect(flat(styles[styleName])[property]).toBe((DESIGN_TOKENS.colors as Record<string, unknown>)[token])
  })
})
