import type { TranslationKey } from '@/i18n'
import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'

/** These four exact published images were inspected visually, not inferred from filenames.
 * Unknown/replaced images explicitly have no verified description. */
const descriptions: Record<string,TranslationKey> = {
  '/travel-games-media/quiz-photos-02-f32f1d5f2e58/nesvizh-bastions.webp':'gamesStatic:miniMemoryBrick',
  '/travel-games-media/quiz-photos-02-f32f1d5f2e58/pl-mountains.webp':'gamesStatic:miniMemoryMountains',
  '/travel-games-media/quiz-photos-02-f32f1d5f2e58/pl-kinga.webp':'gamesStatic:miniMemoryChandelier',
  '/travel-games-media/quiz-photos-02-f32f1d5f2e58/pl-wawel-chapel.webp':'gamesStatic:miniMemoryDomes',
}
export function miniMemoryPhotoDescription(image:string):TranslationKey {
  const path=image.startsWith(SITE_CANONICAL_ORIGIN) ? image.slice(SITE_CANONICAL_ORIGIN.length) : image
  return Object.prototype.hasOwnProperty.call(descriptions,path) ? descriptions[path] : 'gamesStatic:miniMemoryPhotoUnknown'
}
