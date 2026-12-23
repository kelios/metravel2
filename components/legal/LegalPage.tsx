import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance, type ViewInstance } from 'react-native'
import { Link, usePathname, useIsFocused } from 'expo-router'

import InstantSEO from '@/components/seo/LazyInstantSEO'
import LinkPressable from '@/components/ui/LinkPressable'
import { useScrollBottomPadding } from '@/components/layout/bottomChromeInset'
import { useThemedColors } from '@/hooks/useTheme'
import { webTouchScrollStyle } from '@/utils'
import { webAccessibilityProps } from '@/utils/webProps'
import { translate as i18nT } from '@/i18n'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import { formatLegalEffectiveDate } from './formatLegalEffectiveDate'


type Colors = ReturnType<typeof useThemedColors>

const LEGAL_INLINE_LINKS = {
  privacy: '/privacy',
  community: '/community-rules',
  trips: '/trip-rules',
  disclaimer: '/disclaimer',
  cookies: '/cookies',
} as const

// Locale resources may mark an existing phrase as [[routeKey:phrase]]. Only
// these fixed internal destinations are recognized; the prose is still text.
const INLINE_LINK = /\[\[(privacy|community|trips|disclaimer|cookies):([^\]]+)\]\]/g
const REPORT_ADDRESS = 'metraveldev@gmail.com'

function renderLegalParagraph(paragraph: string): ReactNode {
  if (Platform.OS !== 'web') return paragraph.replace(INLINE_LINK, '$2')

  const parts: ReactNode[] = []
  let offset = 0
  for (const match of paragraph.matchAll(INLINE_LINK)) {
    const start = match.index
    const href = LEGAL_INLINE_LINKS[match[1] as keyof typeof LEGAL_INLINE_LINKS]
    parts.push(paragraph.slice(offset, start))
    parts.push(
      <Link key={start} href={href} style={stylesForInlineLink.link}>
        {match[2]}
      </Link>,
    )
    offset = start + match[0].length
  }
  if (parts.length === 0) return paragraph
  parts.push(paragraph.slice(offset))
  return parts
}

const stylesForInlineLink = StyleSheet.create({
  link: { textDecorationLine: 'underline' },
})

function ReportContact({ paragraph, paragraphStyle }: { paragraph: string; paragraphStyle: ReturnType<typeof createStyles>['paragraph'] }) {
  const start = paragraph.indexOf(REPORT_ADDRESS)
  if (Platform.OS !== 'web' || start < 0) return <Text style={paragraphStyle}>{paragraph}</Text>

  const hrefProps = { href: `mailto:${REPORT_ADDRESS}` }
  return (
    <>
      <Text style={paragraphStyle}>
        {paragraph.slice(0, start)}
        <Text accessibilityRole="link" {...hrefProps} style={stylesForInlineLink.link}>{REPORT_ADDRESS}</Text>
        {paragraph.slice(start + REPORT_ADDRESS.length)}
      </Text>
      <Link href="/contact" style={[paragraphStyle, stylesForInlineLink.link]}>
        {i18nT('navigationStatic:breadcrumb.contact')}
      </Link>
    </>
  )
}

export interface LegalSection {
  heading?: string
  paragraphs: string[]
  reportContact?: string
}

interface LegalPageProps {
  headKey: string
  seoTitle: string
  seoDescription: string
  /** Заголовок страницы (H1). */
  pageTitle: string
  effectiveDate?: string
  intro?: string[]
  sections: LegalSection[]
}

/** Базовый вертикальный отступ контента; снизу к нему добавляется высота дока. */
const CONTENT_VERTICAL_PADDING = 24
const useCommitEffect = Platform.OS === 'web' && typeof window === 'undefined' ? useEffect : useLayoutEffect
export const legalSectionAnchor = (headKey: string, index: number) => `legal-${headKey.replace(/[^a-z0-9-]/gi, '-')}-section-${index + 1}`

/**
 * Каркас юридической страницы (Disclaimer / Соглашение / Правила).
 * Повторяет структуру app/(tabs)/privacy.tsx, чтобы тексты были консистентны
 * и переиспользуемы между страницами.
 */
