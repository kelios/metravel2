import * as ImagePicker from 'expo-image-picker';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';

import ImageGalleryComponentIOS from '@/components/travel/ImageGalleryComponent';
import { uploadImage, deleteImage } from '@/api/misc';
import { ThemeContext } from '@/hooks/useTheme';
import { MODERN_MATTE_PALETTE_DARK } from '@/constants/modernMattePalette';

let mockSession: string | null = 'owner-A';
jest.mock('@/utils/catalogMatchScope', () => ({
  getCatalogMatchScopeKey: () => mockSession,
  getNoCatalogMatchScope: () => null,
  subscribeCatalogMatchScope: () => () => {},
}));

jest.mock('expo-image-picker', () => {
  return {
    __esModule: true,
    MediaTypeOptions: { Images: 'Images' },
    requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
    requestCameraPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
    launchImageLibraryAsync: jest.fn(async () => ({
      canceled: false,
      assets: [{ uri: 'file:///test.jpg' }],
    })),
    launchCameraAsync: jest.fn(async () => ({
      canceled: false,
      assets: [{ uri: 'file:///camera.jpg' }],
    })),
  };
});

jest.mock('@/api/misc', () => ({
  __esModule: true,
  uploadImage: jest.fn(),
  deleteImage: jest.fn(),
  reorderGallery: jest.fn(async () => ({ gallery: [] })),
}));

jest.mock('@/utils/toast', () => ({
  __esModule: true,
  showToast: jest.fn(async () => undefined),
}));

jest.mock('@/components/ui/ConfirmDialog', () => {
  const React = require('react');
  const { View, Text, Pressable } = require('react-native');
  return {
    __esModule: true,
    default: ({ visible, title, message, onConfirm, onClose }: any) => {
      if (!visible) return null;
      return (
        <View testID="confirm-dialog">
          <Text>{title}</Text>
          <Text>{message}</Text>
          <Pressable testID="confirm-dialog.confirm" onPress={onConfirm}>
            <Text>confirm</Text>
          </Pressable>
          <Pressable testID="confirm-dialog.close" onPress={onClose}>
            <Text>close</Text>
          </Pressable>
        </View>
      );
    },
  };
});

