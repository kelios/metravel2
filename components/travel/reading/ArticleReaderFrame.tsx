import React from 'react'
import type { ArticleReaderFrameProps } from './ArticleReaderFrame.types'

/** Native remains on its existing reading surface. */
export default function ArticleReaderFrame({ children }: ArticleReaderFrameProps) {
  return <>{children}</>
}
