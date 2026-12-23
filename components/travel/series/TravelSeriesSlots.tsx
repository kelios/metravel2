import { lazy, Suspense, useEffect, useState } from 'react'
import { Text } from 'react-native'
import Button from '@/components/ui/Button'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useThemedColors } from '@/hooks/useTheme'
import { importWithRetry } from '@/utils/chunkReload'

function SeriesChunkUnavailable(){const {t}=useTranslation();const colors=useThemedColors();return <Text accessibilityRole="alert" style={{color:colors.text}}>{t('sharedStatic:travelSeries.loadFailed')}</Text>}
type PublicProps={kind:'author'|'travel';id:number;active?:boolean}
type OwnProps={active:boolean;onClose:()=>void}
const PublicSeriesUnavailable=(_props:PublicProps)=><SeriesChunkUnavailable/>
const OwnSeriesUnavailable=(_props:OwnProps)=><SeriesChunkUnavailable/>
const PublicSeriesLazy=lazy(()=>importWithRetry(()=>import('./PublicTravelSeriesPanel'),{name:'PublicTravelSeriesPanel'}).catch(()=>({default:PublicSeriesUnavailable})))
const OwnSeriesLazy=lazy(()=>importWithRetry(()=>import('./MyTravelSeriesPanel'),{name:'MyTravelSeriesPanel'}).catch(()=>({default:OwnSeriesUnavailable})))

// Client-only deferred reader: never a server-render/LCP/deep-link prerequisite.
export function PublicSeriesSlot({kind,id,active}:{kind:'author'|'travel';id:number;active:boolean}) {
  const [ready,setReady]=useState(false)
  useEffect(()=>{setReady(true)},[])
  return ready&&active&&Number.isSafeInteger(id)&&id>0?<Suspense fallback={null}><PublicSeriesLazy kind={kind} id={id} active/></Suspense>:null
}

export function OwnSeriesLauncher({active}:{active:boolean}) {
  const {t}=useTranslation()
  const [expanded,setExpanded]=useState(false)
  if(!active)return null
  return expanded?<Suspense fallback={<Button label={t('sharedStatic:travelSeries.working')} loading disabled onPress={()=>{}}/>}><OwnSeriesLazy active onClose={()=>setExpanded(false)}/></Suspense>
    :<Button label={t('sharedStatic:travelSeries.manage')} variant="outline" onPress={()=>setExpanded(true)} expanded={false} testID="open-my-travel-series"/>
}
