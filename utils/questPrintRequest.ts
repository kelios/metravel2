import { resolveSupportedLocale } from '@/i18n'
import { buildQuestLocalePath } from '@/utils/questLocaleRouting'
import { buildCanonicalUrl } from '@/utils/seo'

/** QR resolves the language printed in the booklet, not the interface language. */
export function buildPrintableQuestPublicUrl(cityId: string | number | undefined, questId: string | undefined, contentLocale: string | undefined): string | undefined {
  const path = buildQuestLocalePath(Number(cityId), questId, resolveSupportedLocale([contentLocale ?? 'ru']))
  return path ? buildCanonicalUrl(path) : undefined
}

/** Explicit print URLs are an entry into the existing printable-quest flow. */
export const QUEST_PRINT_PARAM = 'print';

export function isQuestPrintRequested(value: string | string[] | undefined): boolean {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === '1' || raw === 'true';
}
