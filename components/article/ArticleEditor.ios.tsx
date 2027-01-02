// components/ArticleEditor.ios.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState, useLayoutEffect, useSyncExternalStore } from 'react';
import { type ViewInstance, View, Text, StyleSheet, ActivityIndicator, Modal, TextInput } from 'react-native';
import { WebView } from 'react-native-webview';
import * as ImagePicker from 'expo-image-picker';
import Feather from '@expo/vector-icons/Feather';

import { uploadPhoto } from '@/api/photoUploadResponse';
import SwitchPressable from '@/components/ui/SwitchPressable';
import { Toggle } from '@/components/ui/Toggle';
import { useAuth } from '@/context/AuthContext';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { normalizeAnchorId } from '@/utils/htmlUtils';
import { parseWebViewJsonObject, serializeForInlineScript } from '@/utils/webViewBridge';
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope';
import { nativeArticleImageDescriptor } from './nativeArticleImageDescriptor';
import { useDebounce } from '@/hooks/useDebounce';
import {
  trackArticleEditorAutosaveFailed,
  trackArticleEditorAutosaveSucceeded,
  trackArticleEditorViewed,
} from '@/utils/growthFunnelAnalytics';
import UiIconButton from '@/components/ui/IconButton';
import Button from '@/components/ui/Button';
import KeyboardAvoidingContainer from '@/components/ui/KeyboardAvoidingContainer';
import { useKeyboardFormScroll } from '@/components/ui/KeyboardFormScrollView';
import ButtonGroup from '@/components/ui/ButtonGroup';
import {
  ARTICLE_EDITOR_DEFAULT_AUTOSAVE_DELAY,
  ARTICLE_EDITOR_NATIVE_EDIT_SETTLE_MS,
  sanitizeArticleEditorNativeContent,
} from './articleEditorConfig';
import { buildArticleEditorNativeHtml, stripQuillCursor, type NativeEditorTheme } from './articleEditorNativeHtml';
import type { ArticleEditorProps } from './articleEditor.types';
import { translate as i18nT } from '@/i18n'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import { showToast } from '@/utils/toast'
import ModalToastHost from '@/components/ui/ModalToastHost'


let nextEditorActivation = 0;
type EditorLease = {
  source: string; scope: string; document: string | null; retiredDocuments: Set<string>;
  /** Documents asked to prove they are the one on screen, by the one-time nonce each was sent. */
  challenges: Map<string, string>;
};
let nextEditorChallenge = 0;

