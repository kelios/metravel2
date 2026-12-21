/** Звание теста-самопроверки: выдаётся при числе отметок не меньше `min`. */
export interface SelfcheckTier {
  min: number
  title: string
  text: string
  link?: string
  linkLabel?: string
}

export interface MatchPair {
  left: string
  right: string
  /** Короткий факт, который показывается после верной пары. */
  fact?: string
}

/** Игра «пары»: соединить левую карточку с правой. Засчитывается, когда собраны все пары. */
export interface MatchGame {
  kind: 'match'
  pairs: MatchPair[]
}

export interface PickItem {
  label: string
  correct: boolean
  /** Мягкое пояснение, почему вещь лишняя или нужная. */
  hint?: string
}

/** «Выбери нужное»: собрать все верные предметы без лишних. */
export interface PickGame {
  kind: 'pick'
  items: PickItem[]
}

/**
 * «Фото по кусочкам» (#3551): снимок под инеем 3×3, плитки тают по одной.
 * Ответ выбирается из вариантов; неверный вариант растапливает ещё плитку.
 * Чем меньше открыто плиток к разгадке, тем больше снежинок. Засчитывается разгадкой.
 */
export interface RevealGame {
  kind: 'reveal'
  /** Свой кадр из статьи metravel.by. */
  image: string
  /** Описание снимка для чтения с экрана — без ответа. */
  alt: string
  options: string[]
  /** Индекс верного варианта в `options`. */
  answer: number
  /** Короткий факт после разгадки. */
  fact?: string
}

export interface BracketEntry {
  label: string
  note?: string
  /** Внутренний маршрут статьи о месте — кнопка у победителя. */
  link?: string
}

/**
 * «Битва» (#3551): 4 или 8 вариантов, выбор в парах до победителя.
 * Засчитывается, когда выбран победитель.
 */
export interface BracketGame {
  kind: 'bracket'
  entries: BracketEntry[]
}

export interface StoryChoice {
  label: string
  /** `id` следующей сцены. */
  to: string
}

/** Сцена истории: с выборами — развилка, с `ending` — концовка. */
export interface StoryScene {
  id: string
  text: string
  choices?: StoryChoice[]
  /** Название концовки; у концовки нет выборов. */
  ending?: string
}

/**
 * «История с выбором» (#3552): читатель решает, что делать герою, и доходит до одной
 * из концовок. Граф без циклов. Засчитывается, когда достигнута концовка.
 */
export interface StoryGame {
  kind: 'story'
  start: string
  scenes: StoryScene[]
}

export interface TrueFalseItem {
  statement: string
  isTrue: boolean
  /** Пояснение после ответа — верного или нет. */
  explain: string
}

/** «Правда или выдумка» (#3552): карточки по одной. Засчитывается, когда отвечены все. */
export interface TrueFalseGame {
  kind: 'truefalse'
  items: TrueFalseItem[]
}

/** Раунд «Или — или»: правый вариант добавляет очко смелости. */
export interface ThisOrThatRound {
  left: string
  right: string
}

/**
 * «Или — или» (#3552): несколько выборов из двух, звание — по числу правых вариантов
 * (пороги как у теста-самопроверки). Засчитывается при любом итоге.
 */
export interface ThisOrThatGame {
  kind: 'thisorthat'
  rounds: ThisOrThatRound[]
  tiers: SelfcheckTier[]
}

/** Вопрос «Угадай число»: ответ на шкале от `min` до `max` с шагом `step`. */
export interface EstimateQuestion {
  question: string
  min: number
  max: number
  answer: number
  step: number
  /** Единица после числа: «м», «км», «год». */
  unit: string
  fact?: string
}

/**
 * «Угадай число» (#3553): несколько вопросов, ответ ставится на шкале. Снежинки — по
 * точности (доля ошибки от размаха шкалы). Засчитывается, когда отвечены все вопросы.
 */
export interface EstimateGame {
  kind: 'estimate'
  questions: EstimateQuestion[]
}

export interface OrderItem {
  label: string
  /** Дата или пояснение, видно после того, как пункт встал на место. */
  note?: string
}

/** «По порядку» (#3553): пункты в данных — в верном порядке, на экране перемешаны. Засчитывается, когда собран порядок. */
export interface OrderGame {
  kind: 'order'
  items: OrderItem[]
}

export interface MemoryPair {
  /** Свой кадр из статьи metravel.by. */
  image: string
  label: string
  link?: string
}

/** «Мемори» (#3553): карточки фото и названий рубашкой вверх, пары открываются по две. Засчитывается, когда найдены все пары. */
export interface MemoryGame {
  kind: 'memory'
  pairs: MemoryPair[]
}

/** Раунд «Найдите лишнее»: `odd` — индекс лишнего в `items`. */
export interface OddOneRound {
  items: string[]
  odd: number
  /** Почему лишнее — лишнее. */
  hint: string
}

/** «Найдите лишнее» (#3553): ряды по одному. Засчитывается, когда пройдены все ряды. */
export interface OddOneGame {
  kind: 'oddone'
  rounds: OddOneRound[]
}

/** «Сотри иней» (#3554): колода как у гадания; карточка открывается, когда стёрто 60 % инея. */
export interface ScratchGame {
  kind: 'scratch'
  items: string[]
}

export type KitGame =
  | MatchGame
  | PickGame
  | RevealGame
  | BracketGame
  | StoryGame
  | TrueFalseGame
  | ThisOrThatGame
  | EstimateGame
  | OrderGame
  | MemoryGame
  | OddOneGame
  | ScratchGame

export const KIT_KINDS = [
  'match', 'pick', 'reveal', 'bracket', 'story', 'truefalse', 'thisorthat', 'estimate', 'order', 'memory', 'oddone', 'scratch',
] as const satisfies readonly KitGame['kind'][]

export const isKitKind = (value: unknown): value is KitGame['kind'] =>
  KIT_KINDS.some(kind => kind === value)
