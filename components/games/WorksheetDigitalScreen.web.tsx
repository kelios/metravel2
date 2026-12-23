import {useCallback,useEffect,useRef,useState,type ChangeEvent} from 'react'
import {StyleSheet,View} from 'react-native'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import Chip from '@/components/ui/Chip'
import {Body,Heading} from '@/components/ui/Typography'
import {DESIGN_TOKENS} from '@/constants/designSystem'
import {useThemedColors} from '@/hooks/useTheme'
import {downloadBlobOnWeb} from '@/utils/downloadUrlOnWeb'
import {confirmAction} from '@/utils/confirmAction'
import {useTranslation} from '@/i18n/LocaleProvider'
import {formatInteger} from '@/i18n/format'
import {readWorksheetStorage,writeWorksheetStorage,subscribeWorksheetStorage} from '@/utils/games/worksheetStorage'
import {useAuthStore} from '@/stores/authStore'
import {buildGameOwnerKey} from '@/stores/gameProgressStore'
import {gameEditionKey,gameProgressKey,type GameActivity} from './gameActivity'
import type {WorksheetPayload,WorksheetFormat} from './gameWorksheet'
import {GameDriverNotice} from './GamePlayModeSheet'
import {verifiedNavigator,parseNavigatorDraft,validWorksheetTime,NAVIGATOR_DISTANCES,verifiedTasting,parseTastingDraft,newTastingDraft,tastingLine,verifiedDiary} from './worksheetDigital'

/** These are standalone local worksheets, never game-progress server records. */
function useLocalWorksheet<T>(key:string,parse:(input:unknown)=>T){
 const read=useCallback(()=>{try{return parse(JSON.parse(readWorksheetStorage(key)??'null'))}catch{return parse(null)}},[key,parse])
 const [draft,setDraft]=useState(read)
 const latest=useRef(draft)
 const [failed,setFailed]=useState(false)
 useEffect(()=>subscribeWorksheetStorage(key,()=>{
  const next=read();latest.current=next;setDraft(next)
 }),[key,read])
 const update=(change:(previous:T)=>T)=>{
  const next=change(latest.current)
  latest.current=next
  try{setFailed(!writeWorksheetStorage(key,JSON.stringify(next)))}catch{setFailed(true)}
  setDraft(next)
 }
 return {draft,update,failed}
}

