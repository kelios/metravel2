import React from 'react'
import { fireEvent, render, within, waitFor, act } from '@testing-library/react-native'
import { Platform, ScrollView, StyleSheet } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import * as DocumentPicker from 'expo-document-picker'
import { getInfoAsync } from 'expo-file-system/legacy'
jest.mock('expo-file-system/legacy', () => ({ getInfoAsync: jest.fn(async () => ({exists:true,isDirectory:false,size:32})) }))
import { readUriAsText, writeAsStringAsync, deleteAsync } from '@/utils/fileTransfer'
import { uploadImage } from '@/api/misc'
import { showToast } from '@/utils/toast'

// Make React.lazy render synchronously: instead of suspending on the dynamic
// import, eagerly require the (mocked) module and render its default export.
// Avoids RNTL's awkward unmount-on-suspend behaviour for the lazy ArticleEditor.
jest.mock('react', () => {
  const actual = jest.requireActual('react')
  return {
    ...actual,
    lazy: (load: () => Promise<any>) => {
      // Only the parent editor import is made synchronous. Other lazy children
      // (including the real editor's own host components) retain their runtime.
      if (!String(load).includes('components/article/ArticleEditor')) return actual.lazy(load)
      return (props: any) => {
        const mod = require('@/components/article/ArticleEditor')
        const Comp = mod && mod.default ? mod.default : mod
        return actual.createElement(Comp, props)
      }
    },
  }
})

import ContentUpsertSection from '@/components/travel/ContentUpsertSection'
import type { TravelFormData } from '@/types/types'

let mockArticleEditorInstanceSequence = 0
let mockRealNativeEditor = false
const mockNativeEditorPost = jest.fn()
let mockNativeRuntimeSequence = 0
let mockContentViewportInset = 0

// Stub the lazy ArticleEditor so the derived UI around it renders synchronously.
jest.mock('@/components/article/ArticleEditor', () => {
  const MockArticleEditor = (props: any) => {
    const React = require('react')
    const { Text } = require('react-native')
    const instanceRef = React.useRef<number | null>(null)
    if (instanceRef.current === null) {
      mockArticleEditorInstanceSequence += 1
      instanceRef.current = mockArticleEditorInstanceSequence
    }
    return (
      <Text
        testID={`editor-${props.label}`}
        accessibilityHint={`instance-${instanceRef.current}`}
      >
        {`editor:${props.label}`}
      </Text>
    )
  }

  return { __esModule: true, default: (props: any) => require('react').createElement(mockRealNativeEditor ? jest.requireActual('@/components/article/ArticleEditor.ios').default : MockArticleEditor, props) }
})

jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, userId: 'native-owner', authReady: true }) }))
jest.mock('@/utils/catalogMatchScope', () => ({ getCatalogMatchScopeKey: () => 'verified-native-owner', getNoCatalogMatchScope: () => null, subscribeCatalogMatchScope: () => () => {} }))
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: 'file:///cache/selected.jpg', mimeType: 'image/jpeg' }] })) }))
jest.mock('react-native-webview', () => {
  const React = require('react'); const { View } = require('react-native')
  return { WebView: React.forwardRef((props: any, ref: any) => {
    const documentActivation = React.useRef(`native-runtime-${++mockNativeRuntimeSequence}`).current;
    const sourceActivation = /var SOURCE_ACTIVATION = "([^"]+)"/.exec(props.source.html)?.[1];
    React.useImperativeHandle(ref, () => ({ postMessage: (raw: string) => {
      mockNativeEditorPost(raw);
      const command = JSON.parse(raw);
      if (command.type === 'prove-document' && command.documentActivation === documentActivation) {
        props.onMessage({ nativeEvent: { data: JSON.stringify({ type: 'document-proof', nonce: command.nonce, sourceActivation, documentActivation }) } });
      }
    } }));
    return React.createElement(View, { ...props, testID: 'native-real-editor', sourceActivation, documentActivation,
      onMessage: (event: any) => props.onMessage({ nativeEvent: { data: JSON.stringify({ ...JSON.parse(event.nativeEvent.data), sourceActivation, documentActivation }) } }),
    });
  }) };
})

jest.mock('@/components/forms/TextInputComponent', () => (props: any) => {
  const { View, Text, TextInput } = require('react-native')
  return (
    <View>
      <Text>{props.label}</Text>
      <TextInput
        accessibilityLabel={props.label}
        value={props.value}
        onChangeText={(v: string) => props.onChange?.(v)}
        placeholder={props.placeholder}
      />
    </View>
  )
})

