import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { useThemedColors } from '@/hooks/useTheme'

export const baseStyles = (
  colors: ReturnType<typeof useThemedColors>,
  cls: string,
  fullCls: string,
): string => `
.${cls} {
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 17px;
  line-height: 1.58;
  letter-spacing: -0.003em;
  /* #3513: основной текст — цвет text темы. Серый textMuted на тонком системном
     шрифте читался бледно (#636363 на #fdfcfb); приглушённый цвет — для служебного. */
  color: ${colors.text};
  --travel-rich-breakout-width: min(1080px, calc(100vw - 420px));
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  padding: 0 ${DESIGN_TOKENS.spacing.md}px 48px;
  /* Long unbroken tokens (URLs, hashtags, tracking IDs) from user-authored
     HTML would otherwise push a horizontal scrollbar on narrow phones. */
  overflow-wrap: anywhere;
  word-break: break-word;
}

.${cls}.${fullCls} {
  max-width: 100%;
  margin: 0;
}

/* Full-width variant: text, lists and headings span the same column as the
   photos. A separate 720px text measure left the right half of the desktop
   column empty next to full-width media (решение владельца 14.12.2026). */

/* ===== APPLE-STYLE PARAGRAPHS ===== */
.${cls} p {
  margin: 0 0 1.4em;
}

/* ===== APPLE-STYLE HEADINGS ===== */
.${cls} h1,
.${cls} h2,
.${cls} h3 {
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  color: ${colors.text};
  font-weight: 600;
  /* #3513: дисплейные −0.022em и межстрочные 1.14/1.19 сжимали двухстрочные
     кириллические заголовки. */
  letter-spacing: -0.01em;
}
.${cls} h2 {
  font-size: 28px;
  line-height: 1.25;
  margin: 1.8em 0 0.6em;
}
.${cls} h3 {
  font-size: 21px;
  line-height: 1.3;
  margin: 1.6em 0 0.5em;
}

/* ===== BASE IMAGES ===== */
.${cls} img {
  display: block;
  max-width: min(100%, 72vw);
  max-height: 55vh;
  height: auto;
  object-fit: contain;
  object-position: center;
  border-radius: 14px;
  background: transparent;
  cursor: zoom-in;
  margin-top: 1.2em;
  margin-bottom: 1.2em;
}

/* #3316: в серверном острове за отложенной картинкой стоит её noscript-двойник. */
.${cls} p > img + img,
.${cls} p > img + noscript + img,
.${cls} p > img + br + img,
.${cls} p > img + noscript + br + img,
.${cls} p > br + img {
  margin-top: 18px !important;
}

.${cls} p + img,
.${cls} img + p,
.${cls} img + noscript + p {
  margin-top: 1.6em;
}

/* #1208/#1213: на web у слота ровно один растр. Поля кадра закрывает заливка рамки,
   а не размытая копия фотографии: прежний ::before с background-image тянул тот же
   файл вторым сетевым запросом (замер прода 2026-08-03: +29 681 B и +174 748 B на
   фото). Блюр-слой остаётся только на native, в ImageCardMedia.

   #1233: но и НЕЙТРАЛЬНАЯ заливка — не то, что задумано. У contain-фото поля
   должен закрывать доминантный цвет кадра (правило ImageCardMedia, решение
   владельца 2026-08-02), иначе портрет висит в пустой светлой рамке. Цвет ставит
   useWebEffects из УЖЕ загруженной картинки, поэтому второго запроса по-прежнему
   нет. Пока цвет не посчитан (или canvas затейнен чужим origin) — прежний нейтрал. */
.${cls} .rich-image-frame {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  background: var(--travel-rich-image-fill, ${colors.backgroundSecondary});
  --travel-rich-image-aspect: 16 / 9;
}

.${cls} .rich-image-frame > img,
.${cls} .rich-image-frame > a,
.${cls} .rich-image-frame > figcaption {
  position: relative;
  z-index: 1;
}

.${cls} .rich-image-keyboard-control {
  position: absolute;
  inset: 0;
  z-index: 2;
  padding: 0;
  border: 0;
  background: transparent;
  pointer-events: none;
}
.${cls} .rich-image-keyboard-control:focus-visible {
  outline: 3px solid ${colors.focus};
  outline-offset: -3px;
}

.${cls} .rich-image-frame > img {
  aspect-ratio: var(--travel-rich-image-aspect, 16 / 9);
  background: transparent;
}

/* «Жидкое стекло»: тень под «парящим» кадром (useWebEffects.syncBodyImageFloat).
   Кадр внутри ссылки поднимается над тенью так же, как кадр прямо в рамке. */
.${cls} .rich-image-frame > a > img {
  position: relative;
  z-index: 1;
}
.${cls} .rich-image-float-shadow {
  position: absolute;
  z-index: 0;
  border-radius: 10px;
  box-shadow: 0 0 0 1px rgb(255 255 255 / .2), 0 14px 36px rgb(0 0 0 / .38);
  pointer-events: none;
}
`
