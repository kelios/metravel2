import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useThemedColors } from '@/hooks/useTheme';
import { useTranslation } from '@/i18n/LocaleProvider';
import { selectDownloadableMapRoute, useRouteStore } from '@/stores/routeStore';

type Format = 'gpx' | 'kml';

export function MapRouteExportButtons() {
  const { t } = useTranslation();
  const colors = useThemedColors();
  const availableRoute = useRouteStore(selectDownloadableMapRoute);
  const route = useIsFocused() ? availableRoute : null;
  const { isConnected, isInternetReachable } = useNetworkStatus();
  const online = isConnected && isInternetReachable !== false;
  // A tab switch or loss of connectivity invalidates earlier handoffs, even after returning.
  const scope = useMemo(() => ({ route, online }), [route, online]);
  const active = useRef<typeof scope | null>(null);
  const busy = useRef<typeof scope | null>(null);
  const [status, setStatus] = useState<{ scope: typeof scope; failed: boolean } | null>(null);
  useLayoutEffect(() => {
    active.current = scope;
    return () => { active.current = null; };
  }, [scope]);
  const failed = status?.scope === scope && status.failed;
  const enabled = online && !!route && (status?.scope !== scope || failed);
  const save = async (format: Format) => {
    const isCurrent = () => active.current === scope && online && selectDownloadableMapRoute(useRouteStore.getState()) === route;
    if (!route || busy.current === scope || !isCurrent()) return;
    busy.current = scope;
    setStatus({ scope, failed: false });
    let saved = false;
    try {
      const { buildGpx, buildKml, saveRouteExportFile } = await import('@/utils/routeExport');
      if (!isCurrent()) return;
      const track: [number, number][] = route.coordinates.map(point => [point.lng, point.lat]);
      const input = { name: 'MeTravel route', track };
      const file = format === 'gpx' ? buildGpx(input) : buildKml(input);
      saved = await saveRouteExportFile(file, t('map:routeFileExport.title'), isCurrent);
    } catch { saved = false; }
    finally {
      if (busy.current === scope) busy.current = null;
      if (isCurrent()) setStatus(saved ? null : { scope, failed: true });
    }
  };
  return (
    <View testID="map-route-file-export">
      <ButtonGroup size="sm">
        <Button testID="map-route-export-gpx" label={t('map:routeFileExport.gpx')} variant="outline" disabled={!enabled} onPress={() => { void save('gpx'); }} />
        <Button testID="map-route-export-kml" label={t('map:routeFileExport.kml')} variant="outline" disabled={!enabled} onPress={() => { void save('kml'); }} />
      </ButtonGroup>
      {(!online || !route || failed) && <Text accessibilityLiveRegion="polite" style={{ color: colors.textSecondary }}>
        {t(!online ? 'map:routeFileExport.offline' : !route ? 'map:routeFileExport.pending' : 'map:routeFileExport.failed')}
      </Text>}
    </View>
  );
}