const mockDictationStart = jest.fn()
const mockDictationStop = jest.fn()
const mockDictationBind = jest.fn()
let mockDictationSupported = false
let mockDictationErrorCode: string | null = null
jest.mock('@/hooks/useWebSpeechDictation', () => ({
  useWebSpeechDictation: () => ({
    isSupported: mockDictationSupported,
    isListening: false,
    interimText: '',
    errorCode: mockDictationErrorCode,
    error: mockDictationErrorCode ? 'provider raw error' : null,
    start: mockDictationStart,
    stop: mockDictationStop,
    bindFinalTextHandler: mockDictationBind,
  }),
}))

jest.mock('@/hooks/useTheme', () => {
  const {
    MODERN_MATTE_PALETTE,
    MODERN_MATTE_SHADOWS,
    MODERN_MATTE_BOX_SHADOWS,
  } = require('@/constants/modernMattePalette')
  return {
    useThemedColors: () => ({
      ...MODERN_MATTE_PALETTE,
      shadows: MODERN_MATTE_SHADOWS,
      boxShadows: MODERN_MATTE_BOX_SHADOWS,
    }),
  }
})

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: jest.fn(() => ({ isHydrated: true, isMobile: false })),
}))

jest.mock('@/hooks/useSoftKeyboardInset', () => ({
  useSoftKeyboardInset: () => ({
    contentViewportInset: mockContentViewportInset,
    rootBottomOverlap: mockContentViewportInset,
  }),
}))

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: any) => children,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}))

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))
jest.mock('expo-file-system', () => ({ readAsStringAsync: jest.fn() }))
jest.mock('expo-clipboard', () => ({
  getStringAsync: jest.fn(),
  hasImageAsync: jest.fn(),
  getImageAsync: jest.fn(),
}))
jest.mock('@/api/misc', () => ({ uploadImage: jest.fn() }))
jest.mock('@/utils/fileTransfer', () => ({
  readUriAsText: jest.fn(),
  resolveCacheDirectory: () => 'file:///synthetic-cache/',
  writeAsStringAsync: jest.fn(async () => undefined),
  deleteAsync: jest.fn(async () => undefined),
}))
jest.mock('@/utils/toast', () => ({ ...jest.requireActual('@/utils/toast'), showToast: jest.fn() }))

const baseFormData: TravelFormData = {
  id: '5',
  name: '',
  countries: [],
  cities: [],
  over_nights_stay: [],
  complexity: [],
  companions: [],
  description: null,
  plus: null,
  minus: null,
  recommendation: null,
  youtube_link: null,
  gallery: [],
  categories: [],
  countryIds: [],
  travelAddressIds: [],
  travelAddressCity: [],
  travelAddressCountry: [],
  travelAddressAdress: [],
  travelAddressCategory: [],
  coordsMeTravel: [],
  thumbs200ForCollectionArr: [],
  travelImageThumbUrlArr: [],
  travelImageAddress: [],
  categoriesIds: [],
  transports: [],
  month: [],
  year: '',
  budget: '',
  number_peoples: '',
  number_days: '',
  visa: false,
  publish: false,
  moderation: false,
}

const renderSection = async (override: Partial<TravelFormData> = {}) =>
  await render(
    <ContentUpsertSection
      formData={{ ...baseFormData, ...override }}
      setFormData={jest.fn()}
    />,
  )

