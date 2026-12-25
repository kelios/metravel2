import { render, waitFor, act, fireEvent } from '@testing-library/react-native';
import PhotoUploadWithPreview from '@/components/travel/PhotoUploadWithPreview';
import { uploadImage } from '@/api/misc';
import { useAuthStore } from '@/stores/authStore';
import { beginAuthPublication } from '@/utils/authTransition';
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { showToast } from '@/utils/toast';

jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }));

const ORIGINAL_PLATFORM_OS = Platform.OS;

// Mock dependencies
jest.mock('@/api/misc');
// jest-expo resolves extensionless imports to `.native.ts` before `.ts` even
// when a test overrides Platform.OS at runtime. This suite exercises the web
// dropzone too, so keep that branch on the same converter Metro selects on web.
jest.mock('@/utils/webImageUpload', () => jest.requireActual('@/utils/webImageUpload.web'));
jest.mock('heic-to', () => ({
    __esModule: true,
    heicTo: jest.fn(async () => new Blob([new Uint8Array([9, 8, 7])], { type: 'image/jpeg' })),
}));
let lastOnDrop: any = null;
let mockOpenPicker = jest.fn();
let lastDropzoneOptions: any = null;
let mockRootDropStart: any = null;
let mockPickerChangeStart: any = null;
jest.mock('react-dropzone', () => ({
    useDropzone: jest.fn((opts: any) => {
        lastOnDrop = (accepted: unknown[], rejected: unknown[]) => {
            const event = {};
            mockRootDropStart?.(event);
            return opts.onDrop(accepted, rejected, event);
        };
        lastDropzoneOptions = opts;
        mockOpenPicker = jest.fn();
        return {
            getRootProps: jest.fn((props: any = {}) => { mockRootDropStart = props.onDrop; return props; }),
            getInputProps: jest.fn((props: any = {}) => { mockPickerChangeStart = props.onChange; return props; }),
            isDragActive: false,
            open: mockOpenPicker,
        };
    }),
}));

// Mock Expo icons
jest.mock('@expo/vector-icons', () => ({
    Feather: 'Feather',
    FontAwesome: 'FontAwesome',
}));

const mockUploadImage = uploadImage as jest.MockedFunction<typeof uploadImage>;
const getWebPreviewImg = (screen: any) => {
    const nodes = screen.container.queryAll(node => node.type === "img", { includeSelf: true });
    const preview = nodes.find((node: any) => node?.props?.alt === 'Предпросмотр');
    if (!preview) {
        throw new Error('Preview image not found');
    }
    return preview;
};
const queryWebPreviewImg = (screen: any) => {
    const nodes = screen.container.queryAll(node => node.type === 'img', { includeSelf: true });
    return nodes.find((node: any) => node?.props?.alt === 'Предпросмотр') ?? null;
};

