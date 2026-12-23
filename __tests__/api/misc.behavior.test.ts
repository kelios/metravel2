import {
  saveFormData,
  uploadImage,
  deleteImage,
  fetchFilters,
  fetchFiltersCountry,
  fetchAllCountries,
  sendFeedback,
  sendAIMessage,
  subscribeEmail,
  type SaveFormDataOptions,
  type SubscribeEmailConsent,
} from '@/api/misc'
import type { TravelFormData } from '@/types/types'
import { getEmptyFormData } from '@/utils/travelFormUtils'
import { i18n } from '@/i18n'

let mockIsWebPlatform = false
const mockGetSecureItem = jest.fn()
const mockFetchWithTimeout = jest.fn()
const mockSafeJsonParse = jest.fn()
const mockValidateImageFile = jest.fn()
const mockValidateAIMessage = jest.fn()
const mockSanitizeInput = jest.fn((...args: any[]) => args[0])
const mockSanitizeRichText = jest.fn((...args: any[]) => args[0])
const mockDevError = jest.fn()
const mockGetCsrfHeader = jest.fn(() => ({ 'X-CSRFToken': 'test-csrf-token' }))
const mockApiClientPut = jest.fn()
const mockApiClientUploadFormData = jest.fn()
const mockApiClientRequest = jest.fn()
const mockApiClientDelete = jest.fn()
const mockCaptureCatalogMatchScope = jest.fn()

jest.mock('@/utils/secureStorage', () => ({
  getSecureItem: (...args: any[]) => mockGetSecureItem(...args),
}))

// Платформа задаётся тестом: auth-required запросы различают web-cookie и
// native header-token, а публичные POST обязаны явно исключать оба механизма.
jest.mock('@/utils/authPlatform', () => ({
  usesWebCookieAuth: () => mockIsWebPlatform,
  shouldUseStoredAuthToken: () => !mockIsWebPlatform,
  hasUsableAuthCredential: (token: string | null) => mockIsWebPlatform || Boolean(token),
  getApiRequestCredentials: (skipAuth = false) =>
    mockIsWebPlatform ? { credentials: skipAuth ? 'omit' : 'include' } : {},
}))

jest.mock('@/utils/fetchWithTimeout', () => ({
  fetchWithTimeout: (...args: any[]) => mockFetchWithTimeout(...args),
}))

jest.mock('@/utils/csrf', () => ({
  getCsrfHeader: () => mockGetCsrfHeader(),
}))

jest.mock('@/utils/safeJsonParse', () => ({
  safeJsonParse: (...args: any[]) => mockSafeJsonParse(...args),
}))

jest.mock('@/utils/aiValidation', () => ({
  validateImageFile: (...args: any[]) => mockValidateImageFile(...args),
  validateAIMessage: (...args: any[]) => mockValidateAIMessage(...args),
}))

jest.mock('@/utils/security', () => ({
  sanitizeInput: (...args: any[]) => mockSanitizeInput(...args),
}))

jest.mock('@/utils/htmlUtils', () => ({
  stripBase64Images: (html: string) => html?.replace(/<img\s[^>]*src\s*=\s*["']data:[^"']+["'][^>]*\/?>/gi, '') ?? '',
}))

jest.mock('@/utils/sanitizeRichText', () => ({
  sanitizeRichText: (...args: any[]) => mockSanitizeRichText(...args),
}))

jest.mock('@/utils/logger', () => ({
  devError: (...args: any[]) => mockDevError(...args),
}))

jest.mock('@/utils/catalogMatchScope', () => ({ captureCatalogMatchScope: () => mockCaptureCatalogMatchScope() }))

jest.mock('@/api/client', () => ({
  apiClient: {
    put: (...args: any[]) => mockApiClientPut(...args),
    uploadFormData: (...args: any[]) => mockApiClientUploadFormData(...args),
    uploadFormDataWithProgress: (...args: any[]) => mockApiClientUploadFormData(...args),
    request: (...args: any[]) => mockApiClientRequest(...args),
    delete: (...args: any[]) => mockApiClientDelete(...args),
  },
}))

const baseForm = ({
  id: '1',
  slug: 'trip',
  name: 'Trip',
  travel_image_thumb_url: '',
  travel_image_thumb_small_url: '',
  url: '/trip',
  youtube_link: '',
  userName: 'Tester',
  description: '',
  recommendation: '',
  plus: '',
  minus: '',
  cityName: '',
  countryName: '',
  countUnicIpView: '',
  gallery: [],
  travelAddress: [],
  userIds: '',
  year: '',
  monthName: '',
  number_days: 0,
  companions: [],
  countryCode: '',
} as unknown) as TravelFormData

