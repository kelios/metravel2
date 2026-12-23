import { act, render, fireEvent } from '@testing-library/react-native';
import { MapMobileLayersPopover } from '@/components/MapPage/MapMobile/MapMobileLayersPopover';
import { getThemedColors } from '@/constants/designSystem';
import { translate } from '@/i18n';
import { createWeatherProvenanceStore, summarizeWeatherCalculationTimes } from '@/utils/mapWeatherProvenance';
import type { MapUiApi } from '@/types/mapUi';

const renderLayers = async (canFit: boolean) => {
  const close = jest.fn(), fit = jest.fn();
  const api: MapUiApi = {
    zoomIn: jest.fn(), zoomOut: jest.fn(), centerOnUser: jest.fn(), fitToResults: fit,
    exportGpx: jest.fn(), exportKml: jest.fn(), setBaseLayer: jest.fn(), setOverlayEnabled: jest.fn(),
    capabilities: { canCenterOnUser: true, canFitToResults: canFit, canExportRoute: false },
  };
  const view = await render(<MapMobileLayersPopover colors={getThemedColors(false)} top={72} mapUiApi={api} enabledOverlays={{}} onOverlayToggle={jest.fn()} showBaseLayer={false} onRequestClose={close} />);
  return { ...view, close, fit };
};

describe('layers action ownership', () => {
  const label = translate('map:components.MapPage.FiltersPanelMapSettings.pokazat_vse_rezultaty_na_karte_03fcd330');
  it('the actual show-all action fits first and closes its owning popover', async () => {
    const view = await renderLayers(true);
    await fireEvent.press(view.getByLabelText(label));
    expect(view.fit).toHaveBeenCalledTimes(1);
    expect(view.close).toHaveBeenCalledTimes(1);
    expect(view.fit.mock.invocationCallOrder[0]).toBeLessThan(view.close.mock.invocationCallOrder[0]);
  });
  it('a disabled fit action neither moves the map nor closes the popover', async () => {
    const view = await renderLayers(false);
    await fireEvent.press(view.getByLabelText(label));
    expect(view.fit).not.toHaveBeenCalled();
    expect(view.close).not.toHaveBeenCalled();
  });
});

it('shows actual UTC calculation metadata only for numeric temperature labels; raster time stays unknown and toggles work', async () => {
  const store=createWeatherProvenanceStore(), toggle=jest.fn()
  const api:MapUiApi={
    zoomIn:jest.fn(),zoomOut:jest.fn(),centerOnUser:jest.fn(),fitToResults:jest.fn(),
    exportGpx:jest.fn(),exportKml:jest.fn(),setBaseLayer:jest.fn(),setOverlayEnabled:jest.fn(),
    weatherProvenance:store.reader,
  }
  const view=await render(<MapMobileLayersPopover colors={getThemedColors(false)} top={72} mapUiApi={api}
    overlayOptions={[
      { id:'weather-temp', title:'Temperature raster',category:'weather' },
      { id:'weather-temp-labels',title:'Temperature labels',category:'weather' },
    ]}
    enabledOverlays={{'weather-temp':true,'weather-temp-labels':true}} onOverlayToggle={toggle}
    showBaseLayer={false} onRequestClose={jest.fn()} />)
  const label=()=>view.getByTestId('map-weather-provenance-weather-temp-labels').props.children
  const raster=()=>view.getByTestId('map-weather-provenance-weather-temp').props.children
  expect(label()).toContain('OpenWeather')
  expect(label()).not.toContain('UTC')
  await act(()=>{store.publish(summarizeWeatherCalculationTimes([1766000000,1766000100,undefined]))})
  expect(label()).toContain('UTC')
  expect(raster()).not.toContain('UTC')
  await fireEvent.press(view.getByTestId('map-overlay-weather-temp-labels'))
  expect(toggle).toHaveBeenCalledWith('weather-temp-labels',false)
  await act(()=>{store.reset()})
  expect(label()).not.toContain('UTC')
})
