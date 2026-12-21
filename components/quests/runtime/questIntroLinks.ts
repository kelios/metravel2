import { createContext } from 'react'
import type { QuestPublicProjection } from '@/utils/questPublicPage'

/** One route-scoped value for both the RU screen and the translated catch-all. */
export function questIntroLinks(data: QuestPublicProjection | null) {
  if (data?.kind !== 'detail') return []
  return data.page.sections.flatMap(({ heading, paragraphs, items }) => {
    const links = items.flatMap(({ linkKind, path, title, lang, facts }) => linkKind && path
      ? [{ kind: linkKind, href: path, title, lang, facts }] : [])
    return links.length ? [{ heading, paragraphs, links }] : []
  })
}

export const QuestIntroLinksContext = createContext<ReturnType<typeof questIntroLinks>>([])
