import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import type { Href } from 'expo-router'
import { fetchPublicTravelSeries, reportTravelSeries, isDefinitiveSeriesError, type PublicTravelSeries, type SeriesDiscovery } from '@/api/travelSeries'
import { ApiError } from '@/api/clientErrors'
import type { ReportReasonKey } from '@/api/userSafety'
import { REPORT_REASON_KEYS, reportReasonLabel } from '@/utils/reportReasonLabel'
import { buildLoginHref } from '@/utils/authNavigation'
import { isExpectedOwnerMismatch } from '@/api/expectedOwnerRequest'
import { useAuthStore } from '@/stores/authStore'
import { useTravelSeriesScope, type VisibleSeriesScope } from '@/hooks/useTravelSeriesScope'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { normalizeMediaUrl } from '@/utils/mediaUrl'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import LinkPressable from '@/components/ui/LinkPressable'

const useCommitLayoutEffect=Platform.OS==='web'&&typeof window==='undefined'?useEffect:useLayoutEffect

export default function PublicTravelSeriesPanel({kind,id,active=true}:{kind:SeriesDiscovery['kind'];id:number;active?:boolean}) {
  const scope=useTravelSeriesScope(active && Number.isSafeInteger(id) && id>0)
  // Unmount even if the viewer later returns to the same account/route; no stale
  // series payload is stored outside this committed scope.
  return scope?.isCurrent() ? <PublicSeriesReader key={`${scope.key}:${kind}:${id}`} scope={scope} kind={kind} id={id}/> : null
}

function PublicSeriesReader({scope,kind,id}:{scope:VisibleSeriesScope;kind:SeriesDiscovery['kind'];id:number}) {
  const {t}=useTranslation(), colors=useThemedColors()
  const [results,setResults]=useState<PublicTravelSeries[]|null>(null)
  const [after,setAfter]=useState<string|null>(null)
  const [pending,setPending]=useState(false)
  const [failed,setFailed]=useState(false)
  const activeRequest=useRef<AbortController|null>(null)
  const mounted=useRef(false)
  const load=useCallback(async(cursor:string|null)=>{
    if (!mounted.current || !scope.isCurrent() || activeRequest.current) return
    const controller=new AbortController();activeRequest.current=controller
    const current=()=>mounted.current && activeRequest.current===controller && !controller.signal.aborted && scope.isCurrent()
    setPending(true);setFailed(false)
    try {
      const page=await fetchPublicTravelSeries({kind,id},cursor,{owner:scope.owner,isCurrent:current},controller.signal)
      if(!current())return
      setResults(old=>cursor ? [...(old??[]),...page.results] : page.results)
      setAfter(page.next_after)
    } catch(error) {
      if(current()) {
        // An owner mismatch cannot leave previously visible personalized data on screen.
        if(isDefinitiveSeriesError(error)) {setResults(null);setAfter(null)}
        if(isExpectedOwnerMismatch(error)) void useAuthStore.getState().checkAuthentication()
        setFailed(true)
      }
    } finally {if(current()){activeRequest.current=null;setPending(false)}}
  },[scope,kind,id])
  useCommitLayoutEffect(()=>{
    mounted.current=true
    return ()=>{mounted.current=false;activeRequest.current?.abort();activeRequest.current=null}
  },[scope])
  useEffect(()=>{void load(null)},[load])
  if(!scope.isCurrent() || (!failed && !results?.length))return null
  return <View style={[styles.container,{backgroundColor:colors.surface,borderColor:colors.border}]} testID="public-travel-series">
    <Text accessibilityRole="header" aria-level={2} style={[styles.heading,{color:colors.text}]}>{t('sharedStatic:travelSeries.heading')}</Text>
    {results?.map(series=>{
      const current=kind==='travel'?series.members.find(member=>member.id===id):undefined
      const previous=current?.previous_id?series.members.find(member=>member.id===current.previous_id):undefined
      const next=current?.next_id?series.members.find(member=>member.id===current.next_id):undefined
      return <View key={series.id} style={[styles.series,{borderColor:colors.border}]}>
        <Text accessibilityRole="header" aria-level={3} style={[styles.title,{color:colors.text}]}>{series.title}</Text>
        {series.cover_url?<Image source={{uri:normalizeMediaUrl(series.cover_url)}} style={styles.cover} resizeMode="cover" accessible={false}/>:null}
        {previous?<SeriesLink label={t('sharedStatic:travelSeries.previous',{title:previous.title})} url={previous.url}/>:null}
        {next?<SeriesLink label={t('sharedStatic:travelSeries.next',{title:next.title})} url={next.url}/>:null}
        {series.members.map(member=>current?.id===member.id
          ? <Text key={member.id} style={[styles.current,{color:colors.text}]} accessibilityLabel={t('sharedStatic:travelSeries.current',{title:member.title})}>{t('sharedStatic:travelSeries.current',{title:member.title})}</Text>
          : <SeriesLink key={member.id} label={member.title} url={member.url}/>)}
        {scope.owner===null
          ? <SeriesLink label={t('authStatic:authScreen.guest.signIn') + ' · ' + t('sharedStatic:contentSafety.report')}
              url={buildLoginHref({redirect:kind==='author'? `/user/${id}` : current?.url, intent:'report'})}/>
          : scope.owner!==String(series.author_id) ? <SeriesReportAction seriesId={series.id} scope={scope} onUnavailable={()=>{
              setResults(null);setAfter(null);setFailed(true)
            }}/> : null}
      </View>
    })}
    {failed?<><Text accessibilityRole="alert" style={{color:colors.text}}>{t('sharedStatic:travelSeries.loadFailed')}</Text><Button label={t('sharedStatic:travelSeries.retry')} onPress={()=>void load(after)} disabled={pending} variant="outline"/></>:after?<Button label={t('sharedStatic:travelSeries.more')} onPress={()=>void load(after)} loading={pending} disabled={pending} variant="outline"/>:null}
  </View>
}
function SeriesReportAction({seriesId,scope,onUnavailable}:{seriesId:string;scope:VisibleSeriesScope;onUnavailable:()=>void}) {
  const {t}=useTranslation()
  const [open,setOpen]=useState(false),[sent,setSent]=useState(false)
  if(sent)return <Text accessibilityRole="alert">{t('sharedStatic:contentSafety.reportSent')}</Text>
  return open
    ? <SeriesReportForm seriesId={seriesId} scope={scope} onClose={()=>setOpen(false)} onSent={()=>{setOpen(false);setSent(true)}} onUnavailable={onUnavailable}/>
    : <Button label={t('sharedStatic:contentSafety.report')} testID="series-report-open" variant="ghost" onPress={()=>{if(scope.isCurrent())setOpen(true)}}/>
}

