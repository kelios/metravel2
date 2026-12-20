import Feather from '@expo/vector-icons/Feather'
import { lazy, Suspense, useState } from 'react'

import Button from '@/components/ui/Button'
import { Body } from '@/components/ui/Typography'
import { useTranslation } from '@/i18n/LocaleProvider'
import { verifiedColoringSource } from './coloringRegions'

const ColoringCanvas = lazy(() => Promise.resolve(import('./gameInteractiveModules.web')).then(module => ({ default: module.GameColoringCanvas })))

export default function GameColoringTool({ legacyId, coverUrl }: { legacyId: string; coverUrl: string | null }) {
  const { t } = useTranslation()
  const [started, setStarted] = useState(false)
  const src = verifiedColoringSource(legacyId, coverUrl)
  if (src === null) return null
  return started ? (
    <Suspense fallback={<Body accessibilityLiveRegion="polite">{t('gamesStatic:coloringLoading')}</Body>}>
      <ColoringCanvas key={src} src={src} filename={`metravel-${legacyId}.png`} />
    </Suspense>
  ) : (
    <Button
      icon={<Feather name="edit-3" size={18} />}
      label={t('gamesStatic:coloringStart')}
      onPress={() => setStarted(true)}
    />
  )
}