const ArticleEditorDocument: React.FC<ArticleEditorProps> = ({
  label = i18nT('shared:components.article.ArticleEditor.opisanie_2e106b75'),
  placeholder = i18nT('shared:components.article.ArticleEditor.vvedite_opisanie_5aa2e118'),
  content,
  onChange,
  autosaveMode,
  onAutosave,
  autosaveDelay = ARTICLE_EDITOR_DEFAULT_AUTOSAVE_DELAY,
  idTravel,
  variant = 'default',
}) => {
  // ✅ УЛУЧШЕНИЕ: поддержка тем через useThemedColors
  const colors = useThemedColors();
  const locale = useLocaleRevision();

  const sanitizeForEditor = useCallback((value: string) => {
    return sanitizeArticleEditorNativeContent(value);
  }, []);

  const [html, setHtml] = useState(() => sanitizeForEditor(content));
  // Keep the last host-owned draft independently of the WebView process.
  const latestEditorContentRef = useRef(html);
  const [rendererGeneration, setRendererGeneration] = useState(0);
  const rendererGenerationRef = useRef(0);
  const [rendererUnavailable, setRendererUnavailable] = useState(false);
  const rendererUnavailableRef = useRef(false);
  const [isReady, setIsReady] = useState(false);
  const readyRef = useRef(false);
  const [isUploading, setIsUploading] = useState(false);
  const [cropImage, setCropImage] = useState(false);
  const pickerOperationRef = useRef<object | null>(null);
  const pickerHandlerRef = useRef<((lease: EditorLease) => void) | null>(null);
  const [anchorModalVisible, setAnchorModalVisible] = useState(false);
  const [anchorValue, setAnchorValue] = useState('');
  const standaloneAutosave = autosaveMode === 'standalone' ? onAutosave : undefined;
  const webViewRef = useRef<WebView>(null);
  const editorFrameRef = useRef<ViewInstance>(null);
  const keyboardForm = useKeyboardFormScroll();
  const liveLeaseRef = useRef<EditorLease | null>(null);
  const lastPropContentRef = useRef<string>(content);
  const isUserEditingRef = useRef<boolean>(false);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { isAuthenticated } = useAuth();
  const scopeKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope);
  const isLiveLease = useCallback((lease: EditorLease | null): lease is EditorLease =>
    !!lease && liveLeaseRef.current === lease &&
    getCatalogMatchScopeKey() === lease.scope && !rendererUnavailableRef.current, []);
  const postToDocument = useCallback((lease: EditorLease | null, message: Record<string, unknown>) => {
    if (!isLiveLease(lease) || !lease.document) return;
    webViewRef.current?.postMessage(JSON.stringify({
      ...message, sourceActivation: lease.source, documentActivation: lease.document,
    }));
  }, [isLiveLease]);
  // `ready` only says that some document has started: it may be delivered late, after its
  // document was replaced. The WebView hands a command to the document on screen alone, so
  // only that document can return the nonce.
  const challengeDocument = useCallback((lease: EditorLease, document: string) => {
    const nonce = `${lease.source}:${++nextEditorChallenge}`;
    lease.challenges.delete(document); // Asked again: the entry moves to the end.
    lease.challenges.set(document, nonce);
    webViewRef.current?.postMessage(JSON.stringify({
      type: 'prove-document', nonce, sourceActivation: lease.source, documentActivation: document,
    }));
  }, []);
  // Only release the external-prop settling guard after a quiet period.
  // Never defer delivery of the user's data to the form owner.
  const settleEditing = useDebounce(() => {
    isUserEditingRef.current = false;
  }, ARTICLE_EDITOR_NATIVE_EDIT_SETTLE_MS);
  const mountedOwnerRef = useRef<{ idTravel?: string } | null>(null);
  useLayoutEffect(() => {
    mountedOwnerRef.current = { idTravel };
    return () => {
      mountedOwnerRef.current = null;
      settleEditing.cancel();
      isUserEditingRef.current = false;
      if (autosaveTimer.current) {
        clearTimeout(autosaveTimer.current);
        autosaveTimer.current = null;
      }
    };
  }, [idTravel, scopeKey, settleEditing]);

  const safePlaceholder = useMemo(() => serializeForInlineScript(placeholder), [placeholder]);

  useEffect(() => {
    trackArticleEditorViewed({
      source: 'article_editor_native',
      travelId: idTravel,
      variant,
    });
  }, [idTravel, variant]);

  const handleTrackedAutosave = useCallback((nextHtml: string) => {
    if (!standaloneAutosave) return;

    void Promise.resolve(standaloneAutosave(nextHtml))
      .then(() => {
        trackArticleEditorAutosaveSucceeded({
          source: 'article_editor_native',
          travelId: idTravel,
          variant,
          contentLength: nextHtml.length,
        });
      })
      .catch(() => {
        trackArticleEditorAutosaveFailed({
          source: 'article_editor_native',
          travelId: idTravel,
          variant,
          contentLength: nextHtml.length,
        });
      });
  }, [idTravel, standaloneAutosave, variant]);

  // Theme changes are paint-only; do not reload this HTML or reset the Quill
  // document/selection/undo stack. New renderer generations seed the latest theme.
  const editorTheme = useMemo<NativeEditorTheme>(() => ({
    borderColor: colors.border,
    codeBackgroundColor: colors.backgroundTertiary,
    linkColor: colors.primaryText,
    surfaceColor: colors.surface,
    surfaceElevatedColor: colors.surfaceElevated,
    textColor: colors.text,
    textSecondaryColor: colors.textSecondary,
  }), [colors.border, colors.backgroundTertiary, colors.primaryText, colors.surface, colors.surfaceElevated, colors.text, colors.textSecondary]);
  const editorThemeRef = useRef(editorTheme);
  editorThemeRef.current = editorTheme;
  const { quillHTML, sourceSeed, sourceActivation } = useMemo(() => {
    const sourceSeed = scopeKey ? latestEditorContentRef.current : '';
    const sourceActivation = `native-editor-${rendererGeneration}-${++nextEditorActivation}`;
    return { sourceSeed, sourceActivation, quillHTML: buildArticleEditorNativeHtml({
      ...editorThemeRef.current,
      placeholder: safePlaceholder,
      initialContent: serializeForInlineScript(stripQuillCursor(sourceSeed)),
      variant,
      locale, sourceActivation,
    }) };
  }, [rendererGeneration, locale, safePlaceholder, variant, scopeKey]);
  useLayoutEffect(() => {
    const lease = scopeKey ? { source: sourceActivation, scope: scopeKey, document: null, retiredDocuments: new Set<string>(), challenges: new Map<string, string>() } : null;
    liveLeaseRef.current = lease;
    readyRef.current = false;
    pickerOperationRef.current = null;
    setIsReady(false);
    setIsUploading(false);
    setAnchorModalVisible(false);
    return () => { if (liveLeaseRef.current === lease) liveLeaseRef.current = null; };
  }, [scopeKey, sourceActivation]);

  const webViewSource = useMemo(() => ({ html: quillHTML }), [quillHTML]);
  useEffect(() => {
    postToDocument(liveLeaseRef.current, { type: 'set-theme', theme: editorTheme });
  }, [editorTheme, postToDocument]);

  // Android may report the start of a load after the document's own `ready`, so this is only a
  // doubt: commands wait until the document answers. A replaced one stays silent, and its text
  // already on the way is still accepted until the new document takes over.
  const handleLoadStart = useCallback(() => {
    const lease = liveLeaseRef.current;
    if (!isLiveLease(lease) || lease.source !== sourceActivation || !lease.document) return;
    readyRef.current = false;
    setIsReady(false);
    challengeDocument(lease, lease.document);
  }, [challengeDocument, isLiveLease, sourceActivation]);


  // Обработка сообщений от WebView
  const handleMessage = useCallback((event: any) => {
    const lease = liveLeaseRef.current;
    if (!isLiveLease(lease) || lease.source !== sourceActivation || !mountedOwnerRef.current || mountedOwnerRef.current.idTravel !== idTravel
      || rendererGenerationRef.current !== rendererGeneration) return;
    try {
      const data = parseWebViewJsonObject(event.nativeEvent.data);
      if (!data || data.sourceActivation !== sourceActivation || typeof data.documentActivation !== 'string' || !data.documentActivation || lease.retiredDocuments.has(data.documentActivation)) return;
      // Each HTML document has a fresh runtime activation, including native reload.
      if (data.type === 'ready') {
        challengeDocument(lease, data.documentActivation);
        return;
      }
      if (data.type === 'document-proof') {
        if (typeof data.nonce !== 'string' || lease.challenges.get(data.documentActivation) !== data.nonce) return;
        // The answer settles this and earlier questions; a newer document may still answer its own.
        for (const asked of [...lease.challenges.keys()]) {
          lease.challenges.delete(asked);
          if (asked === data.documentActivation) break;
        }
        const isSameDocument = lease.document === data.documentActivation;
        if (!isSameDocument && lease.document) {
          lease.retiredDocuments.add(lease.document);
          pickerOperationRef.current = null;
          setIsUploading(false);
        }
        lease.document = data.documentActivation;
        readyRef.current = true;
        setIsReady(true);
        // The same document kept its text, selection and undo history.
        if (isSameDocument) return;
        // A system reload can reuse the original source HTML. Restore the
        // latest snapshot, not an earlier queued prop or the mount-time value.
        const latest = latestEditorContentRef.current;
        // The same HTML also carries the mount-time theme.
        postToDocument(lease, { type: 'set-theme', theme: editorThemeRef.current });
        if (latest !== sourceSeed) {
          postToDocument(lease, { type: 'set-content', html: latest });
        }
        return;
      }
      if (lease.document !== data.documentActivation) return;

      if (data.type === 'editor-caret' && Number.isFinite(data.top) && Number.isFinite(data.height)) {
        // A host command or a viewport change moves this caret too, while a native field has the keyboard.
        if (TextInput.State.currentlyFocusedInput()) return;
        const slice = { top: Math.max(0, Number(data.top)), height: Math.max(0, Number(data.height)) };
        keyboardForm?.focusGroup(editorFrameRef.current, { slice });
        return;
      }
      if (data.type === 'editor-blur') {
        keyboardForm?.releaseGroup(editorFrameRef.current);
        return;
      }

      if (data.type === 'content-change' && data.source === 'user') {
        if (typeof data.html !== 'string') return;
        const newHtml = stripQuillCursor(data.html);
        if (newHtml === lastPropContentRef.current) return;
        
        // Отмечаем, что пользователь редактирует
        isUserEditingRef.current = true;
        lastPropContentRef.current = newHtml;
        
        // Обновляем локальное состояние без санитизации (доверяем Quill)
        latestEditorContentRef.current = newHtml;
        setHtml(newHtml);
        settleEditing();
        // The wizard's owner updates its current draft ref synchronously.
        // Deliver before Next/Save/close can consume it or unmount this editor.
        onChange(newHtml);
        
        // Автосохранение
        if (standaloneAutosave) {
          if (autosaveTimer.current) {
            clearTimeout(autosaveTimer.current);
          }
          const owner = mountedOwnerRef.current;
          autosaveTimer.current = setTimeout(() => {
            autosaveTimer.current = null;
            if (owner && mountedOwnerRef.current === owner && isLiveLease(lease) && lease.document === data.documentActivation) handleTrackedAutosave(newHtml);
          }, autosaveDelay);
        }
      }

      if (data.type === 'anchor-insert-error') {
        void showToast({
          type: 'error',
          text1: i18nT('shared:components.article.ArticleEditor.yakor_544e6926'),
          text2: i18nT('shared:components.article.ArticleEditor.vvedite_korrektnyy_identifikator_naprimer_da_db9f44db'),
          position: 'bottom',
        });
      }

      if (data.type === 'request-image-upload' && readyRef.current) {
        pickerHandlerRef.current?.(lease);
      }
    } catch (error) {
      console.error('Error parsing WebView message:', error);
    }
  }, [autosaveDelay, challengeDocument, handleTrackedAutosave, idTravel, isLiveLease, keyboardForm, onChange, postToDocument, rendererGeneration, settleEditing, sourceActivation, sourceSeed, standaloneAutosave]);

  // Обновление контента при изменении prop (только внешние изменения)
  useLayoutEffect(() => {
    // Игнорируем если пользователь сейчас редактирует
    if (!scopeKey || isUserEditingRef.current) return;
    
    // Проверяем, изменился ли prop контент
    if (content === lastPropContentRef.current) return;
    lastPropContentRef.current = content;
    if (String(content ?? '').trim().length === 0 && String(html ?? '').trim().length > 0) {
      return;
    }
    
    const cleaned = sanitizeForEditor(content);
    if (String(cleaned ?? '').trim().length === 0 && String(html ?? '').trim().length > 0) {
      return;
    }
    
    // Сравниваем с текущим состоянием (без HTML пробелов)
    const normalizeForComparison = (str: string) => 
      str.replace(/\s+/g, ' ').trim();
    
    if (normalizeForComparison(cleaned) === normalizeForComparison(html)) {
      return;
    }
    
    latestEditorContentRef.current = cleaned;
    setHtml(cleaned);
    
    // Без подтверждённого документа команда не уходит: он получит последний текст при подключении.
    postToDocument(liveLeaseRef.current, { type: 'set-content', html: cleaned });
  }, [content, html, postToDocument, sanitizeForEditor, scopeKey]);

  const handleRendererCrash = useCallback(() => {
    const lease = liveLeaseRef.current;
    if (!isLiveLease(lease) || lease.source !== sourceActivation || rendererGenerationRef.current !== rendererGeneration) return;
    readyRef.current = false;
    rendererUnavailableRef.current = true;
    setRendererUnavailable(true);
    setIsReady(false);
    // A renderer that has died cannot receive an in-flight image command.
    pickerOperationRef.current = null;
    setIsUploading(false);
  }, [isLiveLease, rendererGeneration, sourceActivation]);

  const retryRenderer = useCallback(() => {
    rendererGenerationRef.current += 1;
    setRendererGeneration(rendererGenerationRef.current);
    rendererUnavailableRef.current = false;
    setRendererUnavailable(false);
  }, []);

  // Загрузка изображения
  const handleImagePick = useCallback(async (lease: EditorLease | null) => {
    if (!isLiveLease(lease) || !lease.document || !readyRef.current || pickerOperationRef.current) return;
    if (!isAuthenticated) {
      void showToast({
        type: 'info',
        text1: i18nT('shared:components.article.ArticleEditor.avtorizatsiya_458c0f15'),
        text2: i18nT('shared:components.article.ArticleEditor.voydite_chtoby_zagruzhat_izobrazheniya_1419c326'),
        position: 'bottom',
      });
      return;
    }

    const operation = {};
    const originatingDocument = lease.document;
    pickerOperationRef.current = operation;
    setIsUploading(true);
    const isCurrent = () => isLiveLease(lease) && pickerOperationRef.current === operation && lease.document === originatingDocument;
    try {
      // System picker grants access to the chosen asset itself; the installed
      // image-picker module does not require full media-library permission.
      if (!isCurrent()) return;

      const result = await ImagePicker.launchImageLibraryAsync({
        // expo-image-picker 57: MediaTypeOptions устарел, современный API — массив MediaType.
        mediaTypes: ['images'],
        allowsEditing: cropImage,
        quality: 0.8,
      });

      if (!isCurrent()) return;
      if (!result.canceled && result.assets[0]) {
        const descriptor = nativeArticleImageDescriptor(result.assets[0]);
        if (!descriptor) throw new Error('Unsupported selected image type');
        const formData = new FormData();
        formData.append('file', descriptor as unknown as Blob);
        formData.append('collection', 'description');
        if (idTravel) formData.append('id', idTravel);

        const response = await uploadPhoto(formData, undefined, { isCurrent });
        if (!isCurrent()) return;
        if (response.kind === 'uploaded') {
          postToDocument(lease, { type: 'insert-image', url: response.url });
        } else {
          throw new Error('No URL in response');
        }
      }
    } catch (error) {
      if (!isCurrent()) return;
      console.error('Image upload error:', error);
      void showToast({
        type: 'error',
        text1: i18nT('shared:components.article.ArticleEditor.oshibka_25f2899b'),
        text2: i18nT('shared:components.article.ArticleEditor.ne_udalos_zagruzit_izobrazhenie_978317da'),
        position: 'bottom',
      });
    } finally {
      if (pickerOperationRef.current === operation) {
        pickerOperationRef.current = null;
        if (isLiveLease(lease)) setIsUploading(false);
      }
    }
  }, [cropImage, isAuthenticated, idTravel, isLiveLease, postToDocument]);

  useLayoutEffect(() => {
    const handler = (lease: EditorLease) => { void handleImagePick(lease); };
    pickerHandlerRef.current = handler;
    return () => { if (pickerHandlerRef.current === handler) pickerHandlerRef.current = null; };
  }, [handleImagePick]);

  // Отмена/повтор
  const handleUndo = useCallback(() => {
    if (isLiveLease(liveLeaseRef.current) && liveLeaseRef.current.source === sourceActivation && readyRef.current) postToDocument(liveLeaseRef.current, { type: 'undo' });
  }, [isLiveLease, postToDocument, sourceActivation]);

  const handleRedo = useCallback(() => {
    if (isLiveLease(liveLeaseRef.current) && liveLeaseRef.current.source === sourceActivation && readyRef.current) postToDocument(liveLeaseRef.current, { type: 'redo' });
  }, [isLiveLease, postToDocument, sourceActivation]);

  const handleInsertAnchor = useCallback(() => {
    if (!isLiveLease(liveLeaseRef.current) || liveLeaseRef.current.source !== sourceActivation || !readyRef.current) return;
    setAnchorValue('');
    setAnchorModalVisible(true);
  }, [isLiveLease, sourceActivation]);

  return (
    <View style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {/* Заголовок и дополнительные кнопки */}
      <View style={[styles.header, { backgroundColor: colors.backgroundSecondary, borderBottomColor: colors.border }]}>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
        <View style={styles.headerButtons}>
          <UiIconButton
            icon={<Feather name="rotate-ccw" size={20} color={isReady ? colors.text : colors.textMuted} />}
            onPress={handleUndo}
            label={i18nT('shared:components.article.ArticleEditor.otmenit_91e1ab0e')}
            disabled={!isReady}
            size="sm"
          />
          <UiIconButton
            icon={<Feather name="rotate-cw" size={20} color={isReady ? colors.text : colors.textMuted} />}
            onPress={handleRedo}
            label={i18nT('shared:components.article.ArticleEditor.povtorit_fa300408')}
            disabled={!isReady}
            size="sm"
          />
          <UiIconButton
            icon={isUploading ? <ActivityIndicator size="small" color={colors.primaryDark} /> : <Feather name="image" size={20} color={isReady ? colors.text : colors.textMuted} />}
            onPress={() => { const lease = liveLeaseRef.current; if (lease?.source === sourceActivation) void handleImagePick(lease); }}
            label={i18nT('shared:components.article.ArticleEditor.dobavit_izobrazhenie_1bb89664')}
            disabled={!isReady || isUploading}
            size="sm"
          />
          <UiIconButton
            icon={<Feather name="bookmark" size={20} color={isReady ? colors.text : colors.textMuted} />}
            onPress={handleInsertAnchor}
            label={i18nT('shared:components.article.ArticleEditor.vstavit_yakor_de41fd53')}
            disabled={!isReady}
            size="sm"
          />
        </View>
      </View>

      <SwitchPressable
        testID="article-editor-crop"
        accessibilityLabel={i18nT('common:richText.cropImage')}
        accessibilityState={{ checked: cropImage, disabled: !isReady || isUploading }}
        disabled={!isReady || isUploading}
        style={styles.cropRow}
        onToggle={() => setCropImage(value => !value)}
      >
        <Text style={{ flex: 1, color: colors.text }}>{i18nT('common:richText.cropImage')}</Text>
        <View pointerEvents="none">
          <Toggle presentational value={cropImage} disabled={!isReady || isUploading} onValueChange={setCropImage} />
        </View>
      </SwitchPressable>
      {/* WebView с Quill редактором */}
      <View ref={editorFrameRef} collapsable={false} style={[styles.editorContainer, variant === 'compact' && styles.editorContainerCompact]}>
        {rendererUnavailable ? (
          <View style={styles.loading}>
            <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
              {i18nT('errors:components.ui.ErrorDisplay.chto_to_poshlo_ne_tak_ebbcd2c7')}
            </Text>
            <Button
              label={i18nT('errors:components.ui.ErrorDisplay.poprobovat_snova_ec1a8f2c')}
              onPress={retryRenderer}
              variant="primary"
              size="sm"
            />
          </View>
        ) : !scopeKey ? (
          <View style={styles.loading}>
            <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
              {i18nT('errors:components.ui.ErrorDisplay.chto_to_poshlo_ne_tak_ebbcd2c7')}
            </Text>
          </View>
        ) : <WebView
          key={sourceActivation}
          ref={webViewRef}
          source={webViewSource}
          onMessage={handleMessage}
          onLoadStart={handleLoadStart}
          onContentProcessDidTerminate={handleRendererCrash}
          onRenderProcessGone={handleRendererCrash}
          style={[
            styles.webView,
            variant === 'compact' && styles.webViewCompact,
            { backgroundColor: colors.surface },
          ]}
          scrollEnabled={true}
          // Редактор вложен в вертикальный ScrollView шага: без этого Android
          // отдаёт жест внешнему скроллу и текст внутри редактора не прокрутить.
          nestedScrollEnabled
          bounces={false}
          showsVerticalScrollIndicator={true}
          keyboardDisplayRequiresUserAction={false}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          startInLoadingState={true}
          renderLoading={() => (
            <View style={[styles.loading, { backgroundColor: colors.surface }]}>
              <ActivityIndicator size="large" color={colors.primaryDark} />
              <Text style={[styles.loadingText, { color: colors.textMuted }]}>{i18nT('shared:components.article.ArticleEditor.zagruzka_redaktora_597c7bce')}</Text>
            </View>
          )}
        />}
      </View>

      <Modal
        visible={anchorModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAnchorModalVisible(false)}
      >
        <KeyboardAvoidingContainer style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: DESIGN_TOKENS.spacing.lg }}>
          <View style={{ backgroundColor: colors.surface, borderRadius: DESIGN_TOKENS.radii.md, borderWidth: 1, borderColor: colors.border, padding: DESIGN_TOKENS.spacing.lg }}>
            <Text style={{ color: colors.text, fontSize: DESIGN_TOKENS.typography.sizes.md, fontWeight: '600', marginBottom: DESIGN_TOKENS.spacing.sm }}>
              {i18nT('shared:components.article.ArticleEditor.vstavit_yakor_de41fd53')}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: DESIGN_TOKENS.typography.sizes.sm, marginBottom: DESIGN_TOKENS.spacing.md }}>
              {i18nT('shared:components.article.ArticleEditor.identifikator_naprimer_day_3_15cd49eb')}</Text>
            <TextInput
              value={anchorValue}
              onChangeText={setAnchorValue}
              placeholder={i18nT('shared:components.article.ArticleEditor.day_3_52c0c0f1')}
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              style={{
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: DESIGN_TOKENS.radii.sm,
                paddingHorizontal: DESIGN_TOKENS.spacing.md,
                paddingVertical: DESIGN_TOKENS.spacing.sm,
                color: colors.text,
                backgroundColor: colors.surface,
                marginBottom: DESIGN_TOKENS.spacing.md,
              }}
            />
            <ButtonGroup align="end">
              <Button
                onPress={() => setAnchorModalVisible(false)}
                label={i18nT('common:action.cancel')}
                variant="ghost"
              />
              <Button
                onPress={() => {
                  if (!isLiveLease(liveLeaseRef.current) || liveLeaseRef.current.source !== sourceActivation || !readyRef.current) return;
                  const id = normalizeAnchorId(anchorValue);
                  if (!id) {
                    void showToast({
                      type: 'info',
                      text1: i18nT('shared:components.article.ArticleEditor.yakor_544e6926'),
                      text2: i18nT('shared:components.article.ArticleEditor.vvedite_korrektnyy_identifikator_naprimer_da_db9f44db'),
                      position: 'bottom',
                    });
                    return;
                  }
                  setAnchorModalVisible(false);
                  postToDocument(liveLeaseRef.current, { type: 'insert-anchor', id });
                }}
                label={i18nT('shared:components.article.ArticleEditor.vstavit_76329a70')}
                variant="primary"
              />
            </ButtonGroup>
          </View>
        </KeyboardAvoidingContainer>
        <ModalToastHost visible={anchorModalVisible} />
      </Modal>
    </View>
  );
};

