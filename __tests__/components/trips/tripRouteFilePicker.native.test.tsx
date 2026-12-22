import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

import TripRouteFilePicker from '@/components/trips/planning/TripRouteFilePicker';

jest.mock('@expo/vector-icons/Feather', () => () => null);
jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({ isHydrated: true, isMobile: true }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({ text: '#111111' }),
}));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  EncodingType: { UTF8: 'utf8' },
  readAsStringAsync: jest.fn(),
  makeDirectoryAsync: jest.fn().mockResolvedValue(undefined),
  copyAsync: jest.fn().mockResolvedValue(undefined),
  deleteAsync: jest.fn().mockResolvedValue(undefined),
}));

const DocumentPicker = require('expo-document-picker') as { getDocumentAsync: jest.Mock };
const FileSystem = require('expo-file-system/legacy') as {
  readAsStringAsync: jest.Mock;
  makeDirectoryAsync: jest.Mock;
  copyAsync: jest.Mock;
  deleteAsync: jest.Mock;
};

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
};

const asset = (name: string, size = 42) => ({
  uri: `file:///cache/${name}`,
  name,
  size,
  mimeType: 'application/gpx+xml',
});

const renderPicker = async () => {
  const props = {
    label: 'Load track (GPX/KML)',
    maxBytes: 100,
    onPicked: jest.fn(),
    onError: jest.fn(),
    onBusyChange: jest.fn(),
  };
  return { ...await render(<TripRouteFilePicker {...props} />), props };
};

