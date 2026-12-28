import { Platform } from 'react-native';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';
import { uploadImage } from '@/api/misc';
import { openWebImagePicker } from '@/components/article/articleEditorMediaHelpers';
import { ensureQuillContent } from '@/components/article/articleEditorQuillHelpers';

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

jest.mock('@/api/misc', () => ({
  uploadImage: jest.fn(async () => ({ url: 'https://example.com/uploaded.jpg' })),
}));

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    border: '#ccc',
    surface: '#fff',
    surfaceElevated: '#f7f7f7',
    background: '#fff',
    text: '#111',
    textSecondary: '#666',
    primary: '#0a84ff',
  }),
}));

jest.mock('@/components/article/QuillEditor.web', () => {
  const React = require('react');
  const { View } = require('react-native');

  return {
    __esModule: true,
    default: React.forwardRef((props: any, ref: any) => {
      ;(globalThis as any).__quillProps__ = props;
      ;(globalThis as any).__quillReactRef__ = ref;

      const readSelection = () => {
        const sel = (globalThis as any).__quillSelection__;
        if (sel && typeof sel.index === 'number' && typeof sel.length === 'number') {
          return { index: sel.index, length: sel.length };
        }
        return { index: 0, length: 0 };
      };

      const editor: any = {
        root: Object.assign(new EventTarget(), { innerHTML: props.value ?? '' }),
        focus: jest.fn(),
        getSelection: () => readSelection(),
        getLength: () => (typeof editor.root?.innerHTML === 'string' ? editor.root.innerHTML.length : 0),
        setSelection: jest.fn(),
        getFormat: jest.fn(() => ({})),
        getContents: jest.fn(() => ({ ops: [{ insert: String(editor.root?.innerHTML ?? '') }] })),
        format: jest.fn(),
        formatText: jest.fn(),
        formatLine: jest.fn(),
        removeFormat: jest.fn(),
        insertEmbed: jest.fn((index: number, type: string, value: string) => {
          const current = String(editor.root.innerHTML ?? '');
          const safeIndex = Math.max(0, Math.min(current.length, Number(index) || 0));
          if (type === 'image') {
            editor.root.innerHTML =
              current.slice(0, safeIndex) + `<img src="${value}" alt="" />` + current.slice(safeIndex);
          }
        }),
        insertText: jest.fn((index: number, text: string) => {
          const current = String(editor.root.innerHTML ?? '')
          const safeIndex = Math.max(0, Math.min(current.length, Number(index) || 0))
          editor.root.innerHTML =
            current.slice(0, safeIndex) + text + current.slice(safeIndex)
        }),
        history: { undo: jest.fn(), redo: jest.fn() },
        clipboard: {
          dangerouslyPasteHTML: jest.fn(),
        },
      };
      const editorRef = React.useRef(editor);

      ;(globalThis as any).__quillEditor__ = editorRef.current;

      React.useEffect(() => {
        editorRef.current.root.innerHTML = props.value ?? '';
      }, [props.value]);

      React.useImperativeHandle(ref, () => ({
        getEditor: () => (globalThis as any).__quillEditorAvailable__ === false
          ? null
          : editorRef.current,
      }));

      return React.createElement(View, {
        testID: 'quill-mock',
        accessibilityLabel: props.placeholder,
      });
    }),
  };
});

