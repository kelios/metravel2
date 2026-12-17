/**
 * Web parity: on web the travel point card must collapse the sprawling map-app
 * button grid into a single «Навигация» control that opens the shared popup —
 * i.e. render exactly like the mobile card (compact + popupAligned). Guards the
 * PointListCardRenderer flags that route web through the compact path.
 */

jest.mock('@/components/ui/ImageCardMedia', () => ({
  __esModule: true,
  default: (props: any) => {
    const React = require('react');
    const { View } = require('react-native');
    return <View testID="mock-image-card-media" {...props} />;
  },
}));

import { Platform } from 'react-native';
import { render, screen } from '@testing-library/react-native';

import PointListCardRenderer from '@/components/travel/PointListCardRenderer';
import { getThemedColors } from '@/hooks/useTheme';

describe('PointListCardRenderer (web) — mobile-parity compact card', () => {
  const platformAtStart = Platform.OS;
  beforeEach(() => { (Platform as any).OS = 'web'; });
  afterEach(() => { (Platform as any).OS = platformAtStart; });
  const colors = getThemedColors();
  const noop = jest.fn();

  const mapActions = [
    { key: 'gmaps', icon: 'map-pin' as const, label: 'Google Maps', title: 'Открыть точку в Google Maps', onPress: noop },
    { key: 'organic', icon: 'compass' as const, label: 'Organic Maps', title: 'Открыть точку в Organic Maps', onPress: noop },
    { key: 'waze', icon: 'navigation' as const, label: 'Waze', title: 'Открыть точку в Waze', onPress: noop },
  ];

  const createCard = (address = 'Брестская крепость (Цитадель)', id = '1') => (
      <PointListCardRenderer
        colors={{ textOnDark: colors.textOnDark, textOnPrimary: colors.textOnPrimary }}
        isMobile={false}
        isWebGrid
        item={{ id, address, coord: '52.0826,23.6558' }}
        itemModel={{
          addDisabled: false,
          categoryLabel: 'Достопримечательность',
          handleAddPointClick: noop,
          imageUrl: 'https://example.com/point.jpg',
          inlineActions: [
            { key: 'article', icon: 'book-open', label: 'Статья', title: 'Открыть статью', onPress: noop },
          ],
          isAdding: false,
          mapActions,
          onCardPress: noop,
          onCopyCoord: noop,
          onMediaPress: noop,
          onShareCoord: noop,
        }}
        numColumns={1}
        onCopy={noop}
        onOpenMap={noop}
        onShare={noop}
        responsive={{ coordSize: 12, imageMinHeight: 220, titleSize: 16 }}
        styles={{}}
      />
    );

  const renderCard = (address?: string) => render(createCard(address));

  it('distinguishes action names for two coordinates cards', async () => {
    await render(<>{createCard('North Plaza', 'north')}{createCard('South Garden', 'south')}</>);
    for (const action of ['Скопировать координаты', 'Навигация и действия', 'Сохранить в «Мои точки»']) {
      expect(screen.getByLabelText(`${action}: North Plaza`)).toBeTruthy();
      expect(screen.getByLabelText(`${action}: South Garden`)).toBeTruthy();
      expect(screen.queryByLabelText(action)).toBeNull();
    }
  });

  it('names the card press as show on map and keeps a separate article action', async () => {
    await renderCard();
    expect(screen.getByLabelText('Показать на карте «Брестская крепость (Цитадель)»')).toBeTruthy();
    expect(screen.queryByLabelText(/Открыть маршрут/)).toBeNull();
    expect(screen.getByText('Статья')).toBeTruthy();
  });

  it('collapses map-app buttons into a single «Навигация» popup control', async () => {
    await renderCard();

    // The single overflow control only exists in the compact/popup path — on the
    // old non-compact web card overflowActions was empty and it never rendered.
    expect(screen.getByLabelText('Навигация и действия: Брестская крепость (Цитадель)')).toBeTruthy();

    // The map-app buttons are NOT laid out inline anymore (they moved into the popup).
    expect(screen.queryByLabelText('Открыть точку в Google Maps')).toBeNull();
    expect(screen.queryByLabelText('Открыть точку в Organic Maps')).toBeNull();
  })

  it('shortens a pre-#1717 geocoder chain on the card title (#1750)', async () => {
    await renderCard('332 · Soblówka · Силезское воеводство · Живецкий повят · Польша')
    expect(screen.getByText('Soblówka')).toBeTruthy()
    expect(screen.queryByText(/Силезское воеводство/)).toBeNull()
  });

  it('keeps the coord + save affordances visible like the mobile card', async () => {
    await renderCard();

    expect(screen.getByLabelText('Скопировать координаты: Брестская крепость (Цитадель)')).toBeTruthy();
    // Сохранение точки — ♥ на фото (08.11.2026).
    expect(screen.getByLabelText('Сохранить в «Мои точки»: Брестская крепость (Цитадель)')).toBeTruthy();
  });
});
