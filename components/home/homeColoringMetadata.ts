import type { GameActivity } from '@/components/games/gameActivity'
import { gameActivityConditionParts } from '@/components/games/gameActivityText'
import { isSupportedLocale, type SupportedLocale } from '@/i18n/config'
import { getLocaleDisplayName } from '@/i18n/localeLabels'
import { translate as i18nT } from '@/i18n'

/** Title/age metadata is separate from the exact selected PDF. Never infer
 * translated text or file neutrality from the activity kind or neutral flag.
 * The existing home selection also admits non-neutral coloring: label the
 * actual PDF and metadata independently instead of implying a translation. */
export function homeColoringPresentation(activity: GameActivity, uiLocale: SupportedLocale) {
  if (activity.kind !== 'coloring' || !activity.printUrl) return undefined
  const declared = activity.origin === 'manifest' ? activity.contentLocale : activity.coloringMetadataLocale
  const metadataLocale = isSupportedLocale(declared) ? declared : undefined
  const pdfLocale = isSupportedLocale(activity.printLocale) ? activity.printLocale : undefined
  const metadataLabel = !metadataLocale
    ? i18nT('gamesStatic:homeColoringMetadataUnknown')
    : metadataLocale === uiLocale ? ''
      : i18nT('gamesStatic:homeColoringMetadataLanguage', { language: getLocaleDisplayName(metadataLocale) })
  const pdfLabel = pdfLocale
    ? i18nT('gamesStatic:homeColoringPdfLanguage', { language: getLocaleDisplayName(pdfLocale) })
    : i18nT('gamesStatic:homeColoringPdfUnknown')
  const age = gameActivityConditionParts(activity).find(part => part.kind === 'age')?.text
  return {
    title: { text: activity.title, lang: metadataLocale },
    note: [age, metadataLabel, pdfLabel].filter(Boolean).join(' · '),
    pdfContext: [metadataLabel, pdfLabel].filter(Boolean).join(' · '),
  }
}
