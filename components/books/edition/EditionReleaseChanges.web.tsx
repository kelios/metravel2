import React from 'react'
import { formatDate,formatNumber } from '@/i18n'
import type { PublishedBook } from '@/services/book/readyBooks/publication'
import { bookReleaseChange } from '@/services/book/readyBooks/releaseChanges'
import { useBookCopy } from '../bookCopy'

export default function EditionReleaseChanges({book,profileId}:{book:PublishedBook;profileId:string}){
  const t=useBookCopy()
  const entry=bookReleaseChange(book,profileId)
  if(!entry)return <p className="rbe-small">{t('releaseComparisonUnavailable')}</p>
  const {change,comparison}=entry
  const date=formatDate(Date.parse(change.date+'T12:00:00Z'),{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})
  const counts=(value:{added:number;removed:number;changed:number})=>({added:formatNumber(value.added),removed:formatNumber(value.removed),changed:formatNumber(value.changed)})
  return <section className="rbe-small" aria-label={t('releaseChangesTitle')}>
    <h3>{t('releaseChangesDate',{date})}</h3>
    {change.note&&<p>{t(change.note==='photo-reissue'?'releasePhotoReissue':'releaseOsmCredits')}</p>}
    <ul>
      <li>{t('releaseStops',counts(change.stops))}</li>
      <li>{t('releaseBodyPages',{before:formatNumber(change.bodyPagesBefore),after:formatNumber(change.bodyPagesAfter)})}</li>
      <li>{t('releasePreview',counts(comparison.preview))}</li>
      <li>{t('releaseFiles',counts(comparison.files))}</li>
      <li>{t(comparison.stickers==='identical'?'releaseStickersIdentical':comparison.stickers==='none'?'releaseStickersNone':'releaseStickersUnknown')}</li>
    </ul>
  </section>
}
