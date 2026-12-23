import React, { Suspense, useCallback, useState } from 'react'
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { globalFocusStyles } from '@/styles/globalFocus'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useDeferredUnreadCount } from '@/hooks/useDeferredUnreadCount'
import { translate as i18nT, type TranslationKey } from '@/i18n'
import type { BottomDockMoreMenuItem } from './bottomDockModel'
import { buildBottomDockMoreSections, type BottomDockMoreAccountState, type MoreSectionKey } from './bottomDockMoreSections'
import { SeasonalThemeToggleLazy, ThemeToggleLazy } from './themeTogglesLazy'
import LanguageOptionList from './LanguageOptionList'
import MoreMenuSearch, { MoreMenuNoResults } from './MoreMenuSearch'
import { filterMoreMenuItems } from './moreMenuSearchModel'

type MoreListStyles = {
  moreList: StyleProp<ViewStyle>
  moreListContent: StyleProp<ViewStyle>
  moreDivider: StyleProp<ViewStyle>
  moreItem: StyleProp<ViewStyle>
  moreItemText: StyleProp<TextStyle>
}

type MoreListView = 'menu' | 'language' | 'theme'
type OpenView = (view: Exclude<MoreListView, 'menu'>) => void
type RenderItem = (item: BottomDockMoreMenuItem, openView: OpenView) => React.ReactNode

type SectionsProps = {
  account: BottomDockMoreAccountState
  query: string
  dividerStyle: StyleProp<ViewStyle>
  itemTextStyle: StyleProp<TextStyle>
  renderItem: RenderItem
  openView: OpenView
}

const SECTION_LABELS = {
  personal: 'navigationStatic:bottomDock.moreSection.personal',
  catalogs: 'navigationStatic:bottomDock.moreSection.catalogs',
  about: 'navigationStatic:bottomDock.moreSection.about',
} satisfies Record<MoreSectionKey, TranslationKey>

const sectionStyles = StyleSheet.create({
  heading: {
    flex: 0,
    fontWeight: '700',
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
    paddingVertical: DESIGN_TOKENS.spacing.xs,
  },
})

function MoreMenuSections({ account, query, dividerStyle, itemTextStyle, renderItem, openView }: SectionsProps) {
  const sections = buildBottomDockMoreSections(account)
    .map(section => ({ ...section, items: filterMoreMenuItems(section.items, query) }))
    .filter(section => section.items.length > 0)
  if (sections.length === 0) return <MoreMenuNoResults />
  return (
    <>
      {sections.map((section, sectionIndex) => (
        <React.Fragment key={section.key}>
          <View testID={`footer-more-section-${section.key}`}>
            <Text accessibilityRole="header" aria-level={2} style={[itemTextStyle, sectionStyles.heading]}>
              {i18nT(SECTION_LABELS[section.key])}
            </Text>
            {section.items.map((item) => renderItem(item, openView))}
          </View>
          {sectionIndex < sections.length - 1 ? <View style={dividerStyle} /> : null}
        </React.Fragment>
      ))}
    </>
  )
}

// Счётчик непрочитанных «Сообщений» читается только у вошедшего и только пока
// лист открыт (секция смонтирована): гостю запрос не нужен вовсе.
function AuthenticatedMoreMenuSections(props: SectionsProps) {
  const { count } = useDeferredUnreadCount(true, true)
  return <MoreMenuSections {...props} account={{ ...props.account, unreadCount: count }} />
}

type Props = {
  styles: MoreListStyles
  iconColor: string
  /** Состояние аккаунта: секция аккаунта и ролевые пункты (#2152, #2779). */
  account: BottomDockMoreAccountState
  /** Рендер пункта; `openView` — для пунктов-действий («Язык интерфейса», «Тема оформления»). */
  renderItem: RenderItem
  /** Закрыть лист «Ещё» целиком (после выбора языка). */
  onClose: () => void
  testID?: string
}

/**
 * Содержимое листа «Ещё» — одно для трёх веток (web, native Modal, Gorhom) и
 * единственное меню телефона (#2779): его открывают и пункт «Ещё» дока, и кнопка
 * меню шапки. «Язык интерфейса» (#2100) и «Тема оформления» открываются
 * подэкраном ВНУТРИ этого же листа: второй Modal поверх закрывающегося на iOS
 * UIKit не показывает (Fabric `RCTModalHostViewComponentView` не ждёт закрытия
 * первого).
 */
function BottomDockMoreList({ styles, iconColor, account, renderItem, onClose, testID }: Props) {
  const [view, setView] = useState<MoreListView>('menu')
  const [query, setQuery] = useState('')
  const openView = useCallback<OpenView>((next) => { Keyboard.dismiss(); setView(next) }, [])
  const handleLanguageChosen = useCallback(() => {
    setView('menu')
    onClose()
  }, [onClose])

  const backRow = (title: string, backTestID: string) => (
    <Pressable
      onPress={() => setView('menu')}
      style={[styles.moreItem, globalFocusStyles.focusable]}
      accessibilityRole="button"
      accessibilityLabel={i18nT('navigation:components.layout.HeaderContextBar.nazad_ffc60b96')}
      testID={backTestID}
    >
      <Feather name="chevron-left" size={18} color={iconColor} />
      <Text style={styles.moreItemText}>{title}</Text>
    </Pressable>
  )

  return (
    <ScrollView
      testID={testID}
      style={styles.moreList}
      contentContainerStyle={styles.moreListContent}
      keyboardShouldPersistTaps="handled"
    >
      {view === 'language' ? (
        <>
          {backRow(i18nT('common:language.settingTitle'), 'footer-more-language-back')}
          <LanguageOptionList onChosen={handleLanguageChosen} testIDPrefix="more-language-option" />
        </>
      ) : view === 'theme' ? (
        <>
          {backRow(i18nT('navigation:components.layout.AccountMenu.tema_oformleniya_06b0d02a'), 'footer-more-theme-back')}
          <Suspense fallback={null}>
            <View style={{ gap: 10, paddingHorizontal: 4, paddingBottom: 8 }} testID="footer-more-theme-options">
              <ThemeToggleLazy compact layout="horizontal" showLabels />
              <SeasonalThemeToggleLazy compact layout="horizontal" showLabels />
            </View>
          </Suspense>
        </>
      ) : (
        <>
          <MoreMenuSearch value={query} onChange={setQuery} testID="footer-more-search" />
          {account.isAuthenticated ? (
            <AuthenticatedMoreMenuSections account={account} query={query} dividerStyle={styles.moreDivider} itemTextStyle={styles.moreItemText} renderItem={renderItem} openView={openView} />
          ) : (
            <MoreMenuSections account={account} query={query} dividerStyle={styles.moreDivider} itemTextStyle={styles.moreItemText} renderItem={renderItem} openView={openView} />
          )}
        </>
      )}
    </ScrollView>
  )
}

export default React.memo(BottomDockMoreList)
