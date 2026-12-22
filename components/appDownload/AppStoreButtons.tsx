import { memo, useMemo } from 'react'
import { Platform, type StyleProp, type ViewStyle } from 'react-native'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { APP_STORE_LISTING_URLS, type AppStorePlatform } from '@/constants/appStore'
import { useDeviceStorePlatform } from '@/hooks/useDeviceStorePlatform'
import { translate as i18nT } from '@/i18n'
import { trackAppDownloadClicked, type AppDownloadSource } from '@/utils/growthFunnelAnalytics'
import { openAppStoreListing } from '@/utils/openAppStoreListing'

const STORE_ORDER: AppStorePlatform[] = ['ios', 'android']

const STORE_COPY: Record<AppStorePlatform, { label: () => string; a11y: () => string }> = {
  ios: {
    label: () => i18nT('sharedStatic:appDownload.appStore.label'),
    a11y: () => i18nT('sharedStatic:appDownload.appStore.a11y'),
  },
  android: {
    label: () => i18nT('sharedStatic:appDownload.googlePlay.label'),
    a11y: () => i18nT('sharedStatic:appDownload.googlePlay.a11y'),
  },
}

type Props = {
  source: AppDownloadSource
  /** Размер кнопок; по умолчанию компактный размер группы (`sm`). */
  size?: 'sm' | 'md'
  style?: StyleProp<ViewStyle>
  testID?: string
  /** Surface-own click event before the store opens (the shared goal is sent by openAppStoreListing). */
  onStorePress?: (platform: AppStorePlatform) => void
}

/**
 * Кнопки витрин приложения: App Store и Google Play. Витрина устройства идёт
 * первой и главной кнопкой, вторая остаётся доступной (iPad с Android-телефоном
 * в кармане, ссылка «для друга»). На десктопе обе кнопки равноправны.
 *
 * Пара стоит в один ряд на любой ширине (`ButtonGroup`): столбик из двух кнопок
 * `lg` во всю ширину занимал на телефоне больше места, чем текст над ним.
 */
function AppStoreButtons({ source, size, style, testID = 'app-store-buttons', onStorePress }: Props) {
  const devicePlatform = useDeviceStorePlatform()

  const stores = useMemo<AppStorePlatform[]>(() => {
    if (!devicePlatform) return STORE_ORDER
    // Внутри native-приложения — только своя витрина: App Review 2.3.10 не
    // допускает упоминания другой мобильной платформы в iOS-приложении.
    if (Platform.OS !== 'web') return [devicePlatform]
    return [devicePlatform, ...STORE_ORDER.filter((platform) => platform !== devicePlatform)]
  }, [devicePlatform])

  return (
    <ButtonGroup testID={testID} align="center" size={size} style={style}>
      {stores.map((platform) => {
        const primary = !devicePlatform || platform === devicePlatform
        return (
          <Button
            key={platform}
            testID={`${testID}-${platform}`}
            label={STORE_COPY[platform].label()}
            accessibilityLabel={STORE_COPY[platform].a11y()}
            // #3231: на web — настоящая ссылка на витрину, её видно в серверном HTML без JS.
            href={APP_STORE_LISTING_URLS[platform]}
            onPress={() => {
              onStorePress?.(platform)
              void openAppStoreListing({ platform, source })
            }}
            // Клик с модификатором открывает витрину сам браузер — цель всё равно засчитывается.
            onHrefFollow={() => {
              onStorePress?.(platform)
              trackAppDownloadClicked({ source, platform })
            }}
            // Без иконки: подпись уже называет магазин, а с иконкой пара не помещалась
            // в ряд на 320 ни в одной локали («Завантажити з Google Play» — и на 390).
            variant={primary ? 'primary' : 'outline'}
          />
        )
      })}
    </ButtonGroup>
  )
}

export default memo(AppStoreButtons)
