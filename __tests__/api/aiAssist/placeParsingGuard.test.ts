/**
 * Страж от второй реализации разбора места (#3464).
 *
 * Место вопроса и место в тексте карточки разбирает один код: `promptPlace.ts` со своим нижним слоем
 * `placeWords.ts` (слова вопроса и закрытый список окончаний, `startsWithName`; слой вынесен в #3683, читает
 * его только `promptPlace.ts`), таблицы `placeCountries.ts` и место назначения вопроса `questionPlace.ts`. Дважды рядом
 * заводили «лёгкое» сравнение — и оба раза оно ошибалось на живых вопросах:
 *   - `samePlaceWord` сравнивал два слова по общему началу: «szkołę» = «Szkocji», «Кубани» = «Куба» (lv132);
 *   - `BROAD_PLACE_RE` узнавал часть света и «мир» по началу слова: «в Миргороде» = «в мире».
 * Страж читает исходники ассистента и не даёт вернуть ни эти имена, ни сам приём.
 */
import { readdirSync, readFileSync, statSync } from 'fs'
import { join, relative } from 'path'

const ROOT = join(__dirname, '../../..')
const DIRS = ['api/aiAssist', 'scripts/ai-assist', 'scripts/ai-assistant-eval']

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const file = join(dir, name)
    return statSync(file).isDirectory() ? walk(file) : /\.(?:ts|tsx|mjs|js)$/.test(name) ? [file] : []
  })

const sources = DIRS.flatMap((dir) => walk(join(ROOT, dir))).map((file) => ({ file: relative(ROOT, file), text: readFileSync(file, 'utf8') }))
/** Код без комментариев: история в комментариях называет удалённые функции — это не их возврат. */
const codeOf = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const filesWith = (pattern: RegExp, except: readonly string[] = []): string[] => sources.filter((source) => !except.includes(source.file) && pattern.test(codeOf(source.text))).map((source) => source.file)

describe('разбор места — один на ассистента (#3464)', () => {
  it('исходники ассистента найдены', () => {
    expect(sources.length).toBeGreaterThan(60)
    expect(sources.map((source) => source.file)).toEqual(expect.arrayContaining(['api/aiAssist/promptPlace.ts', 'api/aiAssist/placeWords.ts', 'api/aiAssist/questionPlace.ts', 'scripts/ai-assist/worldTrails.ts', 'scripts/ai-assist/sourceSelection.ts']))
  })

  it('удалённых сравнений по началу слова нет: `samePlaceWord`, `BROAD_PLACE_RE`, `isContinentSide`', () => {
    expect(filesWith(/\b(?:samePlaceWord|BROAD_PLACE_RE|isContinentSide)\b/)).toEqual([])
  })

  it('общее начало двух слов считается в одном месте — внутри разбора формы `startsWithName`', () => {
    expect(filesWith(/\bsharedPrefix\b/)).toEqual(['api/aiAssist/placeWords.ts'])
    const code = codeOf(sources.find((source) => source.file === 'api/aiAssist/placeWords.ts')!.text)
    // Объявление и единственный вызов: результат сверяется со списком окончаний, а не с порогом длины.
    expect(code.match(/\bsharedPrefix\(/g)).toHaveLength(1)
    expect(code).toMatch(/const startsWithName = [\s\S]{0,200}?const shared = sharedPrefix\(word, stem\)/)
  })

  it('закрытый список окончаний — один: собственных списков падежных окончаний в других модулях нет', () => {
    // Примета списка — подряд идущие окончания «ами|ями» либо «ach|ami» в выражении.
    expect(filesWith(/ами\|ями|ach\|ami/, ['api/aiAssist/placeWords.ts'])).toEqual([])
  })

  // #3683: разбор разложен на два файла по слоям — это по-прежнему одна реализация.
  it('нижний слой разбора — один: его функции объявлены только в `placeWords.ts`, а читает его только `promptPlace.ts`', () => {
    expect(filesWith(/\bconst (?:startsWithName|stemsOf|formStems|formOfStems|adjectiveStem|sharedPrefix) =/)).toEqual(['api/aiAssist/placeWords.ts'])
    // Потребители берут место через экспорт `promptPlace.ts`: свой разбор из слов и окончаний слоя не собрать.
    expect(filesWith(/from '[^'\n]*\/placeWords(?:\.ts)?'/, ['api/aiAssist/promptPlace.ts'])).toEqual([])
    // Слой ничего не знает о карточках и странах: из модулей зоны он читает только таблицу уточнений.
    const imports = codeOf(sources.find((source) => source.file === 'api/aiAssist/placeWords.ts')!.text).match(/from '[^']+'/g)
    expect(imports).toEqual(["from './placeCountries.ts'"])
  })

  it('часть света и «весь мир» узнаются по таблице, а не выражением с началами слов', () => {
    // Два начала названий частей света или «мира» в одном выражении — второй словарь мимо `placeCountries.ts`.
    const stems = /(?:европ|еўроп|europ)[^\n]{0,80}(?:ази|азі|asia|azj|африк|afri)|(?:мир\||world\|)[^\n]{0,40}(?:свет|світ|świat|swiat)/iu
    expect(filesWith(stems, ['api/aiAssist/placeCountries.ts'])).toEqual([])
  })

  it('сырой список слов после предлога читает только общий разбор места вопроса', () => {
    // `namedDestinations` и `namedPlaces` отдают и месяц («in March»), и часть света, и уточнение («Северной»):
    // потребитель берёт место из `askedDestinations` (`questionPlace.ts`).
    expect(filesWith(/\b(?:namedDestinations|namedPlaces|placesWithPrepositions)\b/, ['api/aiAssist/topicGate.ts', 'api/aiAssist/questionPlace.ts'])).toEqual([])
  })

  it('оба яруса и план читают место вопроса из одного модуля', () => {
    for (const file of ['scripts/ai-assist/sourceSelection.ts', 'scripts/ai-assist/worldTrails.ts', 'scripts/ai-assist/app.ts', 'api/aiAssist/planIntent.ts', 'api/aiAssist/sourceRef.ts']) {
      const code = codeOf(sources.find((source) => source.file === file)!.text)
      expect({ file, shared: /from '(?:\.\.\/\.\.\/api\/aiAssist|\.)\/questionPlace\.ts'/.test(code) }).toEqual({ file, shared: true })
    }
  })
})
