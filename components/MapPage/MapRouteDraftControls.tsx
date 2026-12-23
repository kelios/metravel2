import { Text, View } from 'react-native';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import { useThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n';
import type { MapRouteDraftControls as Controls } from '@/hooks/map/useMapRouteDraft.types';

export function MapRouteDraftControls({ controls }: { controls: Controls | null }) {
  const colors = useThemedColors();
  if (!controls) return null;
  return (
    <View testID="map-route-draft" style={{ paddingHorizontal: 12, paddingVertical: 4, backgroundColor: colors.surface }}>
      {controls.mode === 'restore' ? <>
        <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{i18nT('map:routeDraft.restore')}</Text>
        <ButtonGroup size="sm">
          <Button testID="map-route-draft-reset" label={i18nT('map:routeDraft.reset')} variant="outline" onPress={controls.discard} />
          <Button testID="map-route-draft-continue" label={i18nT('map:routeDraft.continue')} onPress={controls.resume} />
        </ButtonGroup>
      </> : controls.mode === 'saved' ? <>
        <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{i18nT('map:routeDraft.saved')}</Text>
        <Button testID="map-route-draft-forget" label={i18nT('map:routeDraft.forget')} size="sm" variant="outline" onPress={controls.discard} />
      </> : <>
        {controls.failed && <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{i18nT('map:routeDraft.failed')}</Text>}
        <Button testID="map-route-draft-save" label={i18nT('map:routeDraft.save')} size="sm" variant="outline" onPress={controls.save} />
      </>}
    </View>
  );
}
