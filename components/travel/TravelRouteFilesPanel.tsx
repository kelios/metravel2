import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type ViewInstance, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import Feather from '@expo/vector-icons/Feather';
import { Button } from '@/ui/paper';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import {
  deleteTravelRouteFile,
  downloadTravelRouteFileBlob,
  listTravelRouteFiles,
} from '@/api/travelRoutes';
import type { ParsedRoutePoint, ParsedRoutePreview, TravelRouteFile } from '@/types/travelRoutes';
import { downloadTravelRouteFile } from '@/utils/travelRouteDownload';
import { parseRouteFilePreview } from '@/utils/routeFileParser';
import { formatFileSize } from '@/utils/fileSize';
import { translate as i18nT } from '@/i18n'
import { confirmAction } from '@/utils/confirmAction';
import { getVerifiedOwnerSession, useVerifiedOwnerSession } from '@/utils/verifiedOwnerSession';
import { useTranslation } from '@/i18n/LocaleProvider';
import { useRouteAttachments } from './routeAttachments/useRouteAttachments';
import RouteAttachmentQueue from './routeAttachments/RouteAttachmentQueue';
import { MAX_FILES } from './routeAttachments/preview';


type Props = {
  travelId?: string | number | null;
  allowUpload?: boolean;
  title?: string;
  onPreviewPointsChange?: (points: ParsedRoutePoint[]) => void;
  onPreviewDataChange?: (data: ParsedRoutePreview) => void;
  onRoutesChange?: (files: TravelRouteFile[]) => void;
};

const SUPPORTED_EXTENSIONS = new Set(['gpx', 'kml']);
const resolveFileExt = (file: TravelRouteFile): string => {
  const ext = String(file.ext ?? '').toLowerCase().replace(/^\./, '');
  if (ext) return ext;
  const fromName = String(file.original_name ?? '').split('.').pop() ?? '';
  return fromName.toLowerCase();
};

const isSupportedRoute = (file: TravelRouteFile): boolean => SUPPORTED_EXTENSIONS.has(resolveFileExt(file));

export default function TravelRouteFilesPanel(props: Props) {
  // Route rows and pending interactions belong to exactly one article. A keyed
  // child clears them during reconciliation, before a new article can be painted.
  const verified = useVerifiedOwnerSession();
  const session = props.allowUpload ? verified : null;
  return <ScopedRouteFilesPanel key={JSON.stringify([props.travelId, props.allowUpload, session])} {...props} session={session} />;
}