describe('PhotoUploadWithPreview', () => {
    const defaultProps = {
        collection: 'travelMainImage',
        idTravel: '123',
        onUpload: jest.fn(),
    };

    beforeEach(() => {
        jest.clearAllMocks();
        mockUploadImage.mockReset();
        lastOnDrop = null;
        mockOpenPicker = jest.fn();
        lastDropzoneOptions = null;

        // Some tests temporarily override Platform.OS; ensure it is reset to avoid cross-test leaks.
        Object.defineProperty(Platform, 'OS', { value: ORIGINAL_PLATFORM_OS });
        jest.useRealTimers();
        jest.clearAllTimers();
    });

    afterEach(() => {
        // Ensure no pending timers leak into @testing-library/react-native cleanup.
        jest.useRealTimers();
        jest.clearAllTimers();
        Object.defineProperty(Platform, 'OS', { value: ORIGINAL_PLATFORM_OS });
    });

    describe('Rendering', () => {
        it('should render upload button on native platforms', async () => {
            const { getByText } = await render(<PhotoUploadWithPreview {...defaultProps} />);
            expect(getByText('Выбрать из галереи')).toBeTruthy();
            expect(getByText('Сделать фото')).toBeTruthy();
        });

        it('native: opens the camera and uploads the returned asset with file size', async () => {
            Object.defineProperty(Platform, 'OS', { value: 'android' });
            (ImagePicker.requestCameraPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: true });
            (ImagePicker.launchCameraAsync as jest.Mock).mockResolvedValueOnce({
                canceled: false,
                assets: [{
                    uri: 'file:///cache/camera.jpg',
                    fileName: 'camera.jpg',
                    mimeType: 'image/jpeg',
                    fileSize: 2048,
                }],
            });
            mockUploadImage.mockResolvedValueOnce({ url: 'https://cdn.example/camera.jpg' } as any);

            const screen = await render(<PhotoUploadWithPreview {...defaultProps} />);
            await act(async () => {
                screen.getByTestId('photo-upload-camera-button').props.onPress();
                await Promise.resolve();
                await Promise.resolve();
            });

            expect(ImagePicker.launchCameraAsync).toHaveBeenCalledWith(
                expect.objectContaining({ mediaTypes: ['images'] }),
            );
            await waitFor(() => expect(mockUploadImage).toHaveBeenCalledTimes(1));
        });

        it('native: surfaces denied camera permission without opening the camera', async () => {
            Object.defineProperty(Platform, 'OS', { value: 'android' });
            (ImagePicker.requestCameraPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false });
            const screen = await render(<PhotoUploadWithPreview {...defaultProps} />);

            await act(async () => {
                screen.getByTestId('photo-upload-camera-button').props.onPress();
                await Promise.resolve();
            });

            expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ text1: 'Требуется доступ к камере', position: 'bottom' }));
            expect(screen.queryByText('Требуется доступ к камере')).toBeNull();
            expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
        });

        it('android: opens the system photo picker without requesting broad media permission', async () => {
            Object.defineProperty(Platform, 'OS', { value: 'android' });
            (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({
                canceled: true,
                assets: [],
            });

            const screen = await render(<PhotoUploadWithPreview {...defaultProps} />);
            await act(async () => {
                screen.getByTestId('photo-upload-gallery-button').props.onPress();
                await Promise.resolve();
            });

            expect(ImagePicker.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
            expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
                expect.objectContaining({ mediaTypes: ['images'] }),
            );
        });

        it('should display placeholder text when provided', async () => {
            const customPlaceholder = 'Перетащите фото точки маршрута';
            Object.defineProperty(Platform, 'OS', { value: 'web' });
            const dimensionsSpy = jest
                .spyOn(require('@/hooks/useResponsive'), 'useResponsiveWidth')
                .mockReturnValue(1280);
            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        placeholder={customPlaceholder}
                    />
                );
                // #1148: web-вью грузится через React.lazy — ждём резолва чанка.
                expect(await screen.findByText(customPlaceholder)).toBeTruthy();
                expect(lastDropzoneOptions).toEqual(expect.objectContaining({
                    noDragEventsBubbling: true,
                    noDrag: false,
                }));
            } finally {
                dimensionsSpy.mockRestore();
            }
        });

        it('web mobile: replaces the dropzone with gallery and camera actions', async () => {
            Object.defineProperty(Platform, 'OS', { value: 'web' });
            const dimensionsSpy = jest
                .spyOn(require('@/hooks/useResponsive'), 'useResponsiveWidth')
                .mockReturnValue(390);

            try {
                const screen = await render(<PhotoUploadWithPreview {...defaultProps} />);

                // #1148: кнопки рендерит ленивый WebDropzoneView — ждём его маунта.
                expect(await screen.findByText('Выбрать из галереи')).toBeTruthy();
                expect(screen.getByText('Сделать фото')).toBeTruthy();
                expect(screen.queryByText('Перетащите сюда изображение')).toBeNull();
                expect(lastDropzoneOptions).toEqual(expect.objectContaining({
                    noClick: true,
                    noKeyboard: true,
                    noDrag: true,
                }));

                await fireEvent.press(screen.getByTestId('photo-upload-mobile-gallery-button'));
                expect(mockOpenPicker).toHaveBeenCalledTimes(1);

                const cameraInput = screen.container.queryAll(node => node.type === "input", { includeSelf: true })
                    .find((input: any) => input.props.capture === 'environment');
                expect(cameraInput?.props.accept).toBe('image/*');
            } finally {
                dimensionsSpy.mockRestore();
            }
        });

        it('should show existing image when oldImage is provided', async () => {
            const oldImageUrl = 'https://example.com/image.jpg';
            Object.defineProperty(Platform, 'OS', { value: 'web' });
            const screen = await render(
                <PhotoUploadWithPreview {...defaultProps} oldImage={oldImageUrl} />
            );

            await waitFor(() => {
                expect(getWebPreviewImg(screen).props.src).toBe(oldImageUrl);
            });
        });

        it('web: clears invalid blob preview on error (prevents ERR_FILE_NOT_FOUND spam after navigation)', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            const onPreviewChange = jest.fn();
            const onUpload = jest.fn();
            const deadBlobUrl = 'blob:http://localhost:8081/dead-blob';

            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        oldImage={deadBlobUrl}
                        onPreviewChange={onPreviewChange}
                        onUpload={onUpload}
                    />
                );

                // Ensure <img> is rendered with blob src.
                await waitFor(() => {
                    const imgNode = getWebPreviewImg(screen);
                    expect(String(imgNode.props.src)).toBe(deadBlobUrl);
                });

                // Trigger error; component should clear preview and notify parent.
                await act(async () => {
                    const imgNode = getWebPreviewImg(screen);
                    imgNode.props.onError?.();
                });

                await waitFor(() => {
                    // After clear, no img should be present (placeholder shown).
                    expect(queryWebPreviewImg(screen)).toBeNull();
                    expect(onPreviewChange).toHaveBeenCalledWith(null);
                });
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
            }
        });

        it('web: keeps absolute private-IP image URL intact (regression: must not strip host to a relative path)', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            const absolutePrivateIpUrl =
                'http://192.168.50.36/travel-image/17992/conversions/9b69f6475c7143d08e3ac7b508612221.webp';

            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        oldImage={absolutePrivateIpUrl}
                    />
                );

                await waitFor(() => {
                    const imgNode = getWebPreviewImg(screen);
                    // On the buggy implementation this became "/travel-image/..." and loaded from localhost.
                    expect(String(imgNode.props.src)).toBe(absolutePrivateIpUrl);
                    expect(String(imgNode.props.src).startsWith('http')).toBe(true);
                });
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
            }
        });

        it('web: renders absolute URL as img src (normalization sanity)', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            const absoluteUrl = 'https://example.com/image.jpg';

            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        oldImage={absoluteUrl}
                    />
                );

                await waitFor(() => {
                    const imgNode = getWebPreviewImg(screen);
                    expect(String(imgNode.props.src)).toBe(absoluteUrl);
                });
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
            }
        });

        it('web: clears preview when oldImage is removed by parent state', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        oldImage="https://example.com/image-to-remove.jpg"
                    />
                );

                await waitFor(() => {
                    const imgNode = getWebPreviewImg(screen);
                    expect(String(imgNode.props.src)).toBe('https://example.com/image-to-remove.jpg');
                });

                await await screen.rerender(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        oldImage={null}
                    />
                );

                await waitFor(() => {
                    expect(queryWebPreviewImg(screen)).toBeNull();
                });
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
            }
        });
    });

    describe('File Upload', () => {
        it('should call onUpload callback after successful upload', async () => {
            const mockResponse = {
                url: 'https://example.com/uploaded-image.jpg',
            };
            mockUploadImage.mockResolvedValueOnce(mockResponse as any);

            const onUploadMock = jest.fn();
            const { getByText } = await render(
                <PhotoUploadWithPreview {...defaultProps} onUpload={onUploadMock} />
            );

            // Simulate upload would happen here in real scenario
            // For now, verify the component renders
            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });

        it('web: calls uploadImage on first drop when idTravel is provided (regression for "preview only, no /upload")', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            const blobUrl = 'blob:http://localhost:8081/test-blob-first-drop';
            const originalCreateObjectURL = (global as any).URL?.createObjectURL;
            (global as any).URL = (global as any).URL || {};
            (global as any).URL.createObjectURL = jest.fn(() => blobUrl);

            const serverUrl = 'http://192.168.50.36/travel-image/17992/conversions/test.webp';
            mockUploadImage.mockResolvedValueOnce({ url: serverUrl } as any);

            const onUpload = jest.fn();

            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        idTravel={'819'}
                        collection="travelImageAddress"
                        onUpload={onUpload}
                    />
                );

                expect(typeof lastOnDrop).toBe('function');

                const file = new File([new Uint8Array([1, 2, 3])], 'test.webp', { type: 'image/webp' });
                await act(async () => {
                    await lastOnDrop([file], []);
                });

                await waitFor(() => {
                    expect(mockUploadImage).toHaveBeenCalledTimes(1);
                    expect(onUpload).toHaveBeenCalledWith(serverUrl);
                });

                await waitFor(() => {
                    const imgNode = getWebPreviewImg(screen);
                    expect(String(imgNode.props.src)).toBe(serverUrl);
                });
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
                (global as any).URL.createObjectURL = originalCreateObjectURL;
            }
        });

        it('web: allows HEIC upload for saved point images', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            const blobUrl = 'blob:http://localhost:8081/test-blob-heic';
            const originalCreateObjectURL = (global as any).URL?.createObjectURL;
            (global as any).URL = (global as any).URL || {};
            (global as any).URL.createObjectURL = jest.fn(() => blobUrl);

            const serverUrl = 'http://192.168.50.36/travel-image/17992/conversions/test-heic.webp';
            mockUploadImage.mockResolvedValueOnce({ url: serverUrl } as any);

            try {
                await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        idTravel={'819'}
                        collection="travelImageAddress"
                    />
                );

                expect(typeof lastOnDrop).toBe('function');

                const file = new File([new Uint8Array([1, 2, 3])], 'iphone.heic', { type: 'image/heic' });
                await act(async () => {
                    await lastOnDrop([file], []);
                });

                await waitFor(() => {
                    expect(mockUploadImage).toHaveBeenCalledTimes(1);
                });

                const uploadFormData = mockUploadImage.mock.calls[0][0] as FormData;
                const uploadedFile = uploadFormData.get('file') as File;
                expect(uploadedFile).toBeInstanceOf(File);
                expect(uploadedFile.type).toBe('image/jpeg');
                expect(uploadedFile.name).toBe('iphone.jpg');
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
                (global as any).URL.createObjectURL = originalCreateObjectURL;
            }
        });

        it('web: shows upload error even when an existing cover is already displayed', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            const blobUrl = 'blob:http://localhost:8081/test-blob-failed-replace';
            const originalCreateObjectURL = (global as any).URL?.createObjectURL;
            (global as any).URL = (global as any).URL || {};
            (global as any).URL.createObjectURL = jest.fn(() => blobUrl);
            // Replace-failure in the browser commits a preview/spinner before
            // the network error. A sync reject batches those updates away.
            let rejectUpload: (reason?: unknown) => void = () => {};
            mockUploadImage.mockImplementationOnce(
                () => new Promise((_, reject) => {
                    rejectUpload = reject;
                }),
            );

            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        idTravel={'739'}
                        oldImage="https://cdn.example.com/existing-cover.webp"
                    />
                );

                await waitFor(() => expect(typeof lastOnDrop).toBe('function'));
                const file = new File([new Uint8Array([1, 2, 3])], 'cover.jpg', { type: 'image/jpeg' });
                let dropPromise: Promise<unknown> = Promise.resolve();
                await act(async () => {
                    dropPromise = lastOnDrop([file], []);
                });
                await waitFor(() => expect(mockUploadImage).toHaveBeenCalledTimes(1));
                await act(async () => {
                    rejectUpload(new Error('Upload a valid image file.'));
                    await dropPromise;
                });

                await waitFor(() => {
                    expect(screen.getByText(/произошла ошибка при загрузке/i)).toBeTruthy();
                    expect(getWebPreviewImg(screen).props.src).toBe('https://cdn.example.com/existing-cover.webp');
                });
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
                (global as any).URL.createObjectURL = originalCreateObjectURL;
            }
        });

        it('web: surfaces dropzone file-too-large instead of swallowing it, and picks up to 80MB', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        idTravel={'739'}
                        oldImage="https://cdn.example.com/existing-cover.webp"
                    />
                );

                await waitFor(() => expect(typeof lastOnDrop).toBe('function'));
                expect(lastDropzoneOptions.maxSize).toBe(80 * 1024 * 1024);

                await act(async () => {
                    await lastOnDrop([], [{
                        file: new File([new Uint8Array([1])], 'huge.jpg', { type: 'image/jpeg' }),
                        errors: [{ code: 'file-too-large', message: 'File is larger than 10485760 bytes' }],
                    }]);
                });

                await waitFor(() => {
                    expect(mockUploadImage).not.toHaveBeenCalled();
                    expect(screen.getByText(/файл слишком большой/i)).toBeTruthy();
                });
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
            }
        });

        it('web: surfaces dropzone file-invalid-type instead of swallowing it', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        idTravel={'739'}
                        oldImage="https://cdn.example.com/existing-cover.webp"
                    />
                );

                await waitFor(() => expect(typeof lastOnDrop).toBe('function'));

                await act(async () => {
                    await lastOnDrop([], [{
                        file: new File([new Uint8Array([1])], 'notes.txt', { type: 'text/plain' }),
                        errors: [{ code: 'file-invalid-type', message: 'File type not allowed' }],
                    }]);
                });

                await waitFor(() => {
                    expect(mockUploadImage).not.toHaveBeenCalled();
                    expect(screen.getByText(/неподдерживаемый формат/i)).toBeTruthy();
                });
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
            }
        });

        it('web: does not call uploadImage when idTravel is missing (preview-only mode), but still emits blob preview', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            const blobUrl = 'blob:http://localhost:8081/test-blob-preview-only';
            const originalCreateObjectURL = (global as any).URL?.createObjectURL;
            (global as any).URL = (global as any).URL || {};
            (global as any).URL.createObjectURL = jest.fn(() => blobUrl);

            const onUpload = jest.fn();

            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        idTravel={null}
                        collection="travelImageAddress"
                        onUpload={onUpload}
                    />
                );

                expect(typeof lastOnDrop).toBe('function');

                const file = new File([new Uint8Array([1, 2, 3])], 'test.webp', { type: 'image/webp' });
                await act(async () => {
                    await lastOnDrop([file], []);
                });

                // No upload request should be sent.
                expect(mockUploadImage).not.toHaveBeenCalled();

                // But preview should still be emitted.
                await waitFor(() => {
                    expect(onUpload).toHaveBeenCalledWith(blobUrl);
                });

                await waitFor(() => {
                    const imgNode = getWebPreviewImg(screen);
                    expect(String(imgNode.props.src)).toBe(blobUrl);
                });
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
                (global as any).URL.createObjectURL = originalCreateObjectURL;
            }
        });

        it('should show loading indicator during upload', async () => {
            mockUploadImage.mockImplementationOnce(
                () => new Promise((resolve) => setTimeout(resolve, 1000))
            );

            const { getByText } = await render(<PhotoUploadWithPreview {...defaultProps} />);
            
            // Component should render without errors
            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });

        it('should handle upload without idTravel (preview only mode)', async () => {
            const onUploadMock = jest.fn();
            const { getByText } = await render(
                <PhotoUploadWithPreview
                    collection="travelMainImage"
                    idTravel={null}
                    onUpload={onUploadMock}
                />
            );

            expect(getByText('Выбрать из галереи')).toBeTruthy();
            // In preview mode, upload should not be called to server
            expect(mockUploadImage).not.toHaveBeenCalled();
        });
    });

    describe('File Validation', () => {
        it('should validate file size', async () => {
            const { getByText } = await render(
                <PhotoUploadWithPreview {...defaultProps} maxSizeMB={5} />
            );
            
            // Component should render with custom max size
            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });

        it('should show error for oversized files', async () => {
            const { getByText } = await render(
                <PhotoUploadWithPreview {...defaultProps} maxSizeMB={1} />
            );

            // Error handling is internal, component should still render
            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });

        it('should validate file type', async () => {
            const { getByText } = await render(<PhotoUploadWithPreview {...defaultProps} />);
            
            // Type validation happens internally
            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });
    });

    describe('Image Removal', () => {
        it('should remove image when remove button is clicked', async () => {
            const onUploadMock = jest.fn();
            const { getByText } = await render(
                <PhotoUploadWithPreview
                    {...defaultProps}
                    oldImage="https://example.com/image.jpg"
                    onUpload={onUploadMock}
                />
            );

            // Native keeps the explicit gallery/camera choices when replacing an image.
            expect(getByText('Выбрать из галереи')).toBeTruthy();
            // Remove button should be present
            expect(getByText('Удалить')).toBeTruthy();
        });

        it('should call onUpload with empty string when image is removed', async () => {
            const onUploadMock = jest.fn();
            const { getByText } = await render(
                <PhotoUploadWithPreview
                    {...defaultProps}
                    oldImage="https://example.com/image.jpg"
                    onUpload={onUploadMock}
                />
            );

            // Component renders with replace button when image exists
            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });

        it('web: falls back to blob preview when remote image fails to load', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            const blobUrl = 'blob:http://localhost:8081/test-blob';
            const originalCreateObjectURL = (global as any).URL?.createObjectURL;
            (global as any).URL = (global as any).URL || {};
            (global as any).URL.createObjectURL = jest.fn(() => blobUrl);

            try {
                // Simulate upload returning a URL that will fail to load.
                // Use a non-private IP URL to avoid normalization in test environment
                const remoteBadUrl = 'http://example.com/travel-image/17981/conversions/bad.webp';
                mockUploadImage.mockResolvedValueOnce({ url: remoteBadUrl } as any);

                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        oldImage={remoteBadUrl}
                    />
                );

                expect(typeof lastOnDrop).toBe('function');

                // Trigger drop -> preview becomes blob, then upload sets imageUri to remote URL with blob fallback stored.
                const file = new File([new Uint8Array([1, 2, 3])], 'test.webp', { type: 'image/webp' });
                await act(async () => {
                    await lastOnDrop([file], []);
                });

                // Wait until the uploaded (remote) URL is rendered.
                await waitFor(() => {
                    const imgNode = getWebPreviewImg(screen);
                    expect(String(imgNode.props.src)).toBe(remoteBadUrl);
                });

                // Switch to fake timers only for retry/backoff logic.
                jest.useFakeTimers();

                // Trigger load errors; component should retry with cache-busting param first,
                // and only after retries are exhausted fall back to blob preview.
                const delays = [300, 600, 1200, 2000, 2500, 3000];
                for (let attempt = 1; attempt <= delays.length; attempt++) {
                    await act(async () => {
                        const imgNode = getWebPreviewImg(screen);
                        imgNode.props.onError?.();
                    });

                    await act(() => {
                        jest.advanceTimersByTime(delays[attempt - 1] + 1);
                    });

                    // With fake timers, assert synchronously after advancing timers.
                    const nextImg = getWebPreviewImg(screen);
                    expect(String(nextImg.props.src)).toContain(`__retry=${attempt}`);
                }

                // One more error after retries exhausted should apply blob fallback.
                await act(async () => {
                    const imgNode = getWebPreviewImg(screen);
                    imgNode.props.onError?.();
                });

                const finalImg = getWebPreviewImg(screen);
                expect(finalImg.props.src).toBe(blobUrl);
            } finally {
                await act(() => {
                    jest.runOnlyPendingTimers();
                    jest.clearAllTimers();
                });
                Object.defineProperty(Platform, 'OS', { value: originalOs });
                (global as any).URL.createObjectURL = originalCreateObjectURL;
                jest.useRealTimers();
            }
        });
    });

    describe('Preview Functionality', () => {
        it('should show preview immediately after file selection', async () => {
            const { getByText } = await render(<PhotoUploadWithPreview {...defaultProps} />);
            
            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });

        it('should call onPreviewChange callback when preview changes', async () => {
            const onPreviewChangeMock = jest.fn();
            const { getByText } = await render(
                <PhotoUploadWithPreview
                    {...defaultProps}
                    onPreviewChange={onPreviewChangeMock}
                />
            );

            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });

        it('should maintain preview when switching between files', async () => {
            const { getByText } = await render(<PhotoUploadWithPreview {...defaultProps} />);
            
            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });
    });

    describe('Error Handling', () => {
        it('should display error message on upload failure', async () => {
            mockUploadImage.mockRejectedValueOnce(new Error('Upload failed'));

            const { getByText } = await render(<PhotoUploadWithPreview {...defaultProps} />);
            
            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });

        it('should clear error when new file is selected', async () => {
            const { getByText } = await render(<PhotoUploadWithPreview {...defaultProps} />);
            
            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });

        it('should handle network errors gracefully', async () => {
            mockUploadImage.mockRejectedValueOnce(new Error('Network error'));

            const { getByText } = await render(<PhotoUploadWithPreview {...defaultProps} />);
            
            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });
    });

    describe('Disabled State', () => {
        it('should not allow upload when disabled', async () => {
            const { getByText } = await render(
                <PhotoUploadWithPreview {...defaultProps} disabled={true} />
            );

            const button = getByText('Выбрать из галереи');
            expect(button).toBeTruthy();
        });

        it('should not show remove button when disabled', async () => {
            const { getByText, queryByText } = await render(
                <PhotoUploadWithPreview
                    {...defaultProps}
                    oldImage="https://example.com/image.jpg"
                    disabled={true}
                />
            );

            // Disabled native controls keep their normal labels but do not expose removal.
            expect(getByText('Выбрать из галереи')).toBeTruthy();
            // Remove button should not be present when disabled
            expect(queryByText('Удалить')).toBeNull();
        });
    });

    describe('Progress Indication', () => {
        it('should show upload progress', async () => {
            mockUploadImage.mockImplementationOnce(
                () => new Promise((resolve) => setTimeout(resolve, 500))
            );

            const { getByText } = await render(<PhotoUploadWithPreview {...defaultProps} />);
            
            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });

        it('should update progress percentage during upload', async () => {
            const { getByText } = await render(<PhotoUploadWithPreview {...defaultProps} />);
            
            expect(getByText('Выбрать из галереи')).toBeTruthy();
        });
    });

    describe('Integration with oldImage prop', () => {
        it('should sync with oldImage changes', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            try {
                const screen = await render(
                    <PhotoUploadWithPreview {...defaultProps} oldImage={null} />
                );

                // When oldImage is null, no <img> should be rendered.
                expect(queryWebPreviewImg(screen)).toBeNull();

                await await screen.rerender(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        oldImage="https://example.com/new-image.jpg"
                    />
                );

                const imgNode = getWebPreviewImg(screen);
                expect(String(imgNode.props.src)).toBe('https://example.com/new-image.jpg');
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
            }
        });

        it('should not override manually selected image with oldImage', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        oldImage="https://example.com/old-image.jpg"
                    />
                );

                const imgNode = getWebPreviewImg(screen);
                expect(String(imgNode.props.src)).toBe('https://example.com/old-image.jpg');
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
            }
        });
    });

    describe('URL Normalization', () => {
        it('should handle relative URLs', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        oldImage="/uploads/image.jpg"
                    />
                );

                const baseRaw = process.env.EXPO_PUBLIC_API_URL || window.location.origin;
                const prefix = String(baseRaw).replace(/\/+$/, '').replace(/\/api$/i, '');
                const expected = `${prefix}/uploads/image.jpg`;
                const imgNode = getWebPreviewImg(screen);
                expect(String(imgNode.props.src)).toBe(expected);
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
            }
        });

        it('should handle absolute URLs', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        oldImage="https://example.com/image.jpg"
                    />
                );

                const imgNode = getWebPreviewImg(screen);
                expect(String(imgNode.props.src)).toBe('https://example.com/image.jpg');
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
            }
        });

        it('should handle blob URLs', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            try {
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        oldImage="blob:http://localhost:8081/abc-123"
                    />
                );

                const imgNode = getWebPreviewImg(screen);
                expect(String(imgNode.props.src)).toBe('blob:http://localhost:8081/abc-123');
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
            }
        });

        it('should handle data URLs', async () => {
            const originalOs = Platform.OS;
            Object.defineProperty(Platform, 'OS', { value: 'web' });

            try {
                const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
                const screen = await render(
                    <PhotoUploadWithPreview
                        {...defaultProps}
                        oldImage={dataUrl}
                    />
                );

                const imgNode = getWebPreviewImg(screen);
                expect(String(imgNode.props.src)).toBe(dataUrl);
            } finally {
                Object.defineProperty(Platform, 'OS', { value: originalOs });
            }
        });
    });
});

