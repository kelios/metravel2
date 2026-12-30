import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { requestQuestCatalogLocation } from '@/screens/tabs/questCatalogLocation';
import { STORAGE_PENDING_CATALOG_SELECTION } from '@/utils/questCatalogSelection';

const mockRequestPermission = jest.fn();
const mockGetPosition = jest.fn();
const mockGetPermission = jest.fn();
const mockLastKnown = jest.fn();

jest.mock('expo-location', () => ({
    requestForegroundPermissionsAsync: (...args: unknown[]) => mockRequestPermission(...args),
    getForegroundPermissionsAsync: (...args: unknown[]) => mockGetPermission(...args),
    getLastKnownPositionAsync: (...args: unknown[]) => mockLastKnown(...args),
    getCurrentPositionAsync: (...args: unknown[]) => mockGetPosition(...args),
    LocationAccuracy: { Balanced: 3 },
}));

beforeEach(() => {
    mockRequestPermission.mockReset();
    mockGetPosition.mockReset();
    mockGetPermission.mockReset();
    mockLastKnown.mockReset().mockResolvedValue(null);
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    jest.restoreAllMocks();
});

describe('requestQuestCatalogLocation (#2389)', () => {
    it('returns the player position once permission is granted', async () => {
        mockRequestPermission.mockResolvedValue({ status: 'granted' });
        mockGetPosition.mockResolvedValue({ coords: { latitude: 53.91, longitude: 27.57, accuracy: 5 } });

        await expect(requestQuestCatalogLocation(() => false)).resolves.toEqual({
            coords: { lat: 53.91, lng: 27.57, accuracyMeters: 5 },
        });
        expect(mockGetPosition).toHaveBeenCalledWith({ accuracy: 3 });
    });

    it.each([1500, null, -1, 0, Infinity])('preserves or rejects accuracy %s', async (accuracy) => {
        mockRequestPermission.mockResolvedValue({ status: 'granted' });
        mockGetPosition.mockResolvedValue({ coords: { latitude: 53.91, longitude: 27.57, accuracy } });
        await expect(requestQuestCatalogLocation(() => false)).resolves.toEqual({
            coords: { lat: 53.91, lng: 27.57, accuracyMeters: accuracy === 1500 ? 1500 : null },
        });
    });

    it('explains a refused permission without asking for the position', async () => {
        mockRequestPermission.mockResolvedValue({ status: 'denied' });

        await expect(requestQuestCatalogLocation(() => false)).resolves.toEqual({
            failure: 'Геолокация запрещена. Показываем весь каталог, пока доступ не разрешён.',
        });
        expect(mockGetPosition).not.toHaveBeenCalled();
    });

    it('explains a failed position lookup', async () => {
        mockRequestPermission.mockResolvedValue({ status: 'granted' });
        mockGetPosition.mockRejectedValue(new Error('timeout'));

        await expect(requestQuestCatalogLocation(() => false)).resolves.toEqual({
            failure: 'Не удалось определить местоположение. Проверьте разрешения браузера и попробуйте ещё раз.',
        });
    });

    it('stops after the permission prompt when the request was cancelled', async () => {
        mockRequestPermission.mockResolvedValue({ status: 'granted' });

        await expect(requestQuestCatalogLocation(() => true)).resolves.toBeNull();
        expect(mockGetPosition).not.toHaveBeenCalled();
    });
});

describe('quiet request on opening the catalog (#5467)', () => {
    const originalOS = Platform.OS;
    const POSITION = { coords: { latitude: 53.91, longitude: 27.57, accuracy: 900 } };
    const COORDS = { coords: { lat: 53.91, lng: 27.57, accuracyMeters: 900 } };
    const quiet = () => requestQuestCatalogLocation(() => false, 'auto');

    beforeEach(async () => { (Platform as { OS: string }).OS = 'android'; await AsyncStorage.clear(); });
    afterEach(() => { (Platform as { OS: string }).OS = originalOS; jest.useRealTimers(); });

    it('takes the last known position without waiting for a fresh one', async () => {
        mockGetPermission.mockResolvedValue({ status: 'granted' });
        mockLastKnown.mockResolvedValue(POSITION);
        await expect(quiet()).resolves.toEqual(COORDS);
        expect(mockLastKnown).toHaveBeenCalledWith({ maxAge: 600000, requiredAccuracy: 3000 });
        expect(mockGetPosition).not.toHaveBeenCalled();
        expect(mockRequestPermission).not.toHaveBeenCalled();
    });

    it('asks the system question in the app only while it is unanswered', async () => {
        mockGetPermission.mockResolvedValue({ status: 'undetermined' });
        mockRequestPermission.mockResolvedValue({ status: 'granted' });
        mockGetPosition.mockResolvedValue(POSITION);
        await expect(quiet()).resolves.toEqual(COORDS);
        expect(mockRequestPermission).toHaveBeenCalledTimes(1);

        mockGetPermission.mockResolvedValue({ status: 'denied' });
        await expect(quiet()).resolves.toBeNull();
        expect(mockRequestPermission).toHaveBeenCalledTimes(1);
    });

    it('never asks on the site', async () => {
        (Platform as { OS: string }).OS = 'web';
        mockGetPermission.mockResolvedValue({ status: 'undetermined' });
        await expect(quiet()).resolves.toBeNull();
        expect(mockRequestPermission).not.toHaveBeenCalled();
    });

    it('keeps a failure and a hung position silent', async () => {
        mockGetPermission.mockResolvedValue({ status: 'granted' });
        mockGetPosition.mockRejectedValueOnce(new Error('services off'));
        await expect(quiet()).resolves.toBeNull();

        jest.useFakeTimers();
        mockGetPosition.mockReturnValue(new Promise(() => {}));
        const hung = quiet();
        await jest.advanceTimersByTimeAsync(8000);
        await expect(hung).resolves.toBeNull();
    });

    it('gives way to a slice handed over from another screen', async () => {
        await AsyncStorage.setItem(STORAGE_PENDING_CATALOG_SELECTION, '__kids__');
        mockGetPermission.mockResolvedValue({ status: 'granted' });
        mockLastKnown.mockResolvedValue(POSITION);
        await expect(quiet()).resolves.toBeNull();
    });
});
