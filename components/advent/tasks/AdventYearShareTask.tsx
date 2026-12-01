import { lazy, memo, Suspense, useCallback, useMemo, useRef, useState } from 'react'
import { Text, View } from 'react-native'

import { translate as i18nT } from '@/i18n'
import AdventCelebration from '../AdventCelebration'
import type { AdventGameShareContext } from './AdventGameShare'
import { useAdventPaper } from '../useAdventPaper'
import { createAdventGameStyles } from './adventGameStyles'

// Карточка итогов тянет запрос и рисовалку картинки — грузится по требованию, как в листе (#2868).
const AdventYearInReviewCard = lazy(() => import('../AdventYearInReviewCard'))

type Props = {
  xp?: number
  onComplete: () => void
  share: AdventGameShareContext
}

/**
 * «Итоги года» (#3554): личная карточка 2026 года; дверца засчитывается, когда ею
 * поделились или скачали (пустой год — сразу). Только для аккаунта: гостю лист
 * показывает вход, итогов у гостя нет.
 */
function AdventYearShareTask({ xp, onComplete, share }: Props) {
  const paper = useAdventPaper()
  const styles = useMemo(() => createAdventGameStyles(paper), [paper])
  // Причина зачёта: «Итоги отправлены» — только после шеринга; пустой или недоступный год — просто зачёт.
  const [done, setDone] = useState<'shared' | 'empty' | null>(null)
  const completed = useRef(false)

  const finish = useCallback((reason: 'shared' | 'empty') => {
    setDone(reason)
    if (completed.current) return
    completed.current = true
    onComplete()
  }, [onComplete])

  return (
    <View style={styles.wrap} testID="advent-yearshare">
      {done ? null : <Text style={styles.lead}>{i18nT('adventStatic:game.yearshare.lead')}</Text>}
      <Suspense fallback={null}>
        <AdventYearInReviewCard year={share.year} preview={share.preview} onDone={finish} />
      </Suspense>
      {done ? (
        <AdventCelebration
          testID="advent-yearshare-celebration"
          text={done === 'shared' ? i18nT('adventStatic:game.yearshare.done') : i18nT('adventStatic:game.yearshare.doneEmpty')}
          xp={xp}
        />
      ) : null}
    </View>
  )
}

export default memo(AdventYearShareTask)
