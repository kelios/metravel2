import { useEffect, useRef, type ElementRef } from 'react'
import { Platform, Text, type StyleProp, type TextStyle } from 'react-native'

import { translatePlural } from '@/i18n'

type RouletteResultStatusProps = {
  count: number
  revision: string
  style?: StyleProp<TextStyle>
}

export function RouletteResultStatus({ count, revision, style }: RouletteResultStatusProps) {
  const headingRef = useRef<ElementRef<typeof Text>>(null)
  const label = translatePlural('shared:app.tabs.roulette.result_count', count)

  useEffect(() => {
    if (Platform.OS !== 'web' || count < 1) return
    const node = headingRef.current as { focus?: () => void } | null
    node?.focus?.()
  }, [count, label, revision])

  if (count < 1) return null

  return (
    <Text
      ref={headingRef}
      testID="roulette-results-status"
      accessibilityRole="header"
      accessibilityLiveRegion="polite"
      style={style}
      {...(Platform.OS === 'web' ? { tabIndex: -1 as const } : {})}
    >
      {label}
    </Text>
  )
}
