import { SUPPORTED_LOCALES, type SupportedLocale } from '@/i18n/config'
import { resources } from '@/i18n/resources'

const subscriptionThenDelivery: Record<SupportedLocale, RegExp> = {
  ru: /Подпишитесь на рассылку.*После подтверждения подписки.*пришлём этот квест/,
  be: /Падпішыцеся на рассылку.*Пасля пацвярджэння падпіскі.*дашлём гэты квэст/,
  uk: /Підпишіться на розсилку.*Після підтвердження підписки.*надішлемо цей квест/,
  pl: /Zapisz się do newslettera.*Po potwierdzeniu subskrypcji.*wyślemy Ci ten quest/,
  en: /Subscribe to the routes and quests newsletter.*After you confirm your subscription.*email you this quest/,
}

describe('quest email signup copy', () => {
  it.each(SUPPORTED_LOCALES)('explains subscription before delivery in %s', (locale) => {
    const copy = resources[locale].sharedStatic

    expect(copy['subscription.questSubtitle']).toMatch(subscriptionThenDelivery[locale])
  })
})
