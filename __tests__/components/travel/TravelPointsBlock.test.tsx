import { createRef } from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

import { TravelPointsBlock } from '@/components/travel/details/sections/TravelPointsBlock';

const mockPointList = jest.fn(({ points }: { points: unknown[] }) => {
  const { Text, View } = require('react-native');
  return (
    <View testID="point-list-mock">
      <Text>{points.length} route points</Text>
    </View>
  );
});

jest.mock('@/components/travel/PointList', () => ({
  __esModule: true,
  default: (props: { points: unknown[] }) => mockPointList(props),
}));

// #4357: хозяин сообщения о доступе грузится из отложенного чанка; здесь — заглушка,
// которая отдаёт построитель пункта меню точки, только когда capability включена.
const mockAccessActions = jest.fn(() => []);
let mockAccessEnabled = false;
jest.mock('@/components/travel/details/travelPageDeferredWidgets', () => ({
  TravelPointAccessReportHost: ({ onReady }: { onReady: (builder: unknown) => void }) => {
    const { useEffect } = require('react');
    useEffect(() => {
      onReady(mockAccessEnabled ? mockAccessActions : null);
    }, [onReady]);
    return null;
  },
}));

jest.mock('@/components/travel/TravelDetailSkeletons', () => ({
  PointListSkeleton: () => {
    const { View } = require('react-native');
    return <View testID="point-list-skeleton" />;
  },
}));

jest.mock('@/utils/routeExport', () => {
  const actual = jest.requireActual('@/utils/routeExport');
  return {
    ...actual,
    saveRouteExportFile: jest.fn(),
  };
});

jest.mock('@/utils/externalLinks', () => ({
  openExternalUrlInNewTab: jest.fn(),
}));

jest.mock('@/utils/toast', () => ({
  showToast: jest.fn(),
}));

const { saveRouteExportFile } = require('@/utils/routeExport');
const { openExternalUrlInNewTab } = require('@/utils/externalLinks');

const styles = {
  sectionContainer: {},
  contentStable: {},
  webDeferredSection: {},
  pointsHeaderRow: {},
  sectionHeaderText: {},
  pointsExportWrap: {},
  pointsExportActions: {},
  pointsExportButton: {},
  pointsExportButtonText: {},
  pointsExportHint: {},
  fallback: {},
};

const travel = {
  id: 22,
  slug: 'gomel-route',
  name: 'Гомельский маршрут',
  url: 'https://metravel.by/travels/gomel-route',
  travelAddress: [
    {
      id: 1,
      address: 'Дворец Румянцевых-Паскевичей',
      coord: '52.4242,31.0148',
      categoryName: 'Дворец',
      description: 'Главная точка маршрута',
    },
    {
      id: 2,
      address: 'Парк над Сожем',
      coord: '52.4238,31.017',
    },
  ],
} as any;