describe('ContentUpsertSection — derived display logic', () => {
  afterEach(() => {
    const useResponsive = require('@/hooks/useResponsive').useResponsive as jest.Mock
    useResponsive.mockReturnValue({ isHydrated: true, isMobile: false })
    mockContentViewportInset = 0
  })

  it('prompts for a minimum description when empty', async () => {
    const { getByText } = await renderSection({ description: '' })
    expect(getByText(/Минимум 50 символов/)).toBeTruthy()
    expect(getByText('0 символов')).toBeTruthy()
  })

  it('shows remaining characters when below the 50-char minimum', async () => {
    const { getByText } = await renderSection({ description: 'a'.repeat(40) })
    // 50 - 40 = 10 remaining
    expect(getByText('Осталось 10 символов до минимума')).toBeTruthy()
    expect(getByText('40 символов')).toBeTruthy()
  })

  it('acknowledges a good short description in the 50–150 range', async () => {
    const { getByText } = await renderSection({ description: 'b'.repeat(80) })
    expect(getByText(/Хорошее краткое описание/)).toBeTruthy()
    expect(getByText('80 символов')).toBeTruthy()
  })

  it('celebrates a detailed description above 150 chars', async () => {
    const { getByText } = await renderSection({ description: 'c'.repeat(200) })
    expect(getByText('Отличное подробное описание!')).toBeTruthy()
    expect(getByText('200 символов')).toBeTruthy()
  })

  it('strips HTML tags and entities when counting description length', async () => {
    const html = '<p>Hello&nbsp;<b>world</b></p>'
    // plain text -> "Hello world" = 11 chars
    const { getByText } = await renderSection({ description: html })
    expect(getByText('11 символов')).toBeTruthy()
  })

  it('computes 0% form progress when required fields are empty', async () => {
    const { getByText } = await renderSection()
    expect(getByText('0%')).toBeTruthy()
  })

  it('computes 50% form progress when 2 of 4 required fields are filled', async () => {
    const { getByText } = await renderSection({
      name: 'Поездка',
      description: 'd'.repeat(60),
    })
    expect(getByText('50%')).toBeTruthy()
  })

  it('computes 100% form progress when all required fields are filled', async () => {
    const { getByText } = await renderSection({
      name: 'Поездка',
      description: 'd'.repeat(60),
      countries: ['1'],
      categories: ['2'],
    })
    expect(getByText('100%')).toBeTruthy()
  })

  it('hides the progress block when showProgress is false', async () => {
    const { queryByText } = await render(
      <ContentUpsertSection
        formData={baseFormData}
        setFormData={jest.fn()}
        showProgress={false}
      />,
    )
    expect(queryByText('Прогресс заполнения')).toBeNull()
  })

  it('leaves vertical scrolling to the enclosing wizard step', async () => {
    const { container: _hostContainer } = await renderSection()

    expect(_hostContainer.queryAll(node => node.type === "RCTScrollView", { includeSelf: true })).toHaveLength(0)
  })

  it('scrolls the enclosing wizard step to the first invalid field using the section offset', async () => {
    const scrollTo = jest.fn()
    const scrollViewRef = { current: { scrollTo } } as unknown as React.RefObject<ScrollView | null>
    const { getByTestId, container } = await render(
      <ContentUpsertSection
        formData={baseFormData}
        setFormData={jest.fn()}
        firstErrorField="description"
        scrollViewRef={scrollViewRef}
      />,
    )

    await fireEvent(getByTestId('travel-wizard.basic.content-section'), 'layout', {
      nativeEvent: { layout: { y: 320 } },
    })
    const descriptions = container.queryAll(node => node.props.nativeID === 'travelwizard-basic-description')
    expect(descriptions).toHaveLength(1)
    await fireEvent(descriptions[0], 'layout', {
      nativeEvent: { layout: { y: 240 } },
    })

    expect(scrollTo).toHaveBeenLastCalledWith({ y: 520, animated: true })
  })

  it('waits for field layout before handling a native focus anchor', async () => {
    const scrollTo = jest.fn()
    const onAnchorHandled = jest.fn()
    const scrollViewRef = { current: { scrollTo } } as unknown as React.RefObject<ScrollView | null>
    const { getByTestId, container } = await render(
      <ContentUpsertSection
        formData={baseFormData}
        setFormData={jest.fn()}
        focusAnchorId="travelwizard-basic-description"
        onAnchorHandled={onAnchorHandled}
        scrollViewRef={scrollViewRef}
      />,
    )

    expect(onAnchorHandled).not.toHaveBeenCalled()

    const descriptions = container.queryAll(node => node.props.nativeID === 'travelwizard-basic-description')
    expect(descriptions).toHaveLength(1)
    await fireEvent(descriptions[0], 'layout', {
      nativeEvent: { layout: { y: 500 } },
    })
    expect(onAnchorHandled).not.toHaveBeenCalled()

    await fireEvent(getByTestId('travel-wizard.basic.content-section'), 'layout', {
      nativeEvent: { layout: { y: 300 } },
    })

    expect(scrollTo).toHaveBeenLastCalledWith({ y: 760, animated: true })
    expect(onAnchorHandled).toHaveBeenCalledTimes(1)
  })

  it('renders only the requested fields when visibleFields is constrained', async () => {
    const { getByText, queryByText } = await render(
      <ContentUpsertSection
        formData={baseFormData}
        setFormData={jest.fn()}
        visibleFields={['name']}
      />,
    )
    expect(getByText('Название')).toBeTruthy()
    expect(queryByText('Плюсы')).toBeNull()
    expect(queryByText('Минусы')).toBeNull()
  })

  it('preserves a trailing space in the focused Android description until the next word is typed', async () => {
    const useResponsive = require('@/hooks/useResponsive').useResponsive as jest.Mock
    useResponsive.mockReturnValue({ isHydrated: true, isMobile: true })

    const Harness = () => {
      const [formData, setFormData] = React.useState<TravelFormData>({
        ...baseFormData,
        description: '',
      })

      return <ContentUpsertSection formData={formData} setFormData={setFormData} />
    }

    const { getByTestId } = await render(<Harness />)
    const input = getByTestId('travel-wizard.basic.description.mobile-input')

    await fireEvent(input, 'focus')
    await fireEvent.changeText(input, 'синий ')
    expect(getByTestId('travel-wizard.basic.description.mobile-input').props.value).toBe('синий ')

    await fireEvent.changeText(getByTestId('travel-wizard.basic.description.mobile-input'), 'синий берег')
    expect(getByTestId('travel-wizard.basic.description.mobile-input').props.value).toBe('синий берег')
  })

  it('reports an image upload failure without pasting unrelated clipboard text', async () => {
    jest.clearAllMocks()
    ;(Clipboard.hasImageAsync as jest.Mock).mockResolvedValueOnce(true)
    ;(Clipboard.getImageAsync as jest.Mock).mockResolvedValueOnce({ data: 'data:image/png;base64,c3ludGhldGlj' })
    ;(Clipboard.getStringAsync as jest.Mock).mockResolvedValue('CLIPBOARD TEXT')
    ;(uploadImage as jest.Mock).mockRejectedValueOnce(new Error('503'))
    const setFormData = jest.fn()
    const { getByTestId } = await render(<ContentUpsertSection formData={{ ...baseFormData, description: '<p>Initial</p>' }} setFormData={setFormData} />)
    await fireEvent.press(getByTestId('travel-wizard.basic.description.paste'))
    expect(uploadImage).toHaveBeenCalledTimes(1)
    expect(Clipboard.getStringAsync).not.toHaveBeenCalled()
    expect(setFormData).not.toHaveBeenCalled()
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', text2: '503' }))
    expect(deleteAsync).toHaveBeenCalledTimes(1)
    expect(deleteAsync).toHaveBeenCalledWith(jest.mocked(writeAsStringAsync).mock.calls[0][0],{idempotent:true})
  })

  it('falls back to available text when reading the image clipboard is denied', async () => {
    jest.clearAllMocks()
    ;(Clipboard.hasImageAsync as jest.Mock).mockRejectedValueOnce(new Error('denied'))
    ;(Clipboard.getStringAsync as jest.Mock).mockResolvedValueOnce('TEXT ONLY')
    let committed = { ...baseFormData, description: '<p>Initial</p>' }
    const setFormData = jest.fn((update: (previous: TravelFormData) => TravelFormData) => {
      committed = update(committed) as typeof committed
    })
    const { getByTestId } = await render(<ContentUpsertSection formData={committed} setFormData={setFormData} />)
    await fireEvent.press(getByTestId('travel-wizard.basic.description.paste'))
    expect(Clipboard.getStringAsync).toHaveBeenCalledTimes(1)
    expect(uploadImage).not.toHaveBeenCalled()
    expect(committed.description).toContain('TEXT ONLY')
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }))
  })

  it('inserts a successful clipboard image exactly once without reading text', async () => {
    jest.clearAllMocks()
    ;(Clipboard.hasImageAsync as jest.Mock).mockResolvedValueOnce(true)
    ;(Clipboard.getImageAsync as jest.Mock).mockResolvedValueOnce({ data: 'data:image/png;base64,c3ludGhldGlj' })
    ;(uploadImage as jest.Mock).mockResolvedValueOnce({ url: 'https://example.com/synthetic.png' })
    let committed = { ...baseFormData, description: '<p>Initial</p>' }
    const setFormData = jest.fn((update: (previous: TravelFormData) => TravelFormData) => {
      committed = update(committed) as typeof committed
    })
    const { getByTestId } = await render(<ContentUpsertSection formData={committed} setFormData={setFormData} />)
    await fireEvent.press(getByTestId('travel-wizard.basic.description.paste'))
    expect(uploadImage).toHaveBeenCalledTimes(1)
    expect(Clipboard.getStringAsync).not.toHaveBeenCalled()
    expect(committed.description).toBe('<p>Initial</p><p><img src="https://example.com/synthetic.png" alt="" /></p>')
    expect(deleteAsync).toHaveBeenCalledTimes(1)
    expect(deleteAsync).toHaveBeenCalledWith(jest.mocked(writeAsStringAsync).mock.calls[0][0],{idempotent:true})
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }))
  })

  it('preserves escaped symbols, paragraph breaks and line breaks when editing simple mobile HTML', async () => {
    const useResponsive = require('@/hooks/useResponsive').useResponsive as jest.Mock
    useResponsive.mockReturnValue({ isHydrated: true, isMobile: true })
    let committed = { ...baseFormData, description: '<p>A &amp; B &#x1F680;</p><p>C<br/>D&nbsp;E</p>' }
    const setFormData = jest.fn((update: (previous: TravelFormData) => TravelFormData) => {
      committed = update(committed) as typeof committed
    })
    const { getByTestId } = await render(<ContentUpsertSection formData={committed} setFormData={setFormData} />)
    const input = getByTestId('travel-wizard.basic.description.mobile-input')
    expect(input.props.value).toBe('A & B 🚀\n\nC\nD\u00a0E')
    await fireEvent.changeText(input, input.props.value + '!')
    expect(committed.description).toBe('<p>A &amp; B 🚀</p><p>C<br/>D\u00a0E!</p>')
  })

  it.each([
    '<p><span id="day-2">&#8203;</span>Якорь</p>',
    '<p>A &copy; B</p>',
    '<p>A<br/><br/>B</p>',
    '<p style="text-align:center">По центру</p>',
    '<p class="ql-align-center">По центру</p>',
    '<p><span class="ql-font-serif">Другой шрифт</span></p>',
    '<p><span class="ql-size-large">Крупный</span></p>',
    '<p class="ql-indent-2">Отступ</p>',
  ])('opens formatted mobile descriptions in the rich editor: %s', async (description) => {
    const useResponsive = require('@/hooks/useResponsive').useResponsive as jest.Mock
    useResponsive.mockReturnValue({ isHydrated: true, isMobile: true })
    const { getByTestId, queryByTestId } = await renderSection({ description })

    expect(queryByTestId('travel-wizard.basic.description.mobile-input')).toBeNull()
    await fireEvent.press(getByTestId('travel-wizard.basic.description.mobile-rich-preview'))
    expect(getByTestId('editor-Описание')).toBeTruthy()
  })

  it('syncs the latest edit content after the focused Android description blurs', async () => {
    const useResponsive = require('@/hooks/useResponsive').useResponsive as jest.Mock
    useResponsive.mockReturnValue({ isHydrated: true, isMobile: true })
    const setFormData = jest.fn()

    const { getByTestId, rerender } = await render(
      <ContentUpsertSection
        formData={{ ...baseFormData, description: '<p>Старый текст</p>' }}
        setFormData={setFormData}
      />,
    )

    const input = getByTestId('travel-wizard.basic.description.mobile-input')
    await fireEvent(input, 'focus')
    await fireEvent.changeText(input, 'Черновик пользователя ')

    await rerender(
      <ContentUpsertSection
        formData={{ ...baseFormData, description: '<p>Внешнее обновление</p>' }}
        setFormData={setFormData}
      />,
    )

    expect(getByTestId('travel-wizard.basic.description.mobile-input').props.value)
      .toBe('Черновик пользователя ')

    await fireEvent(getByTestId('travel-wizard.basic.description.mobile-input'), 'blur')

    expect(getByTestId('travel-wizard.basic.description.mobile-input').props.value)
      .toBe('Внешнее обновление')
  })

  it('keeps the fullscreen editor mounted when a new travel receives its server id', async () => {
    const useResponsive = require('@/hooks/useResponsive').useResponsive as jest.Mock
    useResponsive.mockReturnValue({ isHydrated: true, isMobile: true })
    const setFormData = jest.fn()

    const { getByLabelText, getByTestId, rerender } = await render(
      <ContentUpsertSection
        formData={{ ...baseFormData, id: null as any }}
        setFormData={setFormData}
      />,
    )

    await fireEvent.press(getByLabelText('Открыть расширенный редактор описания'))
    const firstInstance = getByTestId('editor-Описание').props.accessibilityHint

    await rerender(
      <ContentUpsertSection
        formData={{ ...baseFormData, id: '999' }}
        setFormData={setFormData}
      />,
    )

    expect(getByTestId('editor-Описание').props.accessibilityHint).toBe(firstInstance)
  })

  it('recreates the real native fullscreen document with the newest wizard draft when the server assigns an id', async () => {
    const useResponsive = require('@/hooks/useResponsive').useResponsive as jest.Mock
    useResponsive.mockReturnValue({ isHydrated: true, isMobile: true })
    mockRealNativeEditor = true
    mockNativeEditorPost.mockClear()
    let updateForm!: React.Dispatch<React.SetStateAction<TravelFormData>>
    let committedForm!: TravelFormData
    const Harness = () => {
      const [formData, setFormData] = React.useState<TravelFormData>({ ...baseFormData, id: null as any, description: '<p>Original draft</p>' })
      updateForm = setFormData
      committedForm = formData
      return <ContentUpsertSection formData={formData} setFormData={setFormData} visibleFields={['description']} />
    }
    const ui = await render(<Harness />)
    const event = (data: object) => ({ nativeEvent: { data: JSON.stringify(data) } })
    try {
      await fireEvent.press(ui.getByLabelText('Открыть расширенный редактор описания'))
      const first = ui.getByTestId('native-real-editor')
      const oldSource = first.props.sourceActivation
      const staleHandler = first.props.onMessage
      await fireEvent(first, 'message', event({ type: 'ready' }))
      await fireEvent(first, 'message', event({ type: 'content-change', source: 'user', html: '<p>Latest local words</p>' }))
      await act(async () => { updateForm(previous => ({ ...previous, id: '999' })) })
      const current = ui.getByTestId('native-real-editor')
      expect(current.props.sourceActivation).not.toBe(oldSource)
      expect(current.props.source.html).toContain('Latest local words')
      await act(async () => staleHandler(event({ type: 'content-change', source: 'user', html: '<p>Retired draft</p>' })))
      expect(committedForm.description).toBe('<p>Latest local words</p>')
      await fireEvent(current, 'message', event({ type: 'ready' }))
      await fireEvent(current, 'message', event({ type: 'content-change', source: 'user', html: '<p>Current owner words</p>' }))
      expect(ui.getByTestId('native-real-editor')).toBeTruthy()
      expect(committedForm.description).toBe('<p>Current owner words</p>')
      expect(mockNativeEditorPost.mock.calls.map(([raw]) => JSON.parse(raw)).filter(command => command.type === 'set-content').every(command => !command.html.includes('Retired draft'))).toBe(true)
      const append = jest.spyOn(FormData.prototype, 'append')
      ;(uploadImage as jest.Mock).mockResolvedValueOnce({ url: 'https://example.com/native-photo.jpg' })
      await fireEvent(current, 'message', event({ type: 'request-image-upload' }))
      await waitFor(() => expect(uploadImage).toHaveBeenCalled())
      expect(append).toHaveBeenCalledWith('id', '999')
      append.mockRestore()
    } finally { await ui.unmount(); mockRealNativeEditor = false }
  })

  it('keeps the fullscreen header inside ModalSafeArea (MODAL-TOP-INSET-001)', async () => {
    const useResponsive = require('@/hooks/useResponsive').useResponsive as jest.Mock
    useResponsive.mockReturnValue({ isHydrated: true, isMobile: true })

    const { getByLabelText, getByTestId } = await renderSection({ description: '<p>test</p>' })
    await fireEvent.press(getByLabelText('Открыть расширенный редактор описания'))

    const safeArea = getByTestId('description-fullscreen-safe-area')
    expect(within(safeArea).getByTestId('description-fullscreen-keyboard-frame')).toBeTruthy()
    // `fullScreen` hides the root view on iOS, and with it every theme change (#5434).
    let host: any = safeArea
    while (host && host.props.presentationStyle === undefined) host = host.parent
    expect(host?.props.presentationStyle).toBe('overFullScreen')
  })

  it('shrinks the fullscreen editor by the real Android IME height', async () => {
    const useResponsive = require('@/hooks/useResponsive').useResponsive as jest.Mock
    useResponsive.mockReturnValue({ isHydrated: true, isMobile: true })
    mockContentViewportInset = 320

    const { getByLabelText, getByTestId } = await renderSection({ description: '<p>test link</p>' })
    await fireEvent.press(getByLabelText('Открыть расширенный редактор описания'))

    const keyboardFrameStyle = StyleSheet.flatten(
      getByTestId('description-fullscreen-keyboard-frame').props.style,
    )
    expect(keyboardFrameStyle.paddingBottom).toBe(320)
  })
})

