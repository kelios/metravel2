/** @jest-environment-options {"url": "http://localhost:8081/travel/42"} */
// jsdom 26: window.location неподменяем (#2735) — детерминированный origin задаётся URL окружения.
import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClientContext } from '@tanstack/react-query';

import ImageGalleryComponent from '@/components/travel/ImageGalleryComponent.web';
import GallerySection from '@/components/travel/GallerySection';
import type { GalleryValueItem } from '@/components/travel/gallery/types';

jest.mock('@/components/travel/ImageGalleryComponent', () => jest.requireActual('@/components/travel/ImageGalleryComponent.web'));
import {
  createGalleryStyles,
  createMobileWebStaticFrostStyle,
} from '@/components/travel/gallery/styles';
import { ThemeContext } from '@/hooks/useTheme';
import {
  MODERN_MATTE_BOX_SHADOWS,
  MODERN_MATTE_PALETTE,
  MODERN_MATTE_PALETTE_DARK,
  MODERN_MATTE_SHADOWS,
} from '@/constants/modernMattePalette';

jest.mock('@/components/ui/OptimizedImage', () => {
  const React = require('react');
  const { Image } = require('react-native');
  const fired = new Set();

  return ({ source, onError, onLoad }: any) => {
    const uri = source?.uri;

    React.useEffect(() => {
      if (!uri) return;
      const key = String(uri);
      if (fired.has(key)) return;
      fired.add(key);

      if (key.includes('/404')) {
        onError?.();
      } else {
        onLoad?.();
      }
    }, [uri, onError, onLoad]);

    return React.createElement(Image, {
      testID: 'gallery-image',
      accessibilityLabel: 'Gallery image',
      source,
    });
  };
});

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true })),
  MediaTypeOptions: {},
  PermissionStatus: { GRANTED: 'granted' },
}));

jest.mock('react-dropzone', () => {
  const dropMock = {
    rootProps: {},
    tabIndex: undefined,
    onDrop: (_files: any) => {},
    accept: undefined,
    open: jest.fn(),
    options: undefined as any,
  };
  return {
    useDropzone: (opts: any) => {
      dropMock.onDrop = opts.onDrop;
      dropMock.accept = opts.accept;
      dropMock.options = opts;
      return {
        getRootProps: () => ({ tabIndex: -1 }),
        getInputProps: () => ({ accept: opts.accept, multiple: opts.multiple }),
        isDragActive: false,
        open: dropMock.open,
        onDrop: opts.onDrop,
      };
    },
    __dropMock: dropMock,
  };
});

jest.mock('@/utils/webImageUpload', () => {
  const prepareWebImageFileForUpload = jest.fn(async (file: File) => file);
  return {
    __esModule: true,
    prepareWebImageFileForUpload,
    __mocks: { prepareWebImageFileForUpload },
  };
});

jest.mock('@/utils/toast', () => ({
  __esModule: true,
  showToast: jest.fn(async () => undefined),
  showToastMessage: jest.fn(async () => undefined),
}));

jest.mock('@/api/travelDetailsQueries', () => ({ fetchTravel: jest.fn() }));
const fetchTravelMock = jest.requireMock('@/api/travelDetailsQueries').fetchTravel as jest.Mock;

jest.mock('@/api/misc', () => {
  const uploadImageMock = jest.fn(async () => ({ id: 'uploaded-1', url: '/uploaded.jpg' }));
  const deleteImageMock = jest.fn(async () => undefined);
  const reorderGalleryMock = jest.fn(async () => ({ gallery: [] }));
  const updateGalleryCaptionMock = jest.fn(async (_id: string, caption: string) => ({ id: 1, caption }));
  return {
    __esModule: true,
    uploadImage: uploadImageMock,
    deleteImage: deleteImageMock,
    reorderGallery: reorderGalleryMock,
    updateGalleryCaption: updateGalleryCaptionMock,
    __mocks: { uploadImageMock, deleteImageMock, reorderGalleryMock, updateGalleryCaptionMock },
  };
});

const { __mocks } = jest.requireMock('@/api/misc') as any;
const uploadImageMock = __mocks.uploadImageMock as jest.Mock;
const deleteImageMock = __mocks.deleteImageMock as jest.Mock;
const reorderGalleryMock = __mocks.reorderGalleryMock as jest.Mock;
const updateGalleryCaptionMock = __mocks.updateGalleryCaptionMock as jest.Mock;
const { __mocks: webImageUploadMocks } = jest.requireMock('@/utils/webImageUpload') as any;
const prepareWebImageFileForUploadMock = webImageUploadMocks.prepareWebImageFileForUpload as jest.Mock;