function SeriesReportForm({seriesId,scope,onClose,onSent,onUnavailable}:{seriesId:string;scope:VisibleSeriesScope;onClose:()=>void;onSent:()=>void;onUnavailable:()=>void}) {
  const {t}=useTranslation(),colors=useThemedColors()
  const [reason,setReason]=useState<ReportReasonKey|null>(null),[comment,setComment]=useState('')
  const [pending,setPending]=useState(false),[failed,setFailed]=useState(false)
  const mounted=useRef(false),requestRef=useRef<AbortController|null>(null)
  useCommitLayoutEffect(()=>{
    mounted.current=true
    return ()=>{mounted.current=false;requestRef.current?.abort();requestRef.current=null}
  },[scope,seriesId])
  const close=()=>{mounted.current=false;requestRef.current?.abort();requestRef.current=null;onClose()}
  const submit=async()=>{
    if(!reason || !mounted.current || !scope.owner || !scope.isCurrent() || requestRef.current)return
    const controller=new AbortController();requestRef.current=controller
    const current=()=>mounted.current && requestRef.current===controller && !controller.signal.aborted && scope.isCurrent()
    setPending(true);setFailed(false)
    try{
      await reportTravelSeries(seriesId,reason,comment,{owner:scope.owner,isCurrent:current},controller.signal)
      if(current()){mounted.current=false;requestRef.current=null;onSent()}
    }catch(error){
      if(!current())return
      if(isExpectedOwnerMismatch(error)){
        onUnavailable();void useAuthStore.getState().checkAuthentication()
      }else if(error instanceof ApiError && [401,403,404].includes(error.status))onUnavailable()
      else setFailed(true)
    }finally{if(current()){requestRef.current=null;setPending(false)}}
  }
  return <View style={styles.reportForm}>
    <Text accessibilityRole="header" style={{color:colors.text}}>{t('sharedStatic:contentSafety.reportTitle')}</Text>
    <Text style={{color:colors.text}}>{t('sharedStatic:contentSafety.reason')}</Text>
    {REPORT_REASON_KEYS.map(key=>{
      const label=reportReasonLabel({key,label:key})
      return <Pressable key={key} style={styles.reportReason} testID={`series-report-reason-${key}`} accessibilityRole="radio" accessibilityState={{selected:reason===key,disabled:pending}} disabled={pending} accessibilityLabel={label} onPress={()=>setReason(key)}>
        <Text style={{color:colors.text}}>{reason===key?'● ': '○ '}{label}</Text>
      </Pressable>
    })}
    <TextInput testID="series-report-comment" multiline maxLength={1000} editable={!pending} value={comment} onChangeText={setComment}
      accessibilityLabel={t('sharedStatic:contentSafety.commentLabel')} placeholder={t('sharedStatic:contentSafety.commentPlaceholder')}
      placeholderTextColor={colors.textMuted} style={[styles.reportComment,{color:colors.text,borderColor:colors.border}]}/>
    <Text style={{color:colors.text}}>{t('sharedStatic:contentSafety.reportSla')}</Text>
    {failed?<Text accessibilityRole="alert" style={{color:colors.text}}>{t('sharedStatic:contentSafety.reportFailed')}</Text>:null}
    <ButtonGroup>
    <Button label={t('sharedStatic:contentSafety.submit')} testID="series-report-submit" loading={pending} disabled={!reason||pending} onPress={()=>void submit()}/>
    <Button label={t('common:action.cancel')} testID="series-report-close" variant="ghost" onPress={close}/>
    </ButtonGroup>
  </View>
}
function SeriesLink({label,url}:{label:string;url:string}) {
  const colors=useThemedColors()
  return <LinkPressable href={url as Href} style={styles.link}><Text style={{color:colors.primaryDark,textDecorationLine:'underline'}}>{label}</Text></LinkPressable>
}
const styles=StyleSheet.create({
  container:{padding:12,borderWidth:1,borderRadius:8,gap:12,marginVertical:8},heading:{fontSize:18,fontWeight:'600'},
  series:{gap:4,borderBottomWidth:StyleSheet.hairlineWidth,paddingBottom:8},title:{fontSize:16,fontWeight:'600'},
  cover:{width:'100%',maxWidth:360,height:120,borderRadius:6},link:{minHeight:44,justifyContent:'center',paddingHorizontal:4},
  current:{minHeight:44,paddingVertical:9,fontWeight:'600'},
  reportForm:{gap:6,paddingVertical:8},reportReason:{minHeight:44,justifyContent:'center'},reportComment:{minHeight:56,borderWidth:1,borderRadius:6,padding:8}
})