describe('TravelPointsBlock', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    saveRouteExportFile.mockResolvedValue(true);
    (Platform as { OS: string }).OS = 'android';
  });

  afterEach(() => {
    (Platform as { OS: string }).OS = originalOS;
  });

  it('shows all route-point export actions on native and shares KML with MeTravel source styling', async () => {
    const { getByLabelText } = await render(
      <TravelPointsBlock
        anchors={{ points: createRef() } as any}
        handlePointCardPress={jest.fn()}
        styles={styles}
        travel={travel}
      />,
    );

    expect(getByLabelText('Скачать все точки в GPX')).toBeTruthy();
    expect(getByLabelText('Скачать все точки в KML для Organic Maps и MAPS.ME')).toBeTruthy();
    expect(getByLabelText('Открыть все точки в Google Maps')).toBeTruthy();

    await fireEvent.press(getByLabelText('Скачать все точки в KML для Organic Maps и MAPS.ME'));

    await waitFor(() => expect(saveRouteExportFile).toHaveBeenCalledTimes(1));
    const [file, dialogTitle] = saveRouteExportFile.mock.calls[0];

    expect(dialogTitle).toBe('Сохранить точки для офлайн-карт');
    expect(file.filename).toMatch(/Gomelskiy-marshrut-points\.kml$/);
    expect(file.content).toContain('<Style id="metravelPoint">');
    expect(file.content).toContain('<styleUrl>#metravelPoint</styleUrl>');
    expect(file.content).toContain('<color>ff2b7cff</color>');
    expect(file.content).toContain('Гомельский маршрут');
    expect(file.content).toContain('https://metravel.by/travels/gomel-route');
  });

  it('discloses skipped invalid coordinates and exports genuine zero', async () => {
    const view = await render(<TravelPointsBlock
      anchors={{ points: createRef() } as any}
      handlePointCardPress={jest.fn()}
      styles={styles}
      travel={{ ...travel, travelAddress: [{ coord: '50,' }, { coord: '0,0', address: 'Zero' }] }}
    />);
    expect(view.getByText('Пропущено точек с некорректными координатами: 1')).toBeTruthy();
    await fireEvent.press(view.getByLabelText('Скачать все точки в GPX'));
    await waitFor(() => expect(saveRouteExportFile).toHaveBeenCalledTimes(1));
    expect(saveRouteExportFile.mock.calls[0][0].content).toContain('<wpt lat="0" lon="0">');
    expect(saveRouteExportFile.mock.calls[0][0].content).toContain('Пропущено точек с некорректными координатами: 1');
  });

  it('passes the article id into PointList so saved points carry tags.travelId (#1963)', async () => {
    await render(
      <TravelPointsBlock
        anchors={{ points: createRef() } as any}
        handlePointCardPress={jest.fn()}
        styles={styles}
        travel={travel}
      />,
    );

    expect(mockPointList).toHaveBeenCalledWith(
      expect.objectContaining({
        baseUrl: travel.url,
        baseTravelId: travel.id,
        search: undefined,
        travelName: travel.name,
      }),
    );
  });

  it('gives point cards the access-report action only once the lazy host enables it (#4357)', async () => {
    mockAccessEnabled = false;
    const props = {
      anchors: { points: createRef() } as any,
      handlePointCardPress: jest.fn(),
      styles,
      travel,
    };
    const view = await render(<TravelPointsBlock {...props} />);
    await waitFor(() => expect(mockPointList).toHaveBeenCalled());
    expect(mockPointList).toHaveBeenLastCalledWith(expect.objectContaining({ getPointMenuActions: undefined }));

    mockAccessEnabled = true;
    await view.unmount();
    mockPointList.mockClear();
    await render(<TravelPointsBlock {...props} />);
    await waitFor(() =>
      expect(mockPointList).toHaveBeenLastCalledWith(expect.objectContaining({ getPointMenuActions: mockAccessActions })),
    );
    mockAccessEnabled = false;
  });

  it('opens all exportable points in Google Maps on native', async () => {
    const { getByLabelText } = await render(
      <TravelPointsBlock
        anchors={{ points: createRef() } as any}
        handlePointCardPress={jest.fn()}
        styles={styles}
        travel={travel}
      />,
    );

    await fireEvent.press(getByLabelText('Открыть все точки в Google Maps'));

    expect(openExternalUrlInNewTab).toHaveBeenCalledWith(
      'https://www.google.com/maps/dir/52.4242,31.0148/52.4238,31.017',
    );
  });
});

it('keeps individual points and file exports but removes the all-points Google route from the Kraków guide (#4018)',async()=>{
  const original=Platform.OS;
  try{
    (Platform as {OS:string}).OS='web';
    const krakow={...travel,id:568,slug:'krakov-putevoditel-po-mestam-chto-posmotret-v-gorode-i-gde-guliat'};
    const {getByLabelText,queryByLabelText}=await render(<TravelPointsBlock anchors={{points:createRef()} as any} handlePointCardPress={jest.fn()} styles={styles} travel={krakow}/>);
    expect(getByLabelText('Скачать все точки в GPX')).toBeTruthy();
    expect(getByLabelText('Скачать все точки в KML для Organic Maps и MAPS.ME')).toBeTruthy();
    expect(queryByLabelText('Открыть все точки в Google Maps')).toBeNull();
    expect(mockPointList).toHaveBeenCalledWith(expect.objectContaining({points:krakow.travelAddress}));
    await fireEvent.press(getByLabelText('Скачать все точки в KML для Organic Maps и MAPS.ME'));
    await waitFor(()=>expect(saveRouteExportFile).toHaveBeenCalled());
    const [file]=saveRouteExportFile.mock.calls.at(-1)!;
    expect(file.content.match(/<Point>/g)).toHaveLength(krakow.travelAddress.length);
    expect(file.content).not.toContain('<LineString>');
  }finally{(Platform as {OS:string}).OS=original;}
});
