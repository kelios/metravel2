import React,{useState} from 'react'
import {togglePrintLater,usePrintLater,type PrintLaterEntry} from '@/services/book/readyBooks/printLater.web'
import type {PublishedBook} from '@/services/book/readyBooks/publication'
import {useBookCopy} from '../bookCopy'

export default function PrintLaterAction({book,profileId}:{book:PublishedBook;profileId:PrintLaterEntry['profileId']}){
  const t=useBookCopy()
  const state=usePrintLater()
  const [failed,setFailed]=useState(false)
  const saved=state.entries.some(entry=>entry.bookId===book.id&&entry.revision===book.revision&&entry.profileId===profileId)
  return <div>
    <button className="rbe-btn rbe-btn-secondary" type="button" disabled={!state.ready||!state.available} aria-pressed={saved}
      onClick={()=>setFailed(!togglePrintLater({bookId:book.id,revision:book.revision,profileId}))}>{t(saved?'printLaterSaved':'printLaterSave')}</button>
    <p className="rbe-small">{t('printLaterLocal')}</p>
    {(failed||(state.ready&&!state.available))&&<p role="status">{t('printLaterError')}</p>}
  </div>
}
