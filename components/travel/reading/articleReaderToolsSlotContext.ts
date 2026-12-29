import { createContext } from 'react'

/** Место кнопок поиска по статье в общем ряду с датой и входом в режим чтения. */
export const ArticleReaderToolsSlotContext = createContext<HTMLElement | null>(null)
