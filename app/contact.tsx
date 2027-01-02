import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, type TextInputInstance, View } from 'react-native'
import KeyboardAvoidingContainer from '@/components/ui/KeyboardAvoidingContainer'
import KeyboardFormScrollView from '@/components/ui/KeyboardFormScrollView'
import { useRouter } from 'expo-router'
import { asBottomDimension, useScrollBottomPadding } from '@/components/layout/bottomChromeInset'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import { AboutHeader } from '@/components/about/AboutHeader'
import { AboutIntroCard } from '@/components/about/AboutIntroCard'
import Button from '@/components/ui/Button'
import { ContactForm } from '@/components/about/ContactForm'
import { SocialSection } from '@/components/about/SocialSection'
import { useIsScreenHeaderMobile, useScreenHeader } from '@/components/layout/ScreenHeaderContext'
import CustomHeader from '@/components/layout/CustomHeader'
import { submitContactFeedback } from '@/utils/contactFeedback'
import { formatContactFeedbackMessage, type ContactTopic } from '@/utils/contactFeedbackTopic'
import { useIsFocused } from 'expo-router'
import { useResponsive } from '@/hooks/useResponsive'
import { useLocalizedNavHref } from '@/hooks/useLocalizedNavHref'
import { useAuthStore } from '@/stores/authStore'
import { useAboutStyles } from '@/components/about/aboutStyles'
import { buildCanonicalUrl, buildOgImageUrl, DEFAULT_OG_IMAGE_PATH } from '@/utils/seo'
import { showToast } from '@/utils/toast'
import { openExternalUrl } from '@/utils/externalLinks'
import { getAppVersionInfo, webTouchScrollStyle } from '@/utils'
import { translate as i18nT } from '@/i18n'
import { SCREEN_HEADER_DESKTOP_PROPS } from '@/utils/webProps'
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'
import { METRAVEL_SOCIAL_LINKS } from '@/constants/socialLinks'
import { staticRouteMetadata } from '@/utils/seoRoutes/routeMetadata'