describe('ArticleEditor.web link', () => {
  const setPlatformOs = (os: string) => {
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    setPlatformOs('web');
    ;(globalThis as any).__quillSelection__ = null;
    ;(globalThis as any).__quillProps__ = null;
    ;(globalThis as any).__quillEditor__ = null;
    ;(globalThis as any).__quillEditorAvailable__ = true;
    ;(globalThis as any).__quillReactRef__ = null;
  });

  it.each([undefined, 'Озеро', 'Изображение'])(
    'toolbar DOM exports preserve alt ownership (%s)',
    async (authoredAlt) => {
      const ArticleEditor = (await import('@/components/article/ArticleEditor.web')).default;
      const { applyQuillAccessibility } = jest.requireActual('@/components/article/QuillEditor.web');
      const content = `<p>Текст</p><p><img src="https://example.com/photo.jpg"${authoredAlt === undefined ? '' : ` alt="${authoredAlt}"`}></p>`;
      const onChange = jest.fn();
      const { getByTestId } = await render(<ArticleEditor content={content} onChange={onChange} variant="compact" />);
      await waitFor(() => expect(getByTestId('quill-mock')).toBeTruthy());
      const editor = (globalThis as any).__quillEditor__;
      const root = document.createElement('div');
      root.innerHTML = content;
      editor.root = root;
      applyQuillAccessibility(editor, null, 'Изображение');
      expect(onChange).not.toHaveBeenCalled();
      editor.format.mockImplementationOnce(() => {
        const changed = document.createElement('p');
        changed.textContent = 'Правка ссылки';
        root.append(changed);
      });
      const handler = (globalThis as any).__quillProps__.modules.toolbar.handlers.link;

      await act(() => handler.call({ quill: editor }, false));

      expect(onChange).toHaveBeenCalledTimes(1);
      const html = onChange.mock.calls[0][0];
      expect(html).toContain('Правка ссылки');
      if (authoredAlt === undefined) expect(html).not.toContain('alt=');
      else expect(html).toContain(`alt="${authoredAlt}"`);
    },
  );

  it('preserves a separate authored HTML replacement while the live DOM has generated alt', async () => {
    const ArticleEditor = (await import('@/components/article/ArticleEditor.web')).default;
    const { applyQuillAccessibility } = jest.requireActual('@/components/article/QuillEditor.web');
    const content = '<p><img src="https://example.com/photo.jpg"></p>';
    const onChange = jest.fn();
    const { getByTestId } = await render(<ArticleEditor content={content} onChange={onChange} variant="compact" />);
    await waitFor(() => expect(getByTestId('quill-mock')).toBeTruthy());
    const editor = (globalThis as any).__quillEditor__;
    const root = document.createElement('div');
    root.innerHTML = content;
    editor.root = root;
    applyQuillAccessibility(editor, null, 'Изображение');
    const replacement = '<p>Авторская замена</p><p><img src="https://example.com/photo.jpg" alt="Изображение"></p>';

    await act(() => (globalThis as any).__quillProps__.onChange(replacement, null, 'api'));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toContain('Авторская замена');
    expect(onChange.mock.calls[0][0]).toContain('alt="Изображение"');
  });

  it('keeps the Safari file input attached until the picker returns', () => {
    const input = document.createElement('input');
    const clickSpy = jest.spyOn(input, 'click').mockImplementation(() => undefined);
    const file = new File(['binary-image'], 'photo.png', { type: 'image/png' });
    const onFile = jest.fn();

    openWebImagePicker({
      hasWindow: true,
      createInput: () => input,
      onFile,
    });

    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(document.body.contains(input)).toBe(true);

    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));

    expect(onFile).toHaveBeenCalledWith(file);
    expect(document.body.contains(input)).toBe(false);
  });

  it('does not paste rich HTML again when an image is already the editor content', () => {
    const dangerouslyPasteHTML = jest.fn();
    const remountQuill = jest.fn();
    const editor = {
      getText: jest.fn(() => '\n'),
      root: { innerHTML: '<p><img src="https://example.com/photo.jpg" /></p>' },
      update: jest.fn(),
      scroll: { update: jest.fn() },
      clipboard: { dangerouslyPasteHTML },
    };

    ensureQuillContent({
      editor,
      html: '<p><img src="https://example.com/photo.jpg" /></p>',
      remountQuill,
    });

    expect(dangerouslyPasteHTML).not.toHaveBeenCalled();
    expect(remountQuill).not.toHaveBeenCalled();
  });

  it('applies link to selected text using stored selection (custom link modal)', async () => {
    const ArticleEditor = (await import('@/components/article/ArticleEditor.web')).default;

    ;(globalThis as any).__quillSelection__ = { index: 6, length: 5 };

    const onChange = jest.fn();

    const { getByTestId, getByText, getByPlaceholderText, getByLabelText } = await render(
      <ArticleEditor content={'hello world'} onChange={onChange} />
    );

    await waitFor(() => {
      expect(getByTestId('quill-mock')).toBeTruthy();
    });

    await waitFor(() => {
      expect((globalThis as any).__quillProps__).toBeTruthy();
      expect((globalThis as any).__quillEditor__).toBeTruthy();
    });

    const quillProps = (globalThis as any).__quillProps__;
    const editor = (globalThis as any).__quillEditor__;

    const handler = quillProps?.modules?.toolbar?.handlers?.link;
    expect(typeof handler).toBe('function');

    // Simulate Quill calling toolbar handler.
    handler.call({ quill: editor }, true);

    await waitFor(() => {
      expect(getByText('Ссылка')).toBeTruthy();
    });

    await fireEvent.changeText(getByPlaceholderText('https://...'), 'https://example.com');
    await fireEvent.press(getByLabelText('Сохранить') as any);

    await waitFor(() => {
      expect(editor.formatText).toHaveBeenCalledWith(6, 5, 'link', 'https://example.com', 'user');
    });
  }, 15000);

  it('inserts link text when selection is collapsed', async () => {
    const ArticleEditor = (await import('@/components/article/ArticleEditor.web')).default;

    ;(globalThis as any).__quillSelection__ = { index: 3, length: 0 };

    const onChange = jest.fn();

    const { getByTestId, getByText, getByPlaceholderText, getByLabelText } = await render(
      <ArticleEditor content={'hello'} onChange={onChange} />
    );

    await waitFor(() => {
      expect(getByTestId('quill-mock')).toBeTruthy();
    });

    const quillProps = (globalThis as any).__quillProps__;
    const editor = (globalThis as any).__quillEditor__;

    const handler = quillProps?.modules?.toolbar?.handlers?.link;
    expect(typeof handler).toBe('function');

    handler.call({ quill: editor }, true);

    await waitFor(() => {
      expect(getByText('Ссылка')).toBeTruthy();
    });

    await fireEvent.changeText(getByPlaceholderText('https://...'), 'https://example.com');
    await fireEvent.press(getByLabelText('Сохранить') as any);

    await waitFor(() => {
      expect(editor.insertText).toHaveBeenCalledWith(3, 'https://example.com', { link: 'https://example.com' }, 'user');
      expect(editor.setSelection).toHaveBeenCalledWith(3 + 'https://example.com'.length, 0, 'silent');
    });
  });

  it('uploads image from toolbar handler and inserts uploaded URL', async () => {
    const ArticleEditor = (await import('@/components/article/ArticleEditor.web')).default;
    const onChange = jest.fn();

    const file = new File(['binary-image'], 'photo.png', { type: 'image/png' });
    const inputMock: any = {
      type: '',
      accept: '',
      files: [file],
      onchange: null,
      click: jest.fn(() => {
        if (typeof inputMock.onchange === 'function') inputMock.onchange();
      }),
    };

    const realCreateElement = window.document.createElement.bind(window.document);
    const createElementSpy = jest
      .spyOn(window.document, 'createElement')
      .mockImplementation(((tagName: string) => {
        if (String(tagName).toLowerCase() === 'input') return inputMock;
        return realCreateElement(tagName);
      }) as any);

    const { getByTestId } = await render(<ArticleEditor content={'hello'} onChange={onChange} />);

    await waitFor(() => {
      expect(getByTestId('quill-mock')).toBeTruthy();
      expect((globalThis as any).__quillProps__).toBeTruthy();
    });

    const quillProps = (globalThis as any).__quillProps__;
    const editor = (globalThis as any).__quillEditor__;
    const imageHandler = quillProps?.modules?.toolbar?.handlers?.image;

    expect(typeof imageHandler).toBe('function');

    imageHandler.call({ quill: editor }, true);

    await waitFor(() => {
      expect(uploadImage as jest.Mock).toHaveBeenCalledTimes(1);
      expect(editor.insertEmbed).toHaveBeenCalledWith(0, 'image', 'https://example.com/uploaded.jpg', 'user');
    });

    createElementSpy.mockRestore();
  });

  it('queues an uploaded image while Quill remounts and inserts it into the next editor instance', async () => {
    const ArticleEditor = (await import('@/components/article/ArticleEditor.web')).default;
    const onChange = jest.fn();
    let resolveUpload: ((value: unknown) => void) | null = null;
    (uploadImage as jest.Mock).mockImplementationOnce(
      () => new Promise((resolve) => {
        resolveUpload = resolve;
      }),
    );
    const file = new File(['binary-image'], 'photo.png', { type: 'image/png' });
    const inputMock: any = {
      type: '',
      accept: '',
      files: [file],
      onchange: null,
      click: jest.fn(() => inputMock.onchange?.()),
    };
    const realCreateElement = window.document.createElement.bind(window.document);
    const createElementSpy = jest
      .spyOn(window.document, 'createElement')
      .mockImplementation(((tagName: string) => {
        if (String(tagName).toLowerCase() === 'input') return inputMock;
        return realCreateElement(tagName);
      }) as any);

    const { getByLabelText, getByTestId } = await render(
      <ArticleEditor content="hello" onChange={onChange} onManualSave={jest.fn()} />,
    );

    await waitFor(() => expect(getByTestId('quill-mock')).toBeTruthy());
    const editor = (globalThis as any).__quillEditor__;
    const refCallback = (globalThis as any).__quillReactRef__;
    const imageHandler = (globalThis as any).__quillProps__?.modules?.toolbar?.handlers?.image;

    ;(globalThis as any).__quillEditorAvailable__ = false;
    refCallback(null);
    imageHandler.call({ quill: editor }, true);

    await waitFor(() => expect(uploadImage as jest.Mock).toHaveBeenCalledTimes(1));
    await act(async () => {
      resolveUpload?.({ url: 'https://example.com/uploaded.jpg' });
    });
    await waitFor(() => expect(getByLabelText('Сохранить путешествие')).toBeTruthy());
    expect(editor.insertEmbed).not.toHaveBeenCalled();

    ;(globalThis as any).__quillEditorAvailable__ = true;
    refCallback({ getEditor: () => editor });

    await waitFor(() => {
      expect(editor.insertEmbed).toHaveBeenCalledWith(
        0,
        'image',
        'https://example.com/uploaded.jpg',
        'user',
      );
    });
    expect(editor.insertEmbed).toHaveBeenCalledTimes(1);

    createElementSpy.mockRestore();
  });

  it('clears formatting on text without removing images from the selection', async () => {
    const ArticleEditor = (await import('@/components/article/ArticleEditor.web')).default;
    ;(globalThis as any).__quillSelection__ = { index: 0, length: 12 };

    const { getByLabelText, getByTestId } = await render(
      <ArticleEditor
        content={'<p><strong>Hello</strong><img src="https://example.com/keep.jpg" alt="" />world</p>'}
        onChange={jest.fn()}
      />
    );

    await waitFor(() => {
      expect(getByTestId('quill-mock')).toBeTruthy();
      expect((globalThis as any).__quillEditor__).toBeTruthy();
    });

    const editor = (globalThis as any).__quillEditor__;
    editor.getContents.mockReturnValue({
      ops: [
        { insert: 'Hello ' },
        { insert: { image: 'https://example.com/keep.jpg' } },
        { insert: 'world' },
      ],
    });

    await fireEvent.press(getByLabelText('Очистить форматирование') as any);

    await waitFor(() => {
      expect(editor.formatText).toHaveBeenCalledWith(0, 6, 'bold', false, 'user');
      expect(editor.formatText).toHaveBeenCalledWith(7, 5, 'bold', false, 'user');
      expect(editor.removeFormat).not.toHaveBeenCalled();
    });
  });

  it('supports upload responses with nested data.url', async () => {
    (uploadImage as jest.Mock).mockResolvedValueOnce({
      data: { url: '/uploads/dropped-image.jpg' },
    });

    const ArticleEditor = (await import('@/components/article/ArticleEditor.web')).default;
    const file = new File(['binary-image'], 'photo.png', { type: 'image/png' });
    const inputMock: any = {
      type: '',
      accept: '',
      files: [file],
      onchange: null,
      click: jest.fn(() => {
        if (typeof inputMock.onchange === 'function') inputMock.onchange();
      }),
    };

    const realCreateElement = window.document.createElement.bind(window.document);
    const createElementSpy = jest
      .spyOn(window.document, 'createElement')
      .mockImplementation(((tagName: string) => {
        if (String(tagName).toLowerCase() === 'input') return inputMock;
        return realCreateElement(tagName);
      }) as any);

    const { getByTestId } = await render(<ArticleEditor content={'hello'} onChange={jest.fn()} />);

    await waitFor(() => {
      expect(getByTestId('quill-mock')).toBeTruthy();
      expect((globalThis as any).__quillProps__).toBeTruthy();
    });

    const quillProps = (globalThis as any).__quillProps__;
    const editor = (globalThis as any).__quillEditor__;
    const imageHandler = quillProps?.modules?.toolbar?.handlers?.image;

    expect(typeof imageHandler).toBe('function');

    imageHandler.call({ quill: editor }, true);

    await waitFor(() => {
      expect(uploadImage as jest.Mock).toHaveBeenCalledTimes(1);
      expect(editor.insertEmbed).toHaveBeenCalledWith(
        0,
        'image',
        expect.stringMatching(/\/uploads\/dropped-image\.jpg$/),
        'user'
      );
    });

    createElementSpy.mockRestore();
  });

  it('uploads just the PNG from a mixed paste on each live fullscreen root (#4756)', async () => {
    const ArticleEditor = (await import('@/components/article/ArticleEditor.web')).default;
    const pdf = new File(['doc'], 'doc.pdf', { type: 'application/pdf' });
    const png = new File(['img'], 'image.png', { type: 'image/png' });
    const paste = (root: EventTarget, files = [pdf, png]) => {
      const event = Object.assign(new Event('paste', { cancelable: true }), {
        clipboardData: { files, items: [], getData: () => '' },
      });
      root.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const getRoot = () => (globalThis as typeof globalThis & {
      __quillEditor__: { root: EventTarget }
    }).__quillEditor__.root;
    const page = await render(<ArticleEditor content="hello" onChange={jest.fn()} />);
    await waitFor(() => expect(page.getByTestId('quill-mock')).toBeTruthy());
    let root = getRoot();
    let count = 0;
    for (const action of ['Перейти в полноэкранный режим', 'Выйти из полноэкранного режима']) {
      const previous = root;
      await fireEvent.press(page.getByLabelText(action));
      root = getRoot();
      expect(root).not.toBe(previous);
      expect(paste(root, [pdf])).toBe(false);
      await act(async () => { expect(paste(root)).toBe(true); });
      expect(paste(previous)).toBe(false);
      expect(uploadImage).toHaveBeenCalledTimes(++count);
      expect(jest.mocked(uploadImage).mock.calls[count - 1][0].get('file')).toBe(png);
    }
    await page.unmount();
    expect(paste(root)).toBe(false);
  });

  it('uploads dropped images in fullscreen mode via document-level fallback on web modal', async () => {
    const ArticleEditor = (await import('@/components/article/ArticleEditor.web')).default;
    const onChange = jest.fn();
    const file = new File(['binary-image'], 'fullscreen-drop.png', { type: 'image/png' });
    const documentAddEventListenerSpy = jest.spyOn(document, 'addEventListener');

    const { getByTestId, getByLabelText } = await render(
      <ArticleEditor content={'hello'} onChange={onChange} />
    );

    await waitFor(() => {
      expect(getByTestId('quill-mock')).toBeTruthy();
      expect((globalThis as any).__quillEditor__).toBeTruthy();
    });

    await fireEvent.press(getByLabelText('Перейти в полноэкранный режим') as any);

    await waitFor(() => {
      expect(getByLabelText('Выйти из полноэкранного режима')).toBeTruthy();
    });

    const dropListener = documentAddEventListenerSpy.mock.calls.find(
      ([eventName, _listener, options]) => eventName === 'drop' && options === true
    )?.[1] as ((event: DragEvent) => void) | undefined;

    expect(typeof dropListener).toBe('function');

    const dropEvent = new Event('drop', { bubbles: true, cancelable: true }) as any;
    Object.defineProperty(dropEvent, 'dataTransfer', {
      configurable: true,
      value: {
        files: [file],
        types: ['Files'],
      },
    });

    dropListener?.(dropEvent as DragEvent);

    const editor = (globalThis as any).__quillEditor__;
    await waitFor(() => {
      expect(uploadImage as jest.Mock).toHaveBeenCalledTimes(1);
      expect(editor.insertEmbed).toHaveBeenCalledWith(0, 'image', 'https://example.com/uploaded.jpg', 'user');
    });

    documentAddEventListenerSpy.mockRestore();
  });

  it('keeps quill modules stable when parent passes a new onChange callback', async () => {
    const ArticleEditor = (await import('@/components/article/ArticleEditor.web')).default;

    const firstOnChange = jest.fn();
    const secondOnChange = jest.fn();

    const { getByTestId, rerender } = await render(
      <ArticleEditor content={'hello'} onChange={firstOnChange} />
    );

    await waitFor(() => {
      expect(getByTestId('quill-mock')).toBeTruthy();
      expect((globalThis as any).__quillProps__).toBeTruthy();
    });

    const firstModules = (globalThis as any).__quillProps__?.modules;
    expect(firstModules).toBeTruthy();

    await rerender(<ArticleEditor content={'hello'} onChange={secondOnChange} />);

    await waitFor(() => {
      expect((globalThis as any).__quillProps__?.modules).toBe(firstModules);
    });
  });

  it('passes the latest editor html into manual save and blocks save while image upload is in progress', async () => {
    const ArticleEditor = (await import('@/components/article/ArticleEditor.web')).default;
    const onManualSave = jest.fn();

    let resolveUpload: ((value: unknown) => void) | null = null;
    (uploadImage as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpload = resolve;
        })
    );

    const file = new File(['binary-image'], 'photo.png', { type: 'image/png' });
    const inputMock: any = {
      type: '',
      accept: '',
      files: [file],
      onchange: null,
      click: jest.fn(() => {
        if (typeof inputMock.onchange === 'function') inputMock.onchange();
      }),
    };

    const realCreateElement = window.document.createElement.bind(window.document);
    const createElementSpy = jest
      .spyOn(window.document, 'createElement')
      .mockImplementation(((tagName: string) => {
        if (String(tagName).toLowerCase() === 'input') return inputMock;
        return realCreateElement(tagName);
      }) as any);

    const { getByTestId, getByLabelText } = await render(
      <ArticleEditor content={'hello'} onChange={jest.fn()} onManualSave={onManualSave} />
    );

    await waitFor(() => {
      expect(getByTestId('quill-mock')).toBeTruthy();
      expect((globalThis as any).__quillProps__).toBeTruthy();
      expect((globalThis as any).__quillEditor__).toBeTruthy();
    });

    const quillProps = (globalThis as any).__quillProps__;
    const editor = (globalThis as any).__quillEditor__;
    const imageHandler = quillProps?.modules?.toolbar?.handlers?.image;

    expect(typeof imageHandler).toBe('function');

    imageHandler.call({ quill: editor }, true);

    await waitFor(() => {
      expect(uploadImage as jest.Mock).toHaveBeenCalledTimes(1);
    });

    await fireEvent.press(getByLabelText('Загрузка изображения…') as any);
    expect(onManualSave).not.toHaveBeenCalled();

    const finishUpload = resolveUpload as ((value: unknown) => void) | null;
    if (typeof finishUpload === 'function') {
      finishUpload({ url: 'https://example.com/uploaded.jpg' });
    }

    await waitFor(() => {
      expect(getByLabelText('Сохранить путешествие')).toBeTruthy();
    });

    await fireEvent.press(getByLabelText('Сохранить путешествие') as any);

    await waitFor(() => {
      expect(onManualSave).toHaveBeenCalledWith(expect.stringContaining('https://example.com/uploaded.jpg'));
    });

    createElementSpy.mockRestore();
  });

  it('rejects a stale opened link command after the editor text changes, and restores selection on a new cancel (#5219)', async () => {
    const ArticleEditor = (await import('@/components/article/ArticleEditor.web')).default;
    (globalThis as any).__quillSelection__ = { index: 6, length: 5 };
    const page = await render(<ArticleEditor content="hello world" onChange={jest.fn()} />);
    await waitFor(() => expect(page.getByTestId('quill-mock')).toBeTruthy());
    const editor = (globalThis as any).__quillEditor__;
    const handler = (globalThis as any).__quillProps__.modules.toolbar.handlers.link;
    await act(async () => handler.call({ quill: editor }, true));
    await fireEvent.changeText(page.getByPlaceholderText('https://...'), 'https://example.test');
    editor.root.innerHTML = 'other world';
    await fireEvent.press(page.getByLabelText('Сохранить'));
    expect(editor.formatText).not.toHaveBeenCalled();
    expect(editor.insertText).not.toHaveBeenCalled();
    await act(async () => handler.call({ quill: editor }, true));
    await waitFor(() => expect(page.getByPlaceholderText('https://...')).toBeTruthy());
    await fireEvent.press(page.getByLabelText('Отмена'));
    expect(editor.setSelection).toHaveBeenCalledWith({ index: 6, length: 5 }, 'silent');
    expect(editor.focus).toHaveBeenCalled();
    (globalThis as any).__quillSelection__ = null;
  });
});
