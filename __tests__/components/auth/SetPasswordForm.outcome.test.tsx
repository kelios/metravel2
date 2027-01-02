// #2127: смена пароля по ссылке из письма. Слой api больше не показывает Alert
// (на web он пуст) — причину отказа возвращает экрану, и форма показывает её,
// а не общий «Не удалось изменить пароль».
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert, Platform } from 'react-native';

import { keyboardScrollOf } from '@/__tests__/helpers/keyboardForm';
import { setNewPasswordApi } from '@/api/auth';
import SetPasswordForm from '@/components/auth/SetPasswordForm';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';

const mockSetNewPassword = jest.fn();
const mockNavigate = jest.fn();
const mockPush = jest.fn();
let mockToken: string | null = 'reset-token';

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ setNewPassword: mockSetNewPassword }),
}));

jest.mock('@/hooks/useSecretLinkParam', () => ({
  useSecretLinkParam: () => mockToken,
}));

jest.mock('@/components/seo/LazyInstantSEO', () => () => null);

jest.mock('expo-router', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
  useIsFocused: () => true,
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@/utils/fetchWithTimeout', () => ({
  fetchWithTimeout: jest.fn(),
}));

const mockedFetchWithTimeout = fetchWithTimeout as jest.MockedFunction<typeof fetchWithTimeout>;

const PASSWORD = 'StrongPassword1!';

async function submit() {
  const view = await render(<SetPasswordForm />);
  await fireEvent.changeText(view.getByPlaceholderText('Новый пароль'), PASSWORD);
  await fireEvent.changeText(view.getByPlaceholderText('Подтвердите пароль'), PASSWORD);
  await fireEvent.press(view.getByLabelText('Сменить пароль'));
  return view;
}

describe('SetPasswordForm — причина отказа из слоя api (#2127)', () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => {
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('в приложении поля стоят в общей прокрутке над клавиатурой, на web — в обычном блоке (#5557)', async () => {
    const os = Platform.OS;
    try {
      Platform.OS = 'ios';
      const app = await render(<SetPasswordForm />);
      for (const name of ['Новый пароль', 'Подтвердите пароль']) {
        expect(keyboardScrollOf(app.getByPlaceholderText(name))).toBeTruthy();
      }
      await app.unmount();
      Platform.OS = 'web';
      const web = await render(<SetPasswordForm />);
      expect(() => keyboardScrollOf(web.getByPlaceholderText('Новый пароль'))).toThrow();
    } finally {
      Platform.OS = os;
    }
  });

  it('показывает причину отказа сервера, а не общий текст', async () => {
    mockSetNewPassword.mockResolvedValueOnce({ ok: false, reason: 'rejected', message: 'Ссылка устарела' });
    const { findByText } = await submit();

    expect(await findByText('Ссылка устарела')).toBeTruthy();
    expect(mockSetNewPassword).toHaveBeenCalledWith('reset-token', PASSWORD);
  });

  it('без причины — общий текст «Не удалось изменить пароль»', async () => {
    mockSetNewPassword.mockResolvedValueOnce({ ok: false, reason: 'unknown', message: '' });
    const { findByText } = await submit();

    expect(await findByText(/Не удалось изменить пароль/)).toBeTruthy();
  });

  it('успех — текст успеха формы', async () => {
    mockSetNewPassword.mockResolvedValueOnce({ ok: true, message: 'Пароль успешно изменен' });
    const { findByText } = await submit();

    await waitFor(async () => expect(await findByText(/успешно изменен/i)).toBeTruthy());
  });
});

// #2177: отказ сервера из-за самой ссылки. Мокается только сеть: `setNewPasswordApi`,
// классификация, форма и i18n настоящие. Сервер отвечает строкой-маркером — в форме
// её быть не должно.
describe('SetPasswordForm — недействительная ссылка (#2177)', () => {
  const SERVER_MARKER = 'server-detail-marker-2177';
  const GO_TO_LOGIN = 'Запросить новую ссылку';

  const serverRejects = (status: number, body: unknown) => {
    mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status, text: async () => JSON.stringify(body) } as any);
    mockSetNewPassword.mockImplementationOnce(setNewPasswordApi);
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockSetNewPassword.mockReset();
    mockToken = 'reset-token';
  });

  it('400 {detail} — текст про ссылку и кнопка «Перейти ко входу», нажатие ведёт на вход', async () => {
    serverRejects(400, { detail: SERVER_MARKER });
    const view = await submit();

    expect(
      await view.findByText('Ссылка недействительна или устарела'),
    ).toBeTruthy();
    expect(view.queryByText(new RegExp(SERVER_MARKER))).toBeNull();

    expect(view.queryByPlaceholderText('Новый пароль')).toBeNull();
    expect(view.queryByPlaceholderText('Подтвердите пароль')).toBeNull();
    await fireEvent.press(view.getByLabelText(GO_TO_LOGIN));
    expect(mockPush).toHaveBeenCalledWith('/login?mode=recover');
  });

  // #4232/#4237: сервер проверяет пароль Django validate_password. Ссылка цела,
  // поэтому кнопки входа нет, а претензия — к паролю: незнакомая причина даёт
  // общий текст о требованиях (строка сервера не утекает), известная — себя.
  it('400 {password: […]} — текст о требованиях к паролю без кнопки входа', async () => {
    serverRejects(400, { password: [SERVER_MARKER] });
    const view = await submit();

    expect(await view.findByText('Пароль не соответствует требованиям')).toBeTruthy();
    expect(view.getByPlaceholderText('Новый пароль').props.autoComplete).toBe('new-password');
    expect(view.getByPlaceholderText('Подтвердите пароль').props.autoComplete).toBe('new-password');
    expect(view.queryByLabelText(GO_TO_LOGIN)).toBeNull();
    expect(view.queryByText(new RegExp(SERVER_MARKER))).toBeNull();
  });

  it('400 {password: [too common]} — причина Django на языке интерфейса', async () => {
    serverRejects(400, { password: ['This password is too common.'] });
    const view = await submit();

    expect(await view.findByText('Этот пароль слишком распространён — придумайте другой.')).toBeTruthy();
    expect(view.queryByLabelText(GO_TO_LOGIN)).toBeNull();
  });

  it('без токена в ссылке — под «Ссылка недействительна» та же кнопка входа', async () => {
    mockToken = '';
    const view = await render(<SetPasswordForm />);

    expect(view.getByText('Ссылка недействительна или устарела')).toBeTruthy();
    expect(view.queryByPlaceholderText('Новый пароль')).toBeNull();
    expect(view.queryByPlaceholderText('Подтвердите пароль')).toBeNull();
    await fireEvent.press(view.getByLabelText(GO_TO_LOGIN));
    expect(mockPush).toHaveBeenCalledWith('/login?mode=recover');
  });

  it('до гидратации токен ещё не прочитан (#2178) — ни текста про ссылку, ни кнопки', async () => {
    mockToken = null;
    const view = await render(<SetPasswordForm />);

    expect(view.queryByText('Ссылка недействительна или устарела')).toBeNull();
    expect(view.queryByLabelText(GO_TO_LOGIN)).toBeNull();
  });
});
