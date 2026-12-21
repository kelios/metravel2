import React, { useCallback } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTrackedImpression } from '@/hooks/useTrackedImpression'
import { shouldHandleLinkClick, type LinkPressEvent } from '@/components/ui/LinkPressable'
import { queueAnalyticsEvent } from '@/utils/analytics'
import { CITY_NAV_IDS, CITY_NAV_TRAVEL_ID, type ArticleCityId, type ArticleCityNavigation as Navigation } from './travelArticleCityNavigation'

export function ArticleCityNavigation({ navigation, onChoice }: {
  navigation: Navigation; onChoice: (id: string, link?: HTMLAnchorElement) => void
}) {
  const colors = useThemedColors()
  const impression = useTrackedImpression('article-city-navigation:816', useCallback(() => {
    if (Platform.OS === 'web') queueAnalyticsEvent('article_city_nav_impression', { travel_id: CITY_NAV_TRAVEL_ID })
  }, []))
  const select = (id: ArticleCityId, link?: HTMLAnchorElement) => {
    if (!CITY_NAV_IDS.includes(id)) return
    if (Platform.OS === 'web') queueAnalyticsEvent('article_city_nav_click', { travel_id: CITY_NAV_TRAVEL_ID, city: id })
    onChoice(id, link)
  }
  return <View ref={impression.ref} testID="travel-article-city-navigation" style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
    <Text accessibilityRole="header" aria-level={2} style={[styles.heading,{color:colors.text}]}>{navigation.heading}</Text>
    <Text style={{color:colors.textMuted,fontSize:DESIGN_TOKENS.typography.sizes.xs}}>{navigation.note}</Text>
    <View style={styles.choices}>
      {navigation.choices.map(({id,text}) => Platform.OS === 'web' ? <a key={id} href={`#${id}`} style={{ color:colors.primaryText, display:'inline-flex', alignItems:'center', minHeight:44, textDecoration:'underline', paddingInline:4 }} onClick={event => {
        if (shouldHandleLinkClick(event as unknown as LinkPressEvent)) select(id,event.currentTarget)
      }}>{text}</a> : <Pressable key={id} accessibilityRole="button" style={styles.choice} onPress={() => select(id)}><Text style={{color:colors.primaryText,textDecorationLine:'underline'}}>{text}</Text></Pressable>)}
    </View>
  </View>
}
const styles = StyleSheet.create({
  card:{width:'100%',borderWidth:1,borderRadius:DESIGN_TOKENS.radii.md,padding:DESIGN_TOKENS.spacing.xs,marginBottom:DESIGN_TOKENS.spacing.sm},
  heading:{fontSize:DESIGN_TOKENS.typography.sizes.md,fontWeight:'700'},
  choices:{flexDirection:'row',flexWrap:'wrap',gap:DESIGN_TOKENS.spacing.xxs},
  choice:{minHeight:44,justifyContent:'center',paddingHorizontal:4},
})
