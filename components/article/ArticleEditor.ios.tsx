// components/ArticleEditor.ios.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Modal, TextInput } from 'react-native';
import { WebView } from 'react-native-webview';
import * as ImagePicker from 'expo-image-picker';
import Feather from '@expo/vector-icons/Feather';

import { uploadImage } from '@/api/misc';
import { useAuth } from '@/context/AuthContext';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { normalizeAnchorId } from '@/utils/htmlUtils';
import { serializeForInlineScript } from '@/utils/webViewBridge';
import { useDebounce } from '@/hooks/useDebounce';
import {
  trackArticleEditorAutosaveFailed,
  trackArticleEditorAutosaveSucceeded,
  trackArticleEditorViewed,
} from '@/utils/growthFunnelAnalytics';
import UiIconButton from '@/components/ui/IconButton';
import Button from '@/components/ui/Button';
import {
  ARTICLE_EDITOR_DEFAULT_AUTOSAVE_DELAY,
  ARTICLE_EDITOR_NATIVE_MESSAGE_DEBOUNCE_MS,
  extractArticleEditorUploadUrl,
  sanitizeArticleEditorNativeContent,
} from './articleEditorConfig';
import { buildArticleEditorNativeHtml } from './articleEditorNativeHtml';
import type { ArticleEditorProps } from './articleEditor.types';
import { translate as i18nT } from '@/i18n'
import { showToast } from '@/utils/toast'
import ModalToastHost from '@/components/ui/ModalToastHost'