function ScopedRouteFilesPanel({
  travelId,
  session,
  allowUpload = false,
  title = i18nT('travel:components.travel.TravelRouteFilesPanel.fayly_marshruta_gpx_kml_0eba46c6'),
  onPreviewPointsChange,
  onPreviewDataChange,
  onRoutesChange,
}: Props & { session: string | null }) {
  const { t } = useTranslation();
  const colors = useThemedColors();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [routes, setRoutes] = useState<TravelRouteFile[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(travelId));
  const [isDraggingRouteFile, setIsDraggingRouteFile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const webInputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<ViewInstance | null>(null);
  const lastPreviewRouteIdRef = useRef<number | null>(null);

  const mountedRef = useRef(false);
  const listGenerationRef = useRef(0);
  const listLoadingRef = useRef(false);
  const previewGenerationRef = useRef(0);
  const invalidateRequests = useCallback(() => {
    ++listGenerationRef.current;
    ++previewGenerationRef.current;
  }, []);
  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      invalidateRequests();
    };
  }, [invalidateRequests]);

  const canManage = Boolean(allowUpload && travelId);
  const loadRoutes = useCallback(async (receipts: TravelRouteFile[] = []) => {
    if (!mountedRef.current) return;
    const generation = ++listGenerationRef.current;
    const isCurrent = () => mountedRef.current && listGenerationRef.current === generation &&
      (!session || session === getVerifiedOwnerSession());
    if (!travelId) {
      setRoutes([]);
      onRoutesChange?.([]);
      onPreviewPointsChange?.([]);
      onPreviewDataChange?.({ linePoints: [], elevationProfile: [] });
      return;
    }

    listLoadingRef.current = true;
    setIsLoading(true);
    setListError(null);

    try {
      const loaded = await listTravelRouteFiles(travelId, session ? { requireInventory: true } : undefined);
      if (!isCurrent()) return;
      const merged = [...receipts.filter(item => !loaded.some(route => route.id === item.id)), ...loaded];
      setRoutes(merged);
      onRoutesChange?.(merged);
      return merged;
    } catch (err) {
      if (!isCurrent()) return;
      if (receipts.length) {
        setRoutes(previous => [...receipts, ...previous.filter(route => !receipts.some(item => item.id === route.id))]);
      }
      const message = (err instanceof Error && err.message.trim()) || i18nT('travel:components.travel.TravelRouteFilesPanel.ne_udalos_zagruzit_fayly_marshruta_cad65a51');
      setListError(message);
    } finally {
      if (isCurrent()) {
        listLoadingRef.current = false;
        setIsLoading(false);
      }
    }
    return undefined;
  }, [travelId, session, onPreviewPointsChange, onPreviewDataChange, onRoutesChange]);

  useEffect(() => {
    void loadRoutes();
  }, [loadRoutes]);

  const loadPreviewPoints = useCallback(
    async (file: TravelRouteFile) => {
      if (!mountedRef.current || !travelId || (!onPreviewPointsChange && !onPreviewDataChange) || !isSupportedRoute(file)) return;

      const generation = ++previewGenerationRef.current;
      const isCurrent = () => mountedRef.current && previewGenerationRef.current === generation;
      try {
        const response = await downloadTravelRouteFileBlob(travelId, file.id);
        if (!isCurrent()) return;
        const parsed = parseRouteFilePreview(response.text, resolveFileExt(file));
        onPreviewPointsChange?.(parsed.linePoints);
        onPreviewDataChange?.(parsed);
      } catch {
        if (!isCurrent()) return;
        onPreviewPointsChange?.([]);
        onPreviewDataChange?.({ linePoints: [], elevationProfile: [] });
      }
    },
    [travelId, onPreviewPointsChange, onPreviewDataChange],
  );

  useEffect(() => {
    if (!onPreviewPointsChange && !onPreviewDataChange) return;

    const previewCandidate = routes.find(isSupportedRoute) ?? null;
    if (!previewCandidate) {
      ++previewGenerationRef.current;
      lastPreviewRouteIdRef.current = null;
      onPreviewPointsChange?.([]);
      onPreviewDataChange?.({ linePoints: [], elevationProfile: [] });
      return;
    }

    if (lastPreviewRouteIdRef.current === previewCandidate.id) {
      return;
    }

    lastPreviewRouteIdRef.current = previewCandidate.id;
    void loadPreviewPoints(previewCandidate);
  }, [routes, onPreviewPointsChange, onPreviewDataChange, loadPreviewPoints]);

  const queue = useRouteAttachments({ travelId, session, routes, refresh: loadRoutes });
  const { batch, select } = queue;
  const showPicker = canManage && (!batch || batch.phase === 'picker' || batch.phase === 'pickerError');
  const handleWebInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    void select(files);
  };

  const handleWebDragEvent = useCallback((event: any, isActive: boolean) => {
    if (!canManage || Platform.OS !== 'web') return;

    event?.preventDefault?.();
    event?.stopPropagation?.();
    if (event?.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    setIsDraggingRouteFile(isActive);
  }, [canManage]);

  const handleWebDrop = useCallback(
    async (event: any) => {
      if (!canManage || Platform.OS !== 'web') return;
      if (event?.__metravelRouteDropHandled) return;
      event.__metravelRouteDropHandled = true;

      event?.preventDefault?.();
      event?.stopPropagation?.();
      setIsDraggingRouteFile(false);

      await select(Array.from(event.dataTransfer?.files ?? []));
    },
    [canManage, select],
  );

  useEffect(() => {
    if (!canManage || Platform.OS !== 'web') return;

    const node = containerRef.current as any;
    if (!node || typeof node.addEventListener !== 'function') return;

    const onDragEnter = (event: DragEvent) => handleWebDragEvent(event, true);
    const onDragOver = (event: DragEvent) => handleWebDragEvent(event, true);
    const onDragLeave = (event: DragEvent) => handleWebDragEvent(event, false);
    const onDrop = (event: DragEvent) => {
      void handleWebDrop(event);
    };

    node.addEventListener('dragenter', onDragEnter);
    node.addEventListener('dragover', onDragOver);
    node.addEventListener('dragleave', onDragLeave);
    node.addEventListener('drop', onDrop);

    return () => {
      node.removeEventListener('dragenter', onDragEnter);
      node.removeEventListener('dragover', onDragOver);
      node.removeEventListener('dragleave', onDragLeave);
      node.removeEventListener('drop', onDrop);
    };
  }, [canManage, handleWebDragEvent, handleWebDrop]);

  const webDropProps = Platform.OS === 'web' && canManage
    ? {
        onDragEnter: (event: any) => handleWebDragEvent(event, true),
        onDragOver: (event: any) => handleWebDragEvent(event, true),
        onDragLeave: (event: any) => handleWebDragEvent(event, false),
        onDrop: handleWebDrop,
      }
    : null;

  const handlePickUpload = useCallback(async () => {
    if (!canManage) return;

    if (Platform.OS === 'web') {
      webInputRef.current?.click();
      return;
    }

    await select();
  }, [canManage, select]);

  const handleDownload = useCallback(
    async (file: TravelRouteFile) => {
      if (!mountedRef.current || !travelId || isLoading) return;

      try {
        const started = await downloadTravelRouteFile(travelId, file);
        if (mountedRef.current && !started) {
          setError(i18nT('travel:components.travel.TravelRouteFilesPanel.ne_udalos_skachat_fayl_marshruta_97eb29cc'));
        }
      } catch {
        if (mountedRef.current) setError(i18nT('travel:components.travel.TravelRouteFilesPanel.ne_udalos_skachat_fayl_marshruta_97eb29cc'));
      }
    },
    [travelId, isLoading],
  );

  const handleDelete = useCallback(
    async (file: TravelRouteFile) => {
      if (!mountedRef.current || !travelId || !canManage || isLoading) return;
      const generation = listGenerationRef.current;
      const confirmed = await confirmAction({
        title: i18nT('travel:components.travel.TravelRouteFilesPanel.confirmDeleteTitle'),
        message: i18nT('travel:components.travel.TravelRouteFilesPanel.confirmDeleteMessage', {
          value1: file.original_name || `route-${file.id}`,
        }),
        confirmText: i18nT('common:action.delete'),
        cancelText: i18nT('common:action.cancel'),
      });
      if (!confirmed || !mountedRef.current || listGenerationRef.current !== generation) return;
      setError(null);
      try {
        await deleteTravelRouteFile(travelId, file.id);
        await loadRoutes();
      } catch (err) {
        if (!mountedRef.current) return;
        const message = err instanceof Error ? err.message : i18nT('travel:components.travel.TravelRouteFilesPanel.ne_udalos_udalit_fayl_2b28b42b');
        setError(message);
      }
    },
    [travelId, canManage, isLoading, loadRoutes],
  );

  return (
    <View
      ref={containerRef}
      testID="travel-route-files-panel"
      style={[styles.container, isDraggingRouteFile && styles.containerDragActive]}
      {...(webDropProps as any)}
    >
      <View style={styles.headerRow}>
        <Text style={styles.title}>{title}</Text>
        {showPicker ? (
          <Button
            mode="outlined"
            onPress={handlePickUpload}
            disabled={!queue.enabled || batch?.phase === 'picker'}
            icon={({ size, color }) => <Feather name="upload" size={size} color={color} />}
            compact
          >
            {t('travel:components.travel.TravelRouteFilesPanel.zagruzit_1dbd3a1d')}
          </Button>
        ) : null}
      </View>

      {showPicker && Platform.OS === 'web' ? (
        <input
          ref={webInputRef}
          type="file"
          multiple
          accept=".gpx,.kml,application/gpx+xml,application/vnd.google-earth.kml+xml,text/xml"
          onChange={handleWebInputChange}
          style={{ display: 'none' } as any}
        />
      ) : null}

      {!travelId ? (
        <Text style={styles.hint}>{i18nT('travel:components.travel.TravelRouteFilesPanel.snachala_sohranite_chernovik_puteshestviya_z_afd90788')}</Text>
      ) : null}

      {showPicker && Platform.OS === 'web' ? (
        <Text style={styles.hint}>{i18nT('travel:components.travel.TravelRouteFilesPanel.peretaschite_gpx_kml_fayl_syuda_ili_ispolzuy_380ff74a')}</Text>
      ) : null}

      {showPicker && <Text style={styles.hint}>{t('travel:components.travel.TravelRouteFilesPanel.limits', { countLimit: MAX_FILES })}</Text>}
      {batch?.phase === 'pickerError' && (
        <Text style={styles.error} accessibilityRole="alert">{t('travel:components.travel.TravelRouteFilesPanel.pickerUnavailable')}</Text>
      )}
      {!showPicker && batch && (
        <RouteAttachmentQueue queue={queue} canSend={!isLoading && !listError} onRefresh={loadRoutes} />
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {isLoading ? <Text style={styles.hint}>{i18nT('travel:components.travel.TravelRouteFilesPanel.zagruzhaem_fayly_marshruta_db93dea8')}</Text> : null}

      {!isLoading && listError !== null ? (
        <View>
          <Text style={styles.error} accessibilityLiveRegion="polite">{listError}</Text>
          <Button mode="outlined" testID="travel-route-list-retry" onPress={() => {
            if (!listLoadingRef.current) void loadRoutes();
          }}>
            {i18nT('sharedStatic:errors.retry')}
          </Button>
        </View>
      ) : null}

      {!isLoading && listError === null && travelId && routes.length === 0 ? (
        <Text style={styles.hint}>{i18nT('travel:components.travel.TravelRouteFilesPanel.fayly_marshruta_poka_ne_dobavleny_1d5acd17')}</Text>
      ) : null}

      {!isLoading && routes.map((file) => {
        const ext = resolveFileExt(file).toUpperCase();
        const canPreview = isSupportedRoute(file) && Boolean(onPreviewPointsChange);

        return (
          <View key={file.id} style={styles.item}>
            <View style={styles.itemInfo}>
              <Text numberOfLines={1} style={styles.itemTitle}>{file.original_name || `route-${file.id}.${ext.toLowerCase()}`}</Text>
              <Text style={styles.itemMeta}>{ext || 'FILE'} • {formatFileSize(Number(file.size))}</Text>
            </View>

            <View style={styles.actionsRow}>
              <Pressable onPress={() => handleDownload(file)} style={styles.actionButton}>
                <Text style={styles.actionText}>{i18nT('travel:components.travel.TravelRouteFilesPanel.skachat_9131db23')}</Text>
              </Pressable>

              {canPreview ? (
                <Pressable onPress={() => void loadPreviewPoints(file)} style={styles.actionButton}>
                  <Text style={styles.actionText}>{i18nT('travel:components.travel.TravelRouteFilesPanel.na_karte_bb912d13')}</Text>
                </Pressable>
              ) : null}

              {canManage && !batch ? (
                <Pressable onPress={() => void handleDelete(file)} style={styles.actionButton}>
                  <Text style={[styles.actionText, { color: colors.danger }]}>{i18nT('common:action.delete')}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    container: {
      marginTop: DESIGN_TOKENS.spacing.md,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: DESIGN_TOKENS.radii.md,
      backgroundColor: colors.surface,
      padding: DESIGN_TOKENS.spacing.md,
    },
    containerDragActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      marginBottom: DESIGN_TOKENS.spacing.sm,
    },
    title: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: '700',
      color: colors.text,
      flex: 1,
    },
    hint: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      color: colors.textMuted,
      marginBottom: DESIGN_TOKENS.spacing.sm,
    },
    error: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      color: colors.danger,
      marginBottom: DESIGN_TOKENS.spacing.sm,
    },
    item: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
      paddingTop: DESIGN_TOKENS.spacing.sm,
      marginTop: DESIGN_TOKENS.spacing.sm,
      gap: DESIGN_TOKENS.spacing.xs,
    },
    itemInfo: {
      gap: 2,
    },
    itemTitle: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      color: colors.text,
      flex: 1,
    },
    itemMeta: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      color: colors.textMuted,
    },
    actionsRow: {
      flexDirection: 'row',
      gap: DESIGN_TOKENS.spacing.md,
      flexWrap: 'wrap',
    },
    actionButton: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    actionText: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      color: colors.primaryText,
      fontWeight: '600',
    },
  });