const EMAIL = 'metraveldev@gmail.com'
const MAIL_SUBJECT = 'Info metravel.by'
function ContactScreen() {
  const styles = useAboutStyles()
  const { width } = useResponsive()
  const isWide = width >= 900
  const isWeb = Platform.OS === 'web'
  const router = useRouter()
  const localizeHref = useLocalizedNavHref()
  const questsHref = localizeHref('/quests')
  const authReady = useAuthStore((state) => state.authReady)
  const isSignedIn = useAuthStore((state) => state.isAuthenticated)
  const authorActionHref = isSignedIn ? '/travel/new' : '/become-author'
  const isFocused = useIsFocused()
  const scrollBottomPadding = useScrollBottomPadding(DESIGN_TOKENS.spacing.xl)

  const appVersionInfo = useMemo(() => getAppVersionInfo(), [])

  const [webBuildVersion, setWebBuildVersion] = useState<string>('')

  useEffect(() => {
    if (Platform.OS !== 'web') return
    if (typeof document === 'undefined') return
    const buildVersionMeta = document.querySelector('meta[name="build-version"]')
    const buildVersion = buildVersionMeta?.getAttribute('content') || ''
    setWebBuildVersion(buildVersion || 'unknown')
  }, [])

  const canonical = buildCanonicalUrl('/contact')
  const title = i18nT('shared:app.contact.kontakty_i_obratnaya_svyaz_metravel_eed33a58')
  const pageHeading = title.replace(/\s*\|\s*MeTravel\s*$/i, '')
  const description =
    i18nT('shared:app.contact.svyazhites_s_komandoy_metravel_voprosy_predl_d5e43273')
  const isHeaderMobile = useIsScreenHeaderMobile()
  useScreenHeader({ title: pageHeading, info: [description] })

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [topic, setTopic] = useState<ContactTopic>('none')
  const [message, setMessage] = useState('')
  const [agree, setAgree] = useState(false)
  const [hp, setHp] = useState('')
  const [response, setResp] = useState<{ text: string; error: boolean }>({ text: '', error: false })
  const [sending, setSending] = useState(false)
  const [touched, setTouched] = useState<{ name?: boolean; email?: boolean; message?: boolean; agree?: boolean }>({})
  const [focused, setFocused] = useState<{ name?: boolean; email?: boolean; message?: boolean }>({})

  const emailRef = useRef<TextInputInstance | null>(null)
  const messageRef = useRef<TextInputInstance | null>(null)
  const sendingRef = useRef(false)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const isEmailValid = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())

  const clearForm = useCallback(() => {
    setName('')
    setEmail('')
    setTopic('none')
    setMessage('')
    setAgree(false)
    setTouched({})
    setHp('')
  }, [])

  const handleSubmit = useCallback(async () => {
    // Синхронный guard от двойной отправки: Enter-путь (handleWebKeyPress) минует
    // disabled-кнопку, а sending-стейт ставится поздно (async).
    if (sendingRef.current) return
    setTouched({ name: true, email: true, message: true, agree: true })
    if (hp.trim()) return

    if (!name.trim() || !email.trim() || !message.trim()) {
      setResp({ text: i18nT('shared:app.contact.zapolnite_vse_polya_234c6903'), error: true })
      return
    }
    if (!isEmailValid(email)) {
      setResp({ text: i18nT('shared:app.contact.vvedite_korrektnyy_e_mail_ef61c0d3'), error: true })
      return
    }
    if (!agree) {
      setResp({ text: i18nT('shared:app.contact.trebuetsya_soglasie_na_obrabotku_dannyh_2416363c'), error: true })
      return
    }

    try {
      sendingRef.current = true
      setSending(true)
      const result = await submitContactFeedback(name.trim(), email.trim(), formatContactFeedbackMessage(message, topic))
      if (mountedRef.current) {
        setResp({ text: result, error: false })
        clearForm()
      }
      showToast({
        type: 'success',
        text1: i18nT('shared:app.contact.soobschenie_otpravleno_4b7a54a4'),
        text2: i18nT('shared:app.contact.spasibo_za_obratnuyu_svyaz_a4daf7e4'),
        visibilityTime: 4000,
      })
    } catch (error: any) {
      if (mountedRef.current) {
        setResp({ text: error?.message || i18nT('sharedStatic:contact.sendFailed'), error: true })
      }
      showToast({
        type: 'error',
        text1: i18nT('shared:app.contact.oshibka_otpravki_334e0495'),
        text2: error?.message || i18nT('sharedStatic:errors.tryLater'),
        visibilityTime: 4000,
      })
    } finally {
      sendingRef.current = false
      if (mountedRef.current) setSending(false)
    }
  }, [agree, clearForm, email, hp, message, name, topic])

  const handleWebKeyPress = useCallback((event: any) => {
    if (Platform.OS !== 'web') return
    if (event?.nativeEvent?.key === 'Enter' && !event?.shiftKey) {
      event.preventDefault?.()
      handleSubmit()
    }
  }, [handleSubmit])

  const sendMail = useCallback(() => {
    const url = `mailto:${EMAIL}?subject=${encodeURIComponent(MAIL_SUBJECT)}&body=${encodeURIComponent(i18nT('sharedStatic:contact.mailBody'))}`
    void openExternalUrl(url, {
      allowedProtocols: ['mailto:'],
      onError: (error) => {
        if (__DEV__) {
          console.warn('[contact] Ошибка отправки почты:', error)
        }
      },
    })
  }, [])

  const openUrl = useCallback((url: string) => {
    void openExternalUrl(url, {
      onError: (error) => {
        if (__DEV__) {
          console.warn('[contact] Ошибка открытия URL:', error)
        }
      },
    })
  }, [])

  const focusContactForm = useCallback(() => {
    if (typeof document === 'undefined') return
    const section = document.getElementById('contact-page-form')
    section?.focus({ preventScroll: true })
    section?.scrollIntoView({ block: 'center' })
  }, [])

  const invalidName = useMemo(() => !!touched.name && !name.trim(), [name, touched.name])
  const invalidEmail = useMemo(
    () => !!touched.email && (!email.trim() || !isEmailValid(email)),
    [email, touched.email]
  )
  const invalidMessage = useMemo(() => !!touched.message && !message.trim(), [message, touched.message])
  const invalidAgree = useMemo(() => !!touched.agree && !agree, [agree, touched.agree])
  const isDisabled = useMemo(() => {
    if (sending) return true
    if (!name.trim() || !email.trim() || !message.trim()) return true
    if (!isEmailValid(email)) return true
    if (!agree) return true
    return false
  }, [agree, email, message, name, sending])

  return (
    <>
      {isFocused && (
        <InstantSEO
          headKey="contact"
          title={title}
          description={description}
          canonical={canonical}
          image={buildOgImageUrl(DEFAULT_OG_IMAGE_PATH)}
          ogType="website"
        />
      )}
      <CustomHeader />
      <KeyboardAvoidingContainer style={{ flex: 1 }}>
        <KeyboardFormScrollView
          style={webTouchScrollStyle}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: asBottomDimension(scrollBottomPadding) }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="none"
        >
          <View style={styles.backgroundImage}>
            <View style={styles.container}>
              {Platform.OS === 'web' && !isHeaderMobile && (
                <h1 style={styles.title as any} data-screen-header="desktop">{pageHeading}</h1>
              )}
              <View style={styles.content}>
                {isHeaderMobile ? null : (
                  <View {...SCREEN_HEADER_DESKTOP_PROPS}>
                    <AboutHeader />
                  </View>
                )}

                {isWeb && isHeaderMobile && (
                  <Button
                    label={i18nT('home:components.about.ContactForm.svyazatsya_s_nami_6710884b')}
                    onPress={focusContactForm}
                  />
                )}
                <View
                  style={isWeb ? styles.contactWebColumns : isWide ? styles.twoColumns : styles.oneColumn}
                  {...SCREEN_CONTENT_FIRST_PROPS}
                >
                  <AboutIntroCard
                    style={isWeb ? styles.contactWebColumn : undefined}
                    email={EMAIL}
                    onSendMail={sendMail}
                    onOpenUrl={openUrl}
                    onOpenPrivacy={() => router.push('/privacy' as any)}
                    onOpenCookies={() => router.push('/cookies' as any)}
                    privacyHref="/privacy"
                    cookiesHref="/cookies"
                    shareTravelLink={isWeb && authReady ? {
                      href: authorActionHref,
                      navigate: () => router.push(authorActionHref),
                      text: isSignedIn
                        ? i18nT('navigationStatic:components.layout.bottomDockModel.sozdat_marshrut_a61a17b8')
                        : i18nT('navigationStatic:breadcrumb.becomeAuthor'),
                    } : undefined}
                    socialLinks={METRAVEL_SOCIAL_LINKS}
                    versionInfo={{
                      ...appVersionInfo,
                      ...(Platform.OS === 'web' ? { webBuildVersion } : {}),
                    }}
                  />
                  <View
                    style={isWeb ? styles.contactWebColumn : isWide ? styles.column : undefined}
                    nativeID={isWeb ? 'contact-page-form' : undefined}
                    tabIndex={isWeb ? -1 : undefined}
                    accessibilityLabel={i18nT('home:components.about.ContactForm.svyazatsya_s_nami_6710884b')}
                  >
                    <ContactForm
                      formId="contact-page"
                      response={response}
                      hp={hp}
                      onChangeHp={setHp}
                      name={name}
                      email={email}
                      message={message}
                      topic={topic}
                      onChangeTopic={setTopic}
                      onChangeName={setName}
                      onChangeEmail={setEmail}
                      onChangeMessage={setMessage}
                      invalidName={invalidName}
                      invalidEmail={invalidEmail}
                      invalidMessage={invalidMessage}
                      invalidAgree={invalidAgree}
                      agree={agree}
                      onToggleAgree={() => {
                        setAgree(!agree)
                        setTouched((state) => ({ ...state, agree: true }))
                      }}
                      onSubmit={handleSubmit}
                      isDisabled={isDisabled}
                      sending={sending}
                      inputFocus={focused}
                      onFocusName={() => setFocused((state) => ({ ...state, name: true }))}
                      onBlurName={() => {
                        setTouched((state) => ({ ...state, name: true }))
                        setFocused((state) => ({ ...state, name: false }))
                      }}
                      onFocusEmail={() => setFocused((state) => ({ ...state, email: true }))}
                      onBlurEmail={() => {
                        setTouched((state) => ({ ...state, email: true }))
                        setFocused((state) => ({ ...state, email: false }))
                      }}
                      onFocusMessage={() => setFocused((state) => ({ ...state, message: true }))}
                      onBlurMessage={() => {
                        setTouched((state) => ({ ...state, message: true }))
                        setFocused((state) => ({ ...state, message: false }))
                      }}
                      onKeyPress={handleWebKeyPress}
                      emailRef={emailRef}
                      messageRef={messageRef}
                      onSubmitEditingEmail={() => emailRef.current?.focus()}
                      onSubmitEditingMessage={() => messageRef.current?.focus()}
                      onOpenQuests={() => router.push(questsHref)}
                      questsHref={String(questsHref)}
                      showConsentPrivacyLink
                    />
                  </View>
                </View>

                <SocialSection
                  onOpenFacebook={() => openUrl(METRAVEL_SOCIAL_LINKS.facebook)}
                  onOpenInstagram={() => openUrl(METRAVEL_SOCIAL_LINKS.instagram)}
                  facebookHref={METRAVEL_SOCIAL_LINKS.facebook}
                  instagramHref={METRAVEL_SOCIAL_LINKS.instagram}
                />
              </View>
            </View>
          </View>
        </KeyboardFormScrollView>
      </KeyboardAvoidingContainer>
    </>
  )
}

export default memo(ContactScreen)

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); значения — общая таблица
// utils/seoRoutes/staticRoutes.js, та же, что у SSG-генератора.
export function generateMetadata() {
  return staticRouteMetadata('/contact')
}
