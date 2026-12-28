import { Platform } from 'react-native';
import { downloadTravelRouteFile } from '@/utils/travelRouteDownload';

import { buildGpx, buildKml, saveRouteExportFile } from '@/utils/routeExport';
import { parseRouteFilePreview } from '@/utils/routeFileParser';
import { beginAuthPublication } from '@/utils/authTransition';

let mockOwner: string | null = null;
let mockAuthReady = true;
let mockGeneration = 0;
let mockWriteMark = 0;

// Exercise the real session scope reader and transition barrier.
jest.mock('@/stores/authStore', () => ({
  getAuthSessionGeneration: () => mockGeneration,
  useAuthStore: { getState: () => ({
    authReady: mockAuthReady, userId: mockOwner, isAuthenticated: mockOwner !== null,
  }) },
}));
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => mockWriteMark }));

jest.mock('@/api/travelRoutes', () => ({
  downloadTravelRouteFileBlob: async () => ({ text: '<gpx/>', filename: 'original.gpx' }),
}));
jest.mock('@/api/plannedTripRoutes', () => ({}));
jest.mock('@/utils/routeExport/download', () => ({
  downloadTextFileWeb: jest.fn(),
}));
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  writeAsStringAsync: jest.fn(),
  getInfoAsync: jest.fn(async () => ({ exists: true, isDirectory: true })),
  makeDirectoryAsync: jest.fn(),
  readDirectoryAsync: jest.fn(async () => []),
  deleteAsync: jest.fn(),
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(),
  shareAsync: jest.fn(),
}));

const { downloadTextFileWeb } = require('@/utils/routeExport/download');
const FileSystem = require('expo-file-system/legacy');
const Sharing = require('expo-sharing');