it('rejects a disguised binary import without changing the existing description (#4837)',async()=>{
  const setFormData=jest.fn();
  jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValueOnce({canceled:false,assets:[{uri:'file:///disguised.txt',name:'disguised.txt',mimeType:'text/plain',size:32}]} as never);
  jest.mocked(getInfoAsync).mockResolvedValueOnce({exists:true,isDirectory:false,size:32} as never);
  jest.mocked(readUriAsText).mockResolvedValueOnce('\u0000PNG\ufffd');
  const ui=await render(<ContentUpsertSection formData={{...baseFormData,description:'<p>Original</p>'}} setFormData={setFormData}/>);
  await fireEvent.press(ui.getByTestId('travel-wizard.basic.description.import'));
  expect(setFormData).not.toHaveBeenCalled();
  expect(showToast).toHaveBeenCalledWith(expect.objectContaining({type:'error'}));
});

it('cleans only its own temporary pasted PNG after a delayed upload settles, even after unmount (#4839)',async()=>{
  jest.clearAllMocks();
  jest.mocked(Clipboard.hasImageAsync).mockResolvedValueOnce(true);
  jest.mocked(Clipboard.getImageAsync).mockResolvedValueOnce({data:'data:image/png;base64,c3ludGhldGlj'} as never);
  let finish!:(value:unknown)=>void;
  jest.mocked(uploadImage).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve as typeof finish;}) as never);
  const setFormData=jest.fn();const ui=await render(<ContentUpsertSection formData={{...baseFormData}} setFormData={setFormData}/>);
  // RNTL returns the actual handler promise. Keep the upload pending until unmount.
  const pendingPress=fireEvent.press(ui.getByTestId('travel-wizard.basic.description.paste'));
  await waitFor(()=>expect(uploadImage).toHaveBeenCalledTimes(1));
  const uri=jest.mocked(writeAsStringAsync).mock.calls[0][0];expect(deleteAsync).not.toHaveBeenCalled();
  await ui.unmount();await act(async()=>finish({url:'https://example.com/a.png'}));
  await pendingPress;
  await waitFor(()=>expect(deleteAsync).toHaveBeenCalledWith(uri,{idempotent:true}));
  expect(deleteAsync).toHaveBeenCalledTimes(1);expect(setFormData).not.toHaveBeenCalled();
});