describe('api/misc', () => {
  beforeEach(() => {
    jest.resetAllMocks()
    mockIsWebPlatform = false
    mockSanitizeInput.mockImplementation((...args: any[]) => args[0])
    mockSanitizeRichText.mockImplementation((...args: any[]) => args[0])
    mockGetCsrfHeader.mockReturnValue({ 'X-CSRFToken': 'test-csrf-token' })
    ;(global as any).File = class FakeFile {}
  })

  afterEach(async () => {
    jest.restoreAllMocks()
    await i18n.changeLanguage('ru')
  })

  it('saveFormData requires auth and propagates non-ok responses', async () => {
    mockGetSecureItem.mockResolvedValue(null)
    await expect(saveFormData(baseForm)).rejects.toThrow('Пользователь не авторизован')

    mockGetSecureItem.mockResolvedValue('token')
    mockApiClientRequest.mockRejectedValue(new Error('Ошибка при создании записи на сервере'))
    await expect(saveFormData(baseForm)).rejects.toThrow('Ошибка при создании записи на сервере')
  })

  it('saveFormData returns parsed response on success', async () => {
    mockGetSecureItem.mockResolvedValue('token')
    mockApiClientRequest.mockResolvedValue({ ...baseForm, id: 2 })

    const result = await saveFormData(baseForm)
    expect(result.id).toBe(2)
    expect(mockApiClientRequest).toHaveBeenCalled()
  })

  it('saveFormData sends a trimmed rejection reason only from explicit save options', async () => {
    mockGetSecureItem.mockResolvedValue('token')
    mockApiClientRequest.mockResolvedValue(baseForm)
    const form = { ...baseForm, moderation_decision_reason: 'Old API decision' }

    await saveFormData(form, undefined, { intent: 'reject', moderationDecisionReason: '  Добавьте фотографии.\n ' })

    const body = JSON.parse(mockApiClientRequest.mock.calls[0][1].body)
    expect(body.moderation_decision_reason).toBe('Добавьте фотографии.')
    expect(body.enforce_moderation_validation).toBe(false)
    expect(body).not.toHaveProperty('moderationDecisionReason')
    expect(form.moderation_decision_reason).toBe('Old API decision')
  })

  it.each<[string, SaveFormDataOptions | undefined]>([
    ['ordinary save', undefined],
    ['explicit save', { intent: 'save' }],
    ['autosave flag', { autosave: true, moderationDecisionReason: 'Do not replay' }],
    ['autosave intent', { intent: 'autosave', moderationDecisionReason: 'Do not replay' }],
    ['approval', { intent: 'approve', moderationDecisionReason: 'Do not replay' }],
  ])('saveFormData omits historical rejection reason during %s', async (_label, options) => {
    mockGetSecureItem.mockResolvedValue('token')
    mockApiClientRequest.mockResolvedValue(baseForm)
    const form = {
      ...getEmptyFormData('1'),
      name: 'Valid travel name',
      description: 'A'.repeat(60),
      countries: ['1'],
      categories: ['1'],
      coordsMeTravel: [{ id: 1, lat: 50, lng: 30, address: 'Test', categories: [1], image: '' }],
      publish: true,
      moderation: true,
      moderation_decision_reason: 'Historical API decision',
    }

    await saveFormData(form, undefined, options)

    const body = JSON.parse(mockApiClientRequest.mock.calls[0][1].body)
    expect(body).not.toHaveProperty('moderation_decision_reason')
    expect(body.enforce_moderation_validation).toBe(options?.intent === 'submit')
  })

  it('saveFormData blocks a whitespace-only explicit rejection before sending a request', async () => {
    mockGetSecureItem.mockResolvedValue('token')

    await expect(saveFormData(baseForm, undefined, { intent: 'reject', moderationDecisionReason: ' \n\t ' }))
      .rejects.toThrow('Укажите причину отклонения')
    expect(mockApiClientRequest).not.toHaveBeenCalled()
  })

  it('saveFormData rejects an over-limit reason before a request', async () => {
    mockGetSecureItem.mockResolvedValue('token')
    mockApiClientRequest.mockRejectedValue(new Error('Reason exceeds 2000 characters'))
    const reason = 'А'.repeat(2001)

    await expect(saveFormData(baseForm, undefined, { intent: 'reject', moderationDecisionReason: reason }))
      .rejects.toThrow('Укажите причину отклонения')
    expect(mockApiClientRequest).not.toHaveBeenCalled()
  })

  it('saveFormData sanitizes rich-text description without stripping supported embeds', async () => {
    mockGetSecureItem.mockResolvedValue('token')
    mockApiClientRequest.mockResolvedValue({ ...baseForm, id: 2 })
    mockSanitizeRichText.mockImplementation((value: string) => value)

    const description =
      '<p>Intro</p><iframe src="https://www.youtube.com/embed/Bk_gnrqrDww" width="560" height="315"></iframe>'

    await saveFormData({
      ...baseForm,
      description,
    })

    expect(mockSanitizeRichText).toHaveBeenCalledWith(description)
    expect(mockSanitizeInput).not.toHaveBeenCalledWith(description)

    const requestOptions = mockApiClientRequest.mock.calls[0][1]
    const body = JSON.parse(requestOptions.body)
    expect(body.description).toContain('<iframe')
    expect(body.description).toContain('youtube.com/embed/Bk_gnrqrDww')
  })

  it('saveFormData keeps duplicated array-reference fields in serialized payload', async () => {
    mockGetSecureItem.mockResolvedValue('token')
    mockApiClientRequest.mockResolvedValue({ ...baseForm, id: 2 })

    const shared = [3796] as any
    const payload = {
      ...baseForm,
      name: 'Valid travel name',
      thumbs200ForCollectionArr: shared,
      travelImageThumbUrlArr: shared,
      travelImageThumbUrArr: shared,
      travelImageAddress: shared,
    } as any

    await saveFormData(payload)

    const requestOptions = mockApiClientRequest.mock.calls[0][1]
    const body = JSON.parse(requestOptions.body)
    expect(body.thumbs200ForCollectionArr).toEqual([3796])
    expect(body.travelImageThumbUrlArr).toEqual([3796])
    expect(body.travelImageThumbUrArr).toEqual([3796])
    expect(body.travelImageAddress).toEqual([3796])
  })

  it('saveFormData allows draft autosave payload without a user-entered name', async () => {
    mockGetSecureItem.mockResolvedValue('token')
    mockApiClientRequest.mockResolvedValue({ ...baseForm, id: 2, name: '__draft_placeholder__name__abc123' })

    const payload = {
      ...baseForm,
      id: null,
      name: '',
      publish: false,
      moderation: false,
    } as any

    await expect(saveFormData(payload, undefined, { autosave: true })).resolves.toBeDefined()
    expect(mockApiClientRequest).toHaveBeenCalled()
  })

  it('saveFormData blocks a blank payload for an EXISTING travel (anti-wipe, travel 641)', async () => {
    mockGetSecureItem.mockResolvedValue('token')
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)

    // Непрогидратированная пустая форма с уже присвоенным id — то, что улетело
    // автосейвом и стёрло опубликованную статью 641.
    const blankExisting = {
      ...getEmptyFormData('641'),
      // серверные echo-поля заполнены, но контента нет
      gallery: [{ id: 1, url: 'https://metravel.by/x.webp' }],
      title: 'Замок Болчув',
    } as any

    await expect(saveFormData(blankExisting)).rejects.toThrow()
    await expect(saveFormData(blankExisting, undefined, { autosave: true })).rejects.toThrow()
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      '[saveFormData] Blank payload blocked for existing travel',
      { travelId: '641', intent: 'autosave' },
    )
    expect(mockApiClientRequest).not.toHaveBeenCalled()
  })

  it('saveFormData allows a blank payload for a NEW travel (id is null)', async () => {
    mockGetSecureItem.mockResolvedValue('token')
    mockApiClientRequest.mockResolvedValue({ ...baseForm, id: 7 })

    const blankNew = { ...getEmptyFormData(null) } as any
    await expect(saveFormData(blankNew, undefined, { autosave: true })).resolves.toBeDefined()
    expect(mockApiClientRequest).toHaveBeenCalled()
  })

  it('saveFormData still requires name for manual draft save', async () => {
    mockGetSecureItem.mockResolvedValue('token')

    const payload = {
      ...baseForm,
      id: null,
      name: '',
      publish: false,
      moderation: false,
    } as any

    await expect(saveFormData(payload)).rejects.toThrow('Название обязательно для заполнения')
  })

  it('saveFormData rejects publish-intent payload when description is empty', async () => {
    mockGetSecureItem.mockResolvedValue('token')

    const payload = {
      ...baseForm,
      name: 'Valid travel name',
      description: '<p><br></p>',
      coordsMeTravel: [{ lat: 50, lng: 30, country: 1, address: 'Test', categories: [], image: '', id: 1 }],
      countries: ['1'],
      categories: ['1'],
      publish: true,
      moderation: false,
    } as any

    await expect(saveFormData(payload, undefined, { intent: 'submit' })).rejects.toThrow('description')
    expect(mockApiClientRequest).not.toHaveBeenCalled()
  })

  it('saveFormData rejects publish-intent payload when categories are empty', async () => {
    mockGetSecureItem.mockResolvedValue('token')

    const payload = {
      ...baseForm,
      name: 'Valid travel name',
      description: 'A'.repeat(60),
      coordsMeTravel: [{ lat: 50, lng: 30, country: 1, address: 'Test', categories: [], image: '', id: 1 }],
      countries: ['1'],
      categories: [],
      publish: true,
      moderation: false,
    } as any

    await expect(saveFormData(payload, undefined, { intent: 'submit' })).rejects.toThrow('categories')
    expect(mockApiClientRequest).not.toHaveBeenCalled()
  })

  it('saveFormData (background save intent) does NOT moderation-validate a published travel with empty categories', async () => {
    // Тикет #505: фоновый/инкрементальный сейв уже опубликованной поездки
    // (publish=true) не должен блокироваться требованием полноты категорий —
    // он лишь персистит текущее состояние и должен дойти до сетевого вызова.
    mockGetSecureItem.mockResolvedValue('token')
    mockApiClientRequest.mockResolvedValue({ ...baseForm, id: 225 })

    const payload = {
      ...baseForm,
      id: 225,
      name: 'Already published trip',
      description: 'A'.repeat(60),
      coordsMeTravel: [{ lat: 50, lng: 30, country: 1, address: 'Test', categories: [], image: '', id: 1 }],
      countries: ['1'],
      categories: [],
      publish: true,
      moderation: true,
    } as any

    await expect(saveFormData(payload, undefined, { intent: 'save' })).resolves.toBeDefined()
    expect(mockApiClientRequest).toHaveBeenCalled()
  })

  it('saveFormData (autosave intent) does NOT moderation-validate a published travel with empty categories', async () => {
    mockGetSecureItem.mockResolvedValue('token')
    mockApiClientRequest.mockResolvedValue({ ...baseForm, id: 225 })

    const payload = {
      ...baseForm,
      id: 225,
      name: 'Already published trip',
      description: 'A'.repeat(60),
      coordsMeTravel: [{ lat: 50, lng: 30, country: 1, address: 'Test', categories: [], image: '', id: 1 }],
      countries: ['1'],
      categories: [],
      publish: true,
      moderation: true,
    } as any

    await expect(saveFormData(payload, undefined, { autosave: true })).resolves.toBeDefined()
    expect(mockApiClientRequest).toHaveBeenCalled()
  })

  it('uploadImage validates file and requires token', async () => {
    mockGetSecureItem.mockResolvedValue(null)
    await expect(uploadImage(new FormData())).rejects.toThrow('Пользователь не авторизован')

    mockGetSecureItem.mockResolvedValue('token')
    mockValidateImageFile.mockReturnValue({ valid: false, error: 'bad' })
    class CustomFormData extends FormData {
      get(name: string) {
        return new File([], `${name}.png`)
      }
    }
    const fd = new CustomFormData()
    fd.append('file', new File([], 'a.png'))
    await expect(uploadImage(fd)).rejects.toThrow('bad')
  })

  it('uploadImage posts to API and parses response', async () => {
    mockGetSecureItem.mockResolvedValue('token')
    mockValidateImageFile.mockReturnValue({ valid: true })
    mockApiClientUploadFormData.mockResolvedValue({ ok: true })

    const fd = new FormData()
    fd.append('file', new File([], 'a.png'))
    const result = await uploadImage(fd)
    expect(result).toEqual({ ok: true })
    expect(mockApiClientUploadFormData).toHaveBeenCalledWith(
      '/upload',
      fd,
      undefined,
      'POST',
      65000,
    )
  })

  it('fetchFilters returns fallback without JSON parsing on non-ok response', async () => {
    mockFetchWithTimeout.mockResolvedValue({ ok: false, status: 502, statusText: 'Bad Gateway' })

    const result = await fetchFilters()

    expect(result).toEqual({
      categories: [],
      categoryTravelAddress: [],
      companions: [],
      complexity: [],
      month: [],
      over_nights_stay: [],
      sortings: [],
      transports: [],
    })
    expect(mockSafeJsonParse).not.toHaveBeenCalled()
  })

  it('fetchFilters validates the deployed response and does not require countries or year', async () => {
    const payload = {
      categories: [{ id: 1, name: 'Category' }],
      categoryTravelAddress: [],
      companions: [],
      complexity: [],
      month: [],
      over_nights_stay: [],
      transports: [],
      sortings: [
        { id: 'new', name: 'Newest', sortBy: 'created_at', sortOrder: 'desc' },
      ],
    }
    mockFetchWithTimeout.mockResolvedValue({ ok: true })
    mockSafeJsonParse.mockResolvedValue(payload)

    await expect(fetchFilters({ throwOnError: true })).resolves.toEqual(payload)
    expect(mockSafeJsonParse).toHaveBeenCalledWith(expect.anything())
  })

  // Словарь правится в админке во время работы автора, поэтому «обновить» обязано
  // уходить мимо клиентского кэша: на web это `cache: 'reload'`, на native (где
  // RequestInit.cache игнорируется) — уникальный query-параметр. Обычный вызов
  // остаётся кэшируемым.
  it('fetchFilters bypasses the client cache only when forceRefresh is set', async () => {
    const payload = {
      categories: [],
      categoryTravelAddress: [],
      companions: [],
      complexity: [],
      month: [],
      over_nights_stay: [],
      transports: [],
      sortings: [],
    }
    mockFetchWithTimeout.mockResolvedValue({ ok: true })
    mockSafeJsonParse.mockResolvedValue(payload)

    await fetchFilters({ throwOnError: true })
    const [plainUrl, plainInit] = mockFetchWithTimeout.mock.calls.at(-1) as [string, RequestInit]
    expect(plainUrl).not.toContain('_fresh=')
    expect(plainInit.cache).toBeUndefined()

    await fetchFilters({ throwOnError: true, forceRefresh: true })
    const [freshUrl, freshInit] = mockFetchWithTimeout.mock.calls.at(-1) as [string, RequestInit]
    expect(freshUrl).toMatch(/[?&]_fresh=\d+/)
    expect(freshInit.cache).toBe('reload')
  })

  it.each(['ru', 'be', 'uk', 'pl', 'en', 'en-US', 'BE_by', 'unsupported'])(
    'fetchFilters requests a canonical explicit dictionary locale for %s', async (lang) => {
      mockFetchWithTimeout.mockResolvedValue({ ok: true });
      mockSafeJsonParse.mockResolvedValue({
        categories: [{ id: 25, name: 'Server label', name_language: 'en' }],
        categoryTravelAddress: [], companions: [], complexity: [], month: [],
        over_nights_stay: [], transports: [], sortings: [], language: 'en', fallback_language: 'ru',
      });
      const result = await fetchFilters({ lang, throwOnError: true });
      const [url] = mockFetchWithTimeout.mock.calls.at(-1) as [string];
      const expected = lang === 'en-US' ? 'en' : lang === 'BE_by' ? 'be' : lang === 'unsupported' ? 'ru' : lang;
      expect(new URL(url).searchParams.get('lang')).toBe(expected);
      expect(result.categories).toEqual([{ id: 25, name: 'Server label' }]);
    },
  );

  it('fetchFilters propagates invalid JSON, malformed dictionaries, and 502 with throwOnError', async () => {
    mockFetchWithTimeout.mockResolvedValueOnce({ ok: true })
    mockSafeJsonParse.mockRejectedValueOnce(new Error('Invalid JSON'))
    await expect(fetchFilters({ throwOnError: true })).rejects.toThrow('Invalid JSON')

    mockFetchWithTimeout.mockResolvedValueOnce({ ok: true })
    mockSafeJsonParse.mockResolvedValueOnce({ categories: [] })
    await expect(fetchFilters({ throwOnError: true })).rejects.toThrow(
      'categoryTravelAddress',
    )

    mockFetchWithTimeout.mockResolvedValueOnce({
      ok: false,
      status: 502,
      statusText: 'Bad Gateway',
    })
    await expect(fetchFilters({ throwOnError: true })).rejects.toThrow('HTTP 502')
  })

  it('fetchFiltersCountry validates the dedicated country option shape', async () => {
    mockFetchWithTimeout.mockResolvedValue({ ok: true })
    mockSafeJsonParse.mockResolvedValue([{ country_id: 1, title_ru: 'Беларусь' }])

    await expect(fetchFiltersCountry({ throwOnError: true })).resolves.toEqual([
      { country_id: 1, title_ru: 'Беларусь' },
    ])

    mockSafeJsonParse.mockResolvedValueOnce([{ id: 1, name: 'Беларусь' }])
    await expect(fetchFiltersCountry({ throwOnError: true })).rejects.toThrow('country_id')
  })

  it('fetchAllCountries returns fallback without JSON parsing on non-ok response', async () => {
    mockFetchWithTimeout.mockResolvedValue({ ok: false, status: 502, statusText: 'Bad Gateway' })

    const result = await fetchAllCountries()

    expect(result).toEqual([])
    expect(mockSafeJsonParse).not.toHaveBeenCalled()
  })

  it('fetchFiltersCountry returns fallback without JSON parsing on non-ok response', async () => {
    mockFetchWithTimeout.mockResolvedValue({ ok: false, status: 502, statusText: 'Bad Gateway' })

    const result = await fetchFiltersCountry()

    expect(result).toEqual([])
    expect(mockSafeJsonParse).not.toHaveBeenCalled()
  })

  it('scoped photo upload uses the captured verified owner and separate real dispatch callback', async () => {
    mockGetSecureItem.mockResolvedValue('token');
    const form = new FormData();
    let current = true;
    const assertCurrent = jest.fn(() => { if (!current) throw Object.assign(new Error('retired'), { name: 'AbortError' }) });
    mockCaptureCatalogMatchScope.mockReturnValueOnce({ owner: '7', assertCurrent });
    const onDispatch = jest.fn();
    mockApiClientUploadFormData.mockImplementationOnce(async (_path, _data, _progress, _method, _timeout, options) => {
      expect(options).toMatchObject({ retryAuth: false, retryTransient: false, expectedOwner: '7' });
      options.assertCurrent(); options.beforeDispatch(); current = false;
      return { url: '/media/fixture.png' };
    });
    await expect(uploadImage(form, undefined, { isCurrent: () => true, onDispatch })).rejects.toMatchObject({ name: 'AbortError' });
    expect(onDispatch).toHaveBeenCalledTimes(1);
    expect(mockApiClientUploadFormData).toHaveBeenCalledTimes(1);
  })

  it('uploadImage throws error text on non-200 responses', async () => {
    mockGetSecureItem.mockResolvedValue('token')
    mockValidateImageFile.mockReturnValue({ valid: true })

    mockApiClientUploadFormData.mockRejectedValue(new Error('server failed'))

    const fd = new FormData()
    fd.append('file', new File([], 'a.png'))

    await expect(uploadImage(fd)).rejects.toThrow('server failed')
  })

  it('deleteImage enforces auth and success status', async () => {
    mockGetSecureItem.mockResolvedValue(null)
    await expect(deleteImage('1')).rejects.toThrow('Пользователь не авторизован')

    mockGetSecureItem.mockResolvedValue('token')
    mockApiClientPut.mockResolvedValue(undefined)
    mockApiClientUploadFormData.mockResolvedValue(undefined)
    mockApiClientDelete.mockResolvedValue({ status: 204 })
    await expect(deleteImage('1')).resolves.toBeDefined()

    mockApiClientDelete.mockRejectedValue(new Error('bad'))
    await expect(deleteImage('1')).rejects.toThrow('Ошибка удаления изображения')
  })

  it('fetchFilters and country/all fall back to empty on errors', async () => {
    mockFetchWithTimeout.mockRejectedValue(new Error('network'))
    const filters = await fetchFilters()
    const countries = await fetchFiltersCountry()
    const all = await fetchAllCountries()
    expect(filters).toEqual({
      categories: [],
      categoryTravelAddress: [],
      companions: [],
      complexity: [],
      month: [],
      over_nights_stay: [],
      sortings: [],
      transports: [],
    })
    expect(countries).toEqual([])
    expect(all).toEqual([])
    expect(mockDevError).toHaveBeenCalled()
  })

  it('sendFeedback validates required fields and server errors', async () => {
    await expect(sendFeedback('', ' ', ' ')).rejects.toThrow('Все поля должны быть заполнены')

    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockFetchWithTimeout.mockResolvedValue({ ok: false })
    mockSafeJsonParse.mockResolvedValue({ message: 'oops' })
    await expect(sendFeedback('A', 'b@c.com', 'Hi')).rejects.toThrow('oops')
  })

  it('sendFeedback carries the source page only when it is known (#3284)', async () => {
    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockFetchWithTimeout.mockResolvedValue({ ok: true, status: 200 })
    mockSafeJsonParse.mockResolvedValue({})

    await sendFeedback('A', 'b@c.com', 'Hi', '/quests/17/nesvizh-radziwill')
    expect(JSON.parse(mockFetchWithTimeout.mock.calls.at(-1)[1].body)).toEqual({
      name: 'A', email: 'b@c.com', message: 'Hi', page_url: '/quests/17/nesvizh-radziwill',
    })

    await sendFeedback('A', 'b@c.com', 'Hi', null)
    expect(JSON.parse(mockFetchWithTimeout.mock.calls.at(-1)[1].body)).toEqual({ name: 'A', email: 'b@c.com', message: 'Hi' })
  })

  describe('sendFeedback success localization (#1808)', () => {
    const localizedSuccess = [
      ['ru', 'Сообщение успешно отправлено'],
      ['be', 'Паведамленне паспяхова адпраўлена'],
      ['uk', 'Повідомлення успішно надіслано'],
      ['pl', 'Wiadomość wysłana pomyślnie'],
      ['en', 'Message sent successfully'],
    ] as const

    it.each(localizedSuccess)('localizes both known response shapes and the fallback in %s', async (locale, expected) => {
      await i18n.changeLanguage(locale)
      mockFetchWithTimeout.mockResolvedValue({ ok: true, status: 200 })

      for (const payload of ['Сообщение успешно отправлено', { message: 'Сообщение успешно отправлено' }, {}, null, { message: [] }]) {
        mockSafeJsonParse.mockResolvedValueOnce(payload)
        await expect(sendFeedback('A', 'b@c.com', 'Hi')).resolves.toBe(expected)
      }
    })

    it.each(['Спасибо, номер обращения 1808', 'Сообщение успешно отправлено оператору', ''])(
      'preserves unknown API text verbatim: %s', async (message) => {
        await i18n.changeLanguage('be')
        mockFetchWithTimeout.mockResolvedValue({ ok: true, status: 200 })
        for (const payload of [message, { message }]) {
          mockSafeJsonParse.mockResolvedValueOnce(payload)
          await expect(sendFeedback('A', 'b@c.com', 'Hi')).resolves.toBe(message)
        }
      },
    )

    it('uses the locale active when the response is processed, without reimporting the helper', async () => {
      await i18n.changeLanguage('ru')
      mockFetchWithTimeout.mockResolvedValue({ ok: true, status: 200 })
      mockSafeJsonParse.mockResolvedValue('Сообщение успешно отправлено')
      await expect(sendFeedback('A', 'b@c.com', 'Hi')).resolves.toBe('Сообщение успешно отправлено')

      mockSafeJsonParse.mockImplementationOnce(async () => {
        await i18n.changeLanguage('be')
        return { message: 'Сообщение успешно отправлено' }
      })
      await expect(sendFeedback('A', 'b@c.com', 'Hi')).resolves.toBe('Паведамленне паспяхова адпраўлена')
      await i18n.changeLanguage('en')
      await expect(sendFeedback('A', 'b@c.com', 'Hi')).resolves.toBe('Message sent successfully')
    })

    it.each([400, 401, 403, 451])('rejects HTTP %s even when its body contains the known success text', async (status) => {
      await i18n.changeLanguage('be')
      mockFetchWithTimeout.mockResolvedValue({ ok: false, status })
      for (const payload of ['Сообщение успешно отправлено', { message: 'Сообщение успешно отправлено' }]) {
        mockSafeJsonParse.mockResolvedValueOnce(payload)
        await expect(sendFeedback('A', 'b@c.com', 'Hi')).rejects.toThrow()
      }
    })

    it('keeps network failures on the error path', async () => {
      await i18n.changeLanguage('be')
      mockFetchWithTimeout.mockRejectedValue(new Error('Network unavailable'))
      await expect(sendFeedback('A', 'b@c.com', 'Hi')).rejects.toThrow('Network unavailable')
    })
  })

  it('sendFeedback keeps the public POST cookie-less and auth-less on native', async () => {
    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockGetSecureItem.mockResolvedValue('stale-native-token')
    mockFetchWithTimeout.mockResolvedValue({ ok: true })
    mockSafeJsonParse.mockResolvedValue({ message: 'ok' })

    await sendFeedback('A', 'b@c.com', 'Hi')

    const [, init] = mockFetchWithTimeout.mock.calls[0]
    expect(init.credentials).toBe('omit')
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(mockGetSecureItem).not.toHaveBeenCalled()
  })

  it('sendFeedback omits browser credentials so a stale session cookie cannot trigger CSRF failure', async () => {
    mockIsWebPlatform = true
    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockGetCsrfHeader.mockReturnValueOnce({})
    mockFetchWithTimeout.mockResolvedValue({ ok: true })
    mockSafeJsonParse.mockResolvedValue({ message: 'ok' })

    await sendFeedback('A', 'b@c.com', 'Hi')

    const [, init] = mockFetchWithTimeout.mock.calls[0]
    expect(init.credentials).toBe('omit')
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
  })

  it('subscribeEmail and sendAIMessage use the same cookie-less public POST boundary', async () => {
    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockValidateAIMessage.mockReturnValue({ valid: true })
    mockFetchWithTimeout.mockResolvedValue({ ok: true, status: 201 })
    mockSafeJsonParse.mockResolvedValue({ ok: true, status: 'created' })

    await subscribeEmail('a@b.com', 'home')
    expect(mockFetchWithTimeout.mock.calls[0][1]).toEqual(expect.objectContaining({
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
    }))

    mockFetchWithTimeout.mockClear()
    mockFetchWithTimeout.mockResolvedValue({ ok: true })
    mockSafeJsonParse.mockResolvedValue({ answer: 'hi' })

    await sendAIMessage('hello')
    expect(mockFetchWithTimeout.mock.calls[0][1]).toEqual(expect.objectContaining({
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
    }))
  })

  it('subscribeEmail ignores a stale native token for its AllowAny endpoint', async () => {
    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockGetSecureItem.mockResolvedValue('stale-native-token')
    mockFetchWithTimeout.mockResolvedValue({ ok: true, status: 201 })
    mockSafeJsonParse.mockResolvedValue({ ok: true, status: 'created' })

    await subscribeEmail('a@b.com', 'home')

    const [, init] = mockFetchWithTimeout.mock.calls[0]
    expect(init.credentials).toBe('omit')
    expect(init.headers.Authorization).toBeUndefined()
    expect(mockGetSecureItem).not.toHaveBeenCalled()
  })

  it('subscribeEmail on web relies on cookie-less credentials instead of a header token', async () => {
    mockIsWebPlatform = true
    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockFetchWithTimeout.mockResolvedValue({ ok: true, status: 201 })
    mockSafeJsonParse.mockResolvedValue({ ok: true, status: 'created' })

    await subscribeEmail('a@b.com', 'home')

    const [, init] = mockFetchWithTimeout.mock.calls[0]
    expect(init.credentials).toBe('omit')
    expect(init.headers.Authorization).toBeUndefined()
    expect(mockGetSecureItem).not.toHaveBeenCalled()
  })

  it('sendFeedback prefers field-specific validation errors when present', async () => {
    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockFetchWithTimeout.mockResolvedValue({ ok: false })
    mockSafeJsonParse.mockResolvedValue({ email: ['bad email'], detail: 'fallback' })

    await expect(sendFeedback('A', 'b@c.com', 'Hi')).rejects.toThrow('bad email')

    // Тот же DRF-дефолт, что и в подписке, должен приходить на локали (#1505).
    mockSafeJsonParse.mockResolvedValue({ email: ['Enter a valid email address.'] })
    await expect(sendFeedback('A', 'b@c.com', 'Hi')).rejects.toThrow('Введите корректный email')
  })

  it('sendFeedback localizes the backend delivery-unavailable response', async () => {
    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockFetchWithTimeout.mockResolvedValue({ ok: false, status: 451 })
    mockSafeJsonParse.mockResolvedValue('Опция недоступна в данный момент')

    await expect(sendFeedback('A', 'b@c.com', 'Hi')).rejects.toThrow(
      'Сервис обратной связи временно недоступен. Попробуйте позже.',
    )
  })

  it('subscribeEmail requires an email and returns created on success', async () => {
    await expect(subscribeEmail('  ', 'home')).rejects.toThrow('Введите email')

    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockFetchWithTimeout.mockResolvedValue({ ok: true, status: 201 })
    mockSafeJsonParse.mockResolvedValue({ ok: true, status: 'created' })

    await expect(subscribeEmail('a@b.com', 'home', 'https://metravel.by/')).resolves.toEqual({
      ok: true,
      status: 'created',
    })

    const [url, init] = mockFetchWithTimeout.mock.calls[0]
    expect(String(url)).toMatch(/\/subscribe\/$/)
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({
      email: 'a@b.com',
      source: 'home',
      page_url: 'https://metravel.by/',
    })
  })

  // #2124: адрес квеста уходит в page_url — по нему бэк выбирает квест письма.
  it('subscribeEmail puts the quest canonical into page_url', async () => {
    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockFetchWithTimeout.mockResolvedValue({ ok: true, status: 201 })
    mockSafeJsonParse.mockResolvedValue({ ok: true, status: 'created' })

    await subscribeEmail('a@b.com', 'quest', 'https://metravel.by/quests/12/luxembourg-old-town', {
      granted: true,
      version: 'email-subscribe-2026-08-20-v1',
    })

    const [, init] = mockFetchWithTimeout.mock.calls[mockFetchWithTimeout.mock.calls.length - 1]
    expect(JSON.parse(init.body)).toEqual({
      email: 'a@b.com',
      source: 'quest',
      page_url: 'https://metravel.by/quests/12/luxembourg-old-town',
      consent: true,
      consent_version: 'email-subscribe-2026-08-20-v1',
    })
  })

  it('subscribeEmail sends only an explicit non-empty consent pair', async () => {
    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockFetchWithTimeout.mockResolvedValue({ ok: true, status: 201 })
    mockSafeJsonParse.mockResolvedValue({ ok: true, status: 'created' })

    await subscribeEmail('a@b.com', 'quest', undefined, {
      granted: true,
      version: '  email-subscribe-2026-08-20-v1  ',
    })

    expect(JSON.parse(mockFetchWithTimeout.mock.calls[0][1].body)).toEqual({
      email: 'a@b.com',
      source: 'quest',
      consent: true,
      consent_version: 'email-subscribe-2026-08-20-v1',
    })

    const invalidConsents = [
      { granted: false, version: 'email-subscribe-2026-08-20-v1' },
      { granted: true, version: '   ' },
    ] as unknown as SubscribeEmailConsent[]

    for (const consent of invalidConsents) {
      await subscribeEmail('a@b.com', 'quest', undefined, consent)
    }

    for (const [, init] of mockFetchWithTimeout.mock.calls.slice(1)) {
      expect(JSON.parse(init.body)).toEqual({
        email: 'a@b.com',
        source: 'quest',
      })
    }
  })

  it('subscribeEmail maps a duplicate (200 exists) response', async () => {
    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockFetchWithTimeout.mockResolvedValue({ ok: true, status: 200 })
    mockSafeJsonParse.mockResolvedValue({ ok: true, status: 'exists' })

    await expect(subscribeEmail('a@b.com', 'article')).resolves.toEqual({
      ok: true,
      status: 'exists',
    })
  })

  it('subscribeEmail keeps pending with confirmation_resent and maps unknown status to created', async () => {
    mockSanitizeInput.mockImplementation((v: string) => v.trim())
    mockFetchWithTimeout.mockResolvedValue({ ok: true, status: 200 })

    for (const resent of [true, false]) {
      mockSafeJsonParse.mockResolvedValueOnce({ ok: true, status: 'pending', confirmation_resent: resent })
      await expect(subscribeEmail('a@b.com', 'quest')).resolves.toEqual({
        ok: true,
        status: 'pending',
        confirmation_resent: resent,
      })
    }

    mockSafeJsonParse.mockResolvedValueOnce({ ok: true, status: 'pending', confirmation_resent: 'yes' })
    await expect(subscribeEmail('a@b.com', 'quest')).resolves.toEqual({ ok: true, status: 'pending' })

    mockSafeJsonParse.mockResolvedValueOnce({ ok: true, status: 'mystery', confirmation_resent: true })
    await expect(subscribeEmail('a@b.com', 'home')).resolves.toEqual({ ok: true, status: 'created' })
  })

  it('subscribeEmail surfaces field validation (400) and throttle (429)', async () => {
    mockSanitizeInput.mockImplementation((v: string) => v.trim())

    // DRF отдаёт свои дефолты только по-английски, показывать их нельзя (#1505).
    mockFetchWithTimeout.mockResolvedValue({ ok: false, status: 400 })
    mockSafeJsonParse.mockResolvedValue({ email: ['Enter a valid email address.'] })
    await expect(subscribeEmail('nope', 'home')).rejects.toThrow('Введите корректный email')

    mockFetchWithTimeout.mockResolvedValue({ ok: false, status: 429 })
    mockSafeJsonParse.mockResolvedValue({})
    await expect(subscribeEmail('a@b.com', 'home')).rejects.toThrow('Слишком много попыток. Попробуйте позже.')

    // ScopedRateThrottle кладёт английский текст в detail, который раньше
    // выигрывал у локализованного fallback'а по статусу.
    mockFetchWithTimeout.mockResolvedValue({ ok: false, status: 429 })
    mockSafeJsonParse.mockResolvedValue({
      detail: 'Request was throttled. Expected available in 42 seconds.',
    })
    await expect(subscribeEmail('a@b.com', 'home')).rejects.toThrow('Слишком много попыток. Попробуйте позже.')
  })

  it('subscribeEmail keeps backend messages it cannot map', async () => {
    mockSanitizeInput.mockImplementation((v: string) => v.trim())

    mockFetchWithTimeout.mockResolvedValue({ ok: false, status: 400 })
    mockSafeJsonParse.mockResolvedValue({
      source: ['Use letters, numbers, dots, colons, underscores, or hyphens.'],
    })
    await expect(subscribeEmail('a@b.com', 'ПЛОХО')).rejects.toThrow(
      'Use letters, numbers, dots, colons, underscores, or hyphens.',
    )
  })

  it('sendAIMessage validates input and handles success', async () => {
    mockValidateAIMessage.mockReturnValue({ valid: false, error: 'bad' })
    await expect(sendAIMessage(' ')).rejects.toThrow('bad')

    mockValidateAIMessage.mockReturnValue({ valid: true })
    mockFetchWithTimeout.mockResolvedValue({ ok: true })
    mockSafeJsonParse.mockResolvedValue({ answer: 'hi' })

    const res = await sendAIMessage('hello')
    expect(res).toEqual({ answer: 'hi' })
  })

  it('sendAIMessage throws when server responds non-ok', async () => {
    mockValidateAIMessage.mockReturnValue({ valid: true })
    mockFetchWithTimeout.mockResolvedValue({ ok: false, statusText: 'Bad Request' })

    await expect(sendAIMessage('hello')).rejects.toThrow('AI request failed: Bad Request')
  })

  it('saveFormData strips base64 images from description before sending', async () => {
    mockGetSecureItem.mockResolvedValue('token')
    mockSanitizeInput.mockImplementation((v: string) => v)
    mockApiClientRequest.mockResolvedValue({ ...baseForm, id: 2 })

    const base64Img = '<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" />'
    const payload = {
      ...baseForm,
      name: 'Travel with images',
      description: `<p>Hello</p>${base64Img}<p>World</p>`,
    } as any

    await saveFormData(payload)

    const requestOptions = mockApiClientRequest.mock.calls[0][1]
    const body = JSON.parse(requestOptions.body)
    expect(body.description).not.toContain('data:image')
    expect(body.description).toContain('Hello')
    expect(body.description).toContain('World')
  })
})