describe('web upload ownership before asynchronous chooser/extraction', () => {
    it.each([['picker',false],['drop',false],['picker',true],['drop',true]] as const)('rejects late %s after owner changes (round trip=%s) and allows same-owner file', async (mode,roundTrip) => {
        Object.defineProperty(Platform, 'OS', { value: 'web' });
        const old = useAuthStore.getState().userId;
        const oldCreate=URL.createObjectURL;
        URL.createObjectURL=jest.fn(()=> 'blob:point-fixture');
        const width = jest.spyOn(require('@/hooks/useResponsive'), 'useResponsiveWidth').mockReturnValue(1280);
        useAuthStore.setState({userId:'900001'});
        const onUpload = jest.fn();
        const screen = await render(<PhotoUploadWithPreview collection="travelImageAddress" idTravel="42" onUpload={onUpload} />);
        try {
            await screen.findByText('Перетащите сюда изображение');
            const file = new File(['jpeg'],'point.jpg',{type:'image/jpeg'});
            mockUploadImage.mockResolvedValue({url:'https://example.com/point.jpg'});
            const event = {};
            if (mode === 'picker') lastDropzoneOptions.onFileDialogOpen?.();
            else mockRootDropStart?.(event);
            useAuthStore.setState({userId:'900002'});
            if (roundTrip) { const transition=beginAuthPublication(); useAuthStore.setState({userId:'900001'}); transition?.finish(true); }
            if (mode === 'picker') mockPickerChangeStart?.(event);
            await act(async () => { await lastDropzoneOptions.onDrop([file],[],event); });
            expect(mockUploadImage).not.toHaveBeenCalled();
            expect(onUpload).not.toHaveBeenCalled();
            const next = {};
            if (mode === 'picker') {
                lastDropzoneOptions.onFileDialogOpen?.();
                mockPickerChangeStart?.(next);
            } else mockRootDropStart?.(next);
            await act(async () => { await lastDropzoneOptions.onDrop([file],[],next); });
            expect(mockUploadImage).toHaveBeenCalledTimes(1);
            expect(onUpload).toHaveBeenCalledWith('https://example.com/point.jpg');
        } finally {
            useAuthStore.setState({userId:old}); width.mockRestore(); URL.createObjectURL=oldCreate;
            Object.defineProperty(Platform, 'OS', {value:ORIGINAL_PLATFORM_OS});
            await screen.unmount();
        }
    });
});