it.each([
  ['not-allowed', /Доступ к микрофону заблокирован/],
  ['network', /Диктовка потеряла соединение/],
  ['no-speech', /Речь не распознана/],
])('explains %s after explicit dictation, preserves committed text and never auto-restarts (#4840)', async (code, expected) => {
  const os = Platform.OS
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
  mockDictationSupported = true
  mockDictationErrorCode = null
  mockDictationStart.mockClear()
  mockDictationBind.mockClear()
  let committed = { ...baseFormData, description: '<p>Initial</p>' }
  const setFormData = jest.fn((update: (prev: TravelFormData) => TravelFormData) => { committed = update(committed) })
  try {
    const ui = await render(<ContentUpsertSection formData={committed} setFormData={setFormData} />)
    expect(mockDictationStart).not.toHaveBeenCalled()
    await fireEvent.press(ui.getByTestId('travel-wizard.basic.description.dictate'))
    expect(mockDictationStart).toHaveBeenCalledTimes(1)
    const handler = mockDictationBind.mock.calls.at(-1)?.[0]
    await act(async () => handler('confirmed word'))
    expect(committed.description).toContain('confirmed word')
    mockDictationErrorCode = code as string
    await ui.rerender(<ContentUpsertSection formData={committed} setFormData={setFormData} />)
    expect(ui.getByText(expected as RegExp)).toBeTruthy()
    expect(ui.queryByText('provider raw error')).toBeNull()
    expect(committed.description).toContain('confirmed word')
    expect(mockDictationStart).toHaveBeenCalledTimes(1)
    await fireEvent.press(ui.getByTestId('travel-wizard.basic.description.dictate'))
    expect(mockDictationStart).toHaveBeenCalledTimes(2)
    ui.unmount()
  } finally {
    mockDictationSupported = false
    mockDictationErrorCode = null
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os })
  }
})

