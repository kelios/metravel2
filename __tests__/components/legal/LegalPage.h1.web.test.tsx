/**
 * #1617: LegalPage (shared by /privacy, /terms, /disclaimer, /trip-rules,
 * /community-rules) rendered a hidden sr-only <h1> that reused `seoTitle`
 * (which carries a technical suffix meant for the <title> tag) while the
 * actual visible page heading (`pageTitle`, already documented as "H1" on
 * the prop) was plain unmarked text. Raw prod HTML confirmed the hidden
 * duplicate for /privacy on 2026-08-30 (curl, Googlebot UA).
 */
import { act, fireEvent, render } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { getFixedTranslator, SUPPORTED_LOCALES } from '@/i18n'
import i18n from '@/i18n/instance'
import { formatLegalEffectiveDate } from '@/components/legal/formatLegalEffectiveDate'

import LegalPage from '@/components/legal/LegalPage'

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({ isMobile: true, isDesktop: false, isHydrated: true }),
}))
jest.mock('@/hooks/useSafeAreaInsetsSafe', () => ({
  useSafeAreaInsetsSafe: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))
jest.mock('expo-router', () => ({
  Link: ({ href, children }: React.PropsWithChildren<{ href: string }>) => {
    const { Text } = jest.requireActual('react-native')
    return <Text accessibilityRole="link" testID={href}>{children}</Text>
  },
  usePathname: () => '/privacy',
  useIsFocused: () => true,
}))
jest.mock('@/components/seo/LazyInstantSEO', () => () => null)

describe('LegalPage accessible document structure (#1617, #3725, #3726, #3652)', () => {
  const originalOS = Platform.OS

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true })
  })

  it('exposes pageTitle as the single visible level-1 heading, not seoTitle', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })

    const { getByText, queryByText, container } = await render(
      <LegalPage
        headKey="privacy"
        seoTitle="Политика конфиденциальности и обработка данных | MeTravel"
        seoDescription="d"
        pageTitle="Политика конфиденциальности"
        sections={[{ paragraphs: ['текст'] }]}
      />,
    )

    const heading = getByText('Политика конфиденциальности')
    expect(heading.props.accessibilityRole).toBe('header')
    expect(heading.props['aria-level']).toBe(1)

    // The old hidden duplicate must be gone entirely, not just re-hidden.
    expect(queryByText('Политика конфиденциальности и обработка данных | MeTravel')).toBeNull()
    // Host-only queries count each rendered heading once.
    const level1 = container.queryAll(node =>
      node.props.accessibilityRole === 'header' && node.props['aria-level'] === 1,
    )
    expect(level1).toHaveLength(1)
    expect(level1.map(node => String(node.props.children))).toEqual(['Политика конфиденциальности'])
  })

  it('renders the same civil date in the retained legal page on locale change (#4679)', async () => {
    const previous = i18n.language
    try {
      await act(async () => { await i18n.changeLanguage('en') })
      const view = await render(<LegalPage headKey="terms" seoTitle="Terms" seoDescription="d" pageTitle="Terms" effectiveDate="04.10.2026" sections={[]} />)
      for (const locale of SUPPORTED_LOCALES) {
        await act(async () => { await i18n.changeLanguage(locale) })
        const date = formatLegalEffectiveDate('04.10.2026', locale)
        expect(view.getByText(getFixedTranslator(locale)('shared:components.legal.LegalPage.data_vstupleniya_v_silu_32c18af2', { value1: date }))).toBeTruthy()
      }
      await view.unmount()
    } finally { await act(async () => { await i18n.changeLanguage(previous) }) }
  })

  it('exposes numbered sections as level-2 headings under the page H1', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    const { getByText } = await render(
      <LegalPage
        headKey="privacy"
        seoTitle="Privacy"
        seoDescription="d"
        pageTitle="Polityka prywatności"
        sections={[
          { heading: '4. Pliki cookie i pamięć lokalna', paragraphs: ['text'] },
          { heading: '11. Kontakty', paragraphs: ['text'] },
        ]}
      />,
    )
    for (const title of ['4. Pliki cookie i pamięć lokalna', '11. Kontakty']) {
      const heading = getByText(title)
      expect(heading.props.accessibilityRole).toBe('header')
      expect(heading.props['aria-level']).toBe(2)
    }
  })

  it.each(['legal:app.tabs.community_rules.soobschit_o_narushenii_mozhno_po_adresu_metr_6a4f0f8b', 'trips:app.tabs.trip_rules.soobschit_o_narushenii_ili_zadat_vopros_mozh_e676e21f'])(
    'makes the published reporting address and contact page available together (#4009, %s)',
    async contactKey => {
      Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
      const paragraph = getFixedTranslator('pl')(contactKey)
      const { getByRole, getByText, getByTestId } = await render(
        <LegalPage headKey="rules" seoTitle="Rules" seoDescription="d" pageTitle="Rules"
          sections={[{ paragraphs: [], reportContact: paragraph }]} />,
      )
      expect(getByRole('link', { name: 'metraveldev@gmail.com' }).props.href).toBe('mailto:metraveldev@gmail.com')
      expect(getByTestId('/contact')).toBeTruthy()
      expect(getByText(paragraph)).toBeTruthy()
    },
  )

  it.each(SUPPORTED_LOCALES)('renders the five inline document destinations for %s without losing prose', async locale => {
    const t = getFixedTranslator(locale)
    const terms = t('legal:app.tabs.terms.relatedDocuments')
    const privacy = t('legal:app.tabs.privacy.analiticheskie_instrumenty_takie_kak_yandeks_03d8dc46')
    const plainTerms = terms.replace(/\[\[\w+:([^\]]+)\]\]/g, '$1')
    const plainPrivacy = privacy.replace(/\[\[\w+:([^\]]+)\]\]/g, '$1')
    const document = (
      <LegalPage
        headKey="legal"
        seoTitle="legal"
        seoDescription="d"
        pageTitle="Heading"
        intro={[terms]}
        sections={[{ paragraphs: [privacy] }]}
      />
    )

    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    const web = await render(document)
    const destinations = ['/privacy', '/community-rules', '/trip-rules', '/disclaimer', '/cookies']
    for (const path of destinations) {
      expect(web.getByTestId(path).props.children).toMatch(/\S/)
    }
    expect(web.getByText(plainTerms)).toBeTruthy()
    expect(web.getByText(plainPrivacy)).toBeTruthy()
    await web.unmount()

    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true })
    const native = await render(document)
    expect(native.getByText(plainTerms)).toBeTruthy()
    expect(native.getByText(plainPrivacy)).toBeTruthy()
    for (const path of destinations) expect(native.queryByTestId(path)).toBeNull()
  })
})


