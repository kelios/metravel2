import { useGameSessionIdentity } from './gameSessionIdentity'
import Feather from '@expo/vector-icons/Feather'
import { lazy, Suspense, useState } from 'react'

import Button from '@/components/ui/Button'
import { Body } from '@/components/ui/Typography'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useGameProgressOwner } from './useGameProgressOwner'
import { useGameProgressStore,selectGameRecord } from '@/stores/gameProgressStore'
import { gameRecordForEdition } from '@/utils/games/gameProgressMerge'
import { verifiedColoringSource } from './coloringRegions'

const ColoringCanvas = lazy(() => Promise.resolve(import('./gameInteractiveModules.web')).then(module => ({ default: module.GameColoringCanvas })))

type Props={legacyId:string;coverUrl:string|null;progressKey:string;edition:string}
export default function GameColoringTool(props:Props){
  const owner=useGameProgressOwner()
  const sessionIdentity=useGameSessionIdentity()
  const src=verifiedColoringSource(props.legacyId,props.coverUrl)
  if(!src||!owner)return null
  return <OwnedColoringTool key={JSON.stringify([owner,sessionIdentity,props.progressKey,props.edition,src])} {...props} owner={owner} src={src}/>
}
function OwnedColoringTool({legacyId,progressKey,edition,owner,src}:Props&{owner:string;src:string}) {
  const { t } = useTranslation()
  const [started, setStarted] = useState(false)
  const record=useGameProgressStore(selectGameRecord(owner,progressKey))
  const saved=gameRecordForEdition(record,edition).round
  return started ? (
    <Suspense fallback={<Body accessibilityLiveRegion="polite">{t('gamesStatic:coloringLoading')}</Body>}>
      <ColoringCanvas key={src} src={src} filename={`metravel-${legacyId}.png`} owner={owner} progressKey={progressKey} edition={edition} />
    </Suspense>
  ) : (
    <Button
      icon={<Feather name="edit-3" size={18} />}
      label={t(saved?'gamesStatic:coloringResume':'gamesStatic:coloringStart')}
      onPress={() => setStarted(true)}
    />
  )
}
