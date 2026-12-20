import { Component, lazy, Suspense, type ReactNode } from 'react'
import { View } from 'react-native'

import { webDataSetProps } from '@/utils/webProps'

// Игровой код (API игр, каталог, карточки) — общий ленивый модуль встроек игр
// (`gamesEmbedModules`, один файл на все поверхности): ни стартовый чанк главной, ни чанк
// «Маршрутов на выходные» его не несут (#4283).
const HomeGamesSection = lazy(() => Promise.resolve(import('@/components/games/slot/gamesEmbedModules'))
  .then(m => ({ default: m.HomeGamesSection })))

const EMPTY_MARKER = <View testID="home-games-empty" {...webDataSetProps({ homeGames: 'empty' })} />

/**
 * Сбой загрузки игрового чанка или рендера секции не должен ронять соседние «Маршруты на
 * выходные»: секция просто исчезает. Своя минимальная граница вместо общего
 * `components/ui/ErrorBoundary`: новый статический импорт общего модуля в чанке главной
 * перестраивает слияние общих групп сборки.
 */
class HomeGamesBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? EMPTY_MARKER : this.props.children
  }
}

/**
 * Рамка секции «Игры в дорогу» сразу после «Маршрутов на выходные» (#4283). Своего ожидания
 * прокрутки у неё нет: рамка стоит в конце отложенного чанка выходных и грузит игровой
 * чанк вместе с ним, а новое место отложенной загрузки требует решения владелицы в реестре
 * `docs/RULES.md` → «Web loading and hydration policy».
 *
 * Резерв высоты и отступ задаёт CSS по маркеру `[data-home-games-slot]`
 * (`scripts/lib/homeResponsiveCss.js`): пока секция читает каталог — резерв держит место,
 * готовая секция (`data-home-games="ready"`) занимает свою высоту, пустой каталог или сбой
 * (`data-home-games="empty"`) снимает и резерв, и отступ.
 */
export default function HomeGamesSlot() {
  return (
    <View testID="home-games-slot" {...webDataSetProps({ homeGamesSlot: true })}>
      <HomeGamesBoundary>
        <Suspense fallback={null}>
          <HomeGamesSection />
        </Suspense>
      </HomeGamesBoundary>
    </View>
  )
}