describe('TripRouteFilePicker native adapter', () => {
  // #1789: icon-only импорт был непонятен; #2053: короткое «Импорт» в сжатом ряду
  // обрезалось до «И…». На телефоне видна полная подпись действия — та же, что
  // и доступное имя; перевод подписи делает панель импорта (`useTranslation`).
  it('keeps the full import label visible on a phone', async () => {
    const { getByText, getByLabelText, queryByText, props } = await renderPicker();

    expect(getByText(props.label)).toBeTruthy();
    expect(getByLabelText(props.label)).toBeTruthy();
    expect(queryByText('Импорт')).toBeNull();
  });

  it('stretches the import across the row when asked to fill it', async () => {
    const { getByTestId } = await render(
      <TripRouteFilePicker
        label="Load track (GPX/KML)"
        maxBytes={100}
        onPicked={jest.fn()}
        onError={jest.fn()}
        fill
      />,
    );

    // #5313: заполняющая кнопка растягивается на ряд и сжимается до самого длинного слова.
    expect(StyleSheet.flatten(getByTestId('trip-route-import-picker').props.style)).toMatchObject({
      flexGrow: 1,
      flexShrink: 1,
      maxWidth: '100%',
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    FileSystem.readAsStringAsync.mockResolvedValue('<gpx />');
    FileSystem.makeDirectoryAsync.mockResolvedValue(undefined);
    FileSystem.copyAsync.mockResolvedValue(undefined);
    FileSystem.deleteAsync.mockResolvedValue(undefined);
  });

  it('reads the selected cache copy, returns normalized text, and deletes the copy', async () => {
    DocumentPicker.getDocumentAsync.mockResolvedValue({
      canceled: false,
      assets: [asset('weekend.gpx')],
    });
    const { getByTestId, props } = await renderPicker();

    await fireEvent.press(getByTestId('trip-route-import-picker'));

    await waitFor(() => expect(props.onPicked).toHaveBeenCalledWith({
      name: 'weekend.gpx',
      size: 42,
      text: '<gpx />',
      upload: {
        kind: 'native',
        uri: expect.stringMatching(/^file:\/\/\/cache\/trip-route-import\/\d+-\d+-weekend\.gpx$/),
        name: 'weekend.gpx',
        mimeType: 'application/gpx+xml',
      },
    }));
    expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledWith(expect.objectContaining({
      copyToCacheDirectory: true,
      multiple: false,
    }));
    expect(FileSystem.readAsStringAsync).toHaveBeenCalledWith(
      'file:///cache/weekend.gpx',
      { encoding: 'utf8' },
    );
    expect(FileSystem.makeDirectoryAsync).toHaveBeenCalledWith(
      'file:///cache/trip-route-import/',
      { intermediates: true },
    );
    expect(FileSystem.copyAsync).toHaveBeenCalledWith({
      from: 'file:///cache/weekend.gpx',
      to: expect.stringMatching(/^file:\/\/\/cache\/trip-route-import\/\d+-\d+-weekend\.gpx$/),
    });
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(
      'file:///cache/weekend.gpx',
      { idempotent: true },
    );
    expect(props.onBusyChange.mock.calls).toEqual([[true], [false]]);
  });

  it('keeps same-name selections in distinct retained cache files', async () => {
    DocumentPicker.getDocumentAsync.mockResolvedValue({
      canceled: false,
      assets: [asset('weekend.gpx')],
    });
    const { getByTestId, props } = await renderPicker();

    await fireEvent.press(getByTestId('trip-route-import-picker'));
    await waitFor(() => expect(props.onPicked).toHaveBeenCalledTimes(1));
    await fireEvent.press(getByTestId('trip-route-import-picker'));
    await waitFor(() => expect(props.onPicked).toHaveBeenCalledTimes(2));

    const targets = FileSystem.copyAsync.mock.calls.map(([copy]) => copy.to);
    expect(targets).toHaveLength(2);
    expect(targets[0]).not.toBe(targets[1]);
  });

  it('leaves callbacks untouched when the chooser is cancelled', async () => {
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: true, assets: null });
    const { getByTestId, props } = await renderPicker();

    await fireEvent.press(getByTestId('trip-route-import-picker'));
    await act(async () => undefined);

    expect(props.onPicked).not.toHaveBeenCalled();
    expect(props.onError).not.toHaveBeenCalled();
    expect(props.onBusyChange).not.toHaveBeenCalled();
    expect(FileSystem.readAsStringAsync).not.toHaveBeenCalled();
  });

  it('rejects an oversized cache copy before reading and still removes it', async () => {
    DocumentPicker.getDocumentAsync.mockResolvedValue({
      canceled: false,
      assets: [asset('huge.gpx', 101)],
    });
    const { getByTestId, props } = await renderPicker();

    await fireEvent.press(getByTestId('trip-route-import-picker'));

    await waitFor(() => expect(props.onError).toHaveBeenCalledWith('tooLarge'));
    expect(FileSystem.readAsStringAsync).not.toHaveBeenCalled();
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(
      'file:///cache/huge.gpx',
      { idempotent: true },
    );
    expect(props.onPicked).not.toHaveBeenCalled();
  });

  it('ignores a stale picker result but still cleans its cache copy', async () => {
    const firstPick = deferred<unknown>();
    const secondPick = deferred<unknown>();
    DocumentPicker.getDocumentAsync
      .mockImplementationOnce(() => firstPick.promise)
      .mockImplementationOnce(() => secondPick.promise);
    const { getByTestId, props } = await renderPicker();

    await fireEvent.press(getByTestId('trip-route-import-picker'));
    await fireEvent.press(getByTestId('trip-route-import-picker'));

    await act(async () => {
      secondPick.resolve({ canceled: false, assets: [asset('new.kml')] });
      await secondPick.promise;
    });
    await waitFor(() => expect(props.onPicked).toHaveBeenCalledTimes(1));

    await act(async () => {
      firstPick.resolve({ canceled: false, assets: [asset('old.gpx')] });
      await firstPick.promise;
    });
    await waitFor(() => expect(FileSystem.deleteAsync).toHaveBeenCalledWith(
      'file:///cache/old.gpx',
      { idempotent: true },
    ));

    expect(props.onPicked).toHaveBeenCalledWith(expect.objectContaining({ name: 'new.kml' }));
    expect(props.onPicked).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'old.gpx' }));
  });
});
