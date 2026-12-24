import { useState } from 'react'
import * as Clipboard from 'expo-clipboard'
import Feather from '@expo/vector-icons/Feather'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'

const visuallyHidden = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: 0,
} as const

/** Explicit copy only, shared by inline and full-screen article photo controls. */
export default function PhotoLinkButton({ href, compact = false }: { href: string; compact?: boolean }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [status,setStatus] = useState<'copied'|'failed'|null>(null)
  async function copy() {
    try {
      const target = new URL(href)
      if(target.origin !== SITE_CANONICAL_ORIGIN || target.pathname !== window.location.pathname ||
        target.username || target.password || target.search || !/^#photo-[1-9]\d*$/.test(target.hash)) {setStatus('failed');return}
      const result = await Clipboard.setStringAsync(href)
      setStatus(result === false ? 'failed' : 'copied')
    } catch { setStatus('failed') }
  }
  const feedback = status === 'copied'
    ? t('travel:photoGallery.copied')
    : status === 'failed'
      ? t('travel:photoGallery.copyFailed')
      : null
  return <button type="button" onClick={copy} aria-label={t('travel:photoGallery.copyLink')}
    title={compact ? (feedback ?? t('travel:photoGallery.copyLink')) : undefined}
    style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', gap:6,
      minHeight:44, minWidth:44, padding: compact ? 0 : '0 10px', borderRadius:DESIGN_TOKENS.radii.md,
      background:colors.overlay, color:colors.textOnDark, border:'none', cursor:'pointer',
      fontSize:14, fontWeight:600 }}>
    <Feather name={compact && status === 'copied' ? 'check' : compact && status === 'failed' ? 'alert-circle' : 'link'} size={16} color={colors.textOnDark} aria-hidden />
    <span role="status" style={compact ? visuallyHidden : undefined}>{feedback ?? (compact ? '' : t('travel:photoGallery.link'))}</span>
  </button>
}
