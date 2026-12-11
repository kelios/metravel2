import { renderHook, act, waitFor } from '@testing-library/react-native';

import { i18n, translate as i18nT } from '@/i18n';
import { userPointsApi } from '@/api/userPoints';
import { ApiError } from '@/api/clientErrors';
import { DESIGN_COLORS } from '@/constants/designSystem';
import { PointStatus, type ImportedPoint } from '@/types/userPoints';

const mockBigDataCloudReverse = jest.fn();
const mockNominatimReverse = jest.fn();

jest.mock('@/api/external/bigdatacloud', () => ({
  bigDataCloudReverse: (...args: unknown[]) => mockBigDataCloudReverse(...args),
}));

jest.mock('@/api/external/nominatim', () => ({
  nominatimReverse: (...args: unknown[]) => mockNominatimReverse(...args),
}));

jest.mock('@/api/userPoints', () => ({
  userPointsApi: {
    createPoint: jest.fn(),
    updatePoint: jest.fn(),
  },
}));

import { usePointsManualForm } from '@/components/UserPoints/usePointsManualForm';

const NEW_POINT_LABEL = i18nT('map:components.UserPoints.usePointsManualForm.novaya_tochka_4d3f685d');

const COORDS = { lat: 53.451, lng: 26.473 };

const renderManualForm = async () =>
  await renderHook(() =>
    usePointsManualForm({
      blurActiveElementForModal: jest.fn(),
      setShowActions: jest.fn(),
      resolveCategoryIdsForEdit: jest.fn(() => []),
      queryClient: { setQueryData: jest.fn(), invalidateQueries: jest.fn() } as any,
    })
  );

/** Ответ геокодера отдаётся только вторым источником — bigdatacloud «падает». */
const answerWith = (payload: unknown) => {
  mockBigDataCloudReverse.mockResolvedValue({ ok: false });
  mockNominatimReverse.mockResolvedValue({ ok: true, json: async () => payload });
};

describe('usePointsManualForm — автоимя ручной точки', () => {
  beforeEach(() => {
    mockBigDataCloudReverse.mockReset();
    mockNominatimReverse.mockReset();
  });

  it('берёт имя объекта тем же разбором, что и точки маршрута', async () => {
    answerWith({
      address: {
        tourism: 'Мирский замок',
        village: 'Мир',
        state: 'Гродненская область',
        country: 'Беларусь',
      },
      display_name: 'Мирский замок, Мир, Гродненская область, Беларусь',
    });

    const { result } = await renderManualForm();
    await act(async () => {
      result.current.handleMapPress(COORDS);
    });

    await waitFor(() => expect(result.current.manualName).toBe('Мирский замок'));
  });

  it('без имени объекта подписывает точку населённым пунктом, а не номером дома', async () => {
    answerWith({
      address: { house_number: '332', village: 'Soblówka', country: 'Polska' },
      display_name: '332, Soblówka, Polska',
    });

    const { result } = await renderManualForm();
    await act(async () => {
      result.current.handleMapPress(COORDS);
    });

    await waitFor(() => expect(result.current.manualName).toBe('Soblówka'));
  });

  // Прежняя реализация в этой ветке отдавала строку координат из
  // `buildAddressFromGeocode` — пользователь получал точку с именем
  // «53.451, 26.473» (#1736).
  it('пустой ответ геокодера даёт «Новая точка», а не строку координат', async () => {
    answerWith({ address: {} });

    const { result } = await renderManualForm();
    await act(async () => {
      result.current.handleMapPress(COORDS);
    });

    await waitFor(() => expect(result.current.manualName).toBe(NEW_POINT_LABEL));
    expect(result.current.manualName).not.toBe(`${COORDS.lat}, ${COORDS.lng}`);
  });

  it('refreshes the untouched fallback on locale change without geocoding again, preserving user edits', async () => {
    answerWith({ address: {}, display_name: '' });
    const { result } = await renderManualForm();
    await act(async () => result.current.handleMapPress(COORDS));
    await waitFor(() => expect(mockNominatimReverse).toHaveBeenCalled());
    const requests = mockNominatimReverse.mock.calls.length;
    try {
      await act(async () => { await i18n.changeLanguage('en') });
      expect(result.current.manualName).toBe(i18nT('map:components.UserPoints.usePointsManualForm.novaya_tochka_4d3f685d'));
      expect(mockNominatimReverse).toHaveBeenCalledTimes(requests);
      await act(() => { result.current.setManualNameTouched(true); result.current.setManualName('my point') });
      await act(async () => { await i18n.changeLanguage('pl') });
      expect(result.current.manualName).toBe('my point');
      expect(mockNominatimReverse).toHaveBeenCalledTimes(requests);
    } finally { await act(async () => { await i18n.changeLanguage('ru') }) }
  });

  it('не перебивает имя, которое пользователь уже правил руками', async () => {
    // Геокодер отвечает ПОСЛЕ правки имени — иначе проверялся бы не гейт
    // `manualNameTouchedRef`, а порядок промисов.
    let releaseGeocode: (() => void) | undefined;
    const geocodePending = new Promise<void>((resolve) => {
      releaseGeocode = resolve;
    });
    mockBigDataCloudReverse.mockResolvedValue({ ok: false });
    mockNominatimReverse.mockResolvedValue({
      ok: true,
      json: async () => {
        await geocodePending;
        return { address: { tourism: 'Мирский замок' } };
      },
    });

    const { result } = await renderManualForm();
    await act(() => {
      result.current.handleMapPress(COORDS);
    });
    await act(() => {
      result.current.setManualNameTouched(true);
      result.current.setManualName('Моя точка');
    });

    await act(async () => {
      releaseGeocode?.();
      await geocodePending;
    });

    await waitFor(() => expect(mockNominatimReverse).toHaveBeenCalled());
    expect(result.current.manualName).toBe('Моя точка');
  });
});

