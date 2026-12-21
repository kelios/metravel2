import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import LocationSearchInput from '@/components/travel/LocationSearchInput';
import { createQueryWrapper } from '@/__tests__/helpers/testQueryClient';
import { resetAddressSearchCooldownsForTests } from '@/api/addressSearch';

// #4449: поиск — свой шлюз `POST /api/routing/address-search/` через apiClient;
// подсказки на лету — только латиница, кириллица — по Enter/«Найти» (`mode:
// search`); страну выбранной точки дорисовывает обратный геокод (как тап по
// карте мастера).
jest.mock('@/api/client', () => ({ apiClient: { request: jest.fn() } }));
jest.mock('@/api/geoQueries', () => ({
    ...jest.requireActual('@/api/geoQueries'),
    reverseGeocodePoint: jest.fn(),
}));

const { apiClient } = require('@/api/client');
const { reverseGeocodePoint } = require('@/api/geoQueries');
const mockRequest = apiClient.request as jest.Mock;
const mockReverse = reverseGeocodePoint as jest.Mock;
const fetchSpy = jest.fn();
global.fetch = fetchSpy;

const EIFFEL = {
    label: 'Эйфелева башня, Avenue Anatole France 5, Париж, Франция',
    name: 'Эйфелева башня',
    street: 'Avenue Anatole France 5',
    locality: 'Париж',
    country_code: 'FR',
    layer: 'house',
    category: 'tourism=attraction',
    lat: 48.8582599,
    lng: 2.2945006,
};
const STATION = { ...EIFFEL, name: 'Wieliczka Rynek-Kopalnia', street: null, locality: 'Wieliczka', country_code: 'PL', category: 'railway=halt', label: 'Wieliczka Rynek-Kopalnia, Wieliczka, Polska', lat: 49.98, lng: 20.06 };
const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });
const requestBody = (call: number) => JSON.parse(mockRequest.mock.calls[call][1].body);
const FRANCE_RU = new Intl.DisplayNames(['ru-RU'], { type: 'region' }).of('FR');

// Mock hooks
jest.mock('@/hooks/useTheme', () => ({
    useThemedColors: () => ({
        primary: '#7a9d8f',
        primarySoft: 'rgba(122, 157, 143, 0.06)',
        surface: '#ffffff',
        border: 'rgba(58, 58, 58, 0.06)',
        borderLight: 'rgba(58, 58, 58, 0.03)',
        text: '#3a3a3a',
        textMuted: '#6a6a6a',
        textSubtle: '#8a8a8a',
        danger: '#b89090',
        surfaceMuted: 'rgba(255, 255, 255, 0.75)',
        surfaceElevated: '#ffffff',
    }),
}));

const renderInput = async (props: Partial<React.ComponentProps<typeof LocationSearchInput>> = {}) => {
    const { Wrapper } = createQueryWrapper();
    return await render(<LocationSearchInput onLocationSelect={jest.fn()} {...props} />, { wrapper: Wrapper });
};

