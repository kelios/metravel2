import { createContext } from 'react'

/** Article child dialogs may temporarily suspend the web reader's focus and
 * stacking ownership. The value is absent in the normal article surface. */
export const ArticleReaderModalContext = createContext<HTMLElement | null>(null)
