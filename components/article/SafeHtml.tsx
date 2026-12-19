// components/SafeHtml.tsx
// ✅ БЕЗОПАСНОСТЬ: Компонент для безопасного рендеринга HTML контента

import { useEffect, useInsertionEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { normalizeArticleEditorHtmlForInput } from '@/components/article/articleEditorConfig';
import { useThemedColors } from '@/hooks/useTheme';
import { getInstagramCardStyles, replaceInstagramEmbedsWithCards } from '@/utils/instagramRichText';
import { normalizeRichTextListFragments } from '@/utils/richTextLists';
import { sanitizeRichText } from '@/utils/sanitizeRichText';
import { guardServerSafeHtml } from '@/utils/serverSafeHtml';
import { getAttribute, rewriteStartTags, setAttribute } from '@/utils/htmlTokens';
import { optimizeImageUrl } from '@/utils/imageProxy';
import { LEGACY_UPLOAD_FIXED_WIDTH } from '@/constants/imageContract';
import { toLegacyResizePath } from '@/utils/mediaUrl';
import { inertMarkup, toInertHtml } from '@/utils/inertHtml';
import { getQuillRichTextStyles } from '@/utils/quillRichText';

interface SafeHtmlProps {
    html: string;
    // html — серверный canonical rich_text.*.safe_html (#709): полный клиентский
    // sanitize не запускается, остаётся только дешёвый guard (script/on*/iframe).
    serverSanitized?: boolean;
    style?: any;
    className?: string;
    testID?: string;
    /** Fallback alt text for rich-text images that do not provide their own alt. */
    imageAlt?: string;
}

const SAFE_HTML_RICH_TEXT_CLASS = 'safe-html-rich-text';
const SAFE_HTML_RICH_TEXT_STYLES_ID = 'safe-html-rich-text-styles';

const escapeHtmlAttribute = (value: string) => value.replace(/&/g, '&amp;');

// #3202: alt дописывается по разобранному тегу, а не регуляркой по его строке.
export const addFallbackImageAlt = (html: string, imageAlt: string) => {
    const escapedAlt = escapeHtmlAttribute(imageAlt.trim());
    return rewriteStartTags(html, ['img'], ({ attrs }) => {
        if (getAttribute(attrs, 'alt') === undefined) attrs.push({ name: 'alt', value: escapedAlt });
    });
};

const prepareWebImages = (html: string) => rewriteStartTags(html, ['img'], ({ attrs }) => {
    const src = getAttribute(attrs, 'src');
    if (!src || !toLegacyResizePath(src)) return;
    const optimized = optimizeImageUrl(src, { width: LEGACY_UPLOAD_FIXED_WIDTH });
    if (optimized) setAttribute(attrs, 'src', escapeHtmlAttribute(optimized));
});

/**
 * Компонент для безопасного рендеринга HTML контента
 * Автоматически санитизирует HTML для защиты от XSS
 */
export function SafeHtml({ html, serverSanitized = false, style, className, testID, imageAlt }: SafeHtmlProps) {
    const colors = useThemedColors();
    const trimmed = String(html ?? '').trim();

    // Санитизируем HTML
    const sanitized = useMemo(() => {
        if (!trimmed) return toInertHtml('');
        const safeHtml = serverSanitized
            ? normalizeRichTextListFragments(replaceInstagramEmbedsWithCards(guardServerSafeHtml(html)))
            : normalizeRichTextListFragments(
                sanitizeRichText(replaceInstagramEmbedsWithCards(normalizeArticleEditorHtmlForInput(html)))
            );
        // #3202: рубеж — последний шаг перед стоком.
        const withAlt = imageAlt !== undefined ? addFallbackImageAlt(safeHtml, imageAlt) : safeHtml;
        return toInertHtml(Platform.OS === 'web' ? prepareWebImages(withAlt) : withAlt);
    }, [html, trimmed, serverSanitized, imageAlt]);
    const richTextStyles = useMemo(
        () => `
${getInstagramCardStyles(`.${SAFE_HTML_RICH_TEXT_CLASS}`, colors)}
${getQuillRichTextStyles(`.${SAFE_HTML_RICH_TEXT_CLASS}`)}
.${SAFE_HTML_RICH_TEXT_CLASS} ul,
.${SAFE_HTML_RICH_TEXT_CLASS} ol {
    margin: 1em 0 1.25em 1.75em;
    padding: 0;
}
.${SAFE_HTML_RICH_TEXT_CLASS} li {
    margin-bottom: 0.5em;
    line-height: 1.65;
}
.${SAFE_HTML_RICH_TEXT_CLASS} li::marker {
    color: ${colors.primaryText};
}
`,
        [colors]
    );
    const webRootRef = useRef<HTMLElement | null>(null);

    useInsertionEffect(() => {
        if (Platform.OS !== 'web') return;
        if (typeof document === 'undefined') return;

        const existing = document.getElementById(SAFE_HTML_RICH_TEXT_STYLES_ID) as HTMLStyleElement | null;
        if (existing) {
            existing.textContent = richTextStyles;
            return;
        }

        const styleEl = document.createElement('style');
        styleEl.id = SAFE_HTML_RICH_TEXT_STYLES_ID;
        styleEl.textContent = richTextStyles;
        document.head.appendChild(styleEl);
    }, [richTextStyles]);

    useEffect(() => {
        if (Platform.OS !== 'web') return;
        if (typeof document === 'undefined') return;
        if (typeof window === 'undefined') return;

        const scrollToHashTarget = (hash: string) => {
            try {
                const raw = String(hash || '');
                if (!raw.startsWith('#')) return false;
                const id = decodeURIComponent(raw.slice(1));
                if (!id) return false;
                const escaped = (globalThis as any).CSS?.escape ? (globalThis as any).CSS.escape(id) : id;
                const el =
                    document.getElementById(id) ||
                    (document.querySelector(`[name="${escaped}"]`) as HTMLElement | null);
                if (!el) return false;
                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                return true;
            } catch {
                return false;
            }
        };

        const onClick = (e: any) => {
            const root = webRootRef.current;
            if (!root) return;
            const target = e.target as HTMLElement | null;
            if (!target) return;
            const anchor = target.closest?.('a[href^="#"]') as HTMLAnchorElement | null;
            if (!anchor) return;
            if (!root.contains(anchor)) return;
            const href = anchor.getAttribute('href') || '';
            if (!href.startsWith('#')) return;
            const didScroll = scrollToHashTarget(href);
            if (didScroll) {
                e.preventDefault?.();
                try {
                    window.history.pushState(null, '', href);
                } catch {
                    window.location.hash = href;
                }
            }
        };

        document.addEventListener('click', onClick);

        const hash = window.location.hash;
        let cancelled = false;
        let tries = 0;
        const maxTries = 20;
        const intervalMs = 150;
        let intervalId: number | null = null;

        const tick = () => {
            if (cancelled) return;
            tries += 1;
            const done = scrollToHashTarget(hash);
            if (done || tries >= maxTries) {
                cancelled = true;
                if (intervalId != null) window.clearInterval(intervalId);
                intervalId = null;
            }
        };

        if (hash) {
            intervalId = window.setInterval(tick, intervalMs);
            window.setTimeout(tick, 0);
        }

        return () => {
            document.removeEventListener('click', onClick as any);
            cancelled = true;
            if (intervalId != null) window.clearInterval(intervalId);
        };
    }, [sanitized]);

    if (!trimmed) {
        return null;
    }

    if (Platform.OS === 'web') {
        const combinedClassName = className
            ? `${SAFE_HTML_RICH_TEXT_CLASS} ${className}`
            : SAFE_HTML_RICH_TEXT_CLASS;

        return (
            <div
                className={combinedClassName}
                style={style}
                ref={(node) => {
                    webRootRef.current = node;
                }}
                dangerouslySetInnerHTML={inertMarkup(sanitized)}
                data-testid={testID}
            />
        );
    }

    // Для React Native используем WebView или рендеринг через react-native-render-html
    // В данном случае используем простой текст, так как полный HTML рендеринг требует WebView
    return (
        <View style={[styles.container, style]} testID={testID}>
            <Text style={[styles.text, { color: colors.text }]}>
                {/* Удаляем HTML теги для простого отображения в React Native */}
                {sanitized.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    text: {
        fontSize: 14,
        lineHeight: 20,
    },
});
