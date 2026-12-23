import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ArticleUnavailable from '@/components/article/ArticleUnavailable.web';
import { i18n } from '@/i18n';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/hooks/useTheme', () => ({ useThemedColors: () => ({ text: '#111', primaryText: '#35644f' }) }));
jest.mock('@/components/ui/Button', () => ({ __esModule: true, default: ({ label, onPress, disabled }: any) => <button onClick={onPress} disabled={disabled}>{label}</button> }));

it('Polish stale-link state uses understandable text and genuine locale-preserving links', async () => {
  const original = i18n.language;
  const node = document.createElement('div'); document.body.append(node); const root = createRoot(node);
  const retry = jest.fn();
  try {
    await act(async () => { await i18n.changeLanguage('pl'); root.render(<ArticleUnavailable notFound retry={retry} retrying={false} />); });
    expect(node.textContent).toContain('Ta aktualność');
    expect(node.textContent).not.toContain('ślimak');
    const news = node.querySelector('a[href="/articles"]')!;
    const search = node.querySelector('a[href="/search"]')!;
    expect(news.textContent).toBe('Do aktualności i ogłoszeń');
    expect(search.textContent).toBe('Szukaj tras');
    expect(node.querySelector('button')).toBeNull();
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    await act(async () => { news.dispatchEvent(click); });
    expect(click.defaultPrevented).toBe(true);
    expect(mockPush).toHaveBeenCalledWith('/articles');
    expect(i18n.language).toBe('pl');
    await act(async () => { root.render(<ArticleUnavailable notFound={false} retry={retry} retrying={false} />); });
    expect(node.textContent).toContain('Sprawdź połączenie');
    await act(async () => { node.querySelector('button')!.click(); });
    expect(retry).toHaveBeenCalledTimes(1);
    await act(async () => { root.render(<ArticleUnavailable notFound={false} retry={retry} retrying />); });
    expect((node.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
  } finally {
    await act(async () => root.unmount()); node.remove(); await act(async () => { await i18n.changeLanguage(original); });
  }
});