test('#4640 collapsed legal contents links match stable visible section anchors across translated titles', async () => {
  const previous = Platform.OS
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
  try {
    const document = (headKey: string, first: string, contact: string) => <LegalPage headKey={headKey} seoTitle="Legal" seoDescription="d" pageTitle="Legal"
      sections={[{ heading: first, paragraphs: ['Body'] }, { heading: contact, paragraphs: ['Contact details'] }]} />
    for (const headKey of ['legal-terms', 'privacy-policy']) {
      const view = await render(document(headKey, 'Данные', 'Контакты'))
      const id = `legal-${headKey}-section-2`
      expect(view.queryByTestId(`legal-toc-${id}`)).toBeNull()
      expect(view.getByTestId('legal-toc-toggle').props['aria-expanded']).toBe(false)
      await fireEvent.press(view.getByTestId('legal-toc-toggle'))
      expect(view.getByTestId('legal-toc-toggle').props['aria-expanded']).toBe(true)
      expect(view.getByRole('link', { name: 'Контакты' }).props.href).toBe(`#${id}`)
      expect(view.getByTestId(`legal-toc-${id}`).props.href).toBe(`#${id}`)
      expect(view.getByRole('header', { name: 'Контакты' }).props.nativeID).toBe(id)
      await view.rerender(document(headKey, 'Dane', 'Kontakt'))
      expect(view.getByTestId(`legal-toc-${id}`).props.href).toBe(`#${id}`)
      expect(view.getByRole('header', { name: 'Kontakt' }).props.nativeID).toBe(id)
      await fireEvent.press(view.getByTestId('legal-toc-toggle'))
      expect(view.getByTestId('legal-toc-toggle').props['aria-expanded']).toBe(false)
      expect(view.queryByTestId(`legal-toc-${id}`)).toBeNull()
      await view.unmount()
    }
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true })
    const native = await render(document('privacy-policy', 'Dane', 'Kontakt'))
    expect(native.getByTestId('legal-toc-toggle').props.accessibilityState.expanded).toBe(false)
    expect(native.getByTestId('legal-toc-toggle').props['aria-expanded']).toBeUndefined()
    await fireEvent.press(native.getByTestId('legal-toc-toggle'))
    expect(native.getByRole('button', { name: 'Kontakt' }).props.href).toBeUndefined()
    expect(native.getByTestId('legal-toc-toggle').props.accessibilityState.expanded).toBe(true)
    expect(native.getByTestId('legal-toc-toggle').props['aria-expanded']).toBeUndefined()
    await native.unmount()
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    const other = await render(document('community-rules', 'Dane', 'Kontakt'))
    expect(other.queryByTestId('legal-toc-toggle')).toBeNull()
    expect(other.getByRole('header', { name: 'Kontakt' }).props.nativeID).toBeUndefined()
  } finally { Object.defineProperty(Platform, 'OS', { value: previous, configurable: true }) }
})
