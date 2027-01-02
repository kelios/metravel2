// __tests__/components/ArticleEditor.ios.test.tsx
import { KeyboardFormContext } from '@/components/ui/keyboardFormContext';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { Alert, TextInput } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { uploadImage } from '@/api/misc';
import { showToast } from '@/utils/toast';

const mockWebViewPostMessage = jest.fn();
const mockWebViewMounts = { count: 0 };
let mockIsAuthenticated = true;
let mockScopeKey: string | null = 'verified-session-A';
let mockUserId: string | null = '1';
let mockDocumentCounter = 0;

jest.mock('@/hooks/useTheme', () => {
  const { getThemedColors } = require('@/constants/designSystem');
  const state = { colors: getThemedColors(false) };
  return {
    useThemedColors: () => state.colors,
    __setThemedColors: (colors: ReturnType<typeof getThemedColors>) => {
      state.colors = colors;
    },
  };
});

// Mock WebView
jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  
  return {
    WebView: React.forwardRef((props: any, ref: any) => {
      React.useEffect(() => {
        mockWebViewMounts.count += 1;
      }, []);
      
      // Fixture messages originate in the selected document by default, just as
      // the real inline Quill bridge does. Adversarial tests use rawOnMessage.
      const runtime = React.useRef({ document: `fixture-${++mockDocumentCounter}`, ready: false });
      const sourceActivation = /var SOURCE_ACTIVATION = "([^"]+)"/.exec(props.source.html)?.[1];
      const deliver = (data: any) => props.onMessage({ nativeEvent: { data: JSON.stringify({
        ...data, sourceActivation, documentActivation: runtime.current.document,
      }) } });
      // Like the real page, only the document on screen answers a command addressed to it.
      React.useImperativeHandle(ref, () => ({
        postMessage: (raw: string) => {
          mockWebViewPostMessage(raw);
          const data = JSON.parse(raw);
          if (data.type === 'prove-document' && runtime.current.ready && data.sourceActivation === sourceActivation
            && data.documentActivation === runtime.current.document) deliver({ type: 'document-proof', nonce: data.nonce });
        },
      }));
      return React.createElement(View, {
        testID: 'editor-webview', ...props, rawOnMessage: props.onMessage, rawOnLoadStart: props.onLoadStart,
        fixtureSourceActivation: sourceActivation,
        fixtureDocumentActivation: runtime.current.document,
        onMessage: (event: any) => {
          const data = JSON.parse(event.nativeEvent.data);
          if (!runtime.current.ready && ['content-change', 'anchor-insert-error'].includes(data.type)) {
            runtime.current.ready = true; deliver({ type: 'ready' });
          }
          if (data.type === 'ready') runtime.current.ready = true;
          deliver(data);
        },
        onLoadStart: (event: any) => {
          runtime.current = { document: `fixture-${++mockDocumentCounter}`, ready: false };
          props.onLoadStart?.(event);
        },
      });
    }),
  };
});

// Mock ImagePicker
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(() =>
    Promise.resolve({ status: 'granted', canAskAgain: true, granted: true, expires: 'never' })
  ),
  requestCameraPermissionsAsync: jest.fn(() =>
    Promise.resolve({ status: 'granted', canAskAgain: true, granted: true, expires: 'never' })
  ),
  launchImageLibraryAsync: jest.fn(() =>
    Promise.resolve({
      canceled: false,
      assets: [{ uri: 'file://test-image.jpg', width: 100, height: 100 }],
    })
  ),
  MediaTypeOptions: { Images: 'Images' },
}));

// Mock uploadImage
// #2127: сообщения редактора — тостом (общий канал), Alert.alert не вызывается.
jest.mock('@/utils/toast', () => ({
  ...jest.requireActual('@/utils/toast'),
  showToast: jest.fn(async () => undefined),
}));

jest.mock('@/api/misc', () => ({
  uploadImage: jest.fn(() =>
    Promise.resolve({ id: 'img-123', url: 'https://example.com/uploaded.jpg' })
  ),
}));

// Mock AuthContext
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: mockIsAuthenticated, userId: mockIsAuthenticated ? mockUserId : null }),
}));

jest.mock('@/utils/catalogMatchScope', () => ({
  getCatalogMatchScopeKey: () => mockScopeKey,
  getNoCatalogMatchScope: () => null,
  subscribeCatalogMatchScope: () => () => {},
}));

