import { buildRetrievalQuery, isFollowUpQuestion, isStandaloneQuestion, resolveRetrievalAnchor } from '@/api/aiAssist/retrievalQuery'

/**
 * Опора уточнений (#2719) в общем для экрана и сервера `/ai/ask` модуле (#2884):
 * без `@/`-импортов, чтобы `scripts/ai-assist` собирался тем же кодом.
 */
describe('aiAssist retrievalQuery: опора уточнений (#2719 → #2884)', () => {
  it('уточнение в диалоге ищется вместе с прошлым запросом, своё место — само по себе', () => {
    const previous = 'Какие квесты есть в Гродно?'
    expect(isFollowUpQuestion('А какой из них подойдёт детям?')).toBe(true)
    expect(isFollowUpQuestion('Што там паглядзець?')).toBe(true)
    expect(isFollowUpQuestion('And which of them is for kids?')).toBe(true)
    expect(isFollowUpQuestion('Какие квесты есть в Минске?')).toBe(false)
    // #3277: польское «A …» — уточнение, когда за ним польское служебное слово; английский артикль — нет.
    for (const followUp of ['A coś dla dziecka?', 'A z dzieckiem?', 'A dla ośmiolatka?', 'A który jest krótszy?', 'A co z psem?', 'A może coś na godzinę?']) {
      expect({ followUp, is: isFollowUpQuestion(followUp) }).toEqual({ followUp, is: true })
    }
    for (const standalone of ['A quest for kids in Minsk', 'A good route for a weekend?', 'Atrakcje dla dzieci']) {
      expect({ standalone, is: isFollowUpQuestion(standalone) }).toEqual({ standalone, is: false })
    }
    expect(buildRetrievalQuery('A coś dla dziecka?', 'Co zobaczyć we Wrocławiu?')).toBe('Co zobaczyć we Wrocławiu? A coś dla dziecka?')
    // Английский артикль «A …» и «этой зимой» — не уточнение.
    expect(isFollowUpQuestion('A good castle for kids?')).toBe(false)
    expect(isFollowUpQuestion('A weekend with kids — where to go?')).toBe(false)
    expect(isFollowUpQuestion('Куда поехать этой зимой с детьми?')).toBe(false)
    expect(isFollowUpQuestion('A co w Gdańsku?')).toBe(true)
    // #4208 (lv63, ход 1): «оттуда» ссылается на прошлый вопрос на всех языках сайта, польское «A dokąd / A skąd …» —
    // уточнение, как «A gdzie …». Раньше «A dokąd stamtąd pojechać nad morze?» после вопроса о Риге искалось без города.
    for (const followUp of ['A dokąd stamtąd pojechać nad morze?', 'A dokąd pojechać nad morze?', 'Dokąd stamtąd pojechać na jeden dzień?', 'A skąd najlepiej zacząć?', 'Куды адтуль з\'ездзіць на дзень?', 'Куди звідти поїхати на день?']) {
      expect({ followUp, is: isFollowUpQuestion(followUp) }).toEqual({ followUp, is: true })
    }
    // Самостоятельный вопрос с теми же словами внутри уточнением не стал.
    for (const standalone of ['Dokąd pojechać nad morze w lipcu?', 'Skąd wyruszyć na Rysy?', 'A dokąd pojechać z Krakowa na weekend?']) {
      expect({ standalone, is: isStandaloneQuestion(standalone) }).toEqual({ standalone, is: true })
    }
    const riga = 'Wybieramy się do Rygi na cztery dni. Od czego zacząć zwiedzanie?'
    expect(buildRetrievalQuery('A dokąd stamtąd pojechać nad morze?', riga)).toBe(`${riga} A dokąd stamtąd pojechać nad morze?`)
    expect(resolveRetrievalAnchor([{ role: 'user', text: riga }, { role: 'assistant', text: '…' }, { role: 'user', text: 'A dokąd stamtąd pojechać nad morze?' }])).toBe(riga)

    expect(buildRetrievalQuery('А какой из них подойдёт детям?', previous)).toBe('Какие квесты есть в Гродно? А какой из них подойдёт детям?')
    expect(buildRetrievalQuery('А в Бресте?', previous)).toBe('А в Бресте?')
    expect(buildRetrievalQuery('Что посмотреть в Риге?', previous)).toBe('Что посмотреть в Риге?')
    expect(buildRetrievalQuery('А какой из них подойдёт детям?', null)).toBe('А какой из них подойдёт детям?')
    // Своё место после «про/на» — тоже самостоятельный вопрос.
    expect(buildRetrievalQuery('А про Брест?', previous)).toBe('А про Брест?')
    expect(buildRetrievalQuery('А на Нарочи что есть?', previous)).toBe('А на Нарочи что есть?')
    // Английское «I …» — местоимение, а не польское «И …»; «is there/there are» — оборот.
    expect(isFollowUpQuestion('I want to see castles with kids')).toBe(false)
    expect(isFollowUpQuestion("I'm looking for a quest")).toBe(false)
    expect(isFollowUpQuestion('Is there a quest for kids?')).toBe(false)
    expect(isFollowUpQuestion('There are castles nearby?')).toBe(false)
    expect(isFollowUpQuestion('Are there cafes there?')).toBe(true)
    expect(isFollowUpQuestion('A co z dziećmi?')).toBe(true)
    expect(isFollowUpQuestion('I gdzie zaparkować?')).toBe(true)
  })

  it('самостоятельный вопрос: с местом — да, уточнение без места — нет', () => {
    expect(isStandaloneQuestion('Какие квесты есть в Гродно?')).toBe(true)
    expect(isStandaloneQuestion('А в Бресте?')).toBe(true)
    expect(isStandaloneQuestion('А какой из них подойдёт детям?')).toBe(false)
  })

  it('опора из истории — последний самостоятельный вопрос посетителя; уточнения и ответы модели опорой не становятся', () => {
    expect(resolveRetrievalAnchor([])).toBeNull()
    expect(
      resolveRetrievalAnchor([
        { role: 'user', text: 'Что посмотреть в Несвиже?' },
        { role: 'assistant', text: 'Несвижский замок и парк.' },
      ]),
    ).toBe('Что посмотреть в Несвиже?')
    // Цепочка уточнений: опора — Несвиж, а не «А там есть музеи?» и не «Где поесть там?».
    expect(
      resolveRetrievalAnchor([
        { role: 'user', text: 'Что  посмотреть в Несвиже? ' },
        { role: 'assistant', text: 'Замок.' },
        { role: 'user', text: 'А какой подойдёт детям?' },
        { role: 'assistant', text: 'Парк.' },
        { role: 'user', text: 'А там есть музеи?' },
        { role: 'assistant', text: 'Есть.' },
      ]),
    ).toBe('Что посмотреть в Несвиже?')
    // Своё место в уточнении переключает опору.
    expect(
      resolveRetrievalAnchor([
        { role: 'user', text: 'Что посмотреть в Несвиже?' },
        { role: 'assistant', text: 'Замок.' },
        { role: 'user', text: 'А в Бресте?' },
        { role: 'assistant', text: 'Крепость.' },
      ]),
    ).toBe('А в Бресте?')
    // Ответ модели с названием места — не вопрос посетителя.
    expect(resolveRetrievalAnchor([{ role: 'assistant', text: 'Поезжайте в Гродно.' }, { role: 'user', text: 'А из них?' }])).toBeNull()
    // Склейка ровно такая же, как у клиента llamacpp.
    const history = [
      { role: 'user' as const, text: 'Какие квесты есть в Гродно?' },
      { role: 'assistant' as const, text: 'Три квеста.' },
    ]
    expect(buildRetrievalQuery('А какой из них подойдёт детям?', resolveRetrievalAnchor(history))).toBe(
      'Какие квесты есть в Гродно? А какой из них подойдёт детям?',
    )
  })
})
