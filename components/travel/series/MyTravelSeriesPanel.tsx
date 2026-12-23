import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Image, Platform, StyleSheet, Text, TextInput, View } from 'react-native'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useTravelSeriesScope, type VisibleSeriesScope } from '@/hooks/useTravelSeriesScope'
import { useMyTravels } from '@/hooks/useMyTravels'
import { API_BASE_URL } from '@/api/apiConfig'
import { ApiError } from '@/api/clientErrors'
import { fetchMyTravelSeries, sendSeriesCommand, SERIES_MEMBER_LIMIT, SERIES_OWNER_LIMIT,
  isSeriesCoverForTravel, isDefinitiveSeriesError, type PrivateTravelSeries, type SeriesCommand, type SeriesDraft } from '@/api/travelSeries'
import { useAuthStore } from '@/stores/authStore'
import { isExpectedOwnerMismatch } from '@/api/expectedOwnerRequest'
import { confirmAction } from '@/utils/confirmAction'
import { normalizeMediaUrl } from '@/utils/mediaUrl'
import { resolveTravelPublicationStatus } from '@/utils/travelDraftStatus'
import type { Travel } from '@/types/types'

const useCommitLayoutEffect=Platform.OS==='web'&&typeof window==='undefined'?useEffect:useLayoutEffect

export default function MyTravelSeriesPanel({active,onClose}:{active:boolean;onClose:()=>void}) {
  const scope=useTravelSeriesScope(active)
  return scope?.owner&&scope.isCurrent()?<SeriesEditor key={scope.key} scope={scope} owner={scope.owner} onClose={onClose}/>:null
}

type EditorForm=SeriesDraft&{id:string|null;version:number|null}
const blank=():EditorForm=>({id:null,version:null,title:'',travel_ids:[],cover_travel_id:null})
const formOf=(series:PrivateTravelSeries):EditorForm=>({id:series.id,version:series.version,title:series.title,travel_ids:[...series.travel_ids],cover_travel_id:series.cover_travel_id})
const isExplicitFalse=(value:unknown)=>value===false||value===0||value==='0'||value==='false'
export function isSelectableSeriesTravel(travel:Travel) {
  return Number.isSafeInteger(travel.id)&&travel.id>0&&resolveTravelPublicationStatus(travel)==='published'&&
    !isExplicitFalse(travel.publish)&&!isExplicitFalse(travel.moderation)
}
function coverPath(travel:Travel|undefined):string|null {
  const raw=travel?.travel_image_thumb_url
  if(!travel||!raw)return null
  try {
    const base=API_BASE_URL.startsWith('/')?'https://metravel.by':new URL(API_BASE_URL).origin
    const parsed=new URL(raw,base)
    if(parsed.origin!==base&&parsed.origin!=='https://metravel.by'&&parsed.origin!=='https://api.metravel.by')return null
    return isSeriesCoverForTravel(parsed.pathname,travel.id)?parsed.pathname:null
  } catch{return null}
}