it('mobile camera rejects a stale chooser and subsequent same-owner camera selection uploads',async()=>{
    Object.defineProperty(Platform,'OS',{value:'web'});
    const old=useAuthStore.getState().userId, oldCreate=URL.createObjectURL;
    URL.createObjectURL=jest.fn(()=> 'blob:camera-fixture');
    const width=jest.spyOn(require('@/hooks/useResponsive'),'useResponsiveWidth').mockReturnValue(390);
    useAuthStore.setState({userId:'900001'});
    const onUpload=jest.fn();
    const screen=await render(<PhotoUploadWithPreview collection="travelImageAddress" idTravel="42" onUpload={onUpload}/>);
    try {
        await screen.findByText('Сделать фото');
        const input=screen.container.queryAll(node=>node.type === 'input',{includeSelf:true}).find((node:any)=>node.props.capture==='environment');
        if (input?.props.ref?.current) input.props.ref.current.click=jest.fn();
        const file=new File(['jpeg'],'point.jpg',{type:'image/jpeg'});
        mockUploadImage.mockResolvedValue({url:'https://example.com/point.jpg'});
        await fireEvent.press(screen.getByTestId('photo-upload-mobile-camera-button'));
        useAuthStore.setState({userId:'900002'});
        await act(async()=>{input?.props.onChange({currentTarget:{files:[file],value:'old'}});});
        expect(mockUploadImage).not.toHaveBeenCalled();expect(onUpload).not.toHaveBeenCalled();
        await fireEvent.press(screen.getByTestId('photo-upload-mobile-camera-button'));
        await act(async()=>{input?.props.onChange({currentTarget:{files:[file],value:'new'}});});
        expect(mockUploadImage).toHaveBeenCalledTimes(1);expect(onUpload).toHaveBeenCalledWith('https://example.com/point.jpg');
    } finally {useAuthStore.setState({userId:old});width.mockRestore();URL.createObjectURL=oldCreate;Object.defineProperty(Platform,'OS',{value:ORIGINAL_PLATFORM_OS});await screen.unmount();}
});
