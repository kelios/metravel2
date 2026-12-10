import { DESIGN_TOKENS } from './designSystem'

// Общие размеры для модели карточек и CSS-сетки лендингов.
export const QUESTS_GRID_WEB_GAP = DESIGN_TOKENS.spacing.xl
export const QUESTS_GRID_MIN_COLUMN_WIDTH = 380
// Высота карточки каталога: фиксированная на телефоне, а на широком экране
// пропорциональна ширине трека сетки (QUEST_CARD_BASE_HEIGHT при минимальной).
export const QUEST_CARD_PHONE_HEIGHT = 238
export const QUEST_CARD_BASE_HEIGHT = 260
export const QUESTS_LANDING_CONTENT_WIDTH = 840
export const QUESTS_LANDING_PADDING = DESIGN_TOKENS.spacing.lg

/**
 * #3870: с этой ширины desktop-шапка каталога — один ряд 64 px (заголовок, счётчик,
 * чипы | поиск 352). Уже неё ряд заголовка всегда двухэтажный (заголовок / счётчик с
 * чипами, шапка 88 px): ширина ряда — окно − 760 (колонка фильтров 344, паддинги 48,
 * поиск с зазором 368), на 1280 это 520 px, а полный счётчик с «Популярными» — до
 * 570 px (RU/BE, 10.12.2026). Высота шапки зависит только от ширины окна и среза, а не
 * от длины текста. Дубль числа — `app/global.css`, блок «Quests catalog hydration layout».
 */
export const QUESTS_HEADER_ONE_ROW_MIN_WIDTH = 1440

/**
 * Базис колонки в списках-ссылках лендингов (города страны, соседние города): на секции 840 px
 * даёт три колонки, на мобильной ширине — одну. Карточка обязана уметь сжиматься (`flexShrink`):
 * контейнеру остаётся ширина экрана минус 80 px, то есть ровно 240 px уже на 320-точечном
 * телефоне, а при делении экрана или зуме — меньше базиса, и без сжатия карточка вылезла бы за
 * рамку секции.
 */
export const QUESTS_LANDING_CARD_MIN_WIDTH = 240

/**
 * Потолок карточки: последний ряд часто неполный, и `flexGrow` растягивал бы одинокую карточку
 * на всю секцию — она читалась бы как отдельный блок, а не как хвост списка. Половина ряда
 * секции: (840 − 32 отступа − 8 зазор) / 2.
 */
export const QUESTS_LANDING_CARD_MAX_WIDTH = 400