describe('ImageGalleryComponent.ios', () => {
  beforeEach(() => {
    mockSession = 'owner-A';
    jest.clearAllMocks();
  });

  it('renders touch-first gallery and camera actions without drag-and-drop copy', async () => {
    const screen = await render(
      <ImageGalleryComponentIOS
        collection="gallery"
        idTravel="123"
        initialImages={[]}
      />
    );

    expect(screen.getByTestId('gallery-ios.pick')).toBeTruthy();
    expect(screen.getByText('Выбрать из галереи')).toBeTruthy();
    expect(screen.getByTestId('gallery-ios.camera')).toBeTruthy();
    expect(screen.getByText('Сделать фото')).toBeTruthy();
    expect(screen.queryByText(/Перетащ/)).toBeNull();
  });

  it.each(['denied', 'limited'])('uses selected photo URI even if broad library access is %s', async (status) => {
    (ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock).mockResolvedValueOnce({ status, granted: false });
    (uploadImage as jest.Mock).mockResolvedValueOnce({ id: 101, url: '/uploads/selected.jpg' });
    const { getByTestId } = await render(<ImageGalleryComponentIOS collection="gallery" idTravel="123" initialImages={[]} />);
    await fireEvent.press(getByTestId('gallery-ios.pick'));
    await waitFor(() => {
      expect(ImagePicker.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
      expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
      expect(uploadImage).toHaveBeenCalledTimes(1);
    });
    (ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock).mockReset().mockResolvedValue({ status: 'granted', granted: true });
  });

  it('still requires camera permission on the separate camera action', async () => {
    (ImagePicker.requestCameraPermissionsAsync as jest.Mock).mockResolvedValueOnce({ status: 'denied', granted: false });
    const { getByTestId } = await render(<ImageGalleryComponentIOS collection="gallery" idTravel="123" initialImages={[]} />);
    await fireEvent.press(getByTestId('gallery-ios.camera'));
    await waitFor(() => expect(ImagePicker.requestCameraPermissionsAsync).toHaveBeenCalledTimes(1));
    expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
    expect(uploadImage).not.toHaveBeenCalled();
  });

  it('leaves the gallery unchanged when system picker is cancelled', async () => {
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({ canceled: true, assets: null });
    const { getByTestId } = await render(<ImageGalleryComponentIOS collection="gallery" idTravel="123" initialImages={[]} />);
    await fireEvent.press(getByTestId('gallery-ios.pick'));
    await waitFor(() => expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1));
    expect(uploadImage).not.toHaveBeenCalled();
  });

  it('calls onChange after uploading images', async () => {
    (uploadImage as jest.Mock).mockResolvedValue({ id: 101, url: '/uploads/a.jpg' });

    const onChange = jest.fn();

    const { getByTestId } = await render(
      <ImageGalleryComponentIOS
        collection="gallery"
        idTravel="123"
        initialImages={[]}
        onChange={onChange}
      />
    );

    await act(async () => {
      await fireEvent.press(getByTestId('gallery-ios.pick'));
    });

    await waitFor(() => {
      expect(uploadImage).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith([
        expect.objectContaining({ id: '101', url: expect.stringContaining('/uploads/a.jpg') }),
      ]);
    });
  });

  it.each([{ ok: true }, { url: '' }, { url: 'javascript:bad' }, { ok: false, url: '/photo.jpg' }, null])(
    'reports only the confirmed second photo, keeps the warning and never replays %j', async response => {
      const onChange = jest.fn();
      (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({ canceled: false,
        assets: [{ uri: 'file:///one.jpg' }, { uri: 'file:///two.jpg' }] });
      (uploadImage as jest.Mock).mockResolvedValueOnce(response)
        .mockResolvedValueOnce({ data: { id: 2, url: '/two.jpg', caption: 'two' } });
      const screen = await render(<ImageGalleryComponentIOS collection="gallery" idTravel="42" initialImages={[]} onChange={onChange} />);
      await fireEvent.press(screen.getByTestId('gallery-ios.pick'));
      await waitFor(() => expect(onChange).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: '2', url: expect.stringContaining('/two.jpg'), caption: 'two' }),
      ]));
      await screen.rerender(<ImageGalleryComponentIOS collection="gallery" idTravel="42" initialImages={onChange.mock.calls.at(-1)[0]} onChange={onChange} />);
      expect(screen.getByText('Загружено 1 из 10')).toBeTruthy();
      expect(screen.getByText(/не добавить фото дважды/)).toBeTruthy();
      expect(screen.queryByTestId('gallery-upload-retry')).toBeNull();
      await fireEvent.press(screen.getByTestId('gallery-upload-dismiss'));
      expect(screen.queryByTestId('gallery-upload-failure')).toBeNull();
      expect(uploadImage).toHaveBeenCalledTimes(2);
      expect(deleteImage).not.toHaveBeenCalled();
    });

  it('offers replacement without creating a note for an empty picker asset', async () => {
    jest.requireMock('expo-image-manipulator').manipulateAsync.mockRejectedValueOnce(new Error('Cannot decode'));
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({
      canceled: false, assets: [{ uri: 'file:///empty.jpg', fileSize: 0 }],
    });
    const resolveTravelId = jest.fn(async () => '42');
    const screen = await render(
      <ImageGalleryComponentIOS collection="gallery" idTravel="" resolveTravelId={resolveTravelId} initialImages={[]} />,
    );
    await fireEvent.press(screen.getByTestId('gallery-ios.pick'));
    expect(resolveTravelId).not.toHaveBeenCalled();
    expect(uploadImage).not.toHaveBeenCalled();
    expect(await screen.findByTestId('gallery-upload-replace')).toBeTruthy();
  });

  it('uses the decoded image when the Android provider reports zero bytes', async () => {
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({
      canceled: false, assets: [{ uri: 'file:///source.jpg', fileSize: 0 }],
    });
    const screen = await render(<ImageGalleryComponentIOS collection="gallery" idTravel="42" initialImages={[]} />);
    await fireEvent.press(screen.getByTestId('gallery-ios.pick'));
    expect(uploadImage).toHaveBeenCalledTimes(1);
  });

  it('does not save a new note if compression rejects the only photo', async () => {
    const compress = jest.spyOn(require('@/utils/imageCompressor'), 'compressTravelPhoto')
      .mockRejectedValueOnce(new Error('unreadable'));
    const resolveTravelId = jest.fn(async () => '42');
    try {
      const screen = await render(
        <ImageGalleryComponentIOS collection="gallery" idTravel="" resolveTravelId={resolveTravelId} initialImages={[]} />,
      );
      await fireEvent.press(screen.getByTestId('gallery-ios.pick'));
      expect(await screen.findByTestId('gallery-upload-replace')).toBeTruthy();
      expect(resolveTravelId).not.toHaveBeenCalled();
      expect(uploadImage).not.toHaveBeenCalled();
    } finally { compress.mockRestore(); }
  });

  it('retries just the rejected asset even at the limit and preserves its slot', async () => {
    const onChange = jest.fn();
    const append = jest.spyOn(FormData.prototype, 'append');
    try {
      (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({ canceled: false,
        assets: ['one', 'two', 'three'].map(name => ({ uri: 'file:///' + name + '.jpg' })) });
      (uploadImage as jest.Mock).mockResolvedValueOnce({ id: 1, url: '/one.jpg' })
        .mockRejectedValueOnce({ status: 429 }).mockResolvedValueOnce({ id: 3, url: '/three.jpg' })
        .mockResolvedValueOnce({ id: 2, url: '/two.jpg' });
      const screen = await render(<ImageGalleryComponentIOS collection="gallery" idTravel="42" initialImages={[]} maxImages={3} onChange={onChange} />);
      await fireEvent.press(screen.getByTestId('gallery-ios.pick'));
      const press = (await screen.findByTestId('gallery-upload-retry')).props.onPress;
      await act(async () => { press(); press(); });
      await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(4));
      expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
      expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(expect.objectContaining({
        allowsMultipleSelection: true, orderedSelection: true, selectionLimit: 3,
      }));
      expect(uploadImage).toHaveBeenLastCalledWith(expect.anything(), expect.any(Function),
        { isCurrent: expect.any(Function), onDispatch: expect.any(Function) }, 'strict');
      expect(append.mock.calls.filter(([name]) => name === 'file').map(([, value]) => value))
        .toEqual(['one', 'two', 'three', 'two'].map(name => expect.objectContaining({ uri: 'file:///' + name + '.jpg' })));
      expect(onChange.mock.calls.at(-1)[0].map((item: { id: string }) => item.id)).toEqual(['1', '2', '3']);
      expect(screen.getByText('Загружено 3 из 3')).toBeTruthy();
    } finally { append.mockRestore(); }
  });

  it('replaces an invalid file only after explicit selection, keeping the error on cancel', async () => {
    (uploadImage as jest.Mock).mockRejectedValueOnce({ status: 422 }).mockResolvedValueOnce({ id: 3, url: '/ok.jpg' });
    const screen = await render(<ImageGalleryComponentIOS collection="gallery" idTravel="42" initialImages={[]} maxImages={1} />);
    await fireEvent.press(screen.getByTestId('gallery-ios.pick'));
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({ canceled: true, assets: null });
    await fireEvent.press(await screen.findByTestId('gallery-upload-replace'));
    expect(screen.queryByTestId('gallery-upload-retry')).toBeNull();
    expect(uploadImage).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('gallery-upload-replace'));
    expect(await screen.findByTestId('gallery-ios.delete:3')).toBeTruthy();
    expect(uploadImage).toHaveBeenCalledTimes(2);
  });

  it('retires the in-flight response and remaining files on credential rotation', async () => {
    const onChange = jest.fn();
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({ canceled: false,
      assets: [{ uri: 'file:///one.jpg' }, { uri: 'file:///two.jpg' }] });
    (uploadImage as jest.Mock).mockImplementationOnce(async (_data, _progress, scope) => {
      expect(scope.isCurrent()).toBe(true);
      scope.onDispatch();
      mockSession = 'owner-A-new-session';
      expect(scope.isCurrent()).toBe(false);
      return { id: 1, url: '/stale.jpg' };
    });
    const screen = await render(<ImageGalleryComponentIOS collection="gallery" idTravel="42" initialImages={[]} onChange={onChange} />);
    await fireEvent.press(screen.getByTestId('gallery-ios.pick'));
    await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(1));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('deletes by backend id and updates onChange; does not call deleteImage for non-numeric ids', async () => {
    const onChange = jest.fn();

    const { getByTestId, queryByTestId } = await render(
      <ImageGalleryComponentIOS
        collection="gallery"
        idTravel="123"
        initialImages={[
          { id: '123', url: '/uploads/server.jpg' },
          { id: 'legacy-0', url: '/uploads/local.jpg' },
        ]}
        onChange={onChange}
      />
    );

    // Wait for initial onChange
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith([
        expect.objectContaining({ id: '123', url: expect.stringContaining('/uploads/server.jpg') }),
        expect.objectContaining({ id: 'legacy-0', url: expect.stringContaining('/uploads/local.jpg') }),
      ]);
    });

    expect(getByTestId('gallery-ios.delete:123').props.accessibilityLabel).toBe('Удалить фото');
    // Delete server image: should call delete API and remove from list
    await fireEvent.press(getByTestId('gallery-ios.delete:123'));
    await waitFor(() => {
      expect(queryByTestId('confirm-dialog')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('confirm-dialog.confirm'));

    await waitFor(() => {
      expect(deleteImage).toHaveBeenCalledWith('123');
    });

    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: 'legacy-0', url: expect.stringContaining('/uploads/local.jpg') }),
      ]);
    });

    // Delete legacy image: should not call delete API
    await fireEvent.press(getByTestId('gallery-ios.delete:legacy-0'));
    await waitFor(() => {
      expect(queryByTestId('confirm-dialog')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('confirm-dialog.confirm'));

    await waitFor(() => {
      expect(deleteImage).toHaveBeenCalledTimes(1);
    });

    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith([]);
    });
  });

  it('uses the media-overlay text token for active move arrows in dark theme', async () => {
    const { getByTestId } = await render(
      <ThemeContext.Provider
        value={{ theme: 'dark', isDark: true, setTheme: jest.fn(), toggleTheme: jest.fn() }}
      >
        <ImageGalleryComponentIOS
          collection="gallery"
          idTravel="123"
          initialImages={[
            { id: '1', url: '/uploads/first.jpg' },
            { id: '2', url: '/uploads/second.jpg' },
          ]}
        />
      </ThemeContext.Provider>
    );

    expect(getByTestId('gallery-ios.move-right-icon:1').props.color).toBe(
      MODERN_MATTE_PALETTE_DARK.textOnDark,
    );
    expect(getByTestId('gallery-ios.move-left-icon:2').props.color).toBe(
      MODERN_MATTE_PALETTE_DARK.textOnDark,
    );
  });

  describe('order of photos is saved from the app (#3215)', () => {
    const { Platform } = require('react-native');
    const { reorderGallery } = jest.requireMock('@/api/misc') as { reorderGallery: jest.Mock };
    const { showToast } = jest.requireMock('@/utils/toast') as { showToast: jest.Mock };
    const originalOS = Platform.OS;
    // Android ships the iOS implementation through this entry.
    const AndroidGallery = require('@/components/travel/ImageGalleryComponent.android').default;
    const initialImages = [
      { id: '1', url: '/uploads/first.jpg' },
      { id: '2', url: '/uploads/second.jpg' },
      { id: '3', url: '/uploads/third.jpg' },
    ];

    beforeEach(() => {
      Object.defineProperty(Platform, 'OS', { value: 'android' });
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
      Object.defineProperty(Platform, 'OS', { value: originalOS });
    });

    const lastReportedIds = (onChange: jest.Mock) =>
      (onChange.mock.calls.at(-1)?.[0] ?? []).map((item: { id: string }) => item.id);

    it.each(['temp-photo', '9007199254740993'])('blocks the whole PATCH for unreliable id %s', async id => {
      const onChange = jest.fn();
      const items = [initialImages[0], { id, url: '/gallery/123/b.jpg?id=42' }, initialImages[2]];
      const screen = await render(
        <AndroidGallery collection="gallery" idTravel="123" initialImages={items} onChange={onChange} />,
      );
      await fireEvent.press(screen.getByTestId('gallery-ios.move-right:1'));
      await act(async () => { jest.advanceTimersByTime(700); });
      expect(reorderGallery).not.toHaveBeenCalled();
      expect(lastReportedIds(onChange)).toEqual(['1', id, '3']);
      expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
        text2: expect.stringContaining('Порядок фото не сохранён'),
      }));
    });

    it('does not flush the old order on session rotation', async () => {
      const gallery = () => <AndroidGallery collection="gallery" idTravel="123" initialImages={initialImages} />;
      const screen = await render(gallery());
      await fireEvent.press(screen.getByTestId('gallery-ios.move-right:1'));
      mockSession = 'owner-B';
      await screen.rerender(gallery());
      await act(async () => { jest.advanceTimersByTime(700); });
      expect(reorderGallery).not.toHaveBeenCalled();
    });

    it('sends the new order once after the moves settle', async () => {
      const onChange = jest.fn();
      const screen = await render(
        <AndroidGallery collection="gallery" idTravel="123" initialImages={initialImages} onChange={onChange} />,
      );

      await fireEvent.press(screen.getByTestId('gallery-ios.move-right:1'));
      await fireEvent.press(screen.getByTestId('gallery-ios.move-right:1'));
      expect(reorderGallery).not.toHaveBeenCalled();

      await act(async () => {
        jest.advanceTimersByTime(700);
      });

      expect(reorderGallery).toHaveBeenCalledTimes(1);
      expect(reorderGallery).toHaveBeenCalledWith(123, ['2', '3', '1'], expect.any(AbortSignal));
      expect(lastReportedIds(onChange)).toEqual(['2', '3', '1']);
    });

    it('returns the previous order and tells the author when the server rejects it', async () => {
      reorderGallery.mockRejectedValueOnce(new Error('offline'));
      const onChange = jest.fn();
      const screen = await render(
        <AndroidGallery collection="gallery" idTravel="123" initialImages={initialImages} onChange={onChange} />,
      );

      await fireEvent.press(screen.getByTestId('gallery-ios.move-left:2'));
      expect(lastReportedIds(onChange)).toEqual(['2', '1', '3']);

      await act(async () => {
        jest.advanceTimersByTime(700);
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(lastReportedIds(onChange)).toEqual(['1', '2', '3']);
      expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
    });
  });
});