// Минимальная высота области ввода: полноразмерный редактор описания и
// компактный (плюсы/минусы/рекомендации на шаге 4 мастера).
const EDITOR_MIN_HEIGHT = 320;
const EDITOR_MIN_HEIGHT_COMPACT = 220;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    borderRadius: DESIGN_TOKENS.radii.md,
    overflow: 'hidden',
    borderWidth: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: DESIGN_TOKENS.spacing.md,
    borderBottomWidth: 1,
  },
  label: {
    fontSize: DESIGN_TOKENS.typography.sizes.lg,
    fontWeight: '600',
  },
  cropRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    gap: DESIGN_TOKENS.spacing.xs,
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
  },
  headerButtons: {
    flexDirection: 'row',
    gap: DESIGN_TOKENS.spacing.xs,
  },
  // Редактор часто живёт в карточке АВТО-высоты внутри вертикального ScrollView
  // (шаг 4 мастера: «Плюсы»/«Минусы»/«Рекомендации»). Там `flex: 1` разрешается
  // в 0 — редактор схлопывался в невидимую полоску и не принимал ввод вообще.
  // Поэтому задаём реальную минимальную высоту, а flex оставляем для случаев,
  // когда родитель высоту всё-таки задаёт (полноэкранная модалка описания).
  editorContainer: {
    flex: 1,
    minHeight: EDITOR_MIN_HEIGHT,
  },
  webView: {
    flex: 1,
    minHeight: EDITOR_MIN_HEIGHT,
  },
  editorContainerCompact: {
    minHeight: EDITOR_MIN_HEIGHT_COMPACT,
  },
  webViewCompact: {
    minHeight: EDITOR_MIN_HEIGHT_COMPACT,
  },
  loading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: DESIGN_TOKENS.spacing.md,
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
  },
});

const ArticleEditorIOS: React.FC<ArticleEditorProps> = (props) => {
  const { userId } = useAuth();
  const scopeKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope);
  const originalOwner = useRef(userId);
  const [retired, setRetired] = useState(false);
  const ownerChanged = scopeKey !== null && originalOwner.current !== userId;
  if (ownerChanged && !retired) setRetired(true);
  // The owner-specific wizard entry recreates its complete form; a standalone
  // component cannot treat an unrelated account's retained prop as authoritative.
  if (retired || ownerChanged) return null;
  // Allocation of a server id doesn't unmount the caller's fullscreen/modal or
  // form. The inner editor is recreated from the synchronous parent-owned draft,
  // invalidating pending picker, old selection and both directions of the bridge.
  return <ArticleEditorDocument key={JSON.stringify(props.idTravel ?? null)} {...props} />;
};

export default ArticleEditorIOS;