const ArticleEditorIOS: React.FC<ArticleEditorProps> = ({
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

  const sanitizeForEditor = useCallback((value: string) => {
    return sanitizeArticleEditorNativeContent(value);
  }, []);

  const [html, setHtml] = useState(() => sanitizeForEditor(content));
  const initialEditorContentRef = useRef<string | null>(null);
  if (initialEditorContentRef.current === null) {
    initialEditorContentRef.current = sanitizeForEditor(content);
  }
  const [isReady, setIsReady] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [imageUploadRequest, setImageUploadRequest] = useState(0);
  const handledImageUploadRequestRef = useRef(0);
  const [anchorModalVisible, setAnchorModalVisible] = useState(false);
  const [anchorValue, setAnchorValue] = useState('');
  const standaloneAutosave = autosaveMode === 'standalone' ? onAutosave : undefined;
  const webViewRef = useRef<WebView>(null);
  const uploadOwnerRef = useRef<object>({});
  useLayoutEffect(() => {
    uploadOwnerRef.current = {};
    setIsUploading(false);
    return () => { uploadOwnerRef.current = {}; };
  }, [idTravel]);
  const lastPropContentRef = useRef<string>(content);
  const isUserEditingRef = useRef<boolean>(false);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingContentUpdateRef = useRef<string | null>(null);
  const { isAuthenticated } = useAuth();
  const debouncedOnChange = useDebounce((nextHtml: string) => {
    onChange(nextHtml);
    isUserEditingRef.current = false;
  }, ARTICLE_EDITOR_NATIVE_MESSAGE_DEBOUNCE_MS);

  const safePlaceholder = useMemo(() => serializeForInlineScript(placeholder), [placeholder]);
  const safeInitialContent = useMemo(
    () => serializeForInlineScript(initialEditorContentRef.current ?? ''),
    [],
  );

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

  // Quill HTML template with dynamic theme colors
  const quillHTML = useMemo(() => buildArticleEditorNativeHtml({
    borderColor: colors.border,
    codeBackgroundColor: colors.backgroundTertiary,
    linkColor: colors.primaryText,
    placeholder: safePlaceholder,
    initialContent: safeInitialContent,
    surfaceColor: colors.surface,
    surfaceElevatedColor: colors.surfaceElevated,
    textColor: colors.text,
    textSecondaryColor: colors.textSecondary,
    variant,
  }), [
    colors.backgroundTertiary,
    colors.border,
    colors.primaryText,
    colors.surface,
    colors.surfaceElevated,
    colors.text,
    colors.textSecondary,
    safeInitialContent,
    safePlaceholder,
    variant,
  ]);

  const webViewSource = useMemo(() => ({ html: quillHTML }), [quillHTML]);

  // Обработка сообщений от WebView
  const handleMessage = useCallback((event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      
      if (data.type === 'ready') {
        setIsReady(true);
        // Если есть отложенное обновление контента, применяем его
        if (pendingContentUpdateRef.current !== null) {
          const pendingContent = pendingContentUpdateRef.current;
          pendingContentUpdateRef.current = null;
          webViewRef.current?.postMessage(JSON.stringify({
            type: 'set-content',
            html: pendingContent
          }));
        }
      }
      
      if (data.type === 'content-change' && data.source === 'user') {
        const newHtml = typeof data.html === 'string' ? data.html : '';
        
        // Отмечаем, что пользователь редактирует
        isUserEditingRef.current = true;
        lastPropContentRef.current = newHtml;
        
        // Обновляем локальное состояние без санитизации (доверяем Quill)
        setHtml(newHtml);
        debouncedOnChange(newHtml);
        
        // Автосохранение
        if (standaloneAutosave) {
          if (autosaveTimer.current) {
            clearTimeout(autosaveTimer.current);
          }
          autosaveTimer.current = setTimeout(() => {
            handleTrackedAutosave(newHtml);
          }, autosaveDelay);
        }
      }

      if (data.type === 'request-image-upload') {
        setImageUploadRequest(prev => prev + 1);
      }
    } catch (error) {
      console.error('Error parsing WebView message:', error);
    }
  }, [autosaveDelay, debouncedOnChange, handleTrackedAutosave, standaloneAutosave]);

  // Обновление контента при изменении prop (только внешние изменения)
  useLayoutEffect(() => {
    // Игнорируем если пользователь сейчас редактирует
    if (isUserEditingRef.current) return;
    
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
    
    setHtml(cleaned);
    
    // Обновляем WebView если готов
    if (isReady) {
      webViewRef.current?.postMessage(JSON.stringify({
        type: 'set-content',
        html: cleaned
      }));
    } else {
      // Сохраняем для применения после готовности
      pendingContentUpdateRef.current = cleaned;
    }
  }, [content, html, isReady, sanitizeForEditor]);

  // Очистка таймеров при размонтировании
  useEffect(() => {
    return () => {
      if (autosaveTimer.current) {
        clearTimeout(autosaveTimer.current);
      }
    };
  }, []);

  // Загрузка изображения
  const handleImagePick = useCallback(async () => {
    if (!isAuthenticated) {
      void showToast({
        type: 'info',
        text1: i18nT('shared:components.article.ArticleEditor.avtorizatsiya_458c0f15'),
        text2: i18nT('shared:components.article.ArticleEditor.voydite_chtoby_zagruzhat_izobrazheniya_1419c326'),
        position: 'bottom',
      });
      return;
    }

    const owner = uploadOwnerRef.current;
    const isCurrent = () => uploadOwnerRef.current === owner;
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!isCurrent()) return;
      if (status !== 'granted') {
        void showToast({
          type: 'info',
          text1: i18nT('shared:components.article.ArticleEditor.razreshenie_9a13b5d8'),
          text2: i18nT('shared:components.article.ArticleEditor.neobhodim_dostup_k_galeree_5656f9ab'),
          position: 'bottom',
        });
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        // expo-image-picker 57: MediaTypeOptions устарел, современный API — массив MediaType.
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
      });

      if (!isCurrent()) return;
      if (!result.canceled && result.assets[0]) {
        setIsUploading(true);
        
        const formData = new FormData();
        const uri = result.assets[0].uri;
        const filename = uri.split('/').pop() || 'image.jpg';
        const match = /\.(\w+)$/.exec(filename);
        const type = match ? `image/${match[1]}` : 'image/jpeg';

        formData.append('file', {
          uri,
          name: filename,
          type,
        } as any);
        formData.append('collection', 'description');
        if (idTravel) formData.append('id', idTravel);

        const response = await uploadImage(formData);
        if (!isCurrent()) return;
        const uploadedUrl = extractArticleEditorUploadUrl(response);

        if (uploadedUrl) {
          webViewRef.current?.postMessage(JSON.stringify({
            type: 'insert-image',
            url: uploadedUrl
          }));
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
      if (isCurrent()) setIsUploading(false);
    }
  }, [isAuthenticated, idTravel]);

  useEffect(() => {
    if (imageUploadRequest === handledImageUploadRequestRef.current) return;
    handledImageUploadRequestRef.current = imageUploadRequest;
    void handleImagePick();
  }, [imageUploadRequest, handleImagePick]);

  // Отмена/повтор
  const handleUndo = useCallback(() => {
    webViewRef.current?.postMessage(JSON.stringify({ type: 'undo' }));
  }, []);

  const handleRedo = useCallback(() => {
    webViewRef.current?.postMessage(JSON.stringify({ type: 'redo' }));
  }, []);

  const handleInsertAnchor = useCallback(() => {
    setAnchorValue('');
    setAnchorModalVisible(true);
  }, []);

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
            onPress={handleImagePick}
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

      {/* WebView с Quill редактором */}
      <View style={[styles.editorContainer, variant === 'compact' && styles.editorContainerCompact]}>
        <WebView
          ref={webViewRef}
          source={webViewSource}
          onMessage={handleMessage}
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
        />
      </View>

      <Modal
        visible={anchorModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAnchorModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: DESIGN_TOKENS.spacing.lg }}>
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
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: DESIGN_TOKENS.spacing.sm }}>
              <Button
                onPress={() => setAnchorModalVisible(false)}
                label={i18nT('common:action.cancel')}
                variant="ghost"
                size="sm"
              />
              <Button
                onPress={() => {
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
                  webViewRef.current?.postMessage(JSON.stringify({ type: 'insert-anchor', id }));
                }}
                label={i18nT('shared:components.article.ArticleEditor.vstavit_76329a70')}
                variant="primary"
                size="sm"
              />
            </View>
          </View>
        </View>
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

export default ArticleEditorIOS;
