import React, { useContext } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { Href } from 'expo-router'
import Feather from '@expo/vector-icons/Feather'

import LinkPressable from '@/components/ui/LinkPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { sendAnalyticsEvent } from '@/utils/analytics'
import QuestContentText from './QuestContentText'
import { QuestIntroLinksContext } from './runtime/questIntroLinks'

export default function QuestIntroLinks() {
  const groups = useContext(QuestIntroLinksContext)
  const colors = useThemedColors()
  if (!groups.length) return null

  return (
    <View testID="quest-intro-links" style={styles.container}>
      {groups.map(({ heading, paragraphs, links }) => (
        <View key={links[0].kind} style={[styles.group, { backgroundColor: colors.surface }]}>
          <QuestContentText accessibilityRole="header" aria-level={2} style={[styles.heading, { color: colors.text }]}>
            {heading}
          </QuestContentText>
          {paragraphs.map((text, index) => (
            <QuestContentText key={index} style={[styles.body, { color: colors.textMuted }]}>{text}</QuestContentText>
          ))}
          {links.map(({ kind, href, title, lang, facts }) => (
            <LinkPressable key={href} href={href as Href} style={[styles.link, { borderColor: colors.border }]}
              onPress={() => { void sendAnalyticsEvent('quest_next_step_click', { link_kind: kind }) }}>
              <View style={styles.label}>
                <QuestContentText {...(lang && { lang, contentLocale: lang })} style={[styles.title, { color: colors.primaryText }]}>
                  {title}
                </QuestContentText>
                {facts ? <Text style={{ color: colors.textMuted }}>{facts}</Text> : null}
              </View>
              <Feather name="arrow-right" size={18} color={colors.primaryText} aria-hidden />
            </LinkPressable>
          ))}
        </View>
      ))}
    </View>
  )
}

const { spacing, radii } = DESIGN_TOKENS
const styles = StyleSheet.create({
  container: { gap: spacing.md, marginTop: spacing.lg },
  group: { padding: spacing.md, borderRadius: radii.md },
  heading: { fontSize: 18, fontWeight: '700', marginBottom: spacing.sm },
  body: { fontSize: 15, lineHeight: 22, marginBottom: spacing.sm },
  link: { minHeight: 44, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  label: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '600', lineHeight: 22 },
})
