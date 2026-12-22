import { Stack, router } from 'expo-router'
import { useMemo } from 'react'
import { StyleSheet } from 'react-native'

import StandaloneScreen from '@/components/layout/StandaloneScreen'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { Text, View } from '@/components/ui/Themed'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { routeMetadata } from '@/utils/seoRoutes/routeMetadata'


type ErrorScreenProps = {
  error: Error
  retry: () => void
}

export default function ErrorScreen({ error, retry }: ErrorScreenProps) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const message = useMemo(() => {
    if (__DEV__) return error?.message || i18nT('errorsStatic:unknownError')
    return i18nT('errors:app.error.proizoshla_nepredvidennaya_oshibka_8b5c0ea7')
  }, [error])

  return (
    <>
      <Stack.Screen options={{ title: i18nT('errors:app.error.oshibka_cecac702') }} />
      <StandaloneScreen>
        <View style={styles.container}>
          <Text style={styles.title}>{i18nT('errors:app.error.chto_to_poshlo_ne_tak_2bd9c3e0')}</Text>

          <Text style={styles.subtitle}>{message}</Text>

          <ButtonGroup align="center" style={styles.actions}>
            <Button
              variant="ghost"
              label={i18nT('errors:app.error.na_glavnuyu_cdb90635')}
              onPress={() => router.replace('/')}
            />
            <Button
              variant="primary"
              label={i18nT('errors:app.error.poprobovat_snova_86f28e83')}
              onPress={retry}
            />
          </ButtonGroup>
        </View>
      </StandaloneScreen>
    </>
  )
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: DESIGN_TOKENS.spacing.xs,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: DESIGN_TOKENS.spacing.lg,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    textAlign: 'center',
    maxWidth: 520,
  },
  actions: {
    marginTop: DESIGN_TOKENS.spacing.lg,
  },
})

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); строки те же, что у экрана.
export function generateMetadata() {
  return routeMetadata({
    title: `${i18nT('errors:app.error.oshibka_cecac702')} | MeTravel`,
    description: i18nT('errors:app.error.chto_to_poshlo_ne_tak_2bd9c3e0'),
    robots: 'noindex, nofollow',
    ogType: 'website',
  })
}