export default function LegalPage({
  headKey,
  seoTitle,
  seoDescription,
  pageTitle,
  effectiveDate,
  intro,
  sections,
}: LegalPageProps) {
  const locale = useLocaleRevision()
  const pathname = usePathname()
  const isFocused = useIsFocused()
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  // Док и плашка согласия — один резерв (#2097). На desktop `--mt-dock-h` = 0,
  // поэтому формула не добавляет мёртвую полосу.
  const contentBottomPadding = useScrollBottomPadding(CONTENT_VERTICAL_PADDING)
  const { buildCanonicalUrl, buildOgImageUrl, DEFAULT_OG_IMAGE_PATH } = require('@/utils/seo')
  const canonical = buildCanonicalUrl(pathname || '/')
  const hasToc = headKey === 'privacy-policy' || headKey === 'legal-terms'
  const headings = hasToc ? sections.flatMap((section, index) => section.heading ? [{ title: section.heading, index, anchor: legalSectionAnchor(headKey, index) }] : []) : []
  const [tocOpen, setTocOpen] = useState(false)
  const scroller = useRef<ScrollViewInstance>(null)
  const inner = useRef<ViewInstance>(null)
  const nodes = useRef(new Map<string, ViewInstance>())
  const revision = useRef(0)
  useCommitEffect(() => { revision.current++; return () => { revision.current++; } }, [headKey])
  const jumpNative = (anchor: string) => {
    const node = nodes.current.get(anchor)
    const content = inner.current; const scroll = scroller.current
    const request = ++revision.current
    if (!node || !content || !scroll) return
    node.measureLayout(content, (_x, y) => {
      if (request === revision.current && scroller.current === scroll && inner.current === content && Number.isFinite(y)) {
        scroll.scrollTo({ y: Math.max(0, y), animated: true })
      }
    }, () => undefined)
  }

  return (
    <View style={styles.root}>
      {isFocused && (
        <InstantSEO
          headKey={headKey}
          title={seoTitle}
          description={seoDescription}
          canonical={canonical}
          image={buildOgImageUrl(DEFAULT_OG_IMAGE_PATH)}
          ogType="website"
        />
      )}
      <ScrollView
        ref={scroller}
        {...(Platform.OS === 'web' ? {} : { innerViewRef: inner })}
        testID="legal-document"
        style={webTouchScrollStyle}
        contentContainerStyle={[styles.container, { paddingBottom: contentBottomPadding }]}
        {...(Platform.OS === 'web' ? ({ tabIndex: 0 } as any) : {})}
      >
        {/* #1617: no sr-only duplicate H1 here — `pageTitle` below is the page's
            single semantic <h1> (it was already documented as "Заголовок
            страницы (H1)" on the prop, just never marked as one). The old
            hidden node reused `seoTitle`, which carries a technical suffix
            meant for the <title> tag only, as a second, invisible H1. Shared
            by /privacy, /terms, /disclaimer, /trip-rules, /community-rules. */}
        <Text
          style={styles.heading}
          accessibilityRole="header"
          {...({ 'aria-level': 1 } as Record<string, unknown>)}
        >
          {pageTitle}
        </Text>

        {effectiveDate ? (
          <Text style={styles.paragraph}>{i18nT('shared:components.legal.LegalPage.data_vstupleniya_v_silu_32c18af2', { value1: formatLegalEffectiveDate(effectiveDate, locale) })}</Text>
        ) : null}

        {intro?.map((paragraph, index) => (
          <Text key={`intro-${index}`} style={styles.paragraph}>
            {renderLegalParagraph(paragraph)}
          </Text>
        ))}

        {headings.length >= 2 ? (
          <View style={styles.toc}>
            <Pressable onPress={() => setTocOpen(value => !value)} accessibilityRole="button" accessibilityState={{ expanded: tocOpen }}
              {...(Platform.OS === 'web' ? webAccessibilityProps({ 'aria-expanded': tocOpen }) : {})}
              testID="legal-toc-toggle" style={styles.tocControl}>
              <Text style={{ color: colors.primaryDark, fontWeight: '600' }}>{i18nT('legal:toc.heading')}</Text>
            </Pressable>
            {tocOpen ? headings.map(({ title, anchor }) => Platform.OS === 'web' ? (
              <LinkPressable key={anchor} href={`#${anchor}`} documentLink style={styles.tocControl} testID={`legal-toc-${anchor}`}>
                <Text style={[stylesForInlineLink.link, { color: colors.primaryDark }]}>{title}</Text>
              </LinkPressable>
            ) : (
              <Pressable key={anchor} accessibilityRole="button" style={styles.tocControl} testID={`legal-toc-${anchor}`} onPress={() => jumpNative(anchor)}>
                <Text style={{ color: colors.primaryDark }}>{title}</Text>
              </Pressable>
            )) : null}
          </View>
        ) : null}
        {sections.map((section, sectionIndex) => (
          <View key={`section-${sectionIndex}`} ref={hasToc ? node => {
            const anchor = legalSectionAnchor(headKey, sectionIndex)
            if (node) nodes.current.set(anchor, node); else nodes.current.delete(anchor)
          } : undefined}>
            {section.heading ? (
              <Text
                style={styles.subheading}
                nativeID={hasToc ? legalSectionAnchor(headKey, sectionIndex) : undefined}
                {...(hasToc && Platform.OS === 'web' ? { tabIndex: -1 as const } : {})}
                accessibilityRole="header"
                {...({ 'aria-level': 2 } as Record<string, unknown>)}
              >
                {section.heading}
              </Text>
            ) : null}
            {section.paragraphs.map((paragraph, paragraphIndex) => (
              <Text key={`section-${sectionIndex}-p-${paragraphIndex}`} style={styles.paragraph}>
                {renderLegalParagraph(paragraph)}
              </Text>
            ))}
            {section.reportContact && <ReportContact paragraph={section.reportContact} paragraphStyle={styles.paragraph} />}
          </View>
        ))}
      </ScrollView>
    </View>
  )
}

const createStyles = (colors: Colors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    container: {
      paddingHorizontal: 16,
      // Нижний отступ переопределяется инлайном: под доком его надо увеличить
      // на высоту таб-бара, иначе хвост контента недостижим (#1277).
      paddingVertical: CONTENT_VERTICAL_PADDING,
      maxWidth: 900,
      alignSelf: 'center',
    },
    toc: { borderWidth: 1, borderColor: colors.borderLight, borderRadius: 8, paddingHorizontal: 10, marginVertical: 8, gap: 4 },
    tocControl: { minHeight: Platform.OS === 'android' ? 48 : 44, justifyContent: 'center', paddingVertical: 10 },
    heading: {
      fontSize: 24,
      fontWeight: '700',
      color: colors.text,
      marginBottom: 16,
    },
    subheading: {
      fontSize: 18,
      fontWeight: '600',
      color: colors.text,
      marginTop: 20,
      marginBottom: 8,
    },
    paragraph: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textMuted,
      marginBottom: 8,
    },
  })
