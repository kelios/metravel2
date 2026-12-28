import React, {
    forwardRef,
    useCallback,
    useEffect,
    useMemo,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';
import type { TextInputInstance } from 'react-native';
import { useAuth } from '@/context/AuthContext';
import { useThemedColors } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { useDebounce } from '@/hooks/useDebounce';
import { sanitizeArticleEditorHtml } from '@/utils/articleEditorSanitize';
import { restoreFaqMarkupIfLost } from '@/utils/faqDisclosureMarkup';
import {
    trackArticleEditorAutosaveFailed,
    trackArticleEditorAutosaveSucceeded,
    trackArticleEditorPreviewClicked,
    trackArticleEditorViewed,
} from '@/utils/growthFunnelAnalytics';
import {
    ARTICLE_EDITOR_CHANGE_DEBOUNCE_MS,
    ARTICLE_EDITOR_DEFAULT_AUTOSAVE_DELAY,
    normalizeArticleEditorHtmlForOutput,
} from './articleEditorConfig';
import {
    handleSurfaceFileDrop as handleEditorSurfaceFileDrop,
    insertImageIntoEditor,
    openWebImagePicker,
    readImageDimensions,
    uploadImageAndInsert,
} from './articleEditorMediaHelpers';
import {
    requestArticleEditorQuillLoad,
    scheduleEmptyEditorPreload,
} from './articleEditorLifecycleHelpers';
import {
    buildArticleEditorToolbarActions,
    insertHtmlAnchor,
} from './articleEditorUiHelpers';
import {
    applyLinkToEditorSelection,
    buildHtmlModeToggleHandler,
    clearFormattingPreservingEmbeds as clearQuillFormattingPreservingEmbeds,
    ensureQuillContent as ensureEditorQuillContent,
    handleQuillHtmlChange,
    insertAnchorIntoEditor,
    rememberSelectionFromEditor as rememberEditorSelection,
    resolveEditorSelection,
    serializeQuillContent,
} from './articleEditorQuillHelpers';
import type { ArticleEditorProps } from './articleEditor.types';
import { getArticleEditorWebStyles } from './ArticleEditor.web.styles';
import {
    ArticleEditorBody,
    ArticleEditorLoader,
    ArticleEditorShell,
    ArticleEditorSurfaceContent,
} from './ArticleEditor.web.parts';
import { buildArticleEditorQuillModules } from './ArticleEditor.web.modules';
import { captureHtmlTarget, captureVisualTarget, CLOSED_EDITOR_COMMAND_DIALOG, isCommandDialogCurrent, type EditorCommandDialog, type EditorRange, type OpenEditorCommandDialog } from './articleEditorCommandDialog';
import {
    attachEditorFocusOutFlush,
    attachEditorKeyboardShortcuts,
    blurActiveEditorElement,
    emitDebouncedParentChange,
    focusEditorInput,
    focusQuillEditor,
    getCurrentEditorHtml,
    getSafeEditorHtmlFrom,
    openArticleEditorPreview,
    runAutosaveEffect,
    runInitialForceSyncEffect,
    runPendingDroppedImageEffect,
    runRestoreStoredRangeEffect,
    suppressFindDomNodeWarning,
} from './ArticleEditor.web.effects';
import {
    attachEditorSurfaceHandlers,
    attachFullscreenSurfaceDnd,
} from './ArticleEditor.web.surfaceEffects';
import {
    EMPTY_EDITOR_PRELOAD_DELAY_MS,
    isTestEnv,
    isWeb,
    loadQuillEditorModule,
    QuillEditor,
    win,
} from './ArticleEditor.web.runtime';
import { useArticleEditorQuillSync } from './useArticleEditorQuillSync';
import { translate as i18nT } from '@/i18n'

const WebEditor: React.FC<ArticleEditorProps & { editorRef?: any }> = ({
    label = i18nT('shared:components.article.ArticleEditor.opisanie_2e106b75'),
    placeholder = i18nT('shared:components.article.ArticleEditor.vvedite_opisanie_5aa2e118'),
    content,
    onChange,
    autosaveMode,
    onAutosave,
    onManualSave,
    autosaveDelay = ARTICLE_EDITOR_DEFAULT_AUTOSAVE_DELAY,
    idTravel,
    editorRef,
    variant = 'default',
    chrome = 'default',
}) => {
    const colors = useThemedColors();
    const { width } = useResponsive();
    const isMobileChrome = chrome === 'mobile';
    const isCompactViewport = isMobileChrome || (width > 0 && width < 768);
    const [html, setHtml] = useState(content);
    const [quillMountKey, setQuillMountKey] = useState(0);
    const [shouldLoadQuill, setShouldLoadQuill] = useState(() => {
        if (isTestEnv) return true;
        if (!isWeb || !win) return true;
        const initial = typeof content === 'string' ? content : '';
        return initial.trim().length > 0;
    });
    const [fullscreen, setFullscreen] = useState(false);
    const [showHtml, setShowHtml] = useState(false);
    const [dialog, setDialog] = useState<EditorCommandDialog>(CLOSED_EDITOR_COMMAND_DIALOG);
    const dialogRef = useRef<EditorCommandDialog>(CLOSED_EDITOR_COMMAND_DIALOG);
    const dialogId = useRef(0);
    const dialogGeneration = useRef(0);
    const replaceDialog = useCallback((next: EditorCommandDialog) => {
        dialogRef.current = next;
        setDialog(next);
    }, []);
    const invalidateDialog = useCallback(() => {
        ++dialogGeneration.current;
        if (dialogRef.current.kind !== 'closed') replaceDialog(CLOSED_EDITOR_COMMAND_DIALOG);
    }, [replaceDialog]);
    const anchorModalVisible = dialog.kind === 'anchor';
    const linkModalVisible = dialog.kind === 'link';
    const anchorValue = dialog.kind === 'anchor' ? dialog.value : '';
    const linkValue = dialog.kind === 'link' ? dialog.value : '';
    const [isImageUploading, setIsImageUploading] = useState(false);
    const [isManualSaving, setIsManualSaving] = useState(false);
    const standaloneAutosave = autosaveMode === 'standalone' ? onAutosave : undefined;
    const htmlSelectionRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
    const [htmlForcedSelection, setHtmlForcedSelection] = useState<{ start: number; end: number } | null>(null);

    const editorViewportRef = useRef<any>(null);
    const editorBoundaryCleanupRef = useRef<(() => void) | undefined>(undefined);

    const lastFullscreenRef = useRef<boolean | null>(null);

    const lastExternalContentRef = useRef<string>(typeof content === 'string' ? content : '');

    const lastEmittedHtmlRef = useRef<string>(typeof content === 'string' ? content : '');

    const htmlRef = useRef<string>(typeof content === 'string' ? content : '');

    const hasUserEditedRef = useRef(false);
    const lastAutosavedHtmlRef = useRef<string>(typeof content === 'string' ? content : '');
    const sentToParentSetRef = useRef<Set<string>>(new Set());
    const autosaveInFlightHtmlRef = useRef<string | null>(null);
    const autosaveRetryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const autosaveIsMountedRef = useRef(true);

    const quillRef = useRef<any>(null);
    const modeStoredRange = useRef<EditorRange | null>(null);
    const dialogEditorRef = useRef<any>(null);
    const lastSelectionRef = useRef<{ index: number; length: number } | null>(null);
    const pendingSelectionRestoreRef = useRef<{ index: number; length: number } | null>(null);
    const { isAuthenticated } = useAuth();

    const pendingForceSyncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pendingForceSyncIdleRef = useRef<number | null>(null);
    const pendingForceSyncRafRef = useRef<number | null>(null);
    const forceSyncAttemptRef = useRef(0);
    const lastForceSyncedContentRef = useRef<string>('');
    const lastSanitizedForceSyncRef = useRef<{ raw: string; clean: string } | null>(null);
    const pendingDroppedImageRef = useRef<File | null>(null);
    const pendingUploadedImageRef = useRef<{
        url: string;
        dimensions?: { width: number; height: number } | null;
    } | null>(null);
    const uploadOwnerRef = useRef<AbortController>(new AbortController());
    useLayoutEffect(() => {
        const owner = new AbortController();
        uploadOwnerRef.current.abort();
        uploadOwnerRef.current = owner;
        setIsImageUploading(false);
        return () => {
            owner.abort();
            pendingUploadedImageRef.current = null;
            pendingDroppedImageRef.current = null;
        };
    }, [idTravel]);
    const processingPendingDroppedImageRef = useRef(false);
    const fireChangeRef = useRef<(val: string, selection?: { index: number; length: number } | null, markUserEdited?: boolean) => void>(() => {});
    const openImagePickerRef = useRef<() => void>(() => {});

    const htmlInputRef = useRef<TextInputInstance | null>(null);
    const anchorInputRef = useRef<any>(null);
    const linkInputRef = useRef<any>(null);

    useEffect(() => {
        trackArticleEditorViewed({
            source: 'article_editor_web',
            travelId: idTravel,
            variant,
        });
    }, [idTravel, variant]);

    const blurActiveElement = useCallback(() => {
        blurActiveEditorElement({ isWeb, windowObject: win });
    }, []);

    const focusAnchorInput = useCallback(() => {
        focusEditorInput({ isWeb, windowObject: win, blurActiveElement, inputRef: anchorInputRef });
    }, [blurActiveElement]);

    const focusLinkInput = useCallback(() => {
        focusEditorInput({ isWeb, windowObject: win, blurActiveElement, inputRef: linkInputRef });
    }, [blurActiveElement]);

    useEffect(() => {
        if (!anchorModalVisible) return;
        focusAnchorInput();
    }, [anchorModalVisible, focusAnchorInput]);

    useEffect(() => {
        if (!linkModalVisible) return;
        focusLinkInput();
    }, [linkModalVisible, focusLinkInput]);

    useLayoutEffect(() => {
        invalidateDialog();
    }, [idTravel, showHtml, fullscreen, quillMountKey, invalidateDialog]);

    const currentDialog = useCallback((command: OpenEditorCommandDialog) =>
        isCommandDialogCurrent(command, {
            editorGeneration: dialogGeneration.current,
            editor: quillRef.current?.getEditor?.() ?? null,
            sourceHtml: htmlRef.current,
            showHtml,
        }), [showHtml]);

    const restoreCommandFocus = useCallback((command: OpenEditorCommandDialog) => {
        if (!currentDialog(command)) return;
        try {
            if (command.target.mode === 'html') {
                htmlSelectionRef.current = command.target.range;
                setHtmlForcedSelection(command.target.range);
                htmlInputRef.current?.focus?.();
            } else {
                command.target.editor.focus?.();
                command.target.editor.setSelection?.(command.target.range, 'silent');
            }
        } catch { /* detached editor */ }
    }, [currentDialog]);

    const closeDialog = useCallback((id?: number) => {
        const command = dialogRef.current;
        if (command.kind === 'closed' || (id !== undefined && command.id !== id)) return;
        replaceDialog(CLOSED_EDITOR_COMMAND_DIALOG);
        restoreCommandFocus(command);
    }, [replaceDialog, restoreCommandFocus]);

    const handleQuillRef = useCallback(
        (node: any) => {
            const nextEditor = node?.getEditor?.() ?? null;
            // useImperativeHandle may detach and reattach its wrapper on
            // every render. Only a different actual Quill instance is a new
            // generation; a null wrapper still fails currentDialog's check.
            if (nextEditor && dialogEditorRef.current !== nextEditor) {
                dialogEditorRef.current = nextEditor;
                ++dialogGeneration.current;
                lastSelectionRef.current = null;
                if (dialogRef.current.kind !== 'closed') replaceDialog(CLOSED_EDITOR_COMMAND_DIALOG);
            }
            quillRef.current = node;

            const pendingImage = pendingUploadedImageRef.current;
            const editor = node?.getEditor?.();
            if (pendingImage && editor) {
                pendingUploadedImageRef.current = null;
                const inserted = insertImageIntoEditor({
                    editor,
                    url: pendingImage.url,
                    dimensions: pendingImage.dimensions,
                    selection: { index: editor.getSelection()?.index ?? Math.max(0, editor.getLength() - 1), length: 0 },
                    fireChange: fireChangeRef.current,
                });
                if (!inserted) pendingUploadedImageRef.current = pendingImage;
            }

            if (editorRef) {
                if (typeof editorRef === 'function') editorRef(node);
                else (editorRef as any).current = node;
            }
        },
        [editorRef, replaceDialog]
    );

    const requestQuillLoad = useCallback(() => {
        requestArticleEditorQuillLoad({
            loadModule: loadQuillEditorModule,
            shouldLoadQuill,
            setShouldLoadQuill,
        });
    }, [shouldLoadQuill]);

    useEffect(() => {
        if (!win) return;
        return scheduleEmptyEditorPreload({
            isTestEnv,
            isWeb,
            hasWindow: !!win,
            shouldLoadQuill,
            requestQuillLoad,
            preloadDelayMs: EMPTY_EDITOR_PRELOAD_DELAY_MS,
            windowObject: win,
        }) ?? undefined;
    }, [requestQuillLoad, shouldLoadQuill]);

    // Динамические стили на основе темы
    const dynamicStyles = useMemo(
        () => getArticleEditorWebStyles(colors, { isCompactViewport }),
        [colors, isCompactViewport]
    );

    useEffect(() => {
        return suppressFindDomNodeWarning(isWeb);
    }, []);

    useEffect(() => {
        return attachEditorKeyboardShortcuts({
            isWeb,
            windowObject: win,
            fullscreen,
            dialogOpen: dialog.kind !== 'closed',
            setFullscreen,
            closeDialog,
        });
    }, [dialog.kind, fullscreen, closeDialog]);

    const debouncedParentChangeRaw = useDebounce(onChange, ARTICLE_EDITOR_CHANGE_DEBOUNCE_MS);
    const debouncedParentChange = useCallback(
        (val: string) => {
            emitDebouncedParentChange({
                val,
                variant,
                sentToParentSetRef,
                onChange,
                debouncedParentChangeRaw,
            });
        },
        [debouncedParentChangeRaw, onChange, variant]
    );

    useEffect(() => {
        const next = typeof content === 'string' ? content : '';

        // Only react to actual external content changes.
        if (next === lastExternalContentRef.current) return;

        // Ignore prop updates that are simply echo of our own debounced onChange.
        if (next === lastEmittedHtmlRef.current || sentToParentSetRef.current.has(next)) {
            lastExternalContentRef.current = next;
            sentToParentSetRef.current.delete(next);
            return;
        }

        // Avoid wiping non-empty local state with an empty/stale prop value.
        if (next.trim().length === 0 && htmlRef.current.trim().length > 0) {
            lastExternalContentRef.current = next;
            return;
        }

        // A genuine external replacement starts a new initial-sync generation.
        lastForceSyncedContentRef.current = '';
        setHtml(prev => (prev === next ? prev : next));
        htmlRef.current = next;
        lastExternalContentRef.current = next;
        lastEmittedHtmlRef.current = next;
    }, [content]);

    useEffect(() => {
        const prev = lastExternalContentRef.current;
        lastExternalContentRef.current = typeof content === 'string' ? content : '';
        if (typeof prev === 'string' && typeof content === 'string') {
            if (prev.trim().length === 0 && content.trim().length > 0) {
                setQuillMountKey(v => v + 1);
            }
        }
    }, [content]);

    useEffect(() => {
        return runInitialForceSyncEffect({
            isWeb,
            windowObject: win,
            showHtml,
            shouldLoadQuill,
            content,
            quillRef,
            refs: {
                pendingTimeoutRef: pendingForceSyncTimeoutRef,
                pendingIdleRef: pendingForceSyncIdleRef,
                pendingRafRef: pendingForceSyncRafRef,
                attemptRef: forceSyncAttemptRef,
                lastForceSyncedContentRef,
                lastSanitizedForceSyncRef,
                lastEmittedHtmlRef,
            },
        });
    }, [content, html, showHtml, shouldLoadQuill]);

    useEffect(() => {
        autosaveIsMountedRef.current = true;
        return () => {
            autosaveIsMountedRef.current = false;
        };
    }, []);

    const handleTrackedAutosave = useCallback(
        async (nextHtml: string) => {
            if (!standaloneAutosave) return;
            try {
                await Promise.resolve(standaloneAutosave(nextHtml));
                trackArticleEditorAutosaveSucceeded({
                    source: 'article_editor_web',
                    travelId: idTravel,
                    variant,
                    contentLength: nextHtml.length,
                });
            } catch (error) {
                trackArticleEditorAutosaveFailed({
                    source: 'article_editor_web',
                    travelId: idTravel,
                    variant,
                    contentLength: nextHtml.length,
                });
                throw error;
            }
        },
        [idTravel, standaloneAutosave, variant],
    );

    const trackedAutosave = standaloneAutosave ? handleTrackedAutosave : undefined;

    useEffect(() => {
        return runAutosaveEffect({
            html,
            onAutosave: trackedAutosave,
            autosaveDelay,
            refs: {
                autosaveIsMountedRef,
                hasUserEditedRef,
                lastAutosavedHtmlRef,
                autosaveRetryTimeoutRef,
                htmlRef,
                autosaveInFlightHtmlRef,
            },
        });
    }, [html, trackedAutosave, autosaveDelay]);

    const fireChange = useCallback(
        (val: string, selection?: { index: number; length: number } | null, markUserEdited: boolean = true) => {
            let raw = typeof val === 'string' ? val : '';
            const root = quillRef.current?.getEditor?.()?.root as HTMLElement | undefined;
            // Toolbar/media helpers can emit the live DOM directly. Only that
            // exact export owns generated labels; separate HTML input is authored.
            if (root && raw === root.innerHTML) raw = serializeQuillContent(root);
            if (raw === htmlRef.current) return;

            const cleanForEmit = restoreFaqMarkupIfLost(
                lastExternalContentRef.current,
                sanitizeArticleEditorHtml(raw),
            );

            if (selection) {
                pendingSelectionRestoreRef.current = selection;
            }

            if (markUserEdited) {
                hasUserEditedRef.current = true;
            }

            // Keep Quill "controlled value" identical to what Quill itself produced.
            // This avoids value re-application (pasteHTML) loops that can cause caret jumps
            // when sanitizeHtml removes attributes (e.g. Quill alignment classes).
            lastEmittedHtmlRef.current = cleanForEmit;
            htmlRef.current = raw;
            setHtml(prev => (prev === raw ? prev : raw));
            debouncedParentChange(cleanForEmit);
        },
        [debouncedParentChange]
    );

    useEffect(() => {
        fireChangeRef.current = fireChange;
    }, [fireChange]);

    // Commit any pending debounced change to the parent the moment focus leaves
    // the editor (e.g. clicking "Далее"). focusout fires synchronously before the
    // target control's click handler, so formData is up to date before navigation
    // validates the step.
    // The Shell ref also follows an asynchronously mounted fullscreen container.
    const setEditorBoundaryRef = useCallback((node: unknown) => {
        editorBoundaryCleanupRef.current?.();
        editorBoundaryCleanupRef.current = attachEditorFocusOutFlush({
            isWeb,
            windowObject: win,
            getBoundary: () => typeof HTMLElement !== 'undefined' && node instanceof HTMLElement ? node : null,
            flush: () => debouncedParentChangeRaw.flush(),
        });
    }, [debouncedParentChangeRaw]);

    const focusQuill = useCallback(() => {
        focusQuillEditor({
            isWeb,
            showHtml,
            getEditor: () => quillRef.current?.getEditor?.(),
        });
    }, [showHtml]);

    const getSafeEditorHtml = useCallback(() => {
        // A failed rich-editor runtime is not a persistence source. Check before
        // FAQ repair: restoring FAQ onto an absent editor yields a nonempty
        // FAQ-only fragment and would otherwise drop the original article body.
        // Let getCurrentEditorHtml use the original htmlRef instead.
        if (quillRef.current?.isUnavailable?.()) return '';
        const withFaq = (html: string) =>
            restoreFaqMarkupIfLost(lastExternalContentRef.current, html)
        const fromQuillRef = withFaq(getSafeEditorHtmlFrom(() => quillRef.current?.getEditor?.()));
        if (fromQuillRef.trim().length > 0) return fromQuillRef;

        try {
            // Только свой viewport. Общий `document.querySelector` по маркеру поверхности
            // на странице с несколькими редакторами (шаг мастера — три поля) отдал бы
            // разметку ЧУЖОГО редактора, пока Quill этого ещё не загружен (#2035).
            const viewport = editorViewportRef.current as HTMLElement | undefined;
            const root = viewport?.querySelector?.('.ql-editor') as HTMLElement | null | undefined;
            const fromDom = withFaq(
                normalizeArticleEditorHtmlForOutput(serializeQuillContent(root)),
            );
            if (fromDom.trim().length > 0) return fromDom;
        } catch {
            // noop
        }

        return fromQuillRef;
    }, []);

    const getCurrentHtml = useCallback(() => {
        return getCurrentEditorHtml({
            showHtml,
            htmlRef,
            getSafeEditorHtml,
        });
    }, [getSafeEditorHtml, showHtml]);

    const readEditorImageDimensions = useCallback((file: File, signal: AbortSignal) => {
        return readImageDimensions({
            file,
            isWeb,
            hasWindow: !!win,
            signal,
        });
    }, []);

    const insertImage = useCallback((url: string, dimensions?: { width: number; height: number } | null, selection?: { index: number; length: number }) => {
        const inserted = insertImageIntoEditor({
            editor: quillRef.current?.getEditor?.(),
            url,
            dimensions,
            selection,
            fireChange,
        });
        if (!inserted) {
            pendingUploadedImageRef.current = { url, dimensions };
            requestQuillLoad();
        }
    }, [fireChange, requestQuillLoad]);

    const openPreview = useCallback(async () => {
        trackArticleEditorPreviewClicked({
            source: 'article_editor_web',
            travelId: idTravel,
            variant,
        });
        await openArticleEditorPreview({ isWeb, windowObject: win, idTravel });
    }, [idTravel, variant]);

    const uploadAndInsert = useCallback(async (file: File) => {
        const owner = uploadOwnerRef.current;
        await uploadImageAndInsert({
            file,
            idTravel,
            isAuthenticated,
            setIsImageUploading,
            getEditor: () => quillRef.current?.getEditor?.(),
            insertImage,
            readDimensions: (imageFile) => readEditorImageDimensions(imageFile, owner.signal),
            isCurrent: () => uploadOwnerRef.current === owner && !owner.signal.aborted,
        });
    }, [idTravel, insertImage, isAuthenticated, readEditorImageDimensions]);

    const openImagePicker = useCallback(() => {
        const owner = uploadOwnerRef.current;
        openWebImagePicker({
            hasWindow: !!win,
            createInput: () => win!.document.createElement('input'),
            onFile: (file) => {
                if (uploadOwnerRef.current === owner && !owner.signal.aborted) void uploadAndInsert(file);
            },
        });
    }, [uploadAndInsert]);

    useEffect(() => {
        openImagePickerRef.current = openImagePicker;
    }, [openImagePicker]);

    const handleSurfaceFileDrop = useCallback((file: File | null | undefined) => {
        return handleEditorSurfaceFileDrop({
            file,
            shouldLoadQuill,
            hasEditor: !!quillRef.current?.getEditor?.(),
            uploadAndInsert,
            storePendingFile: (nextFile) => {
                pendingDroppedImageRef.current = nextFile;
            },
            requestQuillLoad,
        });
    }, [requestQuillLoad, shouldLoadQuill, uploadAndInsert]);

    useEffect(() => {
        runPendingDroppedImageEffect({
            shouldLoadQuill,
            getEditor: () => quillRef.current?.getEditor?.(),
            pendingDroppedImageRef,
            processingPendingDroppedImageRef,
            uploadAndInsert,
        });
    }, [quillMountKey, shouldLoadQuill, uploadAndInsert]);

    const surfaceCleanup = useRef<(() => void) | undefined>(undefined);
    const setQuillSurfaceRef = useCallback((node: typeof quillRef.current) => {
        surfaceCleanup.current?.();
        handleQuillRef(node);
        surfaceCleanup.current = node ? attachEditorSurfaceHandlers({
            isWeb, getEditor: () => node.getEditor?.(), uploadAndInsert, lastSelectionRef,
        }) : undefined;
    }, [handleQuillRef, uploadAndInsert]);

    useEffect(() => {
        return attachFullscreenSurfaceDnd({
            isWeb,
            windowObject: win,
            fullscreen,
            getEditor: () => quillRef.current?.getEditor?.(),
            getViewport: () => editorViewportRef.current as HTMLElement | undefined,
            handleSurfaceFileDrop,
        });
    }, [fullscreen, handleSurfaceFileDrop, quillMountKey]);

    const handleManualSave = useCallback(async () => {
        if (!onManualSave || isManualSaving || isImageUploading) return;
        setIsManualSaving(true);
        try {
            const currentHtml = getCurrentHtml();
            await Promise.resolve(onManualSave(currentHtml));
        } finally {
            setIsManualSaving(false);
        }
    }, [getCurrentHtml, isImageUploading, isManualSaving, onManualSave]);

    const confirmDialog = useCallback((id: number) => {
        const command = dialogRef.current;
        if (command.kind === 'closed' || command.id !== id) return;
        replaceDialog(CLOSED_EDITOR_COMMAND_DIALOG);
        if (!currentDialog(command)) return;
        if (command.target.mode === 'html') {
            try { htmlInputRef.current?.focus?.(); } catch { /* detached input */ }
            insertHtmlAnchor({
                anchorValue: command.value,
                html: command.target.source,
                selection: command.target.range,
                setSelection: (range) => {
                    htmlSelectionRef.current = range;
                    setHtmlForcedSelection(range);
                },
                fireChange,
            });
            return;
        }
        // Existing sanitizer/normalization and Quill mutation helpers remain
        // authoritative; never pass a live fallback range after dialog opens.
        const target = command.target;
        if (command.kind === 'anchor') {
            insertAnchorIntoEditor({
                getEditor: () => target.editor,
                idRaw: command.value,
                storedRange: command.target.range,
                onClearStoredRange: () => {},
                lastSelection: null,
                fireChange,
            });
        } else {
            applyLinkToEditorSelection({
                editor: command.target.editor,
                urlRaw: command.value,
                storedRange: command.target.range,
                lastSelection: null,
                onClearStoredState: () => {},
                fireChange,
            });
        }
    }, [currentDialog, replaceDialog, fireChange]);

    const clearFormattingPreservingEmbeds = useCallback(() => {
        clearQuillFormattingPreservingEmbeds({
            editor: quillRef.current?.getEditor?.(),
            fireChange,
        });
    }, [fireChange]);

    const rememberSelectionFromEditor = useCallback(() => {
        return rememberEditorSelection(
            () => quillRef.current?.getEditor?.(),
            (selection) => {
                modeStoredRange.current = selection;
            }
        );
    }, []);

    const toggleHtmlMode = useCallback(() => {
        invalidateDialog();
        buildHtmlModeToggleHandler({
            rememberSelection: rememberSelectionFromEditor,
            showHtml,
            getEditorHtml: getSafeEditorHtml,
            html: htmlRef.current,
            fireChange,
            requestQuillLoad,
            setShowHtml,
        });
    }, [fireChange, getSafeEditorHtml, rememberSelectionFromEditor, requestQuillLoad, showHtml, invalidateDialog]);

    const toggleFullscreen = useCallback(() => {
        invalidateDialog();
        rememberSelectionFromEditor();
        setFullscreen(v => !v);
    }, [rememberSelectionFromEditor, invalidateDialog]);

    const openAnchorModal = useCallback(() => {
        const editor = quillRef.current?.getEditor?.();
        if (editor && editor !== dialogEditorRef.current) {
            dialogEditorRef.current = editor;
            ++dialogGeneration.current;
            lastSelectionRef.current = null;
        }
        const target = showHtml
            ? captureHtmlTarget(htmlRef.current, htmlSelectionRef.current)
            : captureVisualTarget(editor, resolveEditorSelection(editor, lastSelectionRef.current));
        if (!target) return;
        replaceDialog({ kind: 'anchor', id: ++dialogId.current, editorGeneration: dialogGeneration.current, documentHtml: htmlRef.current, target, value: '' });
    }, [showHtml, replaceDialog]);

    const openLinkDialog = useCallback((editor: any, selection: EditorRange | null, value: string) => {
        if (editor !== quillRef.current?.getEditor?.()) return;
        if (editor !== dialogEditorRef.current) {
            dialogEditorRef.current = editor;
            ++dialogGeneration.current;
            lastSelectionRef.current = null;
        }
        const target = captureVisualTarget(editor, selection ?? resolveEditorSelection(editor, lastSelectionRef.current));
        if (!target) return;
        replaceDialog({ kind: 'link', id: ++dialogId.current, editorGeneration: dialogGeneration.current, documentHtml: htmlRef.current, target, value });
    }, [replaceDialog]);

    const updateDialogValue = useCallback((id: number, value: string) => {
        const command = dialogRef.current;
        if (command.kind !== 'closed' && command.id === id) replaceDialog({ ...command, value });
    }, [replaceDialog]);

    useEffect(() => {
        runRestoreStoredRangeEffect({
            fullscreen,
            showHtml,
            getEditor: () => quillRef.current?.getEditor?.(),
            modeStoredRange,
        });
    }, [fullscreen, showHtml]);

    const ensureQuillContent = useCallback(() => {
        ensureEditorQuillContent({
            editor: quillRef.current?.getEditor?.(),
            html,
            remountQuill: () => setQuillMountKey(v => v + 1),
        });
    }, [html]);

    const handleQuillChange = useCallback(
        (val: string, _delta: unknown, source: unknown) => {
            handleQuillHtmlChange({
                val,
                source,
                currentHtml: htmlRef.current,
                fireChange,
            });
        },
        [fireChange]
    );

    useArticleEditorQuillSync({
        ensureQuillContent,
        fullscreen,
        html,
        lastFullscreenRef,
        pendingSelectionRestoreRef,
        quillRef,
        shouldLoadQuill,
        showHtml,
    });

    const Loader = ({ canActivate = false }: { canActivate?: boolean }) => (
        <ArticleEditorLoader
            canActivate={canActivate}
            dynamicStyles={dynamicStyles}
            primaryColor={colors.primary}
            onRequestLoad={requestQuillLoad}
        />
    );

    const modules = useMemo(() => {
        return buildArticleEditorQuillModules({
            variant,
            fireChangeRef,
            openImagePickerRef,
            openLinkDialog,
        });
    }, [variant, openLinkDialog]);

    const toolbarActions = useMemo(() => {
        return buildArticleEditorToolbarActions({
            quillRef,
            toggleHtmlMode,
            showHtml,
            fullscreen,
            toggleFullscreen,
            clearFormattingPreservingEmbeds,
            openImagePicker,
            isWeb,
            openPreview,
            openAnchorModal,
            compact: isMobileChrome,
        });
    }, [
        clearFormattingPreservingEmbeds,
        fullscreen,
        isMobileChrome,
        openAnchorModal,
        openImagePicker,
        openPreview,
        showHtml,
        toggleFullscreen,
        toggleHtmlMode,
    ]);

    if (!QuillEditor) return <Loader />;

    const editorArea = (
        <ArticleEditorSurfaceContent
            showHtml={showHtml}
            shouldLoadQuill={shouldLoadQuill}
            dynamicStyles={dynamicStyles}
            colors={colors}
            html={html}
            placeholder={placeholder}
            fireChange={fireChange}
            htmlForcedSelection={htmlForcedSelection}
            setHtmlForcedSelection={setHtmlForcedSelection}
            htmlSelectionRef={htmlSelectionRef}
            htmlInputRef={htmlInputRef}
            QuillEditor={QuillEditor}
            quillMountKey={quillMountKey}
            handleQuillRef={setQuillSurfaceRef}
            handleQuillChange={handleQuillChange}
            modules={modules}
            isCompactViewport={isCompactViewport}
            fullscreen={fullscreen}
            renderLoader={(canActivate) => <Loader canActivate={canActivate} />}
        />
    );

    const body = (
        <ArticleEditorBody
            colors={colors}
            dynamicStyles={dynamicStyles}
            isCompactViewport={isCompactViewport}
            isImageUploading={isImageUploading}
            isManualSaving={isManualSaving}
            isWeb={isWeb}
            label={label}
            onManualSave={onManualSave ? () => { void handleManualSave(); } : null}
            toolbarActions={toolbarActions}
            editorViewportRef={editorViewportRef}
            editorArea={editorArea}
            handleSurfaceFileDrop={handleSurfaceFileDrop}
            requestQuillLoad={requestQuillLoad}
            focusQuill={focusQuill}
            anchorModalVisible={anchorModalVisible}
            anchorValue={anchorValue}
            anchorInputRef={anchorInputRef}
            setAnchorValue={(value) => { if (dialog.kind === 'anchor') updateDialogValue(dialog.id, value); }}
            focusAnchorInput={focusAnchorInput}
            onAnchorCancel={() => { if (dialog.kind === 'anchor') closeDialog(dialog.id); }}
            onAnchorConfirm={() => { if (dialog.kind === 'anchor') confirmDialog(dialog.id); }}
            linkModalVisible={linkModalVisible}
            linkValue={linkValue}
            linkInputRef={linkInputRef}
            setLinkValue={(value) => { if (dialog.kind === 'link') updateDialogValue(dialog.id, value); }}
            focusLinkInput={focusLinkInput}
            onLinkCancel={() => { if (dialog.kind === 'link') closeDialog(dialog.id); }}
            onLinkConfirm={() => { if (dialog.kind === 'link') confirmDialog(dialog.id); }}
        />
    );

    return (
        <ArticleEditorShell dynamicStyles={dynamicStyles} fullscreen={fullscreen} boundaryRef={setEditorBoundaryRef}>
            {body}
        </ArticleEditorShell>
    );
};

const ArticleEditor = forwardRef<any, ArticleEditorProps>((props, ref) => {
    return <WebEditor {...props} editorRef={ref} />;
});

export default React.memo(ArticleEditor);