describe('ArticleEditor.ios Component', () => {
  let ArticleEditor: any;

  beforeAll(async () => {
    ArticleEditor = (await import('@/components/article/ArticleEditor.ios')).default;
  });

  const mockOnChange = jest.fn();
  const mockOnAutosave = jest.fn();

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(Alert, 'alert');
    jest.clearAllMocks();
    mockIsAuthenticated = true;
    mockScopeKey = 'verified-session-A';
    mockUserId = '1';
    jest.useRealTimers();
    jest.clearAllTimers();
  });

  const renderComponent = async (props = {}) => await render(
    <ArticleEditor
      content=""
      onChange={mockOnChange}
      autosaveMode="standalone"
      onAutosave={mockOnAutosave}
      idTravel="123"
      {...props}
    />
  );

  it('should render without crashing', async () => {
    const { getByTestId } = await renderComponent();
    
    expect(getByTestId('editor-webview')).toBeTruthy();
  });

  it('should render header with label', async () => {
    const { getByText } = await render(
      <ArticleEditor
        label="Описание путешествия"
        content=""
        onChange={mockOnChange}
      />
    );
    
    expect(getByText('Описание путешествия')).toBeTruthy();
  });

  it('should render undo/redo buttons', async () => {
    const { getAllByRole } = await renderComponent();
    
    const buttons = getAllByRole('button');
    expect(buttons.length).toBeGreaterThanOrEqual(2); // Undo, Redo, и возможно Image
  });

  it('should render image picker button for default variant', async () => {
    const { getAllByRole } = await renderComponent();

    // Basic structural assertion: toolbar buttons are rendered.
    const buttons = getAllByRole('button');
    expect(buttons.length).toBeGreaterThanOrEqual(3);
  });

  it('should render image picker button for compact variant', async () => {
    const { getByLabelText } = await render(
      <ArticleEditor
        content=""
        onChange={mockOnChange}
        variant="compact"
      />
    );

    expect(getByLabelText('Добавить изображение')).toBeTruthy();
  });

  it('should deliver content changes from WebView immediately', async () => {
    const { getByTestId } = await renderComponent();

    const webView = getByTestId('editor-webview');
    
    // Simulate user typing (source: 'user')
    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'content-change',
          html: '<p>Updated content</p>',
          source: 'user',
        }),
      },
    });

    // The form owner receives content immediately.
    await waitFor(() => {
      expect(mockOnChange).toHaveBeenCalledWith('<p>Updated content</p>');
    }, { timeout: 500 });
  });

  it.each(['Next', 'Save', 'Back'])('delivers the last input to the form before immediate %s', async (action) => {
    jest.useFakeTimers();
    // The wizard's setFormData updates its current value ref synchronously.
    // Model that ownership boundary, then immediately snapshot/remove editor.
    let formHtml = '<p>Initial</p>';
    const onChange = jest.fn((html: string) => { formHtml = html; });
    const { getByTestId, unmount } = await render(
      <ArticleEditor idTravel="123" content={formHtml} onChange={onChange} />,
    );
    await fireEvent(getByTestId('editor-webview'), 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'content-change', html: '<p>Initial!</p>', source: 'user' }) },
    });
    const savedOrNextDraft = { action, description: formHtml };
    await unmount();
    jest.advanceTimersByTime(1000);
    expect(savedOrNextDraft.description).toBe('<p>Initial!</p>');
    expect(onChange).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('cancels a pending standalone network save on discard and ignores a late bridge message', async () => {
    jest.useFakeTimers();
    const { getByTestId, unmount } = await renderComponent({ autosaveDelay: 500 });
    const handler = getByTestId('editor-webview').props.onMessage;
    const message = (html: string) => ({ nativeEvent: { data: JSON.stringify({ type: 'content-change', html, source: 'user' }) } });
    await fireEvent(getByTestId('editor-webview'), 'message', message('<p>Discard me</p>'));
    await unmount();
    mockOnChange.mockClear();
    await act(async () => { handler(message('<p>Late discarded content</p>')); });
    jest.advanceTimersByTime(1000);
    expect(mockOnChange).not.toHaveBeenCalled();
    expect(mockOnAutosave).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it('cancels a pending standalone save when the owning article changes', async () => {
    jest.useFakeTimers();
    const { getByTestId, rerender } = await renderComponent({ autosaveDelay: 500 });
    await fireEvent(getByTestId('editor-webview'), 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'content-change', html: '<p>Old owner</p>', source: 'user' }) },
    });
    const oldHandler = getByTestId('editor-webview').props.onMessage;
    const newAutosave = jest.fn();
    await rerender(<ArticleEditor idTravel="456" content="<p>New owner</p>" onChange={mockOnChange}
      autosaveMode="standalone" onAutosave={newAutosave} autosaveDelay={500} />);
    mockOnChange.mockClear();
    await act(async () => { oldHandler({ nativeEvent: { data: JSON.stringify({
      type: 'content-change', html: '<p>Late old owner</p>', source: 'user',
    }) } }); });
    jest.advanceTimersByTime(1000);
    expect(mockOnChange).not.toHaveBeenCalled();
    expect(mockOnAutosave).not.toHaveBeenCalled();
    expect(newAutosave).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it('delivers every latest input immediately but persists only the final standalone content at the debounce boundary', async () => {
    jest.useFakeTimers();
    const { getByTestId } = await renderComponent({ autosaveDelay: 500 });
    const editor = getByTestId('editor-webview');
    for (const html of ['<p>A</p>', '<p>AB</p>', '<p>ABC</p>']) {
      await fireEvent(editor, 'message', {
        nativeEvent: { data: JSON.stringify({ type: 'content-change', html, source: 'user' }) },
      });
      expect(mockOnChange).toHaveBeenLastCalledWith(html);
      jest.advanceTimersByTime(20);
    }
    expect(mockOnAutosave).not.toHaveBeenCalled();
    // A repeated bridge message is not a new edit or a second save.
    await fireEvent(editor, 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'content-change', html: '<p>ABC</p>', source: 'user' }) },
    });
    expect(mockOnChange).toHaveBeenCalledTimes(3);
    await act(async () => { jest.advanceTimersByTime(500); });
    expect(mockOnAutosave).toHaveBeenCalledTimes(1);
    expect(mockOnAutosave).toHaveBeenCalledWith('<p>ABC</p>');
    jest.useRealTimers();
  });

  it('should keep the native WebView source stable when parent echoes typed content', async () => {
    const { getByTestId, rerender } = await render(
      <ArticleEditor
        content="<p>Initial</p>"
        onChange={mockOnChange}
        autosaveMode="standalone"
        onAutosave={mockOnAutosave}
        idTravel="123"
      />
    );

    const webView = getByTestId('editor-webview');
    const initialSource = webView.props.source;

    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'content-change',
          html: '<p>Initial text</p>',
          source: 'user',
        }),
      },
    });

    await waitFor(() => {
      expect(mockOnChange).toHaveBeenCalledWith('<p>Initial text</p>');
    }, { timeout: 500 });

    await rerender(
      <ArticleEditor
        content="<p>Initial text</p>"
        onChange={mockOnChange}
        autosaveMode="standalone"
        onAutosave={mockOnAutosave}
        idTravel="123"
      />
    );

    expect(getByTestId('editor-webview').props.source).toBe(initialSource);
  });

  it('restores the latest local content when the WebView reloads', async () => {
    const { getByTestId } = await renderComponent({ content: '<p>Initial</p>' });
    const webView = getByTestId('editor-webview');
    await fireEvent(webView, 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    await fireEvent(webView, 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'content-change', html: '<p>Newest draft</p>', source: 'user' }) },
    });
    mockWebViewPostMessage.mockClear();
    await fireEvent(webView, 'loadStart', { nativeEvent: {} });
    await fireEvent(webView, 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    expect(mockWebViewPostMessage.mock.calls.map(([raw]) => JSON.parse(raw))).toContainEqual(expect.objectContaining({
      type: 'set-content', html: '<p>Newest draft</p>', sourceActivation: expect.any(String), documentActivation: expect.any(String),
    }));
    expect(mockOnChange).toHaveBeenCalledTimes(1);
  });

  it.each(['contentProcessDidTerminate', 'renderProcessGone'])('offers a retry with latest draft after %s', async (eventName) => {
    const { getByTestId, getByLabelText, queryByTestId } = await renderComponent({ content: '<p>Initial</p>' });
    const webView = getByTestId('editor-webview');
    await fireEvent(webView, 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'content-change', html: '<p>Draft after restart</p>', source: 'user' }) },
    });
    await fireEvent(webView, eventName, { nativeEvent: {} });
    expect(queryByTestId('editor-webview')).toBeNull();
    await fireEvent.press(getByLabelText('Попробовать снова'));
    const restored = getByTestId('editor-webview');
    expect(restored.props.source.html.includes('Draft after restart')).toBe(true);
    await fireEvent(restored, 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    expect(mockOnChange).toHaveBeenCalledTimes(1);
  });

  it('reports an anchor rejection from WebView instead of silently succeeding', async () => {
    const { getByTestId } = await renderComponent();
    await fireEvent(getByTestId('editor-webview'), 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'anchor-insert-error' }) },
    });
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
    expect(mockOnChange).not.toHaveBeenCalled();
  });

  it('should include anchor insertion snippet in the editor HTML template', async () => {
    const { getByTestId } = await renderComponent();

    const webView = getByTestId('editor-webview');
    const sourceHtml = (webView.props?.source?.html ?? '') as string;

    expect(sourceHtml).toContain("type === 'insert-anchor'");
    expect(sourceHtml).toContain('<span id="' + "' + id + '" + '">');
    expect(sourceHtml).toContain('&#8203;');
  });

  it('should preserve inserted anchor span id in onChange (sanitized)', async () => {
    const { getByTestId } = await renderComponent();
    const webView = getByTestId('editor-webview');

    const htmlWithAnchor = '<p>Intro</p><p><span id="day-3">&#8203;</span>Target</p>';

    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'content-change',
          html: htmlWithAnchor,
          source: 'user',
        }),
      },
    });

    await waitFor(() => {
      expect(mockOnChange).toHaveBeenCalled();
      const lastArg = mockOnChange.mock.calls[mockOnChange.mock.calls.length - 1]?.[0] as string;
      expect(lastArg).toContain('id="day-3"');
    });
  });

  it('does not persist a Quill cursor span from the editor', async () => {
    const { getByTestId } = await renderComponent();
    await fireEvent(getByTestId('editor-webview'), 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'content-change',
          html: '<p>Text<span class="ql-cursor">\uFEFF</span></p>',
          source: 'user',
        }),
      },
    });
    await waitFor(() => {
      expect(mockOnChange).toHaveBeenCalledWith('<p>Text</p>');
    });
  });

  it('repaints the same open renderer without replacing its source, draft or history', async () => {
    const { getThemedColors } = require('@/constants/designSystem');
    const theme = require('@/hooks/useTheme');
    theme.__setThemedColors(getThemedColors(false));
    const { getByTestId, rerender } = await renderComponent({ content: '<p>Initial</p>' });
    const before = mockWebViewMounts.count;
    const initialSource = getByTestId('editor-webview').props.source;
    await fireEvent(getByTestId('editor-webview'), 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    await fireEvent(getByTestId('editor-webview'), 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'content-change', html: '<p>Unsaved draft</p>', source: 'user' }) },
    });
    mockWebViewPostMessage.mockClear();
    theme.__setThemedColors(getThemedColors(true));
    await rerender(
      <ArticleEditor
        content="<p>Unsaved draft</p>"
        onChange={mockOnChange}
        autosaveMode="standalone"
        onAutosave={mockOnAutosave}
        idTravel="123"
      />,
    );
    expect(mockWebViewMounts.count).toBe(before);
    expect(getByTestId('editor-webview').props.source).toBe(initialSource);
    expect(mockWebViewPostMessage).toHaveBeenCalledWith(expect.stringContaining('"type":"set-theme"'));
    expect(mockWebViewPostMessage).toHaveBeenCalledWith(expect.stringContaining(getThemedColors(true).surface));
    expect(mockWebViewPostMessage).not.toHaveBeenCalledWith(expect.stringContaining('set-content'));
    expect(mockOnChange).toHaveBeenCalledWith('<p>Unsaved draft</p>');
    theme.__setThemedColors(getThemedColors(false));
  });

  // The reloaded document is painted from the mount-time HTML, and `isReady` stays true.
  it('repaints a reloaded document with the theme chosen after mount', async () => {
    const { getThemedColors } = require('@/constants/designSystem');
    const theme = require('@/hooks/useTheme');
    theme.__setThemedColors(getThemedColors(false));
    const { getByTestId, rerender } = await renderComponent();
    await fireEvent(getByTestId('editor-webview'), 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    theme.__setThemedColors(getThemedColors(true));
    await rerender(<ArticleEditor content="" onChange={mockOnChange} idTravel="123" />);
    const beforeReload = getByTestId('editor-webview').props.fixtureDocumentActivation;
    await fireEvent(getByTestId('editor-webview'), 'loadStart', { nativeEvent: {} });
    mockWebViewPostMessage.mockClear();
    await fireEvent(getByTestId('editor-webview'), 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    const repaint = mockWebViewPostMessage.mock.calls.map(([raw]) => JSON.parse(raw)).find(({ type }) => type === 'set-theme');
    expect(repaint?.theme.surfaceColor).toBe(getThemedColors(true).surface);
    expect(repaint?.documentActivation).not.toBe(beforeReload);
    theme.__setThemedColors(getThemedColors(false));
  });

  it('ignores a stale crashed-generation callback and image requests before ready', async () => {
    const { getByTestId, getByLabelText } = await renderComponent({ content: '<p>Initial</p>' });
    const original = getByTestId('editor-webview');
    const stale = original.props.onMessage;
    await fireEvent(original, 'message', { nativeEvent: { data: JSON.stringify({ type: 'request-image-upload' }) } });
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    await fireEvent(original, 'contentProcessDidTerminate', { nativeEvent: {} });
    await fireEvent.press(getByLabelText('Попробовать снова'));
    await act(() => stale({ nativeEvent: { data: JSON.stringify({ type: 'content-change', source: 'user', html: '<p>Stale</p>' }) } }));
    expect(mockOnChange).not.toHaveBeenCalled();
  });

  it('should handle ready message from WebView', async () => {
    const { getByTestId } = await renderComponent();

    const webView = getByTestId('editor-webview');
    
    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({ type: 'ready' }),
      },
    });

    // WebView should be ready
    await waitFor(() => {
      expect(webView).toBeTruthy();
    });
  });

  it('should call autosave after delay when user types', async () => {
    jest.useFakeTimers();
    const { getByTestId } = await renderComponent();
    const webView = getByTestId('editor-webview');
    
    // Simulate user typing
    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'content-change',
          html: '<p>New content</p>',
          source: 'user',
        }),
      },
    });

    // Fast-forward time to trigger autosave
    jest.advanceTimersByTime(5000);

    // Avoid waitFor under fake timers (RTL cleanup can hang). Assert synchronously.
    expect(mockOnAutosave).toHaveBeenCalledWith('<p>New content</p>');
    jest.useRealTimers();
  });

  it.each([false, true])('uses explicit crop preference %s without broad library permission', async (crop) => {
    const { getByTestId } = await renderComponent();
    const webView = getByTestId('editor-webview');
    await fireEvent(webView, 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    expect(getByTestId('article-editor-crop').props.accessibilityState.checked).toBe(false);
    if (crop) await fireEvent.press(getByTestId('article-editor-crop'));
    await fireEvent(webView, 'message', { nativeEvent: { data: JSON.stringify({ type: 'request-image-upload' }) } });
    await waitFor(() => {
      expect(ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock).not.toHaveBeenCalled();
      expect(ImagePicker.launchImageLibraryAsync as jest.Mock).toHaveBeenCalledWith({
        mediaTypes: ['images'],
        allowsEditing: crop,
        quality: 0.8,
      });
      expect(uploadImage as jest.Mock).toHaveBeenCalledTimes(1);
      expect(mockWebViewPostMessage.mock.calls.map(([raw]) => JSON.parse(raw))).toContainEqual(expect.objectContaining({
        type: 'insert-image', url: 'https://example.com/uploaded.jpg',
        sourceActivation: webView.props.fixtureSourceActivation, documentActivation: webView.props.fixtureDocumentActivation,
      }));
    });
  });

  it('binds native picker MIME, sanitized actual name and scoped nonreplaying upload', async () => {
    const append = jest.spyOn(FormData.prototype, 'append');
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({ canceled: false,
      assets: [{ uri: 'content://photo/opaque', mimeType: ' IMAGE/HEIC ', fileName: '../strange name.JPG' }] });
    const { getByTestId } = await renderComponent();
    await fireEvent(getByTestId('editor-webview'), 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    await fireEvent(getByTestId('editor-webview'), 'message', { nativeEvent: { data: JSON.stringify({ type: 'request-image-upload' }) } });
    await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(1));
    expect(append).toHaveBeenCalledWith('file', { uri: 'content://photo/opaque', name: 'strange_name.heic', type: 'image/heic' });
    expect(uploadImage).toHaveBeenCalledWith(expect.anything(), undefined, { isCurrent: expect.any(Function) }, 'strict');
  });

  it('rejects unknown selected image type before dispatch', async () => {
    const logger = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({ canceled: false,
      assets: [{ uri: 'file:///cache/foo.jpg', mimeType: 'application/pdf' }] });
    const { getByTestId } = await renderComponent();
    await fireEvent(getByTestId('editor-webview'), 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    await fireEvent(getByTestId('editor-webview'), 'message', { nativeEvent: { data: JSON.stringify({ type: 'request-image-upload' }) } });
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' })));
    expect(uploadImage).not.toHaveBeenCalled();
    logger.mockRestore();
  });

  const rawMessage = (target: any, data: any) =>
    target.props.rawOnMessage({ nativeEvent: { data: JSON.stringify({ sourceActivation: target.props.fixtureSourceActivation, ...data }) } });
  const postedTo = (document: string) => mockWebViewPostMessage.mock.calls
    .map(([raw]) => JSON.parse(raw)).filter(({ documentActivation }) => documentActivation === document);
  const ready = { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } };

  // Android delivers `ready` and the native load-start event through different
  // channels, so load-start of the same document may arrive second.
  it('keeps the editor connected when load-start arrives after ready', async () => {
    const onChange = jest.fn();
    const { getByTestId, getByLabelText } = await renderComponent({ onChange });
    const webView = getByTestId('editor-webview');
    await fireEvent(webView, 'message', ready);
    mockWebViewPostMessage.mockClear();
    await act(async () => { webView.props.rawOnLoadStart({ nativeEvent: {} }); });

    // Asked once, answered once, and nothing in the document was replaced.
    expect(postedTo(webView.props.fixtureDocumentActivation).map(({ type }) => type)).toEqual(['prove-document']);
    expect(getByLabelText('Отменить').props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent(getByTestId('editor-webview'), 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'content-change', source: 'user', html: '<p>Kept</p>' }) },
    });
    expect(onChange).toHaveBeenCalledWith('<p>Kept</p>');
  });

  it('stops commands from load-start until the new document answers, and keeps the text already sent', async () => {
    const onChange = jest.fn();
    let finish!: (value: { url: string }) => void;
    (uploadImage as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const { getByTestId, getByLabelText } = await renderComponent({ onChange });
    const webView = getByTestId('editor-webview');
    await fireEvent(webView, 'message', ready);
    const before = webView.props.fixtureDocumentActivation;
    await fireEvent(webView, 'message', { nativeEvent: { data: JSON.stringify({ type: 'request-image-upload' }) } });
    await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(1));

    await fireEvent(webView, 'loadStart', { nativeEvent: {} });
    expect(getByLabelText('Отменить').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => { rawMessage(webView, { type: 'request-image-upload', documentActivation: before }); });
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
    await act(async () => { rawMessage(webView, { type: 'content-change', source: 'user', html: '<p>Last words</p>', documentActivation: before }); });
    expect(onChange).toHaveBeenCalledWith('<p>Last words</p>');

    const reloaded = getByTestId('editor-webview');
    await fireEvent(reloaded, 'message', ready);
    const after = reloaded.props.fixtureDocumentActivation;
    expect(after).not.toBe(before);
    expect(postedTo(after)).toContainEqual(expect.objectContaining({ type: 'set-content', html: '<p>Last words</p>' }));
    expect(getByLabelText('Отменить').props.accessibilityState).toMatchObject({ disabled: false });
    // The picture chosen for the replaced document reaches neither of them.
    await act(async () => { finish({ url: 'https://example.com/late.jpg' }); });
    expect(mockWebViewPostMessage).not.toHaveBeenCalledWith(expect.stringContaining('insert-image'));
  });

  it('does not hand the editor to a replaced document whose first ready arrives late', async () => {
    const onChange = jest.fn();
    const { getByTestId, getByLabelText } = await renderComponent({ onChange });
    const live = getByTestId('editor-webview');
    await fireEvent(live, 'message', ready);
    const document = live.props.fixtureDocumentActivation;
    await act(async () => {
      rawMessage(live, { type: 'ready', documentActivation: 'never-seen' });
      rawMessage(live, { type: 'document-proof', nonce: 'guess', documentActivation: 'never-seen' });
      rawMessage(live, { type: 'content-change', source: 'user', html: '<p>Stale</p>', documentActivation: 'never-seen' });
      rawMessage(live, { type: 'request-image-upload', documentActivation: 'never-seen' });
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    mockWebViewPostMessage.mockClear();
    await fireEvent.press(getByLabelText('Отменить'));
    expect(postedTo(document)).toEqual([expect.objectContaining({ type: 'undo' })]);
    await fireEvent(live, 'message', { nativeEvent: { data: JSON.stringify({ type: 'content-change', source: 'user', html: '<p>Live</p>' }) } });
    expect(onChange).toHaveBeenCalledWith('<p>Live</p>');
  });

  it('still hands the editor to the new document when the old one answers first', async () => {
    const { getByTestId } = await renderComponent();
    const webView = getByTestId('editor-webview');
    await act(async () => {
      rawMessage(webView, { type: 'ready', documentActivation: 'old' });
      rawMessage(webView, { type: 'ready', documentActivation: 'new' });
    });
    const answer = (document: string) =>
      rawMessage(webView, { type: 'document-proof', nonce: postedTo(document)[0].nonce, documentActivation: document });
    await act(async () => { answer('old'); });
    await act(async () => { answer('new'); });
    await act(async () => { rawMessage(webView, { type: 'request-image-upload', documentActivation: 'old' }); });
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    await act(async () => { rawMessage(webView, { type: 'request-image-upload', documentActivation: 'new' }); });
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
  });

  it('accepts a proof once and drops the ones left from before the handover', async () => {
    const { getByTestId } = await renderComponent();
    const live = getByTestId('editor-webview');
    await act(async () => { rawMessage(live, { type: 'ready', documentActivation: 'first' }); });
    const { nonce } = postedTo('first')[0];
    await fireEvent(live, 'message', ready);
    mockWebViewPostMessage.mockClear();
    await act(async () => { rawMessage(live, { type: 'document-proof', nonce, documentActivation: 'first' }); });
    await act(async () => { rawMessage(live, { type: 'request-image-upload', documentActivation: 'first' }); });
    expect(mockWebViewPostMessage).not.toHaveBeenCalled();
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });

  it('rejects a previous raw runtime from the same HTML after native reload', async () => {
    const { getByTestId } = await renderComponent();
    const original = getByTestId('editor-webview');
    await fireEvent(original, 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    const stale = { sourceActivation: original.props.fixtureSourceActivation, documentActivation: original.props.fixtureDocumentActivation };
    await fireEvent(original, 'loadStart', { nativeEvent: {} });
    const reloaded = getByTestId('editor-webview');
    await fireEvent(reloaded, 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    await act(async () => { reloaded.props.rawOnMessage({ nativeEvent: { data: JSON.stringify({ type: 'request-image-upload', ...stale }) } }); });
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    await fireEvent(reloaded, 'message', { nativeEvent: { data: JSON.stringify({ type: 'request-image-upload' }) } });
    await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(1));
  });

  it('rejects a stale, missing or different raw source before picker, content and autosave', async () => {
    const { getByTestId, rerender } = await renderComponent({ content: '<p>A</p>' });
    const old = getByTestId('editor-webview');
    await fireEvent(old, 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    const oldSource = old.props.fixtureSourceActivation;
    const oldDocument = old.props.fixtureDocumentActivation;
    // Same owner, a new credential/session generation: fresh renderer, old raw
    // notification must not get interpreted as the new active picker request.
    mockScopeKey = 'verified-session-B';
    await rerender(<ArticleEditor idTravel="123" content="<p>A</p>" onChange={mockOnChange} />);
    const current = getByTestId('editor-webview');
    await fireEvent(current, 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    const raw = (target: any, data: any) => target.props.rawOnMessage({ nativeEvent: { data: JSON.stringify(data) } });
    await act(async () => {
      raw(current, { type: 'request-image-upload' });
      raw(current, { type: 'request-image-upload', sourceActivation: oldSource, documentActivation: oldDocument });
      raw(old, { type: 'content-change', source: 'user', html: '<p>OLD</p>', sourceActivation: oldSource, documentActivation: oldDocument });
    });
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    expect(mockOnChange).not.toHaveBeenCalled();
    await fireEvent(current, 'message', { nativeEvent: { data: JSON.stringify({ type: 'request-image-upload' }) } });
    await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(1));
  });

  it('never sends a pending system-picker result after a credential generation change', async () => {
    let finish!: (value: any) => void;
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const { getByTestId } = await renderComponent();
    const current = getByTestId('editor-webview');
    await fireEvent(current, 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    await fireEvent(current, 'message', { nativeEvent: { data: JSON.stringify({ type: 'request-image-upload' }) } });
    // Second request during the OS picker cannot dispatch a second call.
    await fireEvent(current, 'message', { nativeEvent: { data: JSON.stringify({ type: 'request-image-upload' }) } });
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
    mockScopeKey = 'verified-session-ABA';
    await act(async () => { finish({ canceled: false, assets: [{ uri: 'file:///cache/a.jpg' }] }); });
    expect(uploadImage).not.toHaveBeenCalled();
  });

  it('does not send a delayed image to a different article or restart the old request', async () => {
    let finish!: (value: { url: string }) => void;
    (uploadImage as jest.Mock).mockImplementationOnce(() => new Promise(resolve => {
      finish = resolve;
    }));
    const { getByTestId, rerender } = await renderComponent({ content: '<p>Article A</p>' });
    await fireEvent(getByTestId('editor-webview'), 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    await fireEvent(getByTestId('editor-webview'), 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'request-image-upload' }) },
    });
    await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(1));
    await rerender(<ArticleEditor idTravel="456" content="<p>Article B</p>" onChange={mockOnChange} />);
    await act(async () => { finish({ url: 'https://example.com/old-article.jpg' }); });
    expect(mockWebViewPostMessage).not.toHaveBeenCalledWith(expect.stringContaining('insert-image'));
    expect(uploadImage).toHaveBeenCalledTimes(1);
  });

  it('does not upload or insert on picker cancellation', async () => {
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({ canceled: true, assets: null });
    const { getByTestId } = await renderComponent();
    await fireEvent(getByTestId('editor-webview'), 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    await fireEvent(getByTestId('editor-webview'), 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'request-image-upload' }) },
    });
    await waitFor(() => expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalled());
    expect(uploadImage).not.toHaveBeenCalled();
    expect(mockWebViewPostMessage).not.toHaveBeenCalledWith(expect.stringContaining('insert-image'));
  });

  it('should show alert when not authenticated', async () => {
    mockIsAuthenticated = false;
    const { getByTestId } = await renderComponent();

    await fireEvent(getByTestId('editor-webview'), 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    await fireEvent(getByTestId('editor-webview'), 'message', {
      nativeEvent: {
        data: JSON.stringify({ type: 'request-image-upload' }),
      },
    });

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledTimes(1);
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock).not.toHaveBeenCalled();
      expect(uploadImage as jest.Mock).not.toHaveBeenCalled();
    });
  });

  it.each(['denied', 'limited'])('uploads the system-selected photo when broad access is %s', async (status) => {
    (ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status,
      granted: status === 'limited',
      canAskAgain: false,
      expires: 'never',
    });
    const { getByTestId } = await renderComponent();
    await fireEvent(getByTestId('editor-webview'), 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    await fireEvent(getByTestId('editor-webview'), 'message', {
      nativeEvent: { data: JSON.stringify({ type: 'request-image-upload' }) },
    });
    await waitFor(() => {
      expect(ImagePicker.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
      expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
      expect(uploadImage).toHaveBeenCalledTimes(1);
      expect(mockWebViewPostMessage).toHaveBeenCalledWith(expect.stringContaining('insert-image'));
    });
    (ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock).mockReset().mockResolvedValue({ status: 'granted', granted: true });
  });

  it.each([null, { ok: true }, { url: 'javascript:bad' }])('rejects upload failure or invalid address %j', async (response) => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    if (response) (uploadImage as jest.Mock).mockResolvedValueOnce(response);
    else (uploadImage as jest.Mock).mockRejectedValueOnce(new Error('upload failed'));
    const { getByTestId } = await renderComponent();

    await fireEvent(getByTestId('editor-webview'), 'message', { nativeEvent: { data: JSON.stringify({ type: 'ready' }) } });
    await fireEvent(getByTestId('editor-webview'), 'message', {
      nativeEvent: {
        data: JSON.stringify({ type: 'request-image-upload' }),
      },
    });

    await waitFor(() => {
      expect(uploadImage as jest.Mock).toHaveBeenCalledTimes(1);
      expect(showToast).toHaveBeenCalledTimes(1);
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(mockWebViewPostMessage).not.toHaveBeenCalledWith(
        expect.stringContaining('insert-image'),
      );
    });
    errorSpy.mockRestore();
  });

  // Regression test for text deletion issue
  it('should not delete text when rapid changes occur', async () => {
    jest.useFakeTimers();
    const { getByTestId } = await renderComponent();
    const webView = getByTestId('editor-webview');
    
    // Simulate rapid typing
    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'content-change',
          html: '<p>H</p>',
          source: 'user',
        }),
      },
    });
    
    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'content-change',
          html: '<p>He</p>',
          source: 'user',
        }),
      },
    });
    
    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'content-change',
          html: '<p>Hel</p>',
          source: 'user',
        }),
      },
    });
    
    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'content-change',
          html: '<p>Hello</p>',
          source: 'user',
        }),
      },
    });

    // Advancing timers must not alter already delivered input
    jest.advanceTimersByTime(300);

    // Avoid waitFor under fake timers.
    expect(mockOnChange).toHaveBeenCalledWith('<p>Hello</p>');

    // The latest delivered value must be the final content
    const lastCall = mockOnChange.mock.calls[mockOnChange.mock.calls.length - 1];
    expect(lastCall[0]).toBe('<p>Hello</p>');

    jest.useRealTimers();
  });

  // Regression test for copy/paste stability
  it('should handle paste operations without losing content', async () => {
    const { getByTestId } = await renderComponent();
    const webView = getByTestId('editor-webview');
    
    const pastedContent = '<p>Pasted paragraph 1</p><p>Pasted paragraph 2</p><ul><li>Item 1</li><li>Item 2</li></ul>';
    
    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'content-change',
          html: pastedContent,
          source: 'user',
        }),
      },
    });

    await waitFor(() => {
      expect(mockOnChange).toHaveBeenCalledWith(pastedContent);
    }, { timeout: 500 });
  });

  // Test that external prop changes don't interfere with user editing
  it('should not update content from props while user is editing', async () => {
    jest.useFakeTimers();
    const { getByTestId, rerender } = await render(
      <ArticleEditor
        content="<p>Initial content</p>"
        onChange={mockOnChange}
      />
    );
    const webView = getByTestId('editor-webview');
    
    // Mark editor as ready
    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({ type: 'ready' }),
      },
    });
    mockWebViewPostMessage.mockClear();
    
    // User starts typing
    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'content-change',
          html: '<p>User is typing...</p>',
          source: 'user',
        }),
      },
    });
    
    // Parent tries to update content while user is typing (within debounce window)
    await rerender(
      <ArticleEditor
        content="<p>External update</p>"
        onChange={mockOnChange}
      />
    );
    
    jest.advanceTimersByTime(100);

    expect(mockWebViewPostMessage).not.toHaveBeenCalledWith(
      expect.stringContaining('set-content'),
    );

    jest.useRealTimers();
  });

  // Test cursor preservation on content updates
  it('should include cursor preservation logic in WebView HTML', async () => {
    const { getByTestId } = await renderComponent();
    const webView = getByTestId('editor-webview');
    const sourceHtml = (webView.props?.source?.html ?? '') as string;

    // Check that set-content handler preserves selection
    expect(sourceHtml).toContain('quill.getSelection()');
    expect(sourceHtml).toContain('quill.setSelection');
  });

  // Test that non-user changes (API updates) don't trigger onChange
  it('should only trigger onChange for user-initiated changes', async () => {
    const { getByTestId } = await renderComponent();
    const webView = getByTestId('editor-webview');
    
    mockOnChange.mockClear();
    
    // Simulate API/programmatic change (source !== 'user')
    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({
          type: 'content-change',
          html: '<p>API update</p>',
          source: 'api',
        }),
      },
    });

    // Wait a bit to ensure debounce wouldn't trigger
    await new Promise(resolve => setTimeout(resolve, 400));

    // onChange should NOT be called for non-user changes
    expect(mockOnChange).not.toHaveBeenCalled();
  });

  // Test pending content update on ready
  it('should apply pending content update when editor becomes ready', async () => {
    const { getByTestId } = await render(
      <ArticleEditor
        content="<p>Pending content</p>"
        onChange={mockOnChange}
      />
    );
    const webView = getByTestId('editor-webview');
    
    // Editor signals ready
    await fireEvent(webView, 'message', {
      nativeEvent: {
        data: JSON.stringify({ type: 'ready' }),
      },
    });

    // Component should handle ready state
    await waitFor(() => {
      expect(webView).toBeTruthy();
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it('hands the caret line to the form that owns the keyboard, and lets it go on blur (#5517)', async () => {
    const form = { focusGroup: jest.fn(), releaseGroup: jest.fn(), claim: jest.fn() };
    const { getByTestId } = await render(
      <KeyboardFormContext.Provider value={form}>
        <ArticleEditor content="" onChange={mockOnChange} />
      </KeyboardFormContext.Provider>
    );
    const send = (data: Record<string, unknown>) => fireEvent(getByTestId('editor-webview'), 'message', { nativeEvent: { data: JSON.stringify(data) } });
    await send({ type: 'ready' });
    await send({ type: 'editor-caret', top: 'NaN', height: 20 });
    expect(form.focusGroup).not.toHaveBeenCalled();
    await send({ type: 'editor-caret', top: 180, height: 20 });
    expect(form.focusGroup).toHaveBeenCalledWith(expect.anything(), { slice: { top: 180, height: 20 } });
    form.focusGroup.mockClear();
    const nativeField = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({} as never);
    await send({ type: 'editor-caret', top: 260, height: 20 });
    expect(form.focusGroup).not.toHaveBeenCalled();
    nativeField.mockRestore();
    await send({ type: 'editor-caret', top: 180, height: 20 });
    await send({ type: 'editor-blur' });
    expect(form.releaseGroup).toHaveBeenCalledWith(form.focusGroup.mock.calls[0][0]);
    expect(mockOnChange).not.toHaveBeenCalled();
  });
});
