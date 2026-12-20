import React, { useId, useState } from 'react'
import { Pressable, StyleSheet, Text, Platform, type StyleProp, type TextStyle } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useResponsive } from '@/hooks/useResponsive'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import QuestContentText from './QuestContentText'

/**
 * #3220: the one collapse rule for a point's story. A long story on a phone
 * opens with its first lines so the task and the answer field below it fit the
 * first screen (390×844, also with the cookie banner). Desktop shows it whole.
 * Compact web mounts a bounded excerpt rather than exposing the hidden full text;
 * the printable quest and the SSR page render the story elsewhere, in full.
 */
export const QUEST_STORY_COLLAPSE = { lines: 4, minChars: 320 } as const

export function shouldCollapseQuestStory(story: string | null | undefined, compact: boolean): boolean {
  return compact && (story?.trim().length ?? 0) > QUEST_STORY_COLLAPSE.minChars
}

export function questStoryExcerpt(story: string): string {
  const maxPreviewChars = 140
  const head = Array.from(story.trim()).slice(0, maxPreviewChars).join('')
  const preview = head.replace(/\s+\S*$/, '')
  return `${preview || head}…`
}

type Props = { story: string | null | undefined; style: StyleProp<TextStyle>; collapsible: boolean; optional?: boolean }

export default function QuestStoryText({ story, style, collapsible, optional = false }: Props) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const { isMobile } = useResponsive()
  const storyId = useId()
  const [expanded, setExpanded] = useState(false)
  const collapses = optional || (collapsible && shouldCollapseQuestStory(story, isMobile))
  const compact = collapses && !expanded
  const webExcerpt = Platform.OS === 'web' && compact && story ? questStoryExcerpt(story) : null
  const toggleLabel = expanded ? t('quests:components.quests.QuestStoryText.less') : (optional ? t('quests:components.quests.QuestStoryText.showStory') : t('quests:components.quests.QuestStoryText.more'))
  return (
    <>
      {!optional && (
        <QuestContentText nativeID={storyId} style={style} numberOfLines={Platform.OS !== 'web' && compact ? QUEST_STORY_COLLAPSE.lines : undefined} testID="quest-step-story">
          {webExcerpt ?? story}
        </QuestContentText>
      )}
      {collapses && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={optional ? toggleLabel : undefined}
          accessibilityState={{ expanded }}
          aria-expanded={expanded}
          aria-controls={Platform.OS === 'web' && (!optional || expanded) ? storyId : undefined}
          onPress={() => setExpanded((value) => !value)}
          hitSlop={6}
          style={styles.toggle}
          testID="quest-step-story-toggle"
        >
          <Text style={[styles.toggleText, { color: colors.brandText }]}>
            {toggleLabel}
          </Text>
          <Feather aria-hidden={optional || undefined} importantForAccessibility={optional ? "no" : undefined} name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.brandText} />
        </Pressable>
      )}
      {optional && expanded && (
        <QuestContentText nativeID={storyId} style={style} testID="quest-step-story">{story}</QuestContentText>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, minHeight: 44, marginTop: DESIGN_TOKENS.spacing.xs },
  toggleText: { fontSize: 15, fontWeight: '600' },
})
