import { Platform, StyleSheet } from 'react-native';
import type { ThemedColors } from '@/hooks/useTheme';
import { webStyle, webTextStyle, webViewStyle } from '@/utils/webProps';
// Кегль описания точки: по нему считается вместимость строки, когда описание
// сворачивается в карточке (`RoutePointRow`), поэтому значение объявлено один
// раз и берётся отсюда, а не переписывается числом в компоненте.
export const POINT_DESCRIPTION_FONT_SIZE = 13;

export const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    wrap: { gap: 12 },
    heading: { fontSize: 18, fontWeight: '700', color: colors.text },
    label: { fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 4 },
    hint: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
    errorText: { fontSize: 13, color: colors.danger, lineHeight: 18 },
    transportControl: {
      gap: 6,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 12,
      backgroundColor: colors.surfaceMuted,
    },
    // Вторичный ряд под сегментом транспорта: виден только для велосипеда.
    bikeTypeControl: { gap: 6 },
    bikeTypeChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    pointListScroll: Platform.select({
      web: webStyle({
        maxHeight: 'clamp(240px, calc(100dvh - 380px), 520px)' as unknown as number,
        overscrollBehaviorY: 'contain',
      }),
      default: { maxHeight: 520 },
    }),
    pointList: { gap: 8 },
    // Карточка точки: рамка и фон живут здесь, потому что под строкой в
    // мобильной раскладке раскрывается инлайн-редактор — он обязан оказаться
    // внутри той же карточки, а не отдельным блоком под ней.
    pointCard: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
      overflow: 'hidden',
    },
    pointCardEditing: { borderColor: colors.primary },
    // Строка точки: ручка перетаскивания в левом жёлобе, всё остальное —
    // одной колонкой справа от неё (`pointContent`). Управление стоит на строке
    // типа, а не отдельной колонкой справа: четыре иконки по 44dp забирали
    // 188px из 356px карточки в панели шириной 380 (`routePanelStyles.ts`), и
    // тексту точки оставалось ~90px — описание переносилось по слогам.
    pointRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 4,
      paddingVertical: 6,
      paddingRight: 8,
      paddingLeft: 4,
    },
    pointEditor: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: 12,
      paddingVertical: 12,
    },
    // Без ручки перетаскивания (чужой маршрут или единственная точка) строка
    // сохраняет прежние отступы — слева больше нечего компенсировать.
    pointRowFlat: { paddingVertical: 10, paddingLeft: 12 },
    // Строку под пальцем поднимаем над соседями: на Android порядок отрисовки
    // задаёт elevation, на web — zIndex.
    pointRowDragging: {
      zIndex: 2,
      elevation: 4,
      borderColor: colors.primary,
      backgroundColor: colors.surfaceMuted,
    },
    pointRowDropTarget: { borderColor: colors.primary },
    // #1303: ручка перетаскивания. Таргет задаётся размером самой вью — hitSlop
    // на Android режет родитель. На web быстрый вертикальный смах остаётся
    // скроллом, а long-press забирает non-passive touchmove.
    dragHandle: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
      ...Platform.select({
        web: webViewStyle({ cursor: 'grab', touchAction: 'pan-y', userSelect: 'none' }),
        default: {},
      }),
    },
    dragHandleActive: {
      backgroundColor: colors.surfaceMuted,
      ...Platform.select({ web: webViewStyle({ cursor: 'grabbing' }), default: {} }),
    },
    // Колонка содержимого: шапка «номер + тип + управление», под ней текст
    // точки на всю ширину карточки.
    pointContent: { flex: 1, minWidth: 0, gap: 2 },
    pointBody: { minWidth: 0, gap: 2 },
    pointTypeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 },
    // Номер точки: маркеры на карте одинаковые, и без номера строку списка не с
    // чем сопоставить.
    pointOrder: {
      minWidth: 18,
      height: 18,
      lineHeight: 18,
      paddingHorizontal: 5,
      borderRadius: 9,
      overflow: 'hidden',
      textAlign: 'center',
      fontSize: 11,
      fontWeight: '700',
      color: colors.textOnPrimary,
      backgroundColor: colors.primary,
    },
    // Подпись типа — единственный растягивающийся элемент шапки: она забирает
    // остаток ширины и прижимает управление к правому краю карточки.
    pointType: { flex: 1, minWidth: 0, fontSize: 11, color: colors.textMuted, fontWeight: '600' },
    pointName: {
      minWidth: 0,
      fontSize: 15,
      fontWeight: '600',
      color: colors.text,
      ...Platform.select({
        web: webTextStyle({ wordBreak: 'normal', overflowWrap: 'break-word' }),
        default: {},
      }),
    },
    pointDescription: {
      fontSize: POINT_DESCRIPTION_FONT_SIZE,
      color: colors.textSecondary,
      lineHeight: 18,
    },
    descriptionLink: { color: colors.primaryDark, fontWeight: '700' },
    pointCoordinates: { fontSize: 12, color: colors.textMuted, lineHeight: 16 },
    pointControls: { flexDirection: 'row', gap: 4 },
    ctrl: {
      width: 44,
      height: 44,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceMuted,
    },
    editForm: {
      gap: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 12,
      backgroundColor: colors.surface,
    },
    // Инлайн-редактор уже лежит внутри карточки точки: своя рамка и фон здесь
    // дали бы вторую рамку в рамке.
    editFormInline: {
      borderWidth: 0,
      borderRadius: 0,
      padding: 0,
      backgroundColor: 'transparent',
    },
    // Опасное действие отделено от «Сохранить»/«Отмена»: удаление точки не
    // должно стоять вплотную к кнопке, которую жмут чаще всего.
    editDangerRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      marginTop: 4,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    typeChip: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    typeChipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    typeChipText: { fontSize: 13, color: colors.text },
    typeChipTextActive: { color: colors.textOnPrimary, fontWeight: '600' },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: colors.text,
      backgroundColor: colors.surface,
      fontSize: 14,
      ...Platform.select({ web: webTextStyle({ outlineWidth: 0 }) }),
    },
    // #1494: описание точки — многострочное поле. `textAlignVertical` нужен
    // Android: без него курсор multiline-поля центрируется по вертикали.
    textArea: {
      minHeight: 76,
      paddingTop: 10,
      textAlignVertical: 'top',
    },
    coordRow: { flexDirection: 'row', gap: 8 },
    // Шаг `editForm`: поле с панелью оформления под ним стоят как прежде.
    fieldWithTools: { gap: 8 },
    coordInput: { flex: 1 },
    dayGroupHeader: {
      gap: 2,
      paddingHorizontal: 4,
      paddingTop: 8,
      paddingBottom: 2,
    },
    dayGroupTitle: { fontSize: 13, fontWeight: '700', color: colors.text },
    dayGroupMeta: { fontSize: 12, lineHeight: 16 },
    // #2058: сворачиваемый день — кнопка на всю строку и `[⌖]` справа.
    dayGroupHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    dayGroupToggle: {
      flex: 1,
      minWidth: 0,
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 4,
      borderRadius: 8,
    },
    dayGroupToggleText: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 18, color: colors.text },
    dayField: {
      gap: 8,
      marginTop: 4,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    // #1843: подраздел брони внутри формы точки. Отбит линией сверху, а не
    // рамкой: своя рамка внутри уже обведённой формы читалась как вложенная
    // карточка, которой здесь нет.
    overnightSection: {
      gap: 8,
      marginTop: 4,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    overnightLegend: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
    // Строка «цена + заезд»: два узких поля рядом, как широта и долгота.
    overnightPairRow: { flexDirection: 'row', gap: 8 },
    overnightPairInput: { flex: 1, minWidth: 0 },
    // Бронь в карточке точки. `flexWrap` обязателен: у View в RNW
    // `flexShrink: 0`, и ряд без переноса вынес бы длинный адрес за рамку
    // карточки целиком, вместо того чтобы перенести его на вторую строку.
    overnightMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
    overnightMetaItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minWidth: 0,
      flexShrink: 1,
    },
    overnightMetaText: {
      minWidth: 0,
      flexShrink: 1,
      fontSize: 12,
      color: colors.textSecondary,
      lineHeight: 16,
    },
    // Тот же выход по ширине, что у соседних значений: анкор лежит в том же ряду
    // прямым потомком, а на native `flexShrink` по умолчанию 0 — длинный домен
    // мерился бы по внутренней ширине и вылезал бы за карточку.
    overnightLink: {
      minWidth: 0,
      flexShrink: 1,
      fontSize: 12,
      lineHeight: 16,
      color: colors.primaryDark,
      fontWeight: '700',
    },
    templates: { gap: 8 },
    templateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 12,
      backgroundColor: colors.surface,
    },
    templateBody: { flex: 1, gap: 2 },
    templateTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
    templateDescription: { fontSize: 12, color: colors.textMuted, lineHeight: 16 },
    // #1899: «Предложить оптимальный порядок». Карточка предпросмотра берёт рамку
    // формы правки (`editForm`), номер строки — бейдж `pointOrder` из списка,
    // чтобы предложенный порядок сопоставлялся с текущим без перевода взгляда.
    orderSuggestion: { gap: 8 },
    orderPreviewRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
    orderPreviewName: { flex: 1, minWidth: 0, fontSize: 14, color: colors.text },
    orderPreviewWas: { fontSize: 12, color: colors.textMuted },
  });