it('checks actual cached size before reading even when picker reports a tiny file (#4837)', async()=>{
  jest.clearAllMocks();
  jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValueOnce({canceled:false,assets:[{uri:'file:///oversize.txt',name:'oversize.txt',mimeType:'text/plain',size:32}]} as never);
  jest.mocked(getInfoAsync).mockResolvedValueOnce({exists:true,isDirectory:false,size:1024*1024+1} as never);
  const setFormData=jest.fn();const ui=await render(<ContentUpsertSection formData={{...baseFormData,description:'<p>Original</p>'}} setFormData={setFormData}/>);
  await fireEvent.press(ui.getByTestId('travel-wizard.basic.description.import'));
  expect(getInfoAsync).toHaveBeenCalledWith('file:///oversize.txt');
  expect(readUriAsText).not.toHaveBeenCalled();
  expect(setFormData).not.toHaveBeenCalled();
});

describe('web text picker (#4837)', () => {
  const os = Platform.OS
  const revoke = jest.fn()
  const originalRevoke = URL.revokeObjectURL
  const reader = jest.requireActual<typeof import('@/utils/descriptionTextRead.web')>('@/utils/descriptionTextRead.web')
  const pick = (uri: string, file: { size: number; arrayBuffer: () => Promise<ArrayBuffer> }) => ({
    canceled: false as const,
    assets: [{ uri, name: 'note.txt', mimeType: 'text/plain', lastModified: 1, file: file as File }],
  })

  beforeEach(() => {
    jest.clearAllMocks()
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    jest.mocked(DocumentPicker.getDocumentAsync).mockReset()
    URL.revokeObjectURL = revoke
    jest.spyOn(require('@/utils/descriptionTextRead'), 'readDescriptionText').mockImplementation(reader.readDescriptionText)
  })
  afterEach(() => {
    jest.restoreAllMocks()
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os })
    URL.revokeObjectURL = originalRevoke
  })

  it('rejects oversize before reading, tolerates cancel and invalid bytes, then imports UTF-8 once', async () => {
    const oversized = { size: 1024 * 1024 + 1, arrayBuffer: jest.fn() }
    const picker = jest.mocked(DocumentPicker.getDocumentAsync)
    picker.mockResolvedValueOnce(pick('blob:large', oversized))
      .mockResolvedValueOnce({ canceled: true, assets: null })
      .mockResolvedValueOnce(pick('blob:invalid', { size: 1, arrayBuffer: async () => new Uint8Array([255]).buffer }))
      .mockResolvedValueOnce(pick('blob:ok', { size: 5, arrayBuffer: async () => new Uint8Array([239,187,191,79,75]).buffer }))
    const setFormData = jest.fn()
    const ui = await render(<ContentUpsertSection formData={{ ...baseFormData, description: 'Before' }} setFormData={setFormData} />)
    const trigger = () => fireEvent.press(ui.getByTestId('travel-wizard.basic.description.import'))
    await trigger()
    expect(picker).toHaveBeenCalledWith(expect.objectContaining({ base64: false, multiple: false }))
    expect(oversized.arrayBuffer).not.toHaveBeenCalled()
    await trigger()
    await trigger()
    expect(setFormData).not.toHaveBeenCalled()
    expect(showToast).toHaveBeenCalledTimes(2)
    await trigger()
    expect(setFormData).toHaveBeenCalledTimes(1)
    expect(setFormData.mock.calls[0][0](baseFormData).description).toMatch(/Before.*OK/s)
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'success' }))
    expect(revoke.mock.calls).toEqual([['blob:large'], ['blob:invalid'], ['blob:ok']])
  })

  it.each(['blob:late', 'https://example.com/other.txt'])('discards a late selection after unmount (%s)', async uri => {
    let finish!: (result: DocumentPicker.DocumentPickerResult) => void
    jest.mocked(DocumentPicker.getDocumentAsync).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const setFormData = jest.fn()
    const file = { size: 2, arrayBuffer: jest.fn() }
    const ui = await render(<ContentUpsertSection formData={baseFormData} setFormData={setFormData} />)
    const pending = fireEvent.press(ui.getByTestId('travel-wizard.basic.description.import'))
    await waitFor(() => expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledTimes(1))
    await ui.unmount()
    finish(pick(uri, file))
    await pending
    expect(file.arrayBuffer).not.toHaveBeenCalled()
    expect(setFormData).not.toHaveBeenCalled()
    expect(showToast).not.toHaveBeenCalled()
    expect(revoke.mock.calls).toEqual(uri === 'blob:late' ? [[uri]] : [])
  })
})
