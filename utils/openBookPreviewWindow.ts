import { openWebWindow } from '@/utils/externalLinks';
import { getActiveLocaleDefinition, translate as i18nT } from '@/i18n';

let pendingPreviewWindow: Window | null = null;
const GLOBAL_PREVIEW_WINDOW_KEY = '__metravelBookPreviewWindow';

function getGlobalPreviewWindow(): Window | null {
  if (typeof window === 'undefined') return null;
  return ((window as typeof window & { [GLOBAL_PREVIEW_WINDOW_KEY]?: Window | null })[
    GLOBAL_PREVIEW_WINDOW_KEY
  ] ?? null);
}

function setGlobalPreviewWindow(nextWindow: Window | null): void {
  if (typeof window === 'undefined') return;
  (window as typeof window & { [GLOBAL_PREVIEW_WINDOW_KEY]?: Window | null })[
    GLOBAL_PREVIEW_WINDOW_KEY
  ] = nextWindow;
}

function tryFinalizeWindow(win: Window | null): Window | null {
  if (!win) return null;
  try {
    win.opener = null;
  } catch {
    // ignore
  }
  return win;
}

function writeHtmlToWindow(win: Window, html: string): boolean {
  try {
    win.document.open();
    win.document.write(html);
    win.document.close();
    return true;
  } catch {
    return false;
  }
}

export function openPendingBookPreviewWindow(): Window | null {
  if (typeof window === 'undefined') return null;

  // Нужна ссылка на окно, чтобы потом записать в него документ. Дефолт
  // openWebWindow — `noopener`, а с ним window.open по спецификации возвращает
  // null: вкладка открывалась пустой, а книга уходила второй вкладкой через
  // blob (#2068). opener обнуляет tryFinalizeWindow.
  const win = tryFinalizeWindow(openWebWindow('about:blank', { windowFeatures: '' }));
  if (!win) return null;
  pendingPreviewWindow = win;
  setGlobalPreviewWindow(win);
  const locale = getActiveLocaleDefinition();

  const loadingHtml = `<!DOCTYPE html>
<html lang="${locale.htmlLang}" dir="${locale.direction}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${i18nT('shared:utils.openBookPreviewWindow.title')}</title>
<style>
  :root { color-scheme: light dark; }
  body {
    box-sizing: border-box;
    padding: 16px;
    margin: 0;
    min-height: 100vh;
    display: grid;
    place-items: center;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    color: CanvasText;
    background: Canvas;
  }
  .card {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    overflow-wrap: anywhere;
    border: 1px solid GrayText;
    border-radius: 12px;
    padding: 18px 20px;
    background: Canvas;
    box-shadow: 0 8px 18px rgba(20, 45, 70, 0.08);
    font-size: 15px;
    font-weight: 600;
  }
  .card::before {
    content: "";
    flex: none;
    width: 20px;
    height: 20px;
    border: 3px solid currentColor;
    border-inline-end-color: transparent;
    border-radius: 50%;
  }
  @keyframes spin { to { transform: rotate(1turn); } }
  @media (prefers-reduced-motion: no-preference) {
    .card::before { animation: spin 1s linear infinite; }
  }
</style>
</head>
<body>
  <div class="card" role="status">${i18nT('shared:utils.openBookPreviewWindow.title')}</div>
</body>
</html>`;

  writeHtmlToWindow(win, loadingHtml);
  return win;
}

/**
 * #2125: зарезервированное окно не понадобится — закрыть заглушку и снять ссылки
 * на неё, чтобы следующий openBookPreviewWindow не писал в мёртвое окно.
 */
export function discardPendingBookPreviewWindow(win: Window): void {
  if (pendingPreviewWindow === win) pendingPreviewWindow = null;
  if (getGlobalPreviewWindow() === win) setGlobalPreviewWindow(null);
  try {
    if (!win.closed) win.close();
  } catch {
    // окно уже недоступно — закрывать нечего
  }
}

export function openBookPreviewWindow(html: string, targetWindow?: Window | null): void {
  if (typeof window === 'undefined') return;

  const resolvedTargetWindow = targetWindow ?? pendingPreviewWindow ?? getGlobalPreviewWindow();

  // Если есть предоткрытое окно — пишем HTML прямо в него, не уводя браузер на blob:/about:blank.
  if (resolvedTargetWindow) {
    const written = writeHtmlToWindow(resolvedTargetWindow, html);
    if (written) {
      pendingPreviewWindow = null;
      setGlobalPreviewWindow(null);
      return;
    }

    try {
      resolvedTargetWindow.location.replace('about:blank');
    } catch {
      // ignore
    }

    setTimeout(() => {
      try {
        if (writeHtmlToWindow(resolvedTargetWindow, html)) {
          pendingPreviewWindow = null;
          setGlobalPreviewWindow(null);
        }
      } catch {
        // keep the original window; do not open a duplicate tab on retry failure
      }
    }, 50);
    return;
  }

  try {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const win = tryFinalizeWindow(openWebWindow(url));
    if (!win) return;

    pendingPreviewWindow = null;
    setGlobalPreviewWindow(null);

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 300_000);
    return;
  } catch {
    const win = tryFinalizeWindow(openWebWindow('about:blank'));
    if (!win) return;

    pendingPreviewWindow = null;
    setGlobalPreviewWindow(null);
    writeHtmlToWindow(win, html);
  }
}