describe('usePointsManualForm — persisted colors', () => {
  const api = jest.mocked(userPointsApi);
  const point: ImportedPoint = {
    id: 21,
    name: 'Test point',
    latitude: COORDS.lat,
    longitude: COORDS.lng,
    color: 'rgb(33,150,243)',
    status: PointStatus.PLANNING,
    source: 'osm',
    imported_at: '2026-12-11T00:00:00Z',
    created_at: '2026-12-11T00:00:00Z',
    updated_at: '2026-12-11T00:00:00Z',
  };

  beforeEach(() => {
    api.createPoint.mockReset().mockResolvedValue(point);
    api.updatePoint.mockReset().mockResolvedValue(point);
  });

  const colors = [
    [undefined, 'rgb(33,150,243)'],
    ...DESIGN_COLORS.userPointPalette.map((color) => [color, color] as const),
    ['red', 'red'],
    ['#214566', '#214566'],
    ['rgb(0, 0, 0)', 'rgb(0, 0, 0)'],
    ['rgb(0,0,0)', 'rgb(0,0,0)'],
    ['rgb(255, 107, 107)', 'rgb(255,107,107)'],
  ] as const;

  it.each(colors)('sends an accepted representation for %s on create and edit', async (color, expected) => {
    const { result } = await renderManualForm();

    await act(() => {
      result.current.openManualAdd();
      result.current.setManualNameTouched(true);
      result.current.setManualName(point.name);
      result.current.syncCoordsFromInputs(String(COORDS.lat), String(COORDS.lng));
      result.current.setManualCategoryIds(['2']);
      if (color) result.current.setManualColor(color);
    });

    await act(async () => result.current.handleSaveManual());
    expect(api.createPoint).toHaveBeenCalledWith(expect.objectContaining({ color: expected, categoryIds: ['2'] }));
    expect(api.createPoint.mock.calls[0][0].color?.length).toBeLessThanOrEqual(16);
    expect(result.current.showManualAdd).toBe(false);

    await act(() => {
      result.current.openEditPoint({ ...point, color });
      result.current.setManualCategoryIds(['2']);
    });
    expect(result.current.manualColor).toBe(color ?? DESIGN_COLORS.userPointDefault);

    await act(async () => result.current.handleSaveManual());
    expect(api.updatePoint).toHaveBeenCalledWith(point.id, expect.objectContaining({ color: expected }));
    expect(api.updatePoint.mock.calls[0][1].color?.length).toBeLessThanOrEqual(16);
    expect(result.current.showManualAdd).toBe(false);
  });

  it('keeps the existing category validation visible without retrying a manual write', async () => {
    api.updatePoint.mockRejectedValue(new ApiError(400, 'Unknown category', { categoryIds: ['Unknown category'] }));
    const { result } = await renderManualForm();

    await act(() => {
      result.current.openEditPoint(point);
      result.current.setManualCategoryIds(['2']);
    });
    await act(async () => result.current.handleSaveManual());

    expect(api.updatePoint).toHaveBeenCalledTimes(1);
    expect(result.current.manualError).toBe('Unknown category');
    expect(result.current.showManualAdd).toBe(true);
  });
});
