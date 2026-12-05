import { render, screen } from '@testing-library/react-native'

import { AI_OFFTOPIC_STRIKES_TO_BLOCK } from '@/api/aiAssist/policy'
import { AssistantTurnCard } from '@/components/screens/assistant/AssistantTurnCard'
import { createAssistantStyles } from '@/components/screens/assistant/assistantStyles'
import type { AssistantTurn } from '@/components/screens/assistant/useAssistantChat'
import { useThemedColors } from '@/hooks/useTheme'

// #3479 п.2: порог блокировки за вопросы не по теме называет служба (`strikes_to_block`). Он настраивается
// (`AI_ASK_OFFTOPIC_STRIKES`): на отладочном стеке третий вопрос не по теме ввод не закрывает, а карточка
// хода сравнивала число с продуктовой константой и писала «ассистент закрыт до завтра» при открытом вводе.
const turn = (patch: Partial<AssistantTurn> = {}): AssistantTurn => ({
  id: 't1',
  question: 'Как приготовить борщ?',
  answer: '',
  sources: [],
  status: 'off_topic',
  removedLinks: 0,
  retryAfterSec: null,
  usage: null,
  offTopicStrikes: 3,
  ...patch,
})

function Card({ item }: { item: AssistantTurn }) {
  const colors = useThemedColors()
  const styles = createAssistantStyles(colors, false)
  return <AssistantTurnCard turn={item} styles={styles} colors={colors} busy={false} onRetry={jest.fn()} onOpenCatalog={jest.fn()} />
}

const BLOCKED = 'Третий вопрос не по теме за сегодня — ассистент закрыт до завтра.'

describe('AssistantTurnCard: порог вопросов не по теме — от службы (#3479)', () => {
  it('служба назвала порог выше продуктового: третий вопрос — предупреждение с её порогом, а не «закрыт до завтра»', async () => {
    await render(<Card item={turn({ offTopicStrikes: 3, offTopicStrikesToBlock: 100000 })} />)
    expect(screen.queryByText(BLOCKED)).toBeNull()
    expect(screen.getByText(/3 из 100000/)).toBeTruthy()
  })

  it('порог службы достигнут — подпись блока', async () => {
    await render(<Card item={turn({ offTopicStrikes: 5, offTopicStrikesToBlock: 5 })} />)
    expect(screen.getByText(BLOCKED)).toBeTruthy()
  })

  it('служба порог не назвала — действует продуктовый', async () => {
    expect(AI_OFFTOPIC_STRIKES_TO_BLOCK).toBe(3)
    const { rerender } = await render(<Card item={turn({ offTopicStrikes: 2 })} />)
    expect(screen.getByText(/2 из 3/)).toBeTruthy()
    await rerender(<Card item={turn({ offTopicStrikes: 3, offTopicStrikesToBlock: null })} />)
    expect(screen.getByText(BLOCKED)).toBeTruthy()
  })

  it('отказ модели счётчиком не идёт: без предупреждения, какой бы порог ни был', async () => {
    await render(<Card item={turn({ offTopicStrikes: null, offTopicStrikesToBlock: 100000 })} />)
    expect(screen.queryByText(BLOCKED)).toBeNull()
    expect(screen.queryByText(/из 100000/)).toBeNull()
  })
})
