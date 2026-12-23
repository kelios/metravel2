import type {
  AdventCampaignConfig,
  AdventCampaignOverlay,
  AdventDoor,
  AdventDoorOverlay,
  AdventGame,
  AdventGameOverlay,
  AdventGift,
  AdventGiftOverlay,
  AdventRiddleQuestion,
  AdventRiddleQuestionOverlay,
  AdventSelfcheckTier,
  AdventTask,
  AdventTaskOverlay,
} from '@/types/advent'

const text = (candidate: string | undefined, fallback: string): string =>
  typeof candidate === 'string' && candidate.trim().length > 0 ? candidate : fallback

const optionalText = (candidate: string | undefined, fallback: string | undefined): string | undefined =>
  fallback === undefined ? undefined : text(candidate, fallback)

const applyQuestion = (question: AdventRiddleQuestion, patch: AdventRiddleQuestionOverlay | undefined): AdventRiddleQuestion => {
  if (!patch) return question
  const options =
    question.options && patch.options && patch.options.length === question.options.length && patch.options.every((o) => text(o, '') !== '')
      ? patch.options
      : question.options
  return { ...question, question: text(patch.question, question.question), hint: optionalText(patch.hint, question.hint), options }
}

/** Звания теста и «Или — или» (#3552): тексты по индексу, пороги и ссылки из RU. */
const applyTiers = (tiers: AdventSelfcheckTier[], patch: AdventGameOverlay['tiers']): AdventSelfcheckTier[] =>
  tiers.map((tier, index) => {
    const translated = patch?.[index]
    return {
      ...tier,
      title: text(translated?.title, tier.title),
      text: text(translated?.text, tier.text),
      linkLabel: optionalText(translated?.linkLabel, tier.linkLabel),
    }
  })

/** Перевод игры: тексты по индексу; ответы, флаги и ссылки остаются из RU (#3487). */
const applyGame = (game: AdventGame, patch: AdventGameOverlay | undefined): AdventGame => {
  if (!patch) return game
  switch (game.kind) {
    case 'selfcheck':
      return {
        ...game,
        items: game.items.map((item, index) => {
          const translated = patch.items?.[index]
          return text(typeof translated === 'string' ? translated : undefined, item)
        }),
        tiers: applyTiers(game.tiers, patch.tiers),
      }
    case 'match':
      return {
        ...game,
        pairs: game.pairs.map((pair, index) => {
          const translated = patch.pairs?.[index]
          return {
            ...pair,
            left: text(translated?.left, pair.left),
            right: text(translated?.right, pair.right),
            fact: optionalText(translated?.fact, pair.fact),
          }
        }),
      }
    case 'pick':
      return {
        ...game,
        items: game.items.map((item, index) => {
          const translated = patch.items?.[index]
          const entry = typeof translated === 'object' && translated ? translated : undefined
          return { ...item, label: text(entry?.label, item.label), hint: optionalText(entry?.hint, item.hint) }
        }),
      }
    case 'fortune':
      return {
        ...game,
        items: game.items.map((item, index) => {
          const translated = patch.items?.[index]
          return text(typeof translated === 'string' ? translated : undefined, item)
        }),
      }
    case 'wishlist':
      return {
        ...game,
        places: game.places.map((place, index) => ({ ...place, title: text(patch.places?.[index]?.title, place.title) })),
      }
    case 'reveal': {
      // Варианты — целиком или никак: смесь языков в одном ряду кнопок читается как ошибка.
      const options =
        patch.options && patch.options.length === game.options.length && patch.options.every((option) => text(option, '') !== '')
          ? patch.options
          : game.options
      return { ...game, options, alt: text(patch.alt, game.alt), fact: optionalText(patch.fact, game.fact) }
    }
    case 'bracket':
      return {
        ...game,
        entries: game.entries.map((entry, index) => {
          const translated = patch.entries?.[index]
          return { ...entry, label: text(translated?.label, entry.label), note: optionalText(translated?.note, entry.note) }
        }),
      }
    case 'story':
      return {
        ...game,
        scenes: game.scenes.map((scene, index) => {
          const translated = patch.scenes?.[index]
          return {
            ...scene,
            text: text(translated?.text, scene.text),
            ending: optionalText(translated?.ending, scene.ending),
            choices: scene.choices?.map((choice, choiceIndex) => ({ ...choice, label: text(translated?.choices?.[choiceIndex]?.label, choice.label) })),
          }
        }),
      }
    case 'truefalse':
      return {
        ...game,
        items: game.items.map((item, index) => {
          const translated = patch.statements?.[index]
          return { ...item, statement: text(translated?.statement, item.statement), explain: text(translated?.explain, item.explain) }
        }),
      }
    case 'thisorthat':
      return {
        ...game,
        rounds: game.rounds.map((round, index) => {
          const translated = patch.rounds?.[index]
          return { left: text(translated?.left, round.left), right: text(translated?.right, round.right) }
        }),
        tiers: applyTiers(game.tiers, patch.tiers),
      }
    case 'estimate':
      return {
        ...game,
        questions: game.questions.map((question, index) => {
          const translated = patch.questions?.[index]
          return {
            ...question,
            question: text(translated?.question, question.question),
            unit: text(translated?.unit, question.unit),
            fact: optionalText(translated?.fact, question.fact),
          }
        }),
      }
    case 'order':
      return {
        ...game,
        items: game.items.map((item, index) => {
          const translated = patch.entries?.[index]
          return { ...item, label: text(translated?.label, item.label), note: optionalText(translated?.note, item.note) }
        }),
      }
    case 'memory':
      return {
        ...game,
        pairs: game.pairs.map((pair, index) => ({ ...pair, label: text(patch.entries?.[index]?.label, pair.label) })),
      }
    case 'yearcard':
      return {
        ...game,
        title: text(patch.title, game.title),
        linkLabel: optionalText(patch.linkLabel, game.linkLabel),
        prompts: game.prompts.map((prompt, index) => {
          const translated = patch.prompts?.[index]
          // Варианты — целиком или никак, как у фото-загадки.
          const options =
            translated?.options && translated.options.length === prompt.options.length && translated.options.every((option) => text(option, '') !== '')
              ? translated.options
              : prompt.options
          return { prompt: text(translated?.prompt, prompt.prompt), options }
        }),
      }
    case 'scratch':
      return {
        ...game,
        items: game.items.map((item, index) => {
          const translated = patch.items?.[index]
          return text(typeof translated === 'string' ? translated : undefined, item)
        }),
      }
    case 'oddone':
      return {
        ...game,
        rounds: game.rounds.map((round, index) => {
          const translated = patch.rounds?.[index]
          // Ряд — целиком или никак: смесь языков в одном ряду читается как подсказка.
          const items =
            translated?.items && translated.items.length === round.items.length && translated.items.every((item) => text(item, '') !== '')
              ? translated.items
              : round.items
          return { ...round, items, hint: text(translated?.hint, round.hint) }
        }),
      }
    default:
      return game
  }
}

