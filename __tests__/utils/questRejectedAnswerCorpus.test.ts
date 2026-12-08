/**
 * #1631: страж границ морфологического прохода.
 *
 * С 29.08.2026 проверка ответа многопроходная: строгое сравнение, а следом
 * словоформа, ведущее слово, описка и уточнение по профилю языка
 * (`utils/questAnswerMatching.ts`, #3816). Проход умеет только ДОБАВЛЯТЬ принимаемые формы, и ошибка такого
 * расширения тихая — игрок, чей неверный ответ засчитали, об этом не сообщит.
 * Юнит-тесты правила проверяют десяток пар; здесь проверяется весь корпус
 * реальных отказов, которые продукт вынес до появления прохода.
 *
 * Чувствительность стража проверена, а не предположена. Если отключить список
 * `ENDINGS` (считать окончанием любой хвост ≤3 букв), тест падает и называет
 * конкретные вводы — с #3816 это `папороть` и `папароть кветка`. Описки
 * верного ответа (`бирюзованя`, `папороть кветка`) с #3816 законно принимает
 * проход опечаток `utils/questAnswerMatching.ts`; они вынесены в закрытый
 * список `TYPOS_OF_CORRECT_ANSWER`, и отдельный тест требует, чтобы список не
 * устаревал. Предел честно измерен тем же способом: снижение
 * `MIN_COMMON_PREFIX` с 3 до 2 корпус НЕ ловит — на 83 записях такой пары
 * просто нет. Корпус сторожит состав окончаний, а пороги длины остаются на
 * юнит-тестах правила (`questAnswerMorphology*.test.ts`,
 * `questAnswerMatching.test.ts`).
 */
import {
  QUEST_REJECTED_ANSWER_CORPUS,
  type RejectedAnswerCase,
} from '@/__tests__/fixtures/questRejectedAnswerCorpus'
import { buildAnswerChecker } from '@/utils/questAdapters'

const describeCase = (item: RejectedAnswerCase): string =>
  `${item.quest}/${item.step} (шаг ${item.stepDbId}): «${item.input}» при словаре ${item.answerValue}`

describe('корпус отклонённых ответов остаётся отклонённым', () => {
  it('корпус не выродился: записи есть и покрывают закрытые типы ответа', () => {
    // Пустой или усохший корпус прошёл бы «зелёным», ничего не проверив.
    expect(QUEST_REJECTED_ANSWER_CORPUS.length).toBeGreaterThanOrEqual(80)
    expect(new Set(QUEST_REJECTED_ANSWER_CORPUS.map((item) => item.answerType)))
      .toEqual(new Set(['exact_any', 'range', 'exact']))
  })

  it('каждый словарь корпуса разбирается: чекер не должен быть «отклоняю всё»', () => {
    // `buildAnswerChecker` на битом `value` возвращает `() => false`. Тогда
    // основная проверка ниже прошла бы по ложной причине — не потому, что
    // правило держит границы, а потому, что шаг не принимает вообще ничего.
    const broken = QUEST_REJECTED_ANSWER_CORPUS.filter((item) => {
      if (item.answerType !== 'exact_any') return false
      try {
        return !Array.isArray(JSON.parse(item.answerValue))
      } catch {
        return true
      }
    })

    expect(broken.map(describeCase)).toEqual([])
  })

  // #3816: проверка прощает одну описку в слове от 8 букв (две — от 13). Эти
  // вводы — описки ВЕРНОГО ответа, отклонённые до допуска опечаток; каждый
  // разобран вручную 08.12.2026. Список закрытый: новый принятый ввод корпуса
  // роняет тест ниже, пока его не разберут и не впишут сюда с причиной.
  const TYPOS_OF_CORRECT_ANSWER: ReadonlyMap<string, string> = new Map([
    ['бирюзованя', 'описка «бирюзовая»: одна перестановка букв'],
    ['папороть кветка', 'описка «папороць кветка» (купальский цветок папоротника): одна замена'],
    ['папарать кветка', 'описка «папараць кветка»: одна замена'],
  ])

  it('ни один исторически отклонённый ответ не принимается, кроме разобранных описок верного ответа', () => {
    const nowAccepted = QUEST_REJECTED_ANSWER_CORPUS.filter((item) =>
      buildAnswerChecker(item.answerType, item.answerValue)(item.input),
    )

    expect(nowAccepted.filter((item) => !TYPOS_OF_CORRECT_ANSWER.has(item.input)).map(describeCase)).toEqual([])
  })

  it('разобранные описки действительно принимаются: список не устарел', () => {
    // Запись, которая снова отклоняется, означает, что допуск сузился, — список
    // обязан это показать, а не молча держать мёртвое исключение.
    const listed = QUEST_REJECTED_ANSWER_CORPUS.filter((item) => TYPOS_OF_CORRECT_ANSWER.has(item.input))
    expect(new Set(listed.map((item) => item.input))).toEqual(new Set(TYPOS_OF_CORRECT_ANSWER.keys()))
    expect(listed.filter((item) => !buildAnswerChecker(item.answerType, item.answerValue)(item.input)).map(describeCase))
      .toEqual([])
  })

  it('корпус живой: те же вводы принимаются, если положить их в словарь', () => {
    // Контроль самого метода — иначе тест выше остался бы зелёным и на чекере,
    // который просто всегда отвечает «нет».
    const sample = QUEST_REJECTED_ANSWER_CORPUS.find((item) => item.answerType === 'exact_any')!
    const widened = JSON.stringify([...JSON.parse(sample.answerValue), sample.input])

    expect(buildAnswerChecker('exact_any', widened)(sample.input)).toBe(true)
  })
})
