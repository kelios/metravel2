import { SUPPORTED_LOCALES } from '@/i18n/config'
import { resources } from '@/i18n/resources'

it.each(SUPPORTED_LOCALES)('provides registration inbox actions in %s without fallback', locale => {
  const { auth } = resources[locale]
  for (const key of ['title', 'body', 'help', 'resend', 'change'] as const) {
    expect(auth[`registrationInbox.${key}`]?.trim()).toBeTruthy()
  }
})