function SeriesEditor({scope,owner,onClose}:{scope:VisibleSeriesScope;owner:string;onClose:()=>void}) {
  const {t}=useTranslation(), colors=useThemedColors()
  const [inventory,setInventory]=useState<PrivateTravelSeries[]|null>(null)
  const [form,setForm]=useState<EditorForm|null>(null)
  const [pending,setPending]=useState(false)
  const [failure,setFailure]=useState<'load'|'write'|'conflict'|'uncertain'|null>(null)
  const [mustReload,setMustReload]=useState(false)
  const [uncertainCreate,setUncertainCreate]=useState(false)
  const mounted=useRef(false), lock=useRef<AbortController|null>(null), pickerRequested=useRef(false)
  const activeFrame=useRef<symbol|null>(null)
  const typingFrame=useRef<symbol|null>(null)
  const [committedFrame,setCommittedFrame]=useState<symbol|null>(null)
  const [actionRevision,setActionRevision]=useState(0)
  // Each committed inventory/form snapshot has a one-use action authority.
  // Never reactivate an old callback after a save, reload, edit or confirmation.
  useCommitLayoutEffect(()=>{
    const next=Symbol('series-editor-frame')
    activeFrame.current=next;typingFrame.current=null;setCommittedFrame(next)
    return ()=>{if(activeFrame.current===next)activeFrame.current=null;typingFrame.current=null}
  },[scope,inventory,form,pending,failure,mustReload,uncertainCreate,actionRevision])
  const canAct=useCallback((frame:symbol|null)=>frame!==null&&activeFrame.current===frame&&
    mounted.current&&scope.isCurrent()&&!lock.current,[scope])
  const consume=useCallback((frame:symbol|null)=>{
    if(!canAct(frame))return false
    activeFrame.current=null;typingFrame.current=null
    return true
  },[canAct])
  const picker=useMyTravels({userId:owner,perPage:24,includeDrafts:false,publicationStatus:['published'],probeDraftsCount:false})
  const acquire=useCallback((frame:symbol|null)=>{
    if(!consume(frame))return null
    const controller=new AbortController();lock.current=controller;setPending(true);setFailure(null)
    const current=()=>mounted.current&&scope.isCurrent()&&lock.current===controller&&!controller.signal.aborted
    const finish=()=>{if(current()){
      activeFrame.current=null;lock.current=null;setPending(false);setActionRevision(value=>value+1)
    }}
    return {controller,current,finish}
  },[consume,scope])
  const reload=useCallback(async(frame:symbol|null=activeFrame.current)=>{
    const operation=acquire(frame);if(!operation)return
    try {
      const rows=await fetchMyTravelSeries({owner,isCurrent:operation.current},operation.controller.signal)
      if(operation.current()){setInventory(rows);setMustReload(false)}
    } catch(error) {
      if(operation.current()) {
        if(isDefinitiveSeriesError(error)){setInventory(null);setMustReload(true)}
        if(isExpectedOwnerMismatch(error))void useAuthStore.getState().checkAuthentication()
        setFailure('load')
      }
    } finally {operation.finish()}
  },[acquire,owner])
  useCommitLayoutEffect(()=>{
    mounted.current=true
    return ()=>{mounted.current=false;activeFrame.current=null;lock.current?.abort();lock.current=null}
  },[scope])
  useEffect(()=>{void reload()},[reload])
  const loadPicker=picker.load
  useEffect(()=>{
    if(form&&!pickerRequested.current&&scope.isCurrent()){pickerRequested.current=true;void loadPicker()}
  },[form,loadPicker,scope])
  const execute=async(command:SeriesCommand,confirmation?:'publish'|'withdraw')=>{
    if(!allowEdit||mustReload)return
    const operation=acquire(committedFrame);if(!operation)return
    try {
      if(confirmation) {
        const allowed=await confirmAction({title:confirmation==='publish'?t('sharedStatic:travelSeries.publish'):t('sharedStatic:travelSeries.withdraw'),
          message:confirmation==='publish'?t('sharedStatic:travelSeries.publishConfirm'):t('sharedStatic:travelSeries.withdrawConfirm'),confirmStyle:confirmation==='withdraw'?'destructive':'default',signal:operation.controller.signal})
        if(!operation.current()||!allowed)return
      }
      const result=await sendSeriesCommand(command,{owner,isCurrent:operation.current},operation.controller.signal)
      if(!operation.current())return
      setInventory(rows=>[result,...(rows??[]).filter(row=>row.id!==result.id)])
      if(command.kind==='create'||command.kind==='replace')setForm(null)
    } catch(error) {
      if(!operation.current())return
      if(isDefinitiveSeriesError(error)){setInventory(null);setMustReload(true)}
      if(isExpectedOwnerMismatch(error)) {setFailure('load');void useAuthStore.getState().checkAuthentication();return}
      if(error instanceof ApiError&&error.status===409) {setMustReload(true);setFailure('conflict')}
      else if(error instanceof ApiError&&error.status>=400&&error.status<500) {setFailure('write')}
      else {setMustReload(true);if(command.kind==='create')setUncertainCreate(true);setFailure('uncertain')}
      // A transport failure may be an acknowledged server write. Never silently
      // retry create or replace; require authoritative reload first and preserve edits.
    } finally {operation.finish()}
  }
  if(!scope.isCurrent())return null
  const travels=picker.myTravels.filter(isSelectableSeriesTravel)
  const byId=new Map(travels.map(travel=>[travel.id,travel]))
  const label=(id:number)=>byId.get(id)?.name||t('sharedStatic:travelSeries.routeId',{id})
  const allowEdit=!pending&&!mustReload&&!uncertainCreate&&!!inventory&&committedFrame!==null
  const change=(next:EditorForm)=>{if(allowEdit&&consume(committedFrame))setForm(next)}
  const changeTitle=(value:string)=>{
    if(!allowEdit||!form||committedFrame===null||!mounted.current||!scope.isCurrent()||lock.current)return
    if(consume(committedFrame))typingFrame.current=committedFrame
    // Native can deliver consecutive text events in one React batch. The
    // same input frame remains eligible for text only until the next commit;
    // all stale write/navigation buttons have already been retired.
    else if(typingFrame.current!==committedFrame||activeFrame.current!==null)return
    setForm(previous=>previous?{...previous,title:value}:previous)
  }
  const move=(index:number,delta:number)=>{
    if(!form)return;const ids=[...form.travel_ids];const next=index+delta
    if(next<0||next>=ids.length)return
    ;[ids[index],ids[next]]=[ids[next],ids[index]];change({...form,travel_ids:ids})
  }
  const save=()=>{
    if(!form||!allowEdit||staleForm||!form.title.trim())return
    const draft={title:form.title.trim(),travel_ids:[...form.travel_ids],cover_travel_id:form.cover_travel_id}
    if(form.id&&form.version)void execute({kind:'replace',id:form.id,version:form.version,draft})
    else void execute({kind:'create',draft})
  }
  const selectedCover=form?.cover_travel_id?coverPath(byId.get(form.cover_travel_id)):null
  const staleForm=Boolean(form?.id&&inventory&&!inventory.some(row=>row.id===form.id&&row.version===form.version&&!row.published))
  return <View style={[styles.container,{backgroundColor:colors.surface,borderColor:colors.border}]} testID="my-travel-series">
    <Text accessibilityRole="header" style={[styles.heading,{color:colors.text}]}>{t('sharedStatic:travelSeries.manage')}</Text>
    {pending?<Text accessibilityLiveRegion="polite" style={{color:colors.text}}>{t('sharedStatic:travelSeries.working')}</Text>:null}
    {failure?<Text accessibilityRole="alert" style={{color:colors.text}}>{failure==='load'?t('sharedStatic:travelSeries.loadFailed'):failure==='write'?t('sharedStatic:travelSeries.saveFailed'):failure==='conflict'?t('sharedStatic:travelSeries.conflict'):t('sharedStatic:travelSeries.uncertain')}</Text>:null}
    <ButtonGroup>
    {!form?<Button label={t('sharedStatic:travelSeries.close')} variant="ghost" onPress={()=>{if(consume(committedFrame))onClose()}} disabled={pending}/>:null}
    {(failure==='load'||mustReload)&&<Button label={t('sharedStatic:travelSeries.reload')} onPress={()=>void reload(committedFrame)} disabled={pending} variant="outline"/>}
    </ButtonGroup>
    {inventory&&!form?<>
      {inventory.map(series=><View key={series.id} style={[styles.row,{borderColor:colors.border}]}>
        <Text style={{color:colors.text,fontWeight:'600'}}>{series.title}</Text>
        <Text style={{color:colors.textMuted}}>{series.published?t('sharedStatic:travelSeries.published'):t('sharedStatic:travelSeries.draft')}</Text>
        <Text style={{color:colors.textMuted}}>{t('sharedStatic:travelSeries.memberCount',{count:series.travel_ids.length})}</Text>
        <ButtonGroup>
        {series.published?<Button label={t('sharedStatic:travelSeries.withdraw')} onPress={()=>void execute({kind:'withdraw',id:series.id,version:series.version},'withdraw')} disabled={!allowEdit} variant="outline"/>:<>
          <Button label={t('sharedStatic:travelSeries.edit')} onPress={()=>{if(allowEdit&&consume(committedFrame))setForm(formOf(series))}} disabled={!allowEdit} variant="outline"/>
          <Button label={t('sharedStatic:travelSeries.publish')} onPress={()=>void execute({kind:'publish',id:series.id,version:series.version},'publish')} disabled={!allowEdit||series.travel_ids.length<2}/>
        </>}
        </ButtonGroup>
      </View>)}
      {!inventory.length?<Text style={{color:colors.textMuted}}>{t('sharedStatic:travelSeries.none')}</Text>:null}
      <Button label={t('sharedStatic:travelSeries.new')} disabled={!allowEdit||inventory.length>=SERIES_OWNER_LIMIT} onPress={()=>{if(allowEdit&&consume(committedFrame))setForm(blank())}}/>
    </>:null}
    {form&&inventory?<>
      <Text style={{color:colors.textMuted}}>{t('sharedStatic:travelSeries.unsavedHelp')}</Text>
      <Text style={{color:colors.text}}>{t('sharedStatic:travelSeries.name')}</Text>
      <TextInput value={form.title} onChangeText={changeTitle} editable={allowEdit&&!staleForm}
        accessibilityLabel={t('sharedStatic:travelSeries.name')} maxLength={120} style={[styles.input,{borderColor:colors.border,color:colors.text}]}/>
      <Text style={{color:colors.text}}>{t('sharedStatic:travelSeries.orderHelp')}</Text>
      {form.travel_ids.map((id,index)=><View key={id} style={[styles.row,{borderColor:colors.border}]}>
        <Text style={{color:colors.text}}>{index+1}. {label(id)}</Text>
        <ButtonGroup style={styles.actions}>
          <Button label={t('sharedStatic:travelSeries.up')} accessibilityLabel={t('sharedStatic:travelSeries.upNamed',{title:label(id)})} disabled={!allowEdit||staleForm||index===0} onPress={()=>move(index,-1)} variant="outline"/>
          <Button label={t('sharedStatic:travelSeries.down')} accessibilityLabel={t('sharedStatic:travelSeries.downNamed',{title:label(id)})} disabled={!allowEdit||staleForm||index===form.travel_ids.length-1} onPress={()=>move(index,1)} variant="outline"/>
          <Button label={t('sharedStatic:travelSeries.remove')} accessibilityLabel={t('sharedStatic:travelSeries.removeNamed',{title:label(id)})} disabled={!allowEdit||staleForm} onPress={()=>change({...form,travel_ids:form.travel_ids.filter(value=>value!==id),cover_travel_id:form.cover_travel_id===id?null:form.cover_travel_id})} variant="outline"/>
        </ButtonGroup>
        {coverPath(byId.get(id))?<Button label={t('sharedStatic:travelSeries.selectCover')} accessibilityLabel={t('sharedStatic:travelSeries.selectCoverNamed',{title:label(id)})} disabled={!allowEdit||staleForm||form.cover_travel_id===id} onPress={()=>change({...form,cover_travel_id:id})} variant="outline"/>:null}
      </View>)}
      {form.cover_travel_id!==null?<View style={styles.row}>
        <Text style={{color:colors.text}}>{t('sharedStatic:travelSeries.coverNamed',{title:label(form.cover_travel_id)})}</Text>
        {selectedCover?<Image source={{uri:normalizeMediaUrl(selectedCover)}} style={styles.cover} resizeMode="cover" accessible={false}/>:null}
        <Button label={t('sharedStatic:travelSeries.clearCover')} onPress={()=>change({...form,cover_travel_id:null})} disabled={!allowEdit||staleForm} variant="outline"/>
      </View>:null}
      <Text accessibilityRole="header" style={[styles.heading,{color:colors.text}]}>{t('sharedStatic:travelSeries.addRoutes')}</Text>
      {travels.filter(travel=>!form.travel_ids.includes(travel.id)).map(travel=><Button key={travel.id} label={travel.name||label(travel.id)} accessibilityLabel={t('sharedStatic:travelSeries.addNamed',{title:travel.name||label(travel.id)})} disabled={!allowEdit||staleForm||form.travel_ids.length>=SERIES_MEMBER_LIMIT} variant="outline" onPress={()=>change({...form,travel_ids:[...form.travel_ids,travel.id]})}/>)}
      {picker.isLoading?<Text style={{color:colors.textMuted}}>{t('sharedStatic:travelSeries.working')}</Text>:null}
      <ButtonGroup>
      {picker.error?<Button label={t('sharedStatic:travelSeries.retry')} onPress={()=>{if(canAct(committedFrame))void picker.load()}} variant="outline"/>:null}
      {picker.nextPageError?<Button label={t('sharedStatic:travelSeries.retry')} onPress={()=>{if(canAct(committedFrame))void picker.retryNextPage()}} variant="outline"/>:null}
      {picker.hasMore?<Button label={t('sharedStatic:travelSeries.more')} onPress={()=>{if(canAct(committedFrame))void picker.loadMore()}} disabled={picker.isLoadingMore} loading={picker.isLoadingMore} variant="outline"/>:null}
      </ButtonGroup>
      {uncertainCreate?<Text accessibilityRole="alert" style={{color:colors.text}}>{t('sharedStatic:travelSeries.uncertainCreate')}</Text>:null}
      {(staleForm||mustReload)?<Text accessibilityRole="alert" style={{color:colors.text}}>{t('sharedStatic:travelSeries.conflict')}</Text>:null}
      <ButtonGroup>
      <Button label={t('sharedStatic:travelSeries.saveDraft')} disabled={!allowEdit||staleForm||!form.title.trim()} onPress={save}/>
      <Button label={t('sharedStatic:travelSeries.discard')} disabled={pending} onPress={()=>{if(consume(committedFrame)){setForm(null);setFailure(null);setUncertainCreate(false)}}} variant="outline"/>
      </ButtonGroup>
    </>:null}
  </View>
}
const styles=StyleSheet.create({container:{padding:12,borderRadius:8,borderWidth:1,gap:12,marginVertical:8},heading:{fontSize:18,fontWeight:'600'},row:{gap:6,borderBottomWidth:StyleSheet.hairlineWidth,paddingBottom:8},actions:{flexDirection:'row',flexWrap:'wrap',gap:6},input:{minHeight:44,borderWidth:1,borderRadius:6,paddingHorizontal:10},cover:{width:'100%',maxWidth:360,height:120,borderRadius:6}})
