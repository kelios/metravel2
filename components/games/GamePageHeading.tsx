import { createContext, useCallback, useContext, useEffect, useState, type ComponentProps } from 'react'

import { Heading } from '@/components/ui/Typography'

/**
 * #4392: главный заголовок страницы занятия. На телефоне строка шапки (`HeaderContextBar`) сама
 * становится h1, если экран не сказал, что h1 у него в содержании (`titleInContent`, #2099).
 * У страницы занятия h1 в содержании есть не всегда: описание (`GameIntro`), раунд
 * (`GameRoundFrame`) и «не найдено» его рисуют, а загрузка, ошибка, предупреждение водителю и
 * загрузка содержания раунда — нет. Поэтому h1 сам заявляет о себе экрану, пока смонтирован:
 * у скринридера ровно один h1 в любом состоянии страницы, без списка состояний в экране.
 * Хаб `/games` пользуется тем же механизмом (#4401): его h1 тоже заявляет о себе экрану.
 */
type ClaimHeading = () => () => void

const GamePageHeadingContext = createContext<ClaimHeading | null>(null)

export const GamePageHeadingProvider = GamePageHeadingContext.Provider

/** Для экрана: функция заявки (её отдают в провайдер) и есть ли сейчас h1 в содержании. */
export function useGamePageHeadingOwner(): { claim: ClaimHeading; inContent: boolean } {
  const [count, setCount] = useState(0)
  const claim = useCallback<ClaimHeading>(() => {
    setCount(value => value + 1)
    return () => setCount(value => value - 1)
  }, [])
  return { claim, inContent: count > 0 }
}

/** h1 страницы раздела игр; без провайдера — обычный h1. */
export default function GamePageHeading(props: Omit<ComponentProps<typeof Heading>, 'level'>) {
  const claim = useContext(GamePageHeadingContext)
  useEffect(() => claim?.(), [claim])
  return <Heading {...props} level={1} />
}