const applyGift = (gift: AdventGift, patch: AdventGiftOverlay | undefined): AdventGift => ({
  ...gift,
  title: text(patch?.title, gift.title),
  text: text(patch?.text, gift.text),
  linkLabel: optionalText(patch?.linkLabel, gift.linkLabel),
})

const applyTask = (task: AdventTask, patch: AdventTaskOverlay | undefined): AdventTask => ({
  ...task,
  text: text(patch?.text, task.text),
  ctaLabel: optionalText(patch?.ctaLabel, task.ctaLabel),
  riddle: task.riddle
    ? { ...task.riddle, questions: task.riddle.questions.map((question, index) => applyQuestion(question, patch?.riddle?.questions?.[index])) }
    : task.riddle,
  game: task.game ? applyGame(task.game, patch?.game) : task.game,
})

const applyDoor = (door: AdventDoor, patch: AdventDoorOverlay | undefined): AdventDoor => {
  if (!patch) return door
  return {
    ...door,
    gift: applyGift(door.gift, patch.gift),
    task: applyTask(door.task, patch.task),
    reward: { ...door.reward, label: optionalText(patch.reward?.label, door.reward.label) },
    variants: door.variants?.map((variant) => {
      const translated = patch.variants?.[variant.region]
      return { ...variant, gift: applyGift(variant.gift, translated?.gift), task: applyTask(variant.task, translated?.task) }
    }),
  }
}

/**
 * Накладывает переводы на RU-конфиг (#2883). Пустая или отсутствующая строка
 * перевода оставляет RU-текст; без overlay возвращает тот же объект конфига.
 */
export function applyAdventOverlay(
  config: AdventCampaignConfig,
  overlay: AdventCampaignOverlay | null | undefined,
): AdventCampaignConfig {
  // Compatibility with already published/cached 2026 server content. No
  // general-purpose rewriting: only this obsolete, known day-19 phrase.
  const legacy = 'Через пять дней откроются ваши'
  const repair = (door: AdventDoor): AdventDoor => {
    if (config.year !== 2026 || door.day !== 19 || door.date !== '2026-12-19' || !door.gift.text.startsWith(legacy)) return door
    return { ...door, gift: { ...door.gift, text: door.gift.text.replace(legacy, '24 декабря открываются ваши') } }
  }
  if (!overlay || overlay.year !== config.year) {
    const doors = config.doors.map(repair)
    return doors.some((door, index) => door !== config.doors[index]) ? { ...config, doors } : config
  }
  return { ...config, doors: config.doors.map((door) => repair(applyDoor(door, overlay.doors[String(door.day)]))) }
}
