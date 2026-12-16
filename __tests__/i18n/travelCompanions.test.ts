import { SUPPORTED_LOCALES } from '@/i18n/config'
import { resources } from '@/i18n/resources'

const labels = {
  ru: ['С собакой', 'С ребёнком'],
  be: ['З сабакам', 'З дзіцем'],
  uk: ['Із собакою', 'З дитиною'],
  pl: ['Z psem', 'Z dzieckiem'],
  en: ['With a dog', 'With a child'],
}

it.each(SUPPORTED_LOCALES)('provides both companion labels in %s without fallback', locale => {
  const { travel } = resources[locale]
  expect([travel['companions.withDog'], travel['companions.withChild']]).toEqual(labels[locale])
})
