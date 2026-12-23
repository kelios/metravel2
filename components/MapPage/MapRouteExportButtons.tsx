import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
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
  const route = useRouteStore(selectDownloadableMapRoute);
  const { isConnected, isInternetReachable } = useNetworkStatus();
  const online = isConnected && isInternetReachable !== false;
  const currentOnline = useRef(online);
  currentOnline.current = online;
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const enabled = online && !!route && !saving;
  const save = async (format: Format) => {
    if (!route || busy.current || !currentOnline.current || selectDownloadableMapRoute(useRouteStore.getState()) !== route) return;
    busy.current = true; setSaving(true); setFailed(false);
    try {
      const { buildGpx, buildKml, saveRouteExportFile } = await import('@/utils/routeExport');
      if (!currentOnline.current || selectDownloadableMapRoute(useRouteStore.getState()) !== route) return;
      const track: [number, number][] = route.coordinates.map(point => [point.lng, point.lat]);
      const input = { name: 'MeTravel route', track };
      if (!(await saveRouteExportFile(format === 'gpx' ? buildGpx(input) : buildKml(input), t('map:routeFileExport.title')))) setFailed(true);
    } catch { setFailed(true); }
    finally { busy.current = false; setSaving(false); }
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
