import React from 'react';
import { type TextInputInstance, ActivityIndicator, Platform, Pressable, Text, TextInput, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { Link, type Href } from 'expo-router';
import { globalFocusStyles } from '@/styles/globalFocus';
import { useAboutStyles } from './aboutStyles';
import { useThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n'
import { webLinkPressProps } from '@/components/ui/webLinkPressProps'
import { KeyboardFieldGroup } from '@/components/ui/KeyboardFormScrollView'
import { CONTACT_TOPICS, contactTopicLabel, type ContactTopic } from '@/utils/contactFeedbackTopic'


type ContactFormProps = {
  formId: string;
  response: { text: string; error: boolean };
  hp: string;
  onChangeHp: (v: string) => void;
  name: string;
  email: string;
  message: string;
  topic?: ContactTopic;
  onChangeTopic?: (topic: ContactTopic) => void;
  onChangeName: (v: string) => void;
  onChangeEmail: (v: string) => void;
  onChangeMessage: (v: string) => void;
  invalidName: boolean;
  invalidEmail: boolean;
  invalidMessage: boolean;
  invalidAgree: boolean;
  agree: boolean;
  onToggleAgree: () => void;
  onSubmit: () => void;
  isDisabled: boolean;
  sending: boolean;
  inputFocus: { name?: boolean; email?: boolean; message?: boolean };
  onFocusName: () => void;
  onBlurName: () => void;
  onFocusEmail: () => void;
  onBlurEmail: () => void;
  onFocusMessage: () => void;
  onBlurMessage: () => void;
  onKeyPress: (e: any) => void;
  emailRef: React.RefObject<TextInputInstance | null>;
  messageRef: React.RefObject<TextInputInstance | null>;
  onSubmitEditingEmail: () => void;
  onSubmitEditingMessage: () => void;
  onOpenQuests: () => void;
  /** Адрес каталога квестов — `href` ссылки на web (#3511), туда же ведёт `onOpenQuests`. */
  questsHref: string;
  showConsentPrivacyLink?: boolean;
};

export const ContactForm: React.FC<ContactFormProps> = ({
  formId,
  response,
  hp,
  onChangeHp,
  name,
  email,
  message,
  topic = 'none',
  onChangeTopic,
  onChangeName,
  onChangeEmail,
  onChangeMessage,
  invalidName,
  invalidEmail,
  invalidMessage,
  invalidAgree,
  agree,
  onToggleAgree,
  onSubmit,
  isDisabled,
  sending,
  inputFocus,
  onFocusName,
  onBlurName,
  onFocusEmail,
  onBlurEmail,
  onFocusMessage,
  onBlurMessage,
  onKeyPress,
  emailRef,
  messageRef,
  onSubmitEditingEmail,
  onSubmitEditingMessage,
  onOpenQuests,
  questsHref,
  showConsentPrivacyLink = false,
}) => {
  const styles = useAboutStyles();
  const colors = useThemedColors();
  const nameErrorId = `${formId}-name-error`;
  const topicHelp = topic === 'quest' ? {
    text: i18nT('homeStatic:contactTopic.questHint'), label: i18nT('homeStatic:contactTopic.questLink'), href: questsHref as Href,
  } : topic === 'app' ? {
    text: i18nT('homeStatic:contactTopic.appHint'), label: i18nT('homeStatic:contactTopic.appLink'), href: '/app' as const,
  } : topic === 'route' ? {
    text: i18nT('homeStatic:contactTopic.routeHint'), label: i18nT('homeStatic:contactTopic.routeLink'), href: '/search' as const,
  } : topic === 'other' ? {
    text: i18nT('homeStatic:contactTopic.otherHint'), label: i18nT('homeStatic:contactTopic.otherLink'), href: '/privacy' as const,
  } : null;
  const emailErrorId = `${formId}-email-error`;
  const messageErrorId = `${formId}-message-error`;
  return (
  <View style={styles.contactSection}>
    <View style={styles.contactHeader}>
      <Text style={styles.contactTitle}>{i18nT('home:components.about.ContactForm.svyazatsya_s_nami_6710884b')}</Text>
      <Text style={styles.contactSubtitle}>{i18nT('home:components.about.ContactForm.est_voprosy_ili_predlozheniya_napishite_nam_9548fc8e')}</Text>
    </View>

    {/* #3284: самый частый вопрос к форме — «как записаться на квест». Ответ стоит до полей. */}
    <View style={styles.contactHint} testID="contact-quest-hint">
      <Text style={styles.contactHintTitle}>{i18nT('home:components.about.ContactForm.questHintTitle')}</Text>
      <Text style={styles.contactHintText}>{i18nT('home:components.about.ContactForm.questHintText')}</Text>
      <Pressable
        {...webLinkPressProps({ href: questsHref, navigate: onOpenQuests })}
        accessibilityRole="link"
        style={({ pressed }) => [styles.contactHintLink, pressed && styles.contactHintLinkPressed]}
        testID="contact-quest-hint-link"
      >
        <Text style={styles.contactHintLinkText}>{i18nT('home:components.about.ContactForm.questHintLink')}</Text>
        <Feather name="arrow-right" size={16} color={colors.primaryText} />
      </Pressable>
    </View>

    <View style={styles.form}>
      {response.text !== '' && (
        <Text role="alert" aria-live="polite" style={[styles.response, response.error ? styles.err : styles.ok]}>
          {response.text}
        </Text>
      )}

      {Platform.OS === 'web' && (
        <TextInput
          testID="contact-form-honeypot"
          style={styles.honeypot}
          value={hp}
          onChangeText={onChangeHp}
          aria-hidden={true}
          tabIndex={-1}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          autoComplete="off"
          placeholder={i18nT('home:components.about.ContactForm.do_not_fill_d576b690')}
        />
      )}

      <KeyboardFieldGroup>
        <TextInput
          {...(Platform.OS === 'web' && invalidName ? { 'aria-invalid': true, 'aria-describedby': nameErrorId } : {})}
          style={[
            styles.input,
            invalidName && styles.inputErr,
            inputFocus.name && styles.inputFocused,
            globalFocusStyles.focusable,
          ]}
          placeholder={i18nT('home:components.about.ContactForm.imya_8ff1243b')}
          accessibilityLabel={i18nT('home:components.about.ContactForm.imya_8ff1243b')}
          placeholderTextColor={colors.textMuted}
          value={name}
          onChangeText={onChangeName}
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
          onFocus={onFocusName}
          onBlur={onBlurName}
          onSubmitEditing={onSubmitEditingEmail}
        />
        {(Platform.OS === 'web' || invalidName) && (
          <View
            style={invalidName ? styles.errorContainer : undefined}
            testID="contact-name-error"
            {...(Platform.OS === 'web' ? { id: nameErrorId, 'aria-live': 'polite' as const } : {})}
          >
            {invalidName && <Text style={styles.fieldErr}>{i18nT('home:components.about.ContactForm.ukazhite_imya_111e75b0')}</Text>}
          </View>
        )}
      </KeyboardFieldGroup>

      <KeyboardFieldGroup>
        <TextInput
          ref={emailRef}
          {...(Platform.OS === 'web' && invalidEmail ? { 'aria-invalid': true, 'aria-describedby': emailErrorId } : {})}
          style={[
            styles.input,
            invalidEmail && styles.inputErr,
            inputFocus.email && styles.inputFocused,
            globalFocusStyles.focusable,
          ]}
          placeholder={i18nT('home:components.about.ContactForm.email_9d826bfd')}
          accessibilityLabel={i18nT('home:components.about.ContactForm.email_9d826bfd')}
          placeholderTextColor={colors.textMuted}
          value={email}
          onChangeText={onChangeEmail}
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          keyboardType="email-address"
          returnKeyType="next"
          onFocus={onFocusEmail}
          onBlur={onBlurEmail}
          onSubmitEditing={onSubmitEditingMessage}
        />
        {(Platform.OS === 'web' || invalidEmail) && (
          <View
            style={invalidEmail ? styles.errorContainer : undefined}
            testID="contact-email-error"
            {...(Platform.OS === 'web' ? { id: emailErrorId, 'aria-live': 'polite' as const } : {})}
          >
            {invalidEmail && <Text style={styles.fieldErr}>{i18nT('home:components.about.ContactForm.nevernyy_e_mail_31ba55fd')}</Text>}
          </View>
        )}
      </KeyboardFieldGroup>

      {onChangeTopic ? <View style={styles.contactHint} testID="contact-topic-choice">
        <Text style={styles.contactHintTitle}>{i18nT('homeStatic:contactTopic.title')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CONTACT_TOPICS.map(value => (
            <Pressable key={value} testID={`contact-topic-${value}`}
              accessibilityRole="button" accessibilityState={{ selected: topic === value, disabled: sending }}
              disabled={sending} onPress={() => onChangeTopic(value)}
              style={[globalFocusStyles.focusable, { minHeight: 48, justifyContent: 'center', paddingHorizontal: 10,
                borderRadius: 8, borderWidth: 1, borderColor: topic === value ? colors.primary : colors.border }]}>
              <Text style={{ color: colors.text, fontWeight: topic === value ? '600' : '400' }}>{contactTopicLabel(value)}</Text>
            </Pressable>
          ))}
        </View>
        {topicHelp ? <View testID="contact-topic-help">
          <Text style={styles.contactHintText}>{topicHelp.text}</Text>
          <Link href={topicHelp.href} {...(Platform.OS === 'web' ? { target: '_blank', rel: 'noopener' } as const : {})}
            style={[styles.textLink, styles.textLinkLabel, globalFocusStyles.focusable]} testID="contact-topic-help-link">
            {topicHelp.label}
          </Link>
        </View> : null}
      </View> : null}

      <KeyboardFieldGroup>
        <TextInput
          ref={messageRef}
          {...(Platform.OS === 'web' && invalidMessage ? { 'aria-invalid': true, 'aria-describedby': messageErrorId } : {})}
          style={[
            styles.input,
            styles.message,
            invalidMessage && styles.inputErr,
            inputFocus.message && styles.inputFocused,
            globalFocusStyles.focusable,
          ]}
          placeholder={i18nT('home:components.about.ContactForm.soobschenie_a7b64c0e')}
          accessibilityLabel={i18nT('home:components.about.ContactForm.soobschenie_a7b64c0e')}
          placeholderTextColor={colors.textMuted}
          value={message}
          onChangeText={onChangeMessage}
          multiline
          blurOnSubmit={false}
          onKeyPress={onKeyPress}
          onFocus={onFocusMessage}
          onBlur={onBlurMessage}
          onSubmitEditing={Platform.OS !== 'web' ? () => onSubmit() : undefined}
        />
        {/* Подсказка описывает клавиатурный сабмит из onKeyPress, а он есть только
            на web: в приложении Enter просто переносит строку, и текст про
            «Shift+Enter» вводил тестировщика в заблуждение (TestFlight 1.0.5 (4)). */}
        {Platform.OS === 'web' ? (
          <Text style={styles.helperText}>{i18nT('home:components.about.ContactForm.shift_enter_novaya_stroka_enter_otpravit_web_26a15cc6')}</Text>
        ) : null}
        {(Platform.OS === 'web' || invalidMessage) && (
          <View
            style={invalidMessage ? styles.errorContainer : undefined}
            testID="contact-message-error"
            {...(Platform.OS === 'web' ? { id: messageErrorId, 'aria-live': 'polite' as const } : {})}
          >
            {invalidMessage && <Text style={styles.fieldErr}>{i18nT('home:components.about.ContactForm.napishite_soobschenie_6a0a05bf')}</Text>}
          </View>
        )}
      </KeyboardFieldGroup>

      <Pressable
        onPress={onToggleAgree}
        style={({ pressed }) => [styles.agreeRow, pressed && styles.agreeRowPressed]}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: agree }}
        {...(Platform.OS === 'web' ? { 'aria-checked': agree } : {})}
        accessibilityLabel={i18nT('home:components.about.ContactForm.soglasen_na_obrabotku_personalnyh_dannyh_2823c5ba')}
      >
        <View style={[styles.consentCheckboxGlyph, agree && styles.consentCheckboxGlyphChecked]}>
          {agree ? <Feather name="check" size={16} color={colors.textOnPrimary} /> : null}
        </View>
        <Text style={[styles.agreeLabel, invalidAgree && styles.fieldErr]}>
          {i18nT('home:components.about.ContactForm.soglasen_na_na_obrabotku_personalnyh_dannyh_ffa70353')}</Text>
      </Pressable>
      {showConsentPrivacyLink && Platform.OS === 'web' && (
        <View style={styles.utilityLinksRow}>
          <Link
            href="/privacy"
            target="_blank"
            rel="noopener"
            style={[styles.textLink, styles.textLinkLabel, globalFocusStyles.focusable]}
            testID="contact-consent-privacy-link"
          >
            {i18nT('sharedStatic:contact.privacyNewTab')}
          </Link>
        </View>
      )}
      {invalidAgree && <Text style={styles.fieldErr}>{i18nT('home:components.about.ContactForm.nuzhno_soglasie_add49b70')}</Text>}

      <Pressable
        onPress={onSubmit}
        disabled={isDisabled}
        style={({ pressed }) => [
          styles.submitButton,
          isDisabled && styles.submitButtonDisabled,
          pressed && !isDisabled && styles.submitButtonPressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={sending ? i18nT('home:components.about.ContactForm.otpravka_soobscheniya_49acc4df') : i18nT('home:components.about.ContactForm.otpravit_soobschenie_44e9eb71')}
      >
        {sending ? (
          <View style={styles.submitButtonContent}>
            <ActivityIndicator size="small" color={colors.textOnPrimary} style={{ marginRight: 8 }} />
            <Text style={styles.submitButtonText}>{i18nT('home:components.about.ContactForm.otpravka_68816a2a')}</Text>
          </View>
        ) : (
          <Text style={styles.submitButtonText}>{i18nT('home:components.about.ContactForm.otpravit_879fca58')}</Text>
        )}
      </Pressable>
    </View>
  </View>
  );
};