describe('saveRouteExportFile', () => {
  const originalOS = Platform.OS;
  const file = {
    filename: 'metravel-points.kml',
    content: '<kml/>',
    mimeType: 'application/vnd.google-earth.kml+xml',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockOwner = null;
    mockAuthReady = true;
    mockGeneration = 0;
    mockWriteMark = 0;
    downloadTextFileWeb.mockReturnValue(true);
    Sharing.isAvailableAsync.mockResolvedValue(true);
  });

  afterEach(() => {
    (Platform as { OS: string }).OS = originalOS;
  });

  it('web: delegates to browser download', async () => {
    (Platform as { OS: string }).OS = 'web';

    await expect(saveRouteExportFile(file)).resolves.toBe(true);

    expect(downloadTextFileWeb).toHaveBeenCalledWith(file);
    expect(FileSystem.writeAsStringAsync).not.toHaveBeenCalled();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it('android: writes the generated file to cache and opens the native share sheet', async () => {
    (Platform as { OS: string }).OS = 'android';

    await expect(saveRouteExportFile(file, 'Сохранить точки')).resolves.toBe(true);

    const first = Sharing.shareAsync.mock.calls[0][0];
    expect(first).toMatch(/^file:\/\/\/cache\/metravel-route-share-v1\/metravel-route-[a-f0-9-]+\/metravel-points.kml$/);
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(first, file.content);
    expect(Sharing.shareAsync).toHaveBeenCalledWith(first, { mimeType: file.mimeType, dialogTitle: 'Сохранить точки' });

    // Android may read the first URI only after the second chooser has closed.
    await saveRouteExportFile({ ...file, content: '<kml>second</kml>' });
    const second = Sharing.shareAsync.mock.calls[1][0];
    expect(second).not.toBe(first);
    const files = new Map(FileSystem.writeAsStringAsync.mock.calls);
    expect(files.get(first)).toBe(file.content);
    expect(files.get(second)).toBe('<kml>second</kml>');
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
  });

  it.each(['gpx', 'kml'] as const)('android: two unnamed %s routes retain their own geometry after both handoffs', async format => {
    (Platform as { OS: string }).OS = 'android';
    const build = format === 'gpx' ? buildGpx : buildKml;
    // Keep time and endpoints identical so only the intermediate point distinguishes the files.
    const time = '2026-12-28T10:00:00Z';
    const routes = [51, 52].map(lat => build({ time, track: [[19, 50], [20, lat], [21, 53]] }));
    const name = `metravel-route.${format}`;
    for (const route of routes) {
      expect(route.filename).toBe(name);
      await expect(saveRouteExportFile(route)).resolves.toBe(true);
    }

    expect(Sharing.shareAsync).toHaveBeenCalledTimes(2);
    const uris = Sharing.shareAsync.mock.calls.map(([uri]: [string]) => uri);
    expect(uris[0]).not.toBe(uris[1]);
    const written = new Map<string, string>(FileSystem.writeAsStringAsync.mock.calls);
    for (const [index, route] of routes.entries()) {
      expect(uris[index].split('/').pop()).toBe(name);
      const content = written.get(uris[index]);
      expect(content).toBe(route.content);
      const points = parseRouteFilePreview(content!, format).linePoints.map(point => point.coord);
      expect(points).toEqual(['50,19', index === 0 ? '51,20' : '52,20', '53,21']);
    }
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
  });

  it.each(['android', 'ios'] as const)('%s abandons a route invalidated during cache write', async os => {
    (Platform as { OS: string }).OS = os;
    let valid = true;
    FileSystem.writeAsStringAsync.mockImplementationOnce(async () => { valid = false; });
    await expect(saveRouteExportFile(file, 'Export', () => valid)).resolves.toBe(false);
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    const directory = FileSystem.makeDirectoryAsync.mock.calls[0][0];
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(directory, { idempotent: true });
  });

  it('queues generated exports behind originals and aborts outdated map handoffs before writing', async () => {
    (Platform as { OS: string }).OS = 'android';
    let finish!: () => void;
    let entered!: () => void;
    const opened = new Promise<void>(resolve => { entered = resolve; });
    Sharing.shareAsync.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; entered(); }));
    const first = downloadTravelRouteFile(11, { id: 1 });
    await opened;
    let current = true;
    const queued = saveRouteExportFile(file, 'Export', () => current);
    current = false;
    finish();
    await expect(first).resolves.toBe(true);
    await expect(queued).resolves.toBe(false);
    expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    expect(FileSystem.writeAsStringAsync).not.toHaveBeenCalledWith(expect.any(String), file.content);
  });

  it.each(['owner', 'A-B-A', '401', 'write mark', 'unchanged', 'guest'])(
    'checks the initiating session of a two-argument Android export after waiting (%s)', async change => {
      (Platform as { OS: string }).OS = 'android';
      mockOwner = change === 'guest' ? null : '41';
      let finish!: () => void;
      let entered!: () => void;
      const opened = new Promise<void>(resolve => { entered = resolve; });
      Sharing.shareAsync.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; entered(); }));
      const first = saveRouteExportFile({ ...file, content: 'first' }, 'Save');
      await opened;
      const queued = saveRouteExportFile(file, 'Export');
      if (change === 'owner') mockOwner = '42';
      if (change === 'A-B-A') {
        mockOwner = '42';
        beginAuthPublication().finish(true);
        mockOwner = '41';
        beginAuthPublication().finish(true);
      }
      // A 401 can bump the generation independently of mark and revision.
      if (change === '401') mockGeneration++;
      if (change === 'write mark') mockWriteMark++;
      finish();
      const valid = change === 'unchanged' || change === 'guest';
      await expect(queued).resolves.toBe(valid);
      await expect(first).resolves.toBe(valid);
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(valid ? 2 : 1);
      expect(FileSystem.makeDirectoryAsync).toHaveBeenCalledTimes(valid ? 2 : 1);
      expect(FileSystem.writeAsStringAsync.mock.calls.some(([, text]: [string, string]) => text === file.content)).toBe(valid);
      expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
    },
  );

  it('declines unverified sessions even when publication completes before the queue runs', async () => {
    (Platform as { OS: string }).OS = 'android';
    mockAuthReady = false;
    const unready = saveRouteExportFile(file);
    mockAuthReady = true;
    const auth = beginAuthPublication('verification');
    const blocked = saveRouteExportFile(file);
    auth.finish(true);
    await expect(unready).resolves.toBe(false);
    await expect(blocked).resolves.toBe(false);
    expect(FileSystem.makeDirectoryAsync).not.toHaveBeenCalled();
    expect(FileSystem.writeAsStringAsync).not.toHaveBeenCalled();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it.each(['ios', 'android'] as const)('%s invalidates a generated file on session reset during write', async os => {
    (Platform as { OS: string }).OS = os;
    mockOwner = '41';
    mockGeneration = 7;
    FileSystem.writeAsStringAsync.mockImplementationOnce(async () => { mockGeneration = 0; });
    await expect(saveRouteExportFile(file, 'Save')).resolves.toBe(false);
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(FileSystem.makeDirectoryAsync.mock.calls[0][0], { idempotent: true });
  });

  it('ios cleans only the current directory after the chooser returns', async () => {
    (Platform as { OS: string }).OS = 'ios';
    Sharing.shareAsync.mockImplementationOnce(async () => {
      expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
    });
    await expect(saveRouteExportFile(file)).resolves.toBe(true);
    const uri = Sharing.shareAsync.mock.calls[0][0];
    const directory = uri.slice(0, uri.lastIndexOf('/') + 1);
    expect(directory).toMatch(/^file:\/\/\/cache\/metravel-route-[a-f0-9-]+\/$/);
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(directory, { idempotent: true });
  });
});
