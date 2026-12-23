import React, { useEffect, useMemo, useState } from 'react'
import { loadReadyBookMetadata, type ReadyBookSummary } from '@/services/book/readyBooks/bookMetadata'
import type { PublishedBook } from '@/services/book/readyBooks/publication'
import { comparableStyles, comparableStopPage } from '@/services/book/readyBooks/styleComparison'
import { useBookCopy } from '../bookCopy'
import { bookStyleLabel } from '../bookArtifacts'
import { useEditionLink } from './EditionParts.web'

export default function EditionStyleComparison({ book, profileId, candidates, activeStopId }: {
  book: PublishedBook; profileId: string; candidates: readonly ReadyBookSummary[]; activeStopId?: string
}) {
  const t = useBookCopy()
  const navigate = useEditionLink()
  const variants = useMemo(() => comparableStyles(book, candidates), [book, candidates])
  const [open, setOpen] = useState(false)
  const [stopId, setStopId] = useState(book.stops[0]?.id ?? '')
  const [retry, setRetry] = useState(0)
  const [loaded, setLoaded] = useState<Record<string, PublishedBook | 'error'>>({})
  const [badImages, setBadImages] = useState<Record<string, true>>({})
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setLoaded({})
    for (const summary of variants) {
      void loadReadyBookMetadata(summary, controller.signal).then(result => {
        if (!controller.signal.aborted) setLoaded(previous => ({ ...previous, [summary.id]: result }))
      }, () => {
        if (!controller.signal.aborted) setLoaded(previous => ({ ...previous, [summary.id]: 'error' }))
      })
    }
    return () => controller.abort()
  }, [open, retry, variants])
  if (!variants.length) return null
  const selected = book.stops.find(stop => stop.id === stopId)
  return <section className="rbe-block" data-testid="edition-style-comparison">
    <button className="rbe-btn rbe-btn-secondary" type="button" aria-expanded={open} onClick={() => {
      if (!open && activeStopId && book.stops.some(s => s.id === activeStopId)) setStopId(activeStopId)
      setOpen(value => !value)
    }}>{t(open ? 'close' : 'compareStyles')}</button>
    {open && <>
      <p className="rbe-small">{t('compareStylesHint')}</p>
      <label>{t('comparePlace')} <select value={stopId} onChange={event => { setStopId(event.target.value); setBadImages({}) }}>
        {book.stops.map(stop => <option lang={book.contentLocale} key={stop.id} value={stop.id}>{stop.title}</option>)}
      </select></label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,240px),1fr))', gap: 16, marginTop: 16 }}>
        {[book, ...variants].map(summary => {
          const loadedBook = summary.id === book.id ? book : loaded[summary.id]
          const label = bookStyleLabel(summary, t)
          const page = loadedBook && loadedBook !== 'error' ? comparableStopPage(loadedBook, book, stopId, profileId) : null
          const href = page && summary.id !== book.id ? `/books/${encodeURIComponent(summary.slug)}?${new URLSearchParams({profile:profileId,stop:stopId})}` : null
          return <div key={summary.id} className="rbe-dl-card" style={{ display: 'block', minWidth: 0 }}>
            <h3>{label}</h3>
            {!loadedBook ? <p role="status">{t('metadataLoading')}</p> : loadedBook === 'error'
              ? <div role="alert"><p>{t('metadataError')}</p><button className="rbe-btn rbe-btn-secondary" type="button" onClick={() => setRetry(value => value + 1)}>{t('retry')}</button></div>
              : !page ? <p>{t('compareUnavailable')}</p>
              : <>
                {badImages[page.page.uri] ? <p role="alert">{t('pageError')}</p> : <img src={page.page.uri} alt={page.page.alt} lang={loadedBook.contentLocale}
                  style={{width:'100%',height:'auto',display:'block'}} loading="lazy" decoding="async" onError={() => setBadImages(previous => ({ ...previous, [page.page.uri]: true }))} />}
                <p className="rbe-small" lang={book.contentLocale}>{selected?.title}</p>
                {href && <a className="rbe-btn rbe-btn-secondary" href={href} onClick={navigate(href)}>{t('compareOpenEdition')}</a>}
              </>}
          </div>
        })}
      </div>
    </>}
  </section>
}
