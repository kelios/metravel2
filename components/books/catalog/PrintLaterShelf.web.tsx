import React,{useState} from 'react'
import {readyBooks} from '@/services/book/readyBooks/catalog'
import {sameEdition} from '@/services/book/readyBooks/editionRevision.cjs'
import {clearPrintLater,removePrintLater,usePrintLater} from '@/services/book/readyBooks/printLater.web'
import {useBookCopy} from '../bookCopy'
import {bookStyleLabel} from '../bookArtifacts'
import {useEditionLink} from '../edition/EditionParts.web'
import {profileShort} from '../edition/editionModel'

export default function PrintLaterShelf(){
  const t=useBookCopy()
  const navigate=useEditionLink()
  const state=usePrintLater()
  const [failed,setFailed]=useState(false)
  const [confirmClear,setConfirmClear]=useState(false)
  return <section className="rbc-format" aria-label={t('printLaterList')}>
    <h3>{t('printLaterList')}</h3>
    <p className="rbe-small">{t('printLaterLocal')}</p>
    {state.ready&&state.available&&!state.entries.length&&<p>{t('printLaterEmpty')}</p>}
    {state.entries.length>0&&<ul className="rbe-files">
      {state.entries.map(entry=>{
        const current=readyBooks.find(book=>book.id===entry.bookId)
        const profile=current?.profiles.find(p=>p.id===entry.profileId)
        const currentRevision=sameEdition(current?.revision,entry.revision)
        const title=current?current.title:t('printLaterUnavailable')
        const href=current&&profile?`/books/${encodeURIComponent(current.slug)}?profile=${encodeURIComponent(profile.id)}#book-print-files`:null
        return <li key={entry.bookId+':'+entry.profileId}>
          <div><span lang={current?.contentLocale}>{title}</span> {current?.kind==='places'&&<span>· {bookStyleLabel(current,t)}</span>} · {profileShort(entry.profileId,t)}
            {!currentRevision&&<p className="rbe-small">{t(current?'printLaterRevised':'printLaterUnavailable')}</p>}
          </div>
          <div>
            {href&&<a className="rbe-btn rbe-btn-secondary" href={href} onClick={navigate(href)}>{t(currentRevision?'printLaterOpen':'printLaterOpenCurrent')}</a>}
            <button type="button" className="rbe-btn rbe-btn-secondary" aria-label={t('printLaterRemove',{title})}
              onClick={()=>setFailed(!removePrintLater(entry))}>{t('printLaterRemoveShort')}</button>
          </div>
        </li>
      })}
    </ul>}
    {(state.entries.length>0||(state.ready&&!state.available))&&<>
      {confirmClear?<div><p>{t('printLaterClearConfirm')}</p><button className="rbe-btn rbe-btn-secondary" type="button" onClick={()=>{setFailed(!clearPrintLater());setConfirmClear(false)}}>{t('printLaterClear')}</button>
        <button className="rbe-btn rbe-btn-secondary" type="button" onClick={()=>setConfirmClear(false)}>{t('close')}</button></div>
        :<button className="rbe-btn rbe-btn-secondary" type="button" onClick={()=>setConfirmClear(true)}>{t('printLaterClear')}</button>}
    </>}
    {(failed||(state.ready&&!state.available))&&<p role="status">{t('printLaterError')}</p>}
  </section>
}
