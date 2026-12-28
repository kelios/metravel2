import { lazy, Suspense, useContext } from 'react'
import { View } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { DepartureOriginRowContext } from './departureOriginRowContext'

const DepartureOriginPicker = lazy(() => import('./DepartureOriginPicker'))

/** Ширина свёрнутой пилюли: место до загрузки чанка, чтобы соседи по ряду не сдвигались. */
const PILL_WIDTH = { labelled: 270, short: 165 }

/** Выбор города отправления в ряду каталога: грузится вместе с лентой, а не с маршрутом. */
export default function DepartureOriginSlot() {
  const row = useContext(DepartureOriginRowContext)
  return (
    <Suspense
      fallback={
        <View
          style={{
            width: row?.labelled ? PILL_WIDTH.labelled : PILL_WIDTH.short,
            maxWidth: '100%',
            minHeight: DESIGN_TOKENS.touchTarget.minHeight,
          }}
        />
      }
    >
      <DepartureOriginPicker />
    </Suspense>
  )
}
