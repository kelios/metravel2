import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { Body, Heading } from '@/components/ui/Typography'
import { useThemedColors } from '@/hooks/useTheme'
import { GameCardCue, gameCardStyles, gameToneColors, type GameTone } from './GamesUi'

export function GameCatalogCardHead({ tile, title, lang, eyebrow, eyebrowId, tone }: {
  tile: ReactNode; title: string; lang?: string; eyebrow: string | null; eyebrowId?: string; tone: GameTone
}) {
  const colors = useThemedColors()
  return (
    <View style={gameCardStyles.head}>
      {tile}
      <View style={gameCardStyles.headText}>
        {eyebrow !== null && <Body nativeID={eyebrowId} variant="small" color={gameToneColors(colors, tone).ink} style={styles.eyebrow}>{eyebrow}</Body>}
        <Heading level={3} lang={lang} style={gameCardStyles.title}>{title}</Heading>
      </View>
    </View>
  )
}

export function GameCatalogCardCue({ label }: { label: string }) {
  return <View style={gameCardStyles.footer}><GameCardCue label={label} /></View>
}

const styles = StyleSheet.create({ eyebrow: { fontWeight: '600' } })
