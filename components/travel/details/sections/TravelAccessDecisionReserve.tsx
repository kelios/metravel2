import React from 'react'
import { View } from 'react-native'

// #4356: на 390 px девять правил занимают 2509 px, на 1440 px восемь — 1037 px.
// Без резерва секция карты вырастала с 1416 до 4281 px уже под читателем.
// Остаток снимает общий measured-flow, как у профилей высот.
const ROW_HEIGHT = 200
const HEADER_HEIGHT = 120
// Старт, дорога и наш визит стоят перед правилами.
const LEAD_CELLS = 3
const DESKTOP_COLUMNS = 3

export function getAccessDecisionReserveHeight(decision: unknown, isMobile: boolean): number {
  const rules = (decision as { rules?: unknown } | null | undefined)?.rules
  if (!Array.isArray(rules) || rules.length === 0) return 0
  const columns = isMobile ? 1 : DESKTOP_COLUMNS
  const rows = Math.ceil(LEAD_CELLS / columns) + Math.ceil(rules.length / columns)
  return HEADER_HEIGHT + rows * ROW_HEIGHT
}

export function TravelAccessDecisionReserve({ decision, isMobile }: { decision: unknown; isMobile: boolean }) {
  const height = getAccessDecisionReserveHeight(decision, isMobile)
  if (!height) return null
  return (
    <View
      testID="travel-access-decision-reserve"
      style={{ height }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    />
  )
}