describe('LocationSearchInput', () => {
    const advanceSearchTimers = async (ms = 600) => {
        await act(async () => {
            await new Promise(resolve => setTimeout(resolve, ms));
        });
    };

    beforeEach(() => {
        jest.clearAllMocks();
        mockRequest.mockReset();
        resetAddressSearchCooldownsForTests();
        mockReverse.mockResolvedValue(null);
    });

    afterEach(() => {
        // Ни подсказки, ни выбор не ходят в публичный Nominatim /search.
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('renders correctly', async () => {
        const { getByPlaceholderText } = await renderInput();

        expect(getByPlaceholderText('Поиск места на карте...')).toBeTruthy();
    });

    it('renders with custom placeholder', async () => {
        const { getByPlaceholderText } = await renderInput({ placeholder: 'Custom placeholder' });

        expect(getByPlaceholderText('Custom placeholder')).toBeTruthy();
    });

    it('does not search with less than 3 characters', async () => {
        const { getByPlaceholderText } = await renderInput();

        await fireEvent.changeText(getByPlaceholderText('Поиск места на карте...'), 'ab');
        await advanceSearchTimers();

        expect(mockRequest).not.toHaveBeenCalled();
    });

    it('latin input asks the own gateway for live suggestions after debounce and shows the name, type and second line', async () => {
        mockRequest.mockResolvedValue({ results: [EIFFEL, STATION] });

        const { getByPlaceholderText, getByText } = await renderInput();
        await fireEvent.changeText(getByPlaceholderText('Поиск места на карте...'), 'Tour Eiffel');
        await advanceSearchTimers();

        await waitFor(() => expect(getByText('Эйфелева башня')).toBeTruthy());
        expect(mockRequest).toHaveBeenCalledTimes(1);
        expect(mockRequest).toHaveBeenCalledWith('/routing/address-search/', expect.objectContaining({ method: 'POST', skipAuth: true }));
        expect(requestBody(0)).toEqual({ text: 'Tour Eiffel', lang: 'ru' });
        expect(getByText('© OpenStreetMap contributors')).toBeTruthy();
        expect(getByText(`Avenue Anatole France 5, Париж, ${FRANCE_RU}`)).toBeTruthy();
        expect(getByText(' · Остановочный пункт')).toBeTruthy();
    });

    it('Enter on a short name before the input pause keeps the explicit search result open', async () => {
        mockRequest.mockResolvedValue({ results: [{ ...STATION, name: 'Ош', label: 'Ош, Кыргызстан' }] });

        const { getByPlaceholderText, getByTestId } = await renderInput();
        const input = getByPlaceholderText('Поиск места на карте...');
        await fireEvent.changeText(input, 'Ош');
        await fireEvent(input, 'submitEditing');
        await waitFor(() => expect(getByTestId('location-result-0')).toBeTruthy());

        // Дебаунс догоняет «Ош» уже после Enter и не прячет найденное.
        await advanceSearchTimers();
        expect(getByTestId('location-result-0')).toBeTruthy();
        expect(mockRequest).toHaveBeenCalledTimes(1);
        expect(requestBody(0)).toMatchObject({ text: 'Ош', mode: 'search' });
    });

    it('cyrillic input sends no live request, hints the submit and finds by one explicit search', async () => {
        mockRequest.mockResolvedValue({ results: [EIFFEL] });

        const { getByPlaceholderText, getByText, getByTestId, queryByTestId } = await renderInput();
        const input = getByPlaceholderText('Поиск места на карте...');
        await fireEvent.changeText(input, 'Эйфелева башня');
        await advanceSearchTimers();

        expect(mockRequest).not.toHaveBeenCalled();
        expect(getByText('Нажмите «Найти», чтобы найти место')).toBeTruthy();
        expect(getByTestId('location-search-submit')).toBeTruthy();

        await fireEvent(input, 'submitEditing');
        await waitFor(() => expect(getByText('Эйфелева башня')).toBeTruthy());
        expect(requestBody(0)).toEqual({ text: 'Эйфелева башня', lang: 'ru', mode: 'search' });
        expect(queryByTestId('location-search-submit-hint')).toBeNull();
        expect(getByText('© OpenStreetMap contributors')).toBeTruthy();

        // Двойной Enter по тому же тексту — из кэша, второго запроса нет.
        await fireEvent(input, 'submitEditing');
        await fireEvent(input, 'submitEditing');
        expect(mockRequest).toHaveBeenCalledTimes(1);
    });

    it('displays empty state when no results found and offers the explicit search', async () => {
        mockRequest.mockResolvedValueOnce({ results: [] }).mockResolvedValueOnce({ results: [] });

        const { getByPlaceholderText, getByText, getByTestId } = await renderInput();
        const input = getByPlaceholderText('Поиск места на карте...');
        await fireEvent.changeText(input, 'abcdefg12345');
        await advanceSearchTimers();

        await waitFor(() => expect(getByText('Ничего не найдено')).toBeTruthy());
        expect(getByText('Нажмите «Найти», чтобы найти место')).toBeTruthy();

        await fireEvent.press(getByTestId('location-search-submit'));
        await waitFor(() => expect(getByText('Попробуйте изменить запрос')).toBeTruthy());
        expect(requestBody(1)).toEqual({ text: 'abcdefg12345', lang: 'ru', mode: 'search' });
    });

    it('reports a gateway limit as an error with retry, not as an empty result', async () => {
        mockRequest.mockRejectedValueOnce(httpError(429)).mockResolvedValueOnce({ results: [EIFFEL] });

        const { getByPlaceholderText, getByText, getByTestId, queryByText } = await renderInput();
        const input = getByPlaceholderText('Поиск места на карте...');
        await fireEvent.changeText(input, 'Эйфелева башня');
        await fireEvent(input, 'submitEditing');

        await waitFor(() => expect(getByText('Поиск адресов временно ограничен. Повторите позже.')).toBeTruthy());
        expect(queryByText('Ничего не найдено')).toBeNull();
        expect(mockRequest).toHaveBeenCalledTimes(1);

        await fireEvent.press(getByTestId('location-search-retry'));
        await waitFor(() => expect(getByText('Эйфелева башня')).toBeTruthy());
        expect(mockRequest).toHaveBeenCalledTimes(2);
        expect(queryByText('Поиск адресов временно ограничен. Повторите позже.')).toBeNull();
    });

    it('reports a request that did not reach the gateway as a connection error', async () => {
        mockRequest.mockRejectedValueOnce(new Error('Network error'));

        const { getByPlaceholderText, getByText } = await renderInput();
        await fireEvent.changeText(getByPlaceholderText('Поиск места на карте...'), 'test query');
        await advanceSearchTimers();

        await waitFor(() => expect(getByText('Не удалось выполнить поиск. Проверьте соединение.')).toBeTruthy());
    });

    it('hands the consumer a place with the country from one reverse geocode of the chosen point', async () => {
        const onLocationSelect = jest.fn();
        mockRequest.mockResolvedValue({ results: [EIFFEL] });
        mockReverse.mockResolvedValue({ name: 'Tour Eiffel', address: { country: 'Франция', country_code: 'fr', city: 'Paris' } });

        const { getByPlaceholderText, getByText } = await renderInput({ onLocationSelect });
        const input = getByPlaceholderText('Поиск места на карте...');
        await fireEvent.changeText(input, 'Эйфелева башня');
        await fireEvent(input, 'submitEditing');
        await waitFor(() => expect(getByText('Эйфелева башня')).toBeTruthy());

        await fireEvent.press(getByText('Эйфелева башня'));

        await waitFor(() => expect(onLocationSelect).toHaveBeenCalledTimes(1));
        expect(mockReverse).toHaveBeenCalledWith(48.8582599, 2.2945006);
        expect(onLocationSelect).toHaveBeenCalledWith({
            place_id: 'address-search:48.8582599,2.2945006',
            display_name: EIFFEL.label,
            lat: '48.8582599',
            lon: '2.2945006',
            name: 'Эйфелева башня',
            address: { country: 'Франция', country_code: 'fr', city: 'Париж' },
        });
        await waitFor(() => expect(input.props.value).toBe(''));
    });

    it('clears input and results when clear button is pressed', async () => {
        mockRequest.mockResolvedValue({ results: [{ ...EIFFEL, name: 'Test Location' }] });

        const { getByPlaceholderText, getAllByText, getByTestId } = await renderInput();
        const input = getByPlaceholderText('Поиск места на карте...');
        await fireEvent.changeText(input, 'test');
        await advanceSearchTimers();

        await waitFor(() => expect(getAllByText('Test Location').length).toBeGreaterThan(0));

        await fireEvent.press(getByTestId('location-clear-button'));

        await waitFor(() => expect(input.props.value).toBe(''));
    });
});
