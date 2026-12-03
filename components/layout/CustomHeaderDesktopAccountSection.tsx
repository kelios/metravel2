import { Suspense, useCallback, useMemo, useState } from 'react';
import { View } from 'react-native'
import { useRouter } from 'expo-router'

import { useAuth } from '@/context/AuthContext'
import { useThemedColors } from '@/hooks/useTheme'
import { useAvatarUri } from '@/hooks/useAvatarUri'
import { buildLoginHref } from '@/utils/authNavigation'
import { AccountMenuComp, preloadAccountMenu } from './customHeaderAccountLazy'
import CustomHeaderDesktopAccountShell from './CustomHeaderDesktopAccountShell'
import { createAnchorStyles, createAvatarStyles, createCtaLoginStyles } from './headerStyles'
import { translate as i18nT } from '@/i18n'


type CustomHeaderDesktopAccountSectionProps = {
  styles: any
}

export default function CustomHeaderDesktopAccountSection({
  styles,
}: CustomHeaderDesktopAccountSectionProps) {
  const colors = useThemedColors()
  const router = useRouter()
  const { isAuthenticated, username, userAvatar, profileRefreshToken } = useAuth()
  const { avatarUri, setAvatarLoadError } = useAvatarUri({ userAvatar, profileRefreshToken })
  const [menuRequested, setMenuRequested] = useState(false)
  const [openOnLoadKey, setOpenOnLoadKey] = useState(0)
  const displayName = isAuthenticated && username ? username : i18nT('navigation:components.layout.CustomHeaderDesktopAccountSection.gost_b231fbe4')

  const anchorStyles = useMemo(() => createAnchorStyles(colors), [colors])
  const avatarStyles = useMemo(() => createAvatarStyles(colors), [colors])
  const ctaStyles = useMemo(() => createCtaLoginStyles(colors), [colors])

  const requestMenuOpen = useCallback(() => {
    setMenuRequested(true)
    setOpenOnLoadKey((current) => current + 1)
  }, [])

  const handleLoginPress = useCallback(() => {
    const href = buildLoginHref({ intent: 'menu' })
    router.push(href as any)
  }, [router])

  const shell = (
    <CustomHeaderDesktopAccountShell
      anchorStyles={anchorStyles}
      avatarStyles={avatarStyles}
      colors={colors}
      ctaStyles={ctaStyles}
      displayName={displayName}
      isAuthenticated={isAuthenticated}
      onAnchorPress={requestMenuOpen}
      onAvatarError={() => setAvatarLoadError(true)}
      onLoginPress={handleLoginPress}
      onPreloadMenu={preloadAccountMenu}
      userAvatarUri={avatarUri}
    />
  )

  return (
    <View style={styles.rightSection}>
      {menuRequested ? (
        // Пока код меню грузится после первого нажатия, на месте остаётся та же оболочка.
        <Suspense fallback={shell}>
          <AccountMenuComp initialOpenKey={openOnLoadKey} />
        </Suspense>
      ) : (
        shell
      )}
    </View>
  )
}