// #3214: удаление спрашивает через настоящий confirmAction → confirmDialogStore.
// Хост ниже — тестовая замена ConfirmDialogHost (тот грузит диалог лениво), с теми
// же testID, что прежний локальный ConfirmDialog галереи.
const TestConfirmHost = ({ children }: { children?: React.ReactNode }) => {
  const store = require('@/components/ui/confirmDialogStore');
  const { View, TouchableOpacity, Text } = require('react-native');
  const request = React.useSyncExternalStore(store.subscribeConfirmDialog, store.getConfirmDialogRequest);
  return (
    <>
      {children}
      {request ? (
        <View>
          <TouchableOpacity testID="confirm-delete" onPress={() => store.resolveConfirmDialog(true)}>
            <Text>confirm</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="cancel-delete" onPress={() => store.resolveConfirmDialog(false)}>
            <Text>cancel</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </>
  );
};

const renderSafe = async (ui: React.ReactElement) => {
  try {
    return await render(ui, { wrapper: TestConfirmHost });
  } catch (e) {
    console.error('renderSafe error:', e);
    throw e;
  }
};

const runDrop = async (files: File[]) => {
  const { __dropMock } = jest.requireMock('react-dropzone') as any;
  await act(async () => {
    await __dropMock.onDrop(files);
  });
};

const runDropNoWait = async (files: File[]) => {
  const { __dropMock } = jest.requireMock('react-dropzone') as any;
  await act(() => {
    // Intentionally do not await onDrop; some tests keep upload promise pending.
    __dropMock.onDrop(files);
  });
};

// Real GallerySection normalizes the form gallery back to id/url/caption,
// intentionally dropping local UI identity just like the wizard/note flows.
const ControlledGallery = ({ initial = [], report }: { initial?: GalleryValueItem[]; report: jest.Mock }) => {
  const [images, setImages] = React.useState(initial);
  const onChange = React.useCallback((items: GalleryValueItem[]) => {
    const next = items.map(({ id, url, caption }) => ({ id, url, caption }));
    report(next);
    setImages(prev => JSON.stringify(prev) === JSON.stringify(next) ? prev : next);
  }, [report]);
  return <GallerySection images={images} travelId={42} onChange={onChange} />;
};

describe('ImageGalleryComponent.web', () => {
  const originalPlatform = Platform.OS;
  const originalCreateObjectURL = URL.createObjectURL;

  beforeAll(() => {
    Object.defineProperty(Platform, 'OS', { value: 'web' });
    URL.createObjectURL = jest.fn(() => 'blob://preview');
    process.env.EXPO_PUBLIC_API_URL = 'https://example.test/api';
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalPlatform });
    URL.createObjectURL = originalCreateObjectURL;
  });

  beforeEach(() => {
    jest.useRealTimers();
    fetchTravelMock.mockReset();
    uploadImageMock.mockClear();
    deleteImageMock.mockClear();
    reorderGalleryMock.mockClear();
    updateGalleryCaptionMock.mockClear();
    prepareWebImageFileForUploadMock.mockClear();
    prepareWebImageFileForUploadMock.mockImplementation(async (file: File) => file);
    const { __dropMock } = jest.requireMock('react-dropzone') as any;
    __dropMock.open.mockClear();
  });

  it('uses touch-first gallery and camera actions on mobile web', async () => {
    const dimensionsSpy = jest
      .spyOn(require('@/hooks/useResponsive'), 'useResponsiveWidth')
      .mockReturnValue(390);

    try {
      // #1148: dropzone-контролы монтируются через React.lazy, а React 18
      // троттлит подмену фолбэк→контент (~300 мс). Ждём КОММИТ реального
      // контента — кнопка начинает держать open из useDropzone; проверка по
      // options срабатывала раньше коммита, и press попадал в inert-фолбэк.
      const { __dropMock } = jest.requireMock('react-dropzone') as any;
      __dropMock.options = undefined;

      const screen = await renderSafe(
        <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} />,
      );

      await waitFor(
        () => expect(screen.getByTestId('gallery-mobile-pick').props.onPress).toBe(__dropMock.open),
        { timeout: 2000 },
      );

      expect(screen.getByText('Выбрать из галереи')).toBeTruthy();
      expect(screen.getByText('Сделать фото')).toBeTruthy();
      expect(screen.queryByText('Перетащите сюда изображения')).toBeNull();
      expect(screen.queryByText('Перетащите файлы или нажмите на зону выше')).toBeNull();
      expect(screen.getByText('Используйте кнопки выше, чтобы выбрать или сделать фото')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('gallery-mobile-pick'));
      expect(__dropMock.open).toHaveBeenCalledTimes(1);
      expect(__dropMock.options).toEqual(expect.objectContaining({
        noClick: true,
        noKeyboard: true,
        noDrag: true,
      }));

      const cameraInput = screen.container.queryAll(node => node.type === "input", { includeSelf: true })
        .find((input: any) => input.props.capture === 'environment');
      expect(cameraInput?.props.accept).toBe('image/*');
    } finally {
      dimensionsSpy.mockRestore();
    }
  });

  it('keeps the drag-and-drop affordance on desktop web', async () => {
    const dimensionsSpy = jest
      .spyOn(require('@/hooks/useResponsive'), 'useResponsiveWidth')
      .mockReturnValue(1280);

    try {
      const screen = await renderSafe(
        <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} />,
      );

      expect(screen.getByText('Перетащите сюда изображения')).toBeTruthy();
      expect(screen.queryByText('Выбрать из галереи')).toBeNull();
      const { __dropMock } = jest.requireMock('react-dropzone') as any;
      expect(__dropMock.options).toEqual(expect.objectContaining({
        noClick: false,
        noKeyboard: false,
        noDrag: false,
      }));
    } finally {
      dimensionsSpy.mockRestore();
    }
  });

  it('renders initial images with absolute URLs and count', async () => {
    const { getByText, container: _hostContainer } = await renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[{ id: '1', url: '/relative.jpg' }]}
        maxImages={5}
      />,
    );

    expect(getByText(/Загружено/)).toBeTruthy();
    const image = _hostContainer.queryAll(node => node.type === "Image", { includeSelf: true })[0];
    expect(image).toBeTruthy();
  });

  it('shows initial images with delete buttons', async () => {
    const { getAllByTestId } = await renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[
          { id: '1', url: 'https://example.com/pic1.jpg' },
          { id: '2', url: 'https://example.com/pic2.jpg' },
          { id: '3', url: 'https://example.com/pic3.jpg' },
        ]}
        maxImages={5}
      />,
    );

    const images = getAllByTestId('gallery-image');
    expect(images.length).toBeGreaterThanOrEqual(3);
    const deleteButtons = getAllByTestId('delete-image-button');
    expect(deleteButtons.length).toBeGreaterThanOrEqual(3); // overlay + corner buttons
  });

  it('saves a place caption for each backend gallery image and reports it to the form', async () => {
    const onChange = jest.fn();
    const { getByTestId, getByText } = await renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[{ id: '41', url: 'https://example.com/pic1.jpg', caption: '' }]}
        maxImages={5}
        onChange={onChange}
      />,
    );

    const input = getByTestId('gallery-caption-input-41');
    await fireEvent.changeText(input, '  Мирский замок  ');
    await fireEvent(input, 'blur');

    await waitFor(() => {
      expect(updateGalleryCaptionMock).toHaveBeenCalledWith('41', 'Мирский замок');
      expect(getByText('Сохранено')).toBeTruthy();
      expect(onChange).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: '41', caption: 'Мирский замок' }),
      ]);
    });
  });

  it('does not call the caption API for a temporary image id', async () => {
    const { queryByTestId } = await renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[{ id: 'legacy-0', url: 'https://example.com/pic1.jpg', caption: '' }]}
        maxImages={5}
      />,
    );

    expect(queryByTestId('gallery-caption-input-legacy-0')).toBeNull();
    expect(updateGalleryCaptionMock).not.toHaveBeenCalled();
  });

  it('uploads files via dropzone and finalizes', async () => {
    const file = new File(['data'], 'test.jpg', { type: 'image/jpeg' });

    const { getByText, findAllByTestId } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} />,
    );

    await runDrop([file]);

    expect(getByText(/Загружено/)).toBeTruthy();

    const images = await findAllByTestId('gallery-image');
    expect(images.length).toBeGreaterThan(0);
  });

  it('creates the record on the first picked photo when there is no travel id yet (#2666)', async () => {
    const resolveTravelId = jest.fn(async () => '77');
    await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="" initialImages={[]} maxImages={10} resolveTravelId={resolveTravelId} />,
    );

    await runDrop([new File(['data'], 'note.jpg', { type: 'image/jpeg' })]);

    await waitFor(() => expect(uploadImageMock).toHaveBeenCalled());
    expect(resolveTravelId).toHaveBeenCalledTimes(1);
    expect((uploadImageMock.mock.calls[0][0] as FormData).get('id')).toBe('77');
  });

  it('does not upload when the record could not be created', async () => {
    const resolveTravelId = jest.fn(async () => null);
    const { findByText } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="" initialImages={[]} maxImages={10} resolveTravelId={resolveTravelId} />,
    );

    await runDrop([new File(['data'], 'note.jpg', { type: 'image/jpeg' })]);

    expect(await findByText(/Ошибка загрузки/)).toBeTruthy();
    expect(uploadImageMock).not.toHaveBeenCalled();
  });

  it('compresses oversized web gallery files instead of rejecting them before upload', async () => {
    const largeFile = new File([new Uint8Array(10 * 1024 * 1024 + 128)], 'large-trip-photo.jpg', {
      type: 'image/jpeg',
    });
    const compressedFile = new File(['compressed'], 'large-trip-photo.jpg', {
      type: 'image/jpeg',
    });

    prepareWebImageFileForUploadMock.mockResolvedValueOnce(compressedFile);

    await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} />,
    );

    await runDrop([largeFile]);

    await waitFor(() => {
      expect(uploadImageMock).toHaveBeenCalled();
    });

    expect(prepareWebImageFileForUploadMock).toHaveBeenCalledWith(largeFile);
    const formData = uploadImageMock.mock.calls[0][0] as FormData;
    expect(formData.get('file')).toBe(compressedFile);
  });

  it('registers HEIC and HEIF in the web dropzone accept list', async () => {
    await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} />,
    );

    const { __dropMock } = jest.requireMock('react-dropzone') as any;
    expect(__dropMock.accept).toEqual(
      expect.objectContaining({
        'image/*': expect.arrayContaining(['.heic', '.heif', '.heics', '.heifs']),
        'image/heic': expect.arrayContaining(['.heic']),
        'image/heif': expect.arrayContaining(['.heif']),
      }),
    );
  });

  it('keeps uploaded image visible even if in-flight placeholder is dropped by props sync', async () => {
    const file = new File(['data'], 'test.jpg', { type: 'image/jpeg' });

    // Make upload async so we can simulate a prop update that might reset state.
    let resolveUpload: ((value: any) => void) | null = null;
    uploadImageMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpload = resolve;
        }),
    );

    const { rerender, container: _hostContainer2 } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} />,
    );

    await runDropNoWait([file]);

    await waitFor(() => {
      expect(prepareWebImageFileForUploadMock).toHaveBeenCalledWith(file);
      expect(uploadImageMock).toHaveBeenCalled();
    });

    // Simulate a parent prop sync (e.g. wizard form re-renders with initialImages)
    // that previously could drop the uploading placeholders.
    await rerender(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} />,
    );

    // Now resolve upload; even if placeholder is gone, component must append the final item.
    await act(async () => {
      resolveUpload?.({ id: 'uploaded-1', url: '/uploaded.jpg' });
    });

    // Flush any queued microtasks/state updates after resolving the upload.
    await act(async () => {
      await Promise.resolve();
    });

    await waitFor(() => {
      const imgs = _hostContainer2.queryAll(node => node.type === "Image", { includeSelf: true });
      expect(imgs.length).toBeGreaterThan(0);
    });
  });

  it.each([true, false])('keeps the open upload dialog bound across the real GallerySection form round trip (confirm=%s)', async (confirmed) => {
    let finish!: (value: any) => void;
    uploadImageMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const report = jest.fn();
    const existing = { id: '970', url: 'https://example.com/retained-4760.jpg', caption: 'existing' };
    const { getByTestId, getAllByTestId, queryAllByTestId } = await renderSafe(
      <ControlledGallery initial={[existing]} report={report} />,
    );
    await waitFor(() => expect(queryAllByTestId('gallery-caption-input-970')).toHaveLength(1));
    await runDropNoWait([new File(['data'], 'dialog-4760.jpg', { type: 'image/jpeg' })]);
    await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1));
    await fireEvent.press(getAllByTestId('delete-image-button').at(-1)!);
    await act(async () => { finish({ id: '971', url: '/uploads/dialog-4760.jpg' }); });
    await waitFor(() => expect(report).toHaveBeenLastCalledWith(expect.arrayContaining([
      expect.objectContaining({ id: '970' }), expect.objectContaining({ id: '971' }),
    ])));
    await waitFor(() => expect(queryAllByTestId('gallery-caption-input-971')).toHaveLength(1));
    // Reorder with the dialog still open: delete is bound to the photo, not its index.
    await fireEvent.press(getAllByTestId('gallery-move-left-button').at(-1)!);
    expect(deleteImageMock).not.toHaveBeenCalled();
    if (confirmed) {
      await fireEvent.press(getByTestId('confirm-delete'));
      await waitFor(() => expect(deleteImageMock).toHaveBeenCalledWith('971'));
      expect(deleteImageMock).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(queryAllByTestId('gallery-caption-input-971')).toHaveLength(0));
      expect(report).toHaveBeenLastCalledWith([expect.objectContaining({ id: '970' })]);
    } else {
      await fireEvent.press(getByTestId('cancel-delete'));
      expect(deleteImageMock).not.toHaveBeenCalled();
      expect(queryAllByTestId('gallery-caption-input-971')).toHaveLength(1);
    }
    expect(queryAllByTestId('gallery-caption-input-970')).toHaveLength(1);
  });

  it('does not delete the shared existing record when a duplicate resolves before confirmation', async () => {
    let finish!: (value: any) => void;
    uploadImageMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const report = jest.fn();
    const existing = { id: '972', url: 'https://example.com/kept-duplicate-4760.jpg' };
    const { getByTestId, getAllByTestId, queryAllByTestId } = await renderSafe(<ControlledGallery initial={[existing]} report={report} />);
    await waitFor(() => expect(queryAllByTestId('gallery-caption-input-972')).toHaveLength(1));
    await runDropNoWait([new File(['data'], 'duplicate-dialog-4760.jpg', { type: 'image/jpeg' })]);
    await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1));
    await fireEvent.press(getAllByTestId('delete-image-button').at(-1)!);
    await act(async () => { finish(existing); });
    await fireEvent.press(getByTestId('confirm-delete'));
    expect(deleteImageMock).not.toHaveBeenCalled();
    expect(queryAllByTestId('gallery-caption-input-972')).toHaveLength(1);
  });

  it.each(['missing-id', 'post-error', 'cleanup-error', 'conflicting-response', 'conflicting-urls', 'cross-envelope'])('offers authoritative refresh instead of guessing or silently succeeding (%s)', async (scenario) => {
    let finish!: (value: any) => void;
    let reject!: (error: Error) => void;
    uploadImageMock.mockImplementationOnce(() => new Promise((resolve, fail) => { finish = resolve; reject = fail; }));
    if (scenario === 'cleanup-error') deleteImageMock.mockRejectedValueOnce(new Error('503'));
    const report = jest.fn();
    const { getByTestId, getAllByTestId, queryAllByTestId } = await renderSafe(<ControlledGallery report={report} />);
    await runDropNoWait([new File(['data'], 'dialog-unknown-4760.jpg', { type: 'image/jpeg' })]);
    await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1));
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await act(async () => {
      if (scenario === 'post-error') reject(new Error('upload timed out'));
      else if (scenario === 'missing-id') finish({ url: '/gallery/42/dialog-unknown-4760.jpg' });
      else if (scenario === 'conflicting-response') finish({ id: '111', url: '/uploads/other.jpg', data: { id: '222', url: '/uploads/new.jpg' } });
      else if (scenario === 'conflicting-urls') finish({ id: '111', url: '/uploads/other.jpg', data: { id: '111', url: '/uploads/new.jpg' } });
      else if (scenario === 'cross-envelope') finish({ id: '111', data: { url: '/uploads/new.jpg' } });
      else finish({ id: '973', url: '/uploads/dialog-cleanup-4760.jpg' });
    });
    await fireEvent.press(getByTestId('confirm-delete'));
    await waitFor(() => expect(getByTestId('gallery-refresh-unknown')).toBeTruthy());
    if (scenario === 'cleanup-error') {
      expect(deleteImageMock).toHaveBeenCalledTimes(1);
      expect(deleteImageMock).toHaveBeenCalledWith('973');
    } else expect(deleteImageMock).not.toHaveBeenCalled();
    expect(queryAllByTestId('gallery-image')).toHaveLength(0);
    fetchTravelMock.mockResolvedValueOnce({ id: 42, gallery: [{ id: '974', url: '/uploads/dialog-server-4760.jpg' }] });
    await fireEvent.press(getByTestId('gallery-refresh-unknown'));
    await waitFor(() => expect(queryAllByTestId('gallery-caption-input-974')).toHaveLength(1));
  });

  it('does not act on a pending old-owner dialog or delayed upload after switching article', async () => {
    let finish!: (value: any) => void;
    uploadImageMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const report = jest.fn();
    const { getAllByTestId, queryByTestId, queryAllByTestId, rerender } = await renderSafe(
      <GallerySection images={[]} travelId={42} onChange={report} />,
    );
    await runDropNoWait([new File(['data'], 'owner-switch-4760.jpg', { type: 'image/jpeg' })]);
    await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1));
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await rerender(<GallerySection images={[{ id: '976', url: 'https://example.com/new-owner-4760.jpg' }]} travelId={43} onChange={report} />);
    await act(async () => { finish({ id: '975', url: '/uploads/old-owner-4760.jpg' }); });
    expect(queryByTestId('confirm-delete')).toBeNull();
    expect(deleteImageMock).not.toHaveBeenCalled();
    expect(queryAllByTestId('gallery-caption-input-975')).toHaveLength(0);
    expect(queryAllByTestId('gallery-caption-input-976')).toHaveLength(1);
    expect(report.mock.calls.flat(2)).not.toContainEqual(expect.objectContaining({ id: '975' }));
  });

  it.each(['unique', 'absent', 'ambiguous'])('reconciles a server-shaped legacy row only through an authoritative read (%s)', async (scenario) => {
    const url = '/gallery/42/gallery/legacy-4760.webp';
    const report = jest.fn();
    const { showToast } = jest.requireMock('@/utils/toast') as { showToast: jest.Mock };
    showToast.mockClear();
    const { getAllByTestId, getByTestId, queryAllByTestId, queryByTestId } = await renderSafe(
      <ControlledGallery initial={[{ id: 'legacy-0', url, caption: 'local caption' }]} report={report} />,
    );
    await waitFor(() => expect(queryAllByTestId('delete-image-button')).toHaveLength(1));
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));
    expect(deleteImageMock).not.toHaveBeenCalled();
    expect(queryAllByTestId('delete-image-button')).toHaveLength(1);
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
    fetchTravelMock.mockResolvedValueOnce({ id: 42, gallery: scenario === 'absent' ? [] : [
      { id: '977', url, caption: 'server caption' },
      ...(scenario === 'ambiguous' ? [{ id: '978', url }] : []),
    ] });
    await fireEvent.press(getByTestId('gallery-refresh-unknown'));
    if (scenario === 'unique') {
      await waitFor(() => expect(queryAllByTestId('gallery-caption-input-977')).toHaveLength(1));
      expect(report).toHaveBeenLastCalledWith([expect.objectContaining({ id: '977', caption: 'local caption' })]);
      expect(deleteImageMock).not.toHaveBeenCalled();
      // The same DeleteAction intentionally suppresses duplicate activations
      // within 250ms. This is a new human confirmation, not a double tap.
      const retryTime = Date.now() + 300;
      const clock = jest.spyOn(Date, 'now').mockReturnValue(retryTime);
      try { await fireEvent.press(getAllByTestId('delete-image-button')[0]); } finally { clock.mockRestore(); }
      await fireEvent.press(getByTestId('confirm-delete'));
      expect(deleteImageMock).toHaveBeenCalledTimes(1);
      expect(deleteImageMock).toHaveBeenCalledWith('977');
      expect(queryAllByTestId('gallery-image')).toHaveLength(0);
    } else if (scenario === 'absent') {
      await waitFor(() => expect(queryAllByTestId('gallery-image')).toHaveLength(0));
      expect(deleteImageMock).not.toHaveBeenCalled();
    } else {
      await waitFor(() => expect(fetchTravelMock).toHaveBeenCalledTimes(1));
      expect(queryAllByTestId('delete-image-button')).toHaveLength(1);
      expect(queryByTestId('gallery-refresh-unknown')).toBeTruthy();
      expect(deleteImageMock).not.toHaveBeenCalled();
    }
  });

  it('does not recover a destructive ID from an identical display path on a different origin', async () => {
    const path = '/gallery/42/gallery/foreign-origin-4760.webp';
    const report = jest.fn();
    const { showToast } = jest.requireMock('@/utils/toast') as { showToast: jest.Mock };
    showToast.mockClear();
    const { getAllByTestId, getByTestId, queryAllByTestId, queryByTestId } = await renderSafe(
      <ControlledGallery initial={[{ id: 'legacy-0', url: `https://different.example${path}` }]} report={report} />,
    );
    await waitFor(() => expect(queryAllByTestId('delete-image-button')).toHaveLength(1));
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));
    fetchTravelMock.mockResolvedValueOnce({ id: 42, gallery: [{ id: '981', url: `https://metravel.by${path}` }] });
    await fireEvent.press(getByTestId('gallery-refresh-unknown'));
    await waitFor(() => expect(showToast).toHaveBeenCalledTimes(2));
    expect(queryByTestId('gallery-refresh-unknown')).toBeTruthy();
    expect(queryAllByTestId('gallery-caption-input-981')).toHaveLength(0);
    expect(queryAllByTestId('delete-image-button')).toHaveLength(1);
    expect(report.mock.calls.flat(2)).not.toContainEqual(expect.objectContaining({ id: '981' }));
    expect(deleteImageMock).not.toHaveBeenCalled();
  });

  it('preserves verified ID for same-service relative/absolute prop echo with a display retry marker', async () => {
    const path = '/gallery/42/gallery/verified-alias-4760.webp';
    const report = jest.fn();
    const { rerender, getAllByTestId, getByTestId, queryAllByTestId } = await renderSafe(
      <GallerySection images={[{ id: '983', url: path }]} travelId={42} onChange={report} />,
    );
    await waitFor(() => expect(report).toHaveBeenLastCalledWith([expect.objectContaining({ id: '983' })]));
    const absolute = new URL(report.mock.calls.at(-1)![0][0].url);
    absolute.searchParams.set('__retry', '1');
    absolute.hash = 'preview';
    await rerender(<GallerySection images={[{ id: 'legacy-0', url: absolute.href }]} travelId={42} onChange={report} />);
    await waitFor(() => expect(queryAllByTestId('gallery-caption-input-983')).toHaveLength(1));
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));
    await waitFor(() => expect(deleteImageMock).toHaveBeenCalledWith('983'));
    expect(deleteImageMock).toHaveBeenCalledTimes(1);
  });

  it('does not upgrade a legacy prop echo to a previous backend ID across origins', async () => {
    const path = '/gallery/42/gallery/legacy-echo-4760.webp';
    const report = jest.fn();
    const { rerender, getAllByTestId, getByTestId, queryAllByTestId, queryByTestId } = await renderSafe(
      <GallerySection images={[{ id: '982', url: `https://metravel.by${path}` }]} travelId={42} onChange={report} />,
    );
    await waitFor(() => expect(queryAllByTestId('gallery-caption-input-982')).toHaveLength(1));
    await rerender(<GallerySection images={[{ id: 'legacy-0', url: `https://different.example${path}` }]} travelId={42} onChange={report} />);
    await waitFor(() => expect(queryAllByTestId('gallery-caption-input-982')).toHaveLength(0));
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));
    expect(queryByTestId('gallery-refresh-unknown')).toBeTruthy();
    expect(deleteImageMock).not.toHaveBeenCalled();
  });

  it.each([42, 43])('adopts a pending first draft only when its resolved travel ID matches the parent (owner=%s)', async (owner) => {
    let resolveDraft!: (id: string) => void;
    const resolveTravelId = jest.fn(() => new Promise<string>(resolve => { resolveDraft = resolve; }));
    if (owner === 42) uploadImageMock.mockResolvedValueOnce({ id: '979', url: '/uploads/draft-4760.jpg' });
    const report = jest.fn();
    const initial = [{ id: '980', url: 'https://example.com/draft-owner-4760.jpg' }];
    const { getAllByTestId, queryAllByTestId, queryByTestId, queryByText, rerender } = await renderSafe(
      <GallerySection images={[]} travelId={null} resolveTravelId={resolveTravelId} onChange={report} />,
    );
    await runDropNoWait([new File(['data'], 'draft-owner-4760.jpg', { type: 'image/jpeg' })]);
    await waitFor(() => expect(resolveTravelId).toHaveBeenCalledTimes(1));
    if (owner === 43) await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await rerender(<GallerySection images={owner === 42 ? [] : initial} travelId={owner} resolveTravelId={resolveTravelId} onChange={report} />);
    await act(async () => { resolveDraft('42'); });
    if (owner === 42) {
      await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1));
      expect((uploadImageMock.mock.calls[0][0] as FormData).get('id')).toBe('42');
      await waitFor(() => expect(queryAllByTestId('gallery-caption-input-979')).toHaveLength(1));
    } else {
      expect(uploadImageMock).not.toHaveBeenCalled();
      expect(deleteImageMock).not.toHaveBeenCalled();
      expect(queryByTestId('confirm-delete')).toBeNull();
      expect(queryAllByTestId('gallery-caption-input-980')).toHaveLength(1);
      expect(queryAllByTestId('delete-image-button')).toHaveLength(1);
      expect(queryByText(/Загрузка \d+ из \d+/)).toBeNull();
    }
  });

  it.each([false, true])('does not reinsert a confirmed deleted pending photo and cleans its exact returned server id (nested=%s)', async (nested) => {
    let finish!: (value: any) => void;
    uploadImageMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const onChange = jest.fn();
    const { getByTestId, getAllByTestId, queryAllByTestId, rerender } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} onChange={onChange} />,
    );
    await runDropNoWait([new File(['data'], 'cancel-4760.jpg', { type: 'image/jpeg' })]);
    await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1));
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));
    expect(deleteImageMock).not.toHaveBeenCalled();
    const result = { id: '901', url: '/uploads/cancel-4760.jpg' };
    await act(async () => { finish(nested ? { data: result } : result); });
    await waitFor(() => expect(deleteImageMock).toHaveBeenCalledWith('901'));
    expect(queryAllByTestId('gallery-image')).toHaveLength(0);
    expect(onChange.mock.calls.flat(2)).not.toContainEqual(expect.objectContaining({ id: '901' }));
    // A stale parent response cannot resurrect the cancelled upload.
    await rerender(<ImageGalleryComponent collection="gallery" idTravel="42"
      initialImages={[{ id: '901', url: '/uploads/cancel-4760.jpg' }]} maxImages={5} onChange={onChange} />);
    expect(queryAllByTestId('gallery-image')).toHaveLength(0);
  });

  it('deletes the uploaded photo when the response arrives while the confirm dialog is open', async () => {
    let finish!: (value: any) => void
    uploadImageMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const onChange = jest.fn()
    const { getByTestId, getAllByTestId, queryAllByTestId, rerender } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} onChange={onChange} />,
    )
    await runDropNoWait([new File(['data'], 'race-dialog-4760.jpg', { type: 'image/jpeg' })])
    await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1))
    await fireEvent.press(getAllByTestId('delete-image-button')[0])
    await act(async () => { finish({ id: '910', url: '/uploads/race-dialog-4760.jpg' }) })
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ id: '910', url: expect.stringContaining('/uploads/race-dialog-4760.jpg') }),
    ]))
    const echoed = onChange.mock.calls.at(-1)?.[0]
    await rerender(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={echoed} maxImages={5} onChange={onChange} />,
    )
    await fireEvent.press(getByTestId('confirm-delete'))
    await waitFor(() => expect(deleteImageMock).toHaveBeenCalledWith('910'))
    expect(queryAllByTestId('gallery-image')).toHaveLength(0)
  })

  it('removes the tile when a save replaces its gallery url while the confirm dialog is open', async () => {
    let finish!: (value: any) => void
    uploadImageMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const onChange = jest.fn()
    const gallery = (initialImages: GalleryValueItem[]) => (
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={initialImages} maxImages={5} onChange={onChange} />
    )
    const { getByTestId, getAllByTestId, queryAllByTestId, rerender } = await renderSafe(gallery([]))
    await runDropNoWait([new File(['data'], 'saved-url-4760.jpg', { type: 'image/jpeg' })])
    await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1))
    await fireEvent.press(getAllByTestId('delete-image-button')[0])
    await act(async () => { finish({ id: '911', url: '/uploads/saved-url-4760.jpg' }) })
    // The save response owns `gallery`: same record id, another public url.
    await rerender(gallery([{ id: '911', url: 'https://example.com/gallery/911/saved-url-4760.webp' }]))
    await fireEvent.press(getByTestId('confirm-delete'))
    await waitFor(() => expect(deleteImageMock).toHaveBeenCalledWith('911'))
    expect(queryAllByTestId('gallery-image')).toHaveLength(0)
    expect(onChange).toHaveBeenLastCalledWith([])
  })

  it('does not delete an existing distinct tile when a cancelled duplicate upload returns its id', async () => {
    let finish!: (value: any) => void;
    uploadImageMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const { getByTestId, getAllByTestId, queryAllByTestId } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42"
        initialImages={[{ id: '902', url: 'https://example.com/existing-4760.jpg' }]} maxImages={5} />,
    );
    await runDropNoWait([new File(['data'], 'duplicate-4760.jpg', { type: 'image/jpeg' })]);
    await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1));
    await fireEvent.press(getAllByTestId('delete-image-button').at(-1)!);
    await fireEvent.press(getByTestId('confirm-delete'));
    await act(async () => { finish({ id: '902', url: 'https://example.com/existing-4760.jpg' }); });
    expect(deleteImageMock).not.toHaveBeenCalled();
    expect(queryAllByTestId('gallery-caption-input-902')).toHaveLength(1);
  });

  it('does not guess a backend id or resurrect a cancelled upload on an unknown response', async () => {
    let finish!: (value: any) => void;
    uploadImageMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const { showToast } = jest.requireMock('@/utils/toast') as { showToast: jest.Mock };
    showToast.mockClear();
    const { getByTestId, getAllByTestId, queryAllByTestId } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} />,
    );
    await runDropNoWait([new File(['data'], 'unknown-4760.jpg', { type: 'image/jpeg' })]);
    await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1));
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));
    await act(async () => { finish({ url: '/gallery/42/unknown.jpg' }); });
    expect(deleteImageMock).not.toHaveBeenCalled();
    expect(queryAllByTestId('gallery-image')).toHaveLength(0);
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
  });

  it('reports failed cleanup and does not resurrect from the upload response', async () => {
    let finish!: (value: any) => void;
    uploadImageMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    deleteImageMock.mockRejectedValueOnce(new Error('503'));
    const { showToast } = jest.requireMock('@/utils/toast') as { showToast: jest.Mock };
    showToast.mockClear();
    const { getByTestId, getAllByTestId, queryAllByTestId } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} />,
    );
    await runDropNoWait([new File(['data'], 'failure-4760.jpg', { type: 'image/jpeg' })]);
    await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1));
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));
    await act(async () => { finish({ id: '903', url: '/uploads/failure-4760.jpg' }); });
    expect(deleteImageMock).toHaveBeenCalledWith('903');
    expect(queryAllByTestId('gallery-image')).toHaveLength(0);
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
  });

  it('reconciles an unknown cancelled upload against the fresh server list without deleting or overwriting local captions', async () => {
    let reject!: (error: Error) => void;
    uploadImageMock.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
    const onChange = jest.fn();
    fetchTravelMock.mockResolvedValueOnce({ id: 42, gallery: [
      { id: 904, url: 'https://example.com/existing-4760-reconcile.jpg', caption: 'old server caption' },
      { id: 905, url: 'https://example.com/unknown-4760-reconcile.jpg', caption: 'server record' },
    ] });
    const { getByTestId, getAllByTestId, queryAllByTestId } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[{ id: '904', url: 'https://example.com/existing-4760-reconcile.jpg', caption: 'unsaved local caption' }]} onChange={onChange} />,
    );
    await runDropNoWait([new File(['data'], 'timeout-4760.jpg', { type: 'image/jpeg' })]);
    await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1));
    await fireEvent.press(getAllByTestId('delete-image-button').at(-1)!);
    await fireEvent.press(getByTestId('confirm-delete'));
    await act(async () => { reject(new Error('upload timed out')); });
    expect(queryAllByTestId('gallery-caption-input-905')).toHaveLength(0);
    await fireEvent.press(getByTestId('gallery-refresh-unknown'));
    await waitFor(() => expect(fetchTravelMock).toHaveBeenCalledWith(42, expect.objectContaining({ forceRefresh: true, signal: expect.anything() })));
    await waitFor(() => expect(queryAllByTestId('gallery-caption-input-905')).toHaveLength(1));
    expect(onChange).toHaveBeenLastCalledWith(expect.arrayContaining([
      expect.objectContaining({ id: '904', caption: 'unsaved local caption' }),
      expect.objectContaining({ id: '905', caption: 'server record' }),
    ]));
    expect(deleteImageMock).not.toHaveBeenCalled();
  });

  it('offers retry on a failed authoritative read and retains a confirmed cleanup result only when the server lists it', async () => {
    let finish!: (value: any) => void;
    uploadImageMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    deleteImageMock.mockRejectedValueOnce(new Error('503'));
    fetchTravelMock.mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ id: 42, gallery: [] });
    const { getByTestId, getAllByTestId, queryAllByTestId, queryByTestId } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} />,
    );
    await runDropNoWait([new File(['data'], 'cleanup-retry-4760.jpg', { type: 'image/jpeg' })]);
    await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1));
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));
    await act(async () => { finish({ id: '907', url: '/uploads/cleanup-retry-4760.jpg' }); });
    await fireEvent.press(getByTestId('gallery-refresh-unknown'));
    await waitFor(() => expect(fetchTravelMock).toHaveBeenCalledTimes(1));
    expect(queryByTestId('gallery-refresh-unknown')).toBeTruthy();
    await fireEvent.press(getByTestId('gallery-refresh-unknown'));
    await waitFor(() => expect(fetchTravelMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(queryByTestId('gallery-refresh-unknown')).toBeNull());
    expect(queryAllByTestId('gallery-caption-input-907')).toHaveLength(0);
    expect(deleteImageMock).toHaveBeenCalledTimes(1);
    expect(deleteImageMock).toHaveBeenCalledWith('907');
  });

  it('ignores a delayed authoritative gallery refresh after changing article owner', async () => {
    let reject!: (error: Error) => void;
    let finishRefresh!: (value: any) => void;
    uploadImageMock.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
    fetchTravelMock.mockImplementationOnce(() => new Promise(resolve => { finishRefresh = resolve; }));
    const onChange = jest.fn();
    const { getByTestId, getAllByTestId, queryAllByTestId, rerender } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} onChange={onChange} />,
    );
    await runDropNoWait([new File(['data'], 'stale-4760.jpg', { type: 'image/jpeg' })]);
    await waitFor(() => expect(uploadImageMock).toHaveBeenCalledTimes(1));
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));
    await act(async () => { reject(new Error('503')); });
    await fireEvent.press(getByTestId('gallery-refresh-unknown'));
    await waitFor(() => expect(fetchTravelMock).toHaveBeenCalledTimes(1));
    const signal = fetchTravelMock.mock.calls[0][1].signal as AbortSignal;
    await rerender(<ImageGalleryComponent collection="gallery" idTravel="43" initialImages={[{ id: '906', url: 'https://example.com/other-4760.jpg' }]} onChange={onChange} />);
    expect(signal.aborted).toBe(true);
    await act(async () => { finishRefresh({ id: 42, gallery: [{ id: 905, url: 'https://example.com/stale-4760.jpg' }] }); });
    expect(queryAllByTestId('gallery-caption-input-905')).toHaveLength(0);
    expect(queryAllByTestId('gallery-caption-input-906')).toHaveLength(1);
    expect(onChange.mock.calls.flat(2)).not.toContainEqual(expect.objectContaining({ id: '905' }));
    expect(deleteImageMock).not.toHaveBeenCalled();
  });

  it('normalizes private IP https media URLs on localhost by forcing http', async () => {
    // Backend may respond with an absolute https URL to a private IP; in dev that often fails.
    uploadImageMock.mockResolvedValueOnce({ id: 'uploaded-1', url: 'https://192.168.50.36/gallery/820/x.jpg' });

    const file = new File(['data'], 'test.jpg', { type: 'image/jpeg' });

    const { container: _hostContainer3 } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} />,
    );

    await runDrop([file]);

    // OptimizedImage is mocked to RN Image, so we can inspect source.uri.
    await waitFor(() => {
      const imgs = _hostContainer3.queryAll(node => node.type === "Image", { includeSelf: true });
      expect(imgs.length).toBeGreaterThan(0);
      const uri = imgs[0].props.source?.uri;
      expect(uri).toBe('http://192.168.50.36/gallery/820/x.jpg');
    });
  });

  it('does not show duplicate previews when drop handler fires twice for the same uploaded image', async () => {
    // Simulate a bug where onDrop runs twice (double event) but backend returns the same image.
    uploadImageMock
      .mockResolvedValueOnce({ id: '999', url: '/same.jpg' })
      .mockResolvedValueOnce({ id: '999', url: '/same.jpg' });

    const file = new File(['data'], 'test.jpg', { type: 'image/jpeg' });

    const { container: _hostContainer4 } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={10} />,
    );

    await runDrop([file]);
    await runDrop([file]);

    // `gallery-image` testID is used both on wrapper View and on mocked OptimizedImage.
    // Count actual rendered Image nodes instead.
    await waitFor(() => {
      const imgs = _hostContainer4.queryAll(node => node.type === "Image", { includeSelf: true });
      expect(imgs).toHaveLength(1);
    });
  });

  it('reports only finalized unique URLs via onChange (no duplicates, no uploading placeholders)', async () => {
    uploadImageMock
      .mockResolvedValueOnce({ id: '999', url: '/same.jpg' })
      .mockResolvedValueOnce({ id: '999', url: '/same.jpg' });

    const onChange = jest.fn();
    const file = new File(['data'], 'test.jpg', { type: 'image/jpeg' });

    await renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[]}
        maxImages={10}
        onChange={onChange}
      />,
    );

    await runDrop([file]);
    await runDrop([file]);

    await waitFor(() => {
      // Should be called with one URL only, even if upload is triggered twice.
      expect(onChange).toHaveBeenCalled();
      const last = onChange.mock.calls[onChange.mock.calls.length - 1][0] as Array<{ id?: string; url: string }>;
      expect(last).toHaveLength(1);
      expect(last[0]?.url).toContain('/same.jpg');
    });
  });

  it('reports reordered gallery items in display order', async () => {
    const onChange = jest.fn();
    const { getAllByTestId } = await renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[
          { id: '1', url: 'https://example.com/first.jpg' },
          { id: '2', url: 'https://example.com/second.jpg' },
          { id: '3', url: 'https://example.com/third.jpg' },
        ]}
        maxImages={10}
        onChange={onChange}
      />,
    );

    await waitFor(() => expect(onChange).toHaveBeenCalled());

    const callsBeforeMove = onChange.mock.calls.length;
    await fireEvent.press(getAllByTestId('gallery-move-left-button')[1]);
    const immediate = onChange.mock.calls[onChange.mock.calls.length - 1][0] as Array<{ id?: string; url: string }>;
    expect(onChange.mock.calls.length).toBeGreaterThan(callsBeforeMove);
    expect(immediate.map((item) => item.id)).toEqual(['2', '1', '3']);

    await waitFor(() => {
      const last = onChange.mock.calls[onChange.mock.calls.length - 1][0] as Array<{ id?: string; url: string }>;
      expect(last.map((item) => item.id)).toEqual(['2', '1', '3']);
    });
  });

  it('keeps gallery move controls at 44px and adds a contrast backdrop', () => {
    const styles = createGalleryStyles({
      ...MODERN_MATTE_PALETTE,
      shadows: MODERN_MATTE_SHADOWS,
      boxShadows: MODERN_MATTE_BOX_SHADOWS,
    } as any);
    const moveControls = StyleSheet.flatten(styles.moveControls);
    const moveButton = StyleSheet.flatten(styles.moveButton);

    expect(moveControls.backgroundColor).toBe(MODERN_MATTE_PALETTE.overlay);
    expect(moveControls.padding).toBeGreaterThan(0);
    expect(moveButton.width).toBeGreaterThanOrEqual(44);
    expect(moveButton.height).toBeGreaterThanOrEqual(44);
    expect(moveButton.minWidth).toBeGreaterThanOrEqual(44);
    expect(moveButton.minHeight).toBeGreaterThanOrEqual(44);
    expect(moveButton.borderWidth).toBeGreaterThanOrEqual(2);
  });

  it('uses the media-overlay text token for active move arrows in dark theme', async () => {
    const { getAllByTestId } = await renderSafe(
      <ThemeContext.Provider
        value={{ theme: 'dark', isDark: true, setTheme: jest.fn(), toggleTheme: jest.fn() }}
      >
        <ImageGalleryComponent
          collection="gallery"
          idTravel="42"
          initialImages={[
            { id: '1', url: 'https://example.com/first.jpg' },
            { id: '2', url: 'https://example.com/second.jpg' },
          ]}
          maxImages={10}
        />
      </ThemeContext.Provider>,
    );

    const activeRightIcon = getAllByTestId('gallery-move-right-icon')[0];
    const activeLeftIcon = getAllByTestId('gallery-move-left-icon')[1];

    expect(activeRightIcon.props.color).toBe(MODERN_MATTE_PALETTE_DARK.textOnDark);
    expect(activeLeftIcon.props.color).toBe(MODERN_MATTE_PALETTE_DARK.textOnDark);
    expect(activeRightIcon.props.color).not.toBe(MODERN_MATTE_PALETTE_DARK.textInverse);
  });

  it('returns a supported flat static-frost style for mobile web buttons', () => {
    const moveMobileOverride = createMobileWebStaticFrostStyle(MODERN_MATTE_PALETTE.surfaceMuted);
    const deleteMobileOverride = createMobileWebStaticFrostStyle(MODERN_MATTE_PALETTE.danger);

    expect(moveMobileOverride).toEqual(expect.objectContaining({
      backgroundColor: MODERN_MATTE_PALETTE.surfaceMuted,
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
    }));
    expect(deleteMobileOverride).toEqual(expect.objectContaining({
      backgroundColor: MODERN_MATTE_PALETTE.danger,
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
    }));

    expect(Object.keys(moveMobileOverride).some((key) => key.startsWith('@media'))).toBe(false);
    expect(Object.keys(deleteMobileOverride).some((key) => key.startsWith('@media'))).toBe(false);
  });

  it('invalidates the travel detail cache after persisted reorder', async () => {
    const invalidateQueries = jest.fn(async () => undefined);
    const { getAllByTestId } = await renderSafe(
      <QueryClientContext.Provider value={{ invalidateQueries } as any}>
        <ImageGalleryComponent
          collection="gallery"
          idTravel="42"
          initialImages={[
            { id: '1', url: 'https://example.com/first.jpg' },
            { id: '2', url: 'https://example.com/second.jpg' },
          ]}
          maxImages={10}
        />
      </QueryClientContext.Provider>,
    );

    await fireEvent.press(getAllByTestId('gallery-move-left-button')[1]);

    await waitFor(() => {
      expect(reorderGalleryMock).toHaveBeenCalledWith(42, ['2', '1'], expect.any(AbortSignal));
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['travel', 42] });
    }, { timeout: 2000 });
  });

  it('restores the previous order and shows an error when the reorder request fails (#3215)', async () => {
    reorderGalleryMock.mockRejectedValueOnce(new Error('offline'));
    const { showToast } = jest.requireMock('@/utils/toast') as { showToast: jest.Mock };
    showToast.mockClear();
    const onChange = jest.fn();
    const { getAllByTestId } = await renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[
          { id: '1', url: 'https://example.com/first.jpg' },
          { id: '2', url: 'https://example.com/second.jpg' },
        ]}
        maxImages={10}
        onChange={onChange}
      />,
    );

    await fireEvent.press(getAllByTestId('gallery-move-left-button')[1]);
    expect(onChange.mock.calls.at(-1)?.[0].map((item: { id: string }) => item.id)).toEqual(['2', '1']);

    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' })), { timeout: 2000 });
    expect(onChange.mock.calls.at(-1)?.[0].map((item: { id: string }) => item.id)).toEqual(['1', '2']);
  });

  it('dedupes absolute and relative URLs that point to the same image path', async () => {
    uploadImageMock.mockResolvedValueOnce({ id: '999', url: 'http://localhost:8081/same.jpg' });

    const file = new File(['data'], 'test.jpg', { type: 'image/jpeg' });

    const { rerender, container: _hostContainer5 } = await renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[{ id: 'legacy-0', url: '/same.jpg' }]}
        maxImages={10}
      />,
    );

    await runDrop([file]);

    // Simulate parent sync in legacy/relative format.
    await rerender(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[{ id: 'legacy-0', url: '/same.jpg' }]}
        maxImages={10}
      />,
    );

    await waitFor(() => {
      const imgs = _hostContainer5.queryAll(node => node.type === "Image", { includeSelf: true });
      expect(imgs).toHaveLength(1);
    });
  });

  it('does not show duplicate previews when backend returns different ids for the same final URL', async () => {
    // Real-world: backend may create duplicate records for the same file and respond with different ids.
    uploadImageMock
      .mockResolvedValueOnce({ id: '1001', url: '/same.jpg' })
      .mockResolvedValueOnce({ id: '1002', url: '/same.jpg' });

    const file = new File(['data'], 'test.jpg', { type: 'image/jpeg' });

    const { container: _hostContainer6 } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={10} />,
    );

    await runDrop([file]);
    await runDrop([file]);

    await waitFor(() => {
      const imgs = _hostContainer6.queryAll(node => node.type === "Image", { includeSelf: true });
      expect(imgs).toHaveLength(1);
    });
  });

  it('does not keep both legacy and backend items when they point to the same URL (no blurred duplicate)', async () => {
    uploadImageMock.mockResolvedValueOnce({ id: '999', url: '/same.jpg' });

    const file = new File(['data'], 'test.jpg', { type: 'image/jpeg' });

    // Simulate parent-provided legacy item (e.g. form state stores only URLs).
    const { container: _hostContainer7 } = await renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[{ id: 'legacy-0', url: '/same.jpg' }]}
        maxImages={10}
      />,
    );

    await runDrop([file]);

    await waitFor(() => {
      const imgs = _hostContainer7.queryAll(node => node.type === "Image", { includeSelf: true });
      expect(imgs).toHaveLength(1);
    });
  });

  it('calls delete API after parent prop sync replaces backend ids with legacy ids (preserves backend id by url)', async () => {
    uploadImageMock.mockResolvedValueOnce({ id: '999', url: '/same.jpg' });

    const file = new File(['data'], 'test.jpg', { type: 'image/jpeg' });

    const { rerender, getAllByTestId, getByTestId } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={10} />, 
    );

    await runDrop([file]);

    // Parent stores only URL strings and rehydrates with legacy ids.
    await rerender(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[{ id: 'legacy-0', url: '/same.jpg' }]}
        maxImages={10}
      />,
    );

    // Delete should still call backend DELETE by numeric id (999), not treat it as legacy.
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));

    await waitFor(() => expect(deleteImageMock).toHaveBeenCalledWith('999'));
  });

  it('keeps already loaded images visible when uploading new ones (preserves hasLoaded across prop sync)', async () => {
    uploadImageMock
      .mockResolvedValueOnce({ id: '111', url: '/a.jpg' })
      .mockResolvedValueOnce({ id: '222', url: '/b.jpg' });

    const fileA = new File(['data'], 'a.jpg', { type: 'image/jpeg' });
    const fileB = new File(['data'], 'b.jpg', { type: 'image/jpeg' });

    const { rerender, getAllByTestId, container: _hostContainer8 } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={10} />,
    );

    await runDrop([fileA]);

    // Simulate parent syncing stored URLs (legacy ids) after first upload.
    await rerender(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[{ id: 'legacy-0', url: '/a.jpg' }]}
        maxImages={10}
      />,
    );

    await waitFor(() => {
      const imgs = _hostContainer8.queryAll(node => node.type === "Image", { includeSelf: true });
      expect(imgs.length).toBe(1);
    });

    await runDrop([fileB]);

    // Now parent syncs again with both URLs; image A must stay visible (not hidden again).
    await rerender(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[
          { id: 'legacy-0', url: '/a.jpg' },
          { id: 'legacy-1', url: '/b.jpg' },
        ]}
        maxImages={10}
      />,
    );

    await waitFor(() => {
      const imgs = _hostContainer8.queryAll(node => node.type === "Image", { includeSelf: true });
      expect(imgs.length).toBe(2);
      expect(getAllByTestId('delete-image-button').length).toBeGreaterThan(0);
    });
  });

  it('deletes an image after confirmation', async () => {
    const { getByTestId, queryAllByTestId, getAllByTestId } = await renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[{ id: '123', url: 'https://example.com/pic.jpg' }]}
      />,
    );

    // дождаться отрисовки исходной картинки
    let initialCount = 0;
    await waitFor(() => {
      initialCount = queryAllByTestId('gallery-image').length;
      expect(initialCount).toBeGreaterThan(0);
    });

    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));

    await waitFor(() => expect(deleteImageMock).toHaveBeenCalledWith('123'));
    await waitFor(() =>
      expect(queryAllByTestId('gallery-image').length).toBeLessThan(initialCount),
    );
  });

  describe('delete confirmation and failure (#3214)', () => {
    const renderOne = () => renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[{ id: '123', url: 'https://example.com/pic.jpg' }]}
      />,
    );

    it('does not call deleteImage when the author cancels the question', async () => {
      const { getByTestId, getAllByTestId, queryAllByTestId } = await renderOne();
      let initial = 0;
      await waitFor(() => {
        initial = queryAllByTestId('gallery-image').length;
        expect(initial).toBeGreaterThan(0);
      });

      await fireEvent.press(getAllByTestId('delete-image-button')[0]);
      // The click alone deletes nothing: the question is open.
      expect(deleteImageMock).not.toHaveBeenCalled();
      await fireEvent.press(getByTestId('cancel-delete'));

      await act(async () => {
        await Promise.resolve();
      });
      expect(deleteImageMock).not.toHaveBeenCalled();
      expect(queryAllByTestId('gallery-image').length).toBe(initial);
    });

    it('returns the tile and shows an error when the server does not delete the photo', async () => {
      const { ApiError } = require('@/api/clientErrors');
      const { showToast } = jest.requireMock('@/utils/toast') as { showToast: jest.Mock };
      showToast.mockClear();
      deleteImageMock.mockRejectedValueOnce(new ApiError(500, 'server error'));
      const { getByTestId, getAllByTestId, queryAllByTestId } = await renderOne();
      let initial = 0;
      await waitFor(() => {
        initial = queryAllByTestId('gallery-image').length;
        expect(initial).toBeGreaterThan(0);
      });

      await fireEvent.press(getAllByTestId('delete-image-button')[0]);
      await fireEvent.press(getByTestId('confirm-delete'));

      await waitFor(() => expect(deleteImageMock).toHaveBeenCalledWith('123'));
      await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' })));
      expect(queryAllByTestId('gallery-image').length).toBe(initial);
    });

    it('keeps the tile removed when the photo is already gone on the server (404)', async () => {
      const { ApiError } = require('@/api/clientErrors');
      deleteImageMock.mockRejectedValueOnce(new ApiError(404, 'not found'));
      const { getByTestId, getAllByTestId, queryAllByTestId } = await renderOne();
      let initial = 0;
      await waitFor(() => {
        initial = queryAllByTestId('gallery-image').length;
        expect(initial).toBeGreaterThan(0);
      });

      await fireEvent.press(getAllByTestId('delete-image-button')[0]);
      await fireEvent.press(getByTestId('confirm-delete'));

      await waitFor(() => expect(deleteImageMock).toHaveBeenCalledWith('123'));
      await waitFor(() => expect(queryAllByTestId('gallery-image').length).toBeLessThan(initial));
    });
  });

  it('removes legacy gallery items locally without calling delete API', async () => {
    const { getByTestId, queryAllByTestId, getAllByTestId } = await renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[{ id: 'legacy-3', url: 'https://example.com/pic.jpg' }]}
      />,
    );

    let initialCount = 0;
    await waitFor(() => {
      initialCount = queryAllByTestId('gallery-image').length;
      expect(initialCount).toBeGreaterThan(0);
    });

    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));

    await waitFor(() =>
      expect(queryAllByTestId('gallery-image').length).toBeLessThan(initialCount),
    );
    expect(deleteImageMock).not.toHaveBeenCalled();
  });

  it('allows deleting failed upload from overlay action', async () => {
    uploadImageMock.mockImplementationOnce(() => {
      throw new Error('upload failed');
    });
    const file = new File(['data'], 'broken.jpg', { type: 'image/jpeg' });

    const { getAllByTestId, queryAllByTestId, getByTestId, getByText } = await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} />,
    );

    await runDrop([file]);

    let buttonsCount = 0;
    await waitFor(() => {
      buttonsCount = getAllByTestId('delete-image-button').length;
      expect(buttonsCount).toBeGreaterThan(0);
    });
    expect(getByText('Ошибка загрузки')).toBeTruthy();
    expect(getByText('Удалить')).toBeTruthy();

    const before = queryAllByTestId('gallery-image').length;
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));

    await waitFor(() =>
      expect(queryAllByTestId('gallery-image').length).toBeLessThan(before),
    );
    expect(deleteImageMock).not.toHaveBeenCalled();
  });

  it('allows HEIC upload on web', async () => {
    const file = new File(['data'], 'iphone.heic', { type: 'image/heic' });
    const convertedFile = new File(['jpeg-data'], 'iphone.jpg', { type: 'image/jpeg' });

    prepareWebImageFileForUploadMock.mockResolvedValueOnce(convertedFile);

    await renderSafe(
      <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={5} />,
    );

    await runDrop([file]);

    await waitFor(() => {
      expect(uploadImageMock).toHaveBeenCalled();
    });

    expect(prepareWebImageFileForUploadMock).toHaveBeenCalledWith(file);
    const formData = uploadImageMock.mock.calls[0][0] as FormData;
    expect(formData.get('file')).toBe(convertedFile);
  });

  it('shows delete button for items with missing url and removes them locally', async () => {
    const { getAllByTestId, getByTestId, queryAllByTestId } = await renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[{ id: 'legacy-0', url: '' }]}
        maxImages={10}
      />,
    );

    let initialCount = 0;
    await waitFor(() => {
      initialCount = queryAllByTestId('gallery-image').length;
      expect(initialCount).toBeGreaterThan(0);
    });

    await waitFor(() => {
      expect(getAllByTestId('delete-image-button').length).toBeGreaterThan(0);
    });

    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));

    await waitFor(() =>
      expect(queryAllByTestId('gallery-image').length).toBeLessThan(initialCount),
    );
  });

  it('marks existing image as error on 404 and still allows deleting it', async () => {
    const { getByText, getAllByTestId, getByTestId, queryAllByTestId } = await renderSafe(
      <ImageGalleryComponent
        collection="gallery"
        idTravel="42"
        initialImages={[
          {
            id: '3796',
            url: 'http://192.168.50.36/gallery/3796/conversions/404-detail_hd.jpg',
          },
        ]}
        maxImages={10}
      />,
    );

    await waitFor(() => {
      expect(getByText('Ошибка загрузки')).toBeTruthy();
    });

    expect(getAllByTestId('delete-image-button').length).toBeGreaterThan(0);
    expect(getByTestId('gallery-caption-input-3796')).toBeTruthy();

    const before = queryAllByTestId('gallery-image').length;
    await fireEvent.press(getAllByTestId('delete-image-button')[0]);
    await fireEvent.press(getByTestId('confirm-delete'));

    await waitFor(() =>
      expect(queryAllByTestId('gallery-image').length).toBeLessThan(before),
    );
  });
});