function Navigator({storageKey}:{storageKey:string}){
 const {t}=useTranslation()
 const colors=useThemedColors()
 const {draft,update,failed}=useLocalWorksheet(storageKey,parseNavigatorDraft)
 const [opened,setOpened]=useState(false)
 const [ack,setAck]=useState(false)
 const names=[t('gamesStatic:worksheetNavMinsk'),t('gamesStatic:worksheetNavSvierzhan'),t('gamesStatic:worksheetNavNesvizh'),t('gamesStatic:worksheetNavMir')]
 const setTime=(field:'forecast'|'arrived',index:number,event:ChangeEvent<HTMLInputElement>)=>{
  const value=event.currentTarget.value
  if(!validWorksheetTime(value))return
  update(previous=>({...previous,[field]:previous[field].map((time,i)=>i===index?value:time)}))
 }
 if(!opened)return <Button label={t('gamesStatic:worksheetNavOpen')} testID="worksheet-nav-open" onPress={()=>setOpened(true)}/>
 if(!ack)return <GameDriverNotice passengerOnly onConfirm={()=>setAck(true)}/>
 return <View style={styles.stack} testID="worksheet-navigator-screen">
  <Heading level={2}>{t('gamesStatic:worksheetNavOpen')}</Heading>
  <Body muted variant="small">{t('gamesStatic:worksheetNavSafety')}</Body>
  <Body>{t('gamesStatic:worksheetNavTask')}</Body>
  {names.map((name,index)=>{const km=NAVIGATOR_DISTANCES[index];return <View key={index} style={[styles.row,{borderColor:colors.border}]}>
   <Chip label={name} selected={draft.visited[index]} testID={`worksheet-nav-stop-${index}`}
    webPressableProps={{'aria-pressed':draft.visited[index]}} onPress={()=>update(previous=>({...previous,visited:previous.visited.map((v,i)=>i===index?!v:v)}))}/>
   {typeof km==='number'&&<Body muted variant="small">{t('gamesStatic:worksheetNavDistance',{km:formatInteger(km)})}</Body>}
   {index>0&&<View style={styles.fields}>
    {(['forecast','arrived'] as const).map(field=><label key={field} style={{display:'flex',flexDirection:'column',gap:4,color:colors.text}}>
      {t(field==='forecast'?'gamesStatic:worksheetNavForecast':'gamesStatic:worksheetNavArrived')}
      <input type="time" aria-label={name+' · '+t(field==='forecast'?'gamesStatic:worksheetNavForecast':'gamesStatic:worksheetNavArrived')}
       value={draft[field][index]} onChange={event=>setTime(field,index,event)} data-testid={`worksheet-nav-${field}-${index}`}
       style={{minHeight:44,maxWidth:'100%',color:colors.text,background:colors.surface,border:`1px solid ${colors.border}`,borderRadius:8,padding:6}}/>
    </label>)}
   </View>}
  </View>})}
  <Heading level={3}>{t('gamesStatic:worksheetNavRest')}</Heading>
  {(['stolbtsy','nesvizh'] as const).map(rest=><Chip key={rest} label={t(rest==='stolbtsy'?'gamesStatic:worksheetNavStolbtsyRest':'gamesStatic:worksheetNavNesvizhRest')}
   selected={draft.rest===rest} webPressableProps={{'aria-pressed':draft.rest===rest}} onPress={()=>update(previous=>({...previous,rest:previous.rest===rest?null:rest}))}/>)}
  <Body muted>{t('gamesStatic:worksheetLocalOnly')}</Body>
  {failed&&<Body accessibilityRole="alert">{t('gamesStatic:worksheetLocalFailed')}</Body>}
 </View>
}
const TASTING_FOOD_KEYS=['worksheetFoodObwarzanek','worksheetFoodZapiekanka','worksheetFoodMaczanka','worksheetFoodOscypek','worksheetFoodKwasnica','worksheetFoodPierogi','worksheetFoodZurek','worksheetFoodKluski','worksheetFoodRolada'] as const
function Tasting({storageKey}:{storageKey:string}){
 const {t}=useTranslation()
 const colors=useThemedColors()
 const {draft,update,failed}=useLocalWorksheet(storageKey,parseTastingDraft)
 const [opened,setOpened]=useState(false)
 const mounted=useRef(true)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
 if(!opened)return <Button label={t('gamesStatic:worksheetTastingOpen')} testID="worksheet-tasting-open" onPress={()=>setOpened(true)}/>
 const foodLabels={
  worksheetFoodObwarzanek:t('gamesStatic:worksheetFoodObwarzanek'),
  worksheetFoodZapiekanka:t('gamesStatic:worksheetFoodZapiekanka'),
  worksheetFoodMaczanka:t('gamesStatic:worksheetFoodMaczanka'),
  worksheetFoodOscypek:t('gamesStatic:worksheetFoodOscypek'),
  worksheetFoodKwasnica:t('gamesStatic:worksheetFoodKwasnica'),
  worksheetFoodPierogi:t('gamesStatic:worksheetFoodPierogi'),
  worksheetFoodZurek:t('gamesStatic:worksheetFoodZurek'),
  worksheetFoodKluski:t('gamesStatic:worksheetFoodKluski'),
  worksheetFoodRolada:t('gamesStatic:worksheetFoodRolada'),
 }
 const areas=[t('gamesStatic:worksheetTastingKrakow'),t('gamesStatic:worksheetTastingRytro'),t('gamesStatic:worksheetTastingSilesia')]
 return <View style={styles.stack} testID="worksheet-tasting-screen">
  <Heading level={2}>{t('gamesStatic:worksheetTastingOpen')}</Heading>
  <Body>{t('gamesStatic:worksheetTastingSafety')}</Body>
  <div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:6}}>
   {TASTING_FOOD_KEYS.map((key,index)=>{
    const cell=draft.cells[index],name=foodLabels[key]
    return <div key={key} style={{padding:4,border:`1px solid ${colors.border}`,borderRadius:8,minWidth:0,display:'flex',flexDirection:'column',gap:4}}>
      <button type="button" aria-pressed={cell.tasted} data-testid={`worksheet-taste-${index}`}
       onClick={()=>update(previous=>({cells:previous.cells.map((c,i)=>i===index?{tasted:!c.tasted,rating:null}:c)}))}
       style={{minHeight:70,width:'100%',overflowWrap:'anywhere',background:cell.tasted?colors.primarySoft:colors.surface,color:colors.text,border:`1px solid ${colors.border}`,borderRadius:6,padding:4}}>
       <span aria-hidden>{cell.tasted?'✓':'○'}</span><br/>{name}<br/><small>{areas[Math.floor(index/3)]}</small>
      </button>
      {cell.tasted&&<label style={{color:colors.text,overflowWrap:'anywhere',fontSize:12}}>
       {t('gamesStatic:worksheetTasteRating')}
       <select aria-label={name+' · '+t('gamesStatic:worksheetTasteRating')} data-testid={`worksheet-taste-rating-${index}`}
        value={cell.rating??''} onChange={event=>{
         const raw=event.target.value
         if(raw!==''&&!/^[1-5]$/.test(raw))return
         update(previous=>({cells:previous.cells.map((c,i)=>i===index&&c.tasted?{...c,rating:raw===''?null:Number(raw)}:c)}))
        }} style={{display:'block',width:'100%',minHeight:44,background:colors.surface,color:colors.text,borderColor:colors.border,fontSize:16}}>
        <option value="">—</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}
       </select>
      </label>}
    </div>
   })}
  </div>
  {tastingLine(draft)&&<Body accessibilityLiveRegion="polite">{t('gamesStatic:worksheetTasteLine')}</Body>}
  <Button disabled={!draft.cells.some(cell=>cell.tasted)} variant="outline" label={t('gamesStatic:worksheetTasteReset')}
   onPress={()=>{void(async()=>{if(await confirmAction({title:t('gamesStatic:worksheetTasteReset'),message:t('gamesStatic:worksheetTasteResetConfirm'),confirmText:t('gamesStatic:worksheetTasteReset')})&&mounted.current)update(newTastingDraft)})()}}/>
  <Body muted>{t('gamesStatic:worksheetLocalOnly')}</Body>
  {failed&&<Body accessibilityRole="alert">{t('gamesStatic:worksheetLocalFailed')}</Body>}
 </View>
}
const DIARY_PAGE_KEYS=['worksheetDiaryCover','worksheetDiaryChurch','worksheetDiaryApostles','worksheetDiaryNesvizhCastle','worksheetDiaryMirCastle','worksheetDiaryCrypt','worksheetDiaryEuphemia','worksheetDiaryCorpus','worksheetDiaryBulgarin','worksheetDiaryCraft'] as const
function DiaryPagePicker(){
 const {t}=useTranslation()
 const colors=useThemedColors()
 const [page,setPage]=useState(0)
 const [format,setFormat]=useState<WorksheetFormat>('a4')
 const [busy,setBusy]=useState(false)
 const [failed,setFailed]=useState(false)
 const pageLabels={
  worksheetDiaryCover:t('gamesStatic:worksheetDiaryCover'),
  worksheetDiaryChurch:t('gamesStatic:worksheetDiaryChurch'),
  worksheetDiaryApostles:t('gamesStatic:worksheetDiaryApostles'),
  worksheetDiaryNesvizhCastle:t('gamesStatic:worksheetDiaryNesvizhCastle'),
  worksheetDiaryMirCastle:t('gamesStatic:worksheetDiaryMirCastle'),
  worksheetDiaryCrypt:t('gamesStatic:worksheetDiaryCrypt'),
  worksheetDiaryEuphemia:t('gamesStatic:worksheetDiaryEuphemia'),
  worksheetDiaryCorpus:t('gamesStatic:worksheetDiaryCorpus'),
  worksheetDiaryBulgarin:t('gamesStatic:worksheetDiaryBulgarin'),
  worksheetDiaryCraft:t('gamesStatic:worksheetDiaryCraft'),
 }
 const operation=useRef<AbortController|null>(null)
 useEffect(()=>()=>{operation.current?.abort();operation.current=null},[])
 async function exportPage(){
  if(operation.current)return
  const job=new AbortController()
  operation.current=job;setBusy(true);setFailed(false)
  const selected=page,paper=format
  try{
   const {downloadDiaryPage}=await import('./diaryPagePdf.web')
   const bytes=await downloadDiaryPage(paper,selected,job.signal)
   if(operation.current!==job||job.signal.aborted)return
   if(!downloadBlobOnWeb(new Blob([new Uint8Array(bytes).buffer],{type:'application/pdf'}),`metravel-diary-${paper}-page-${selected+1}.pdf`))throw new Error('Download unavailable')
  }catch{if(operation.current===job&&!job.signal.aborted)setFailed(true)}
  finally{if(operation.current===job){operation.current=null;setBusy(false)}}
 }
 return <View style={styles.stack} testID="worksheet-diary-picker">
  <Heading level={2}>{t('gamesStatic:worksheetDiaryChoose')}</Heading>
  <Body muted>{t('gamesStatic:worksheetDiaryNote')}</Body>
  <label style={{display:'flex',flexDirection:'column',color:colors.text,gap:4}}>
   {t('gamesStatic:worksheetDiaryChoose')}
   <select disabled={busy} value={page} data-testid="worksheet-diary-page" onChange={event=>{
    const value=Number(event.target.value);if(Number.isInteger(value)&&value>=0&&value<10)setPage(value)
   }} style={{minHeight:44,maxWidth:'100%',background:colors.surface,color:colors.text,borderColor:colors.border,fontSize:16}}>
    {DIARY_PAGE_KEYS.map((key,i)=><option key={key} value={i}>{i+1}. {pageLabels[key]}</option>)}
   </select>
  </label>
  <View style={styles.fields}>{(['a4','a5'] as const).map(paper=><Chip key={paper} label={paper.toUpperCase()} disabled={busy}
   selected={format===paper} webPressableProps={{'aria-pressed':format===paper}} onPress={()=>setFormat(paper)}/>)}</View>
  <ButtonGroup>
   {busy&&<Button variant="outline" label={t('common:action.cancel')} onPress={()=>operation.current?.abort()}/>}
   <Button label={t('gamesStatic:worksheetDiaryDownload',{format:format.toUpperCase()})} loading={busy} onPress={()=>{void exportPage()}} testID="worksheet-diary-download-one"/>
  </ButtonGroup>
  {failed&&<Body accessibilityRole="alert">{t('gamesStatic:worksheetDiaryFailed')}</Body>}
 </View>
}
export default function WorksheetDigitalScreen({activity,payload}:{activity:GameActivity;payload:WorksheetPayload}){
 const owner=useAuthStore(buildGameOwnerKey)
 const [mounted,setMounted]=useState(false)
 useEffect(()=>setMounted(true),[])
 if(!mounted||!owner)return null
 const key='worksheet-local:'+JSON.stringify([owner,gameProgressKey(activity),gameEditionKey(activity),payload.printVariants.a4.url])
 if(verifiedNavigator(activity,payload))return <Navigator key={key} storageKey={key}/>
 if(verifiedTasting(activity,payload))return <Tasting key={key} storageKey={key}/>
 if(verifiedDiary(activity,payload))return <DiaryPagePicker key={key}/>
 return null
}
const styles=StyleSheet.create({stack:{gap:DESIGN_TOKENS.spacing.sm,width:'100%'},row:{gap:DESIGN_TOKENS.spacing.xs,borderWidth:1,borderRadius:8,padding:8},fields:{flexDirection:'row',flexWrap:'wrap',gap:12}})
