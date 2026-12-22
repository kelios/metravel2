import { Platform } from 'react-native';
import { type QuestColors, SPACING, QUEST_DESIGN } from './shared';
import { globalFocusStyles } from '@/styles/globalFocus';

export const createAnswerStyles = (colors: QuestColors, isMobile: boolean, _screenW: number, fontScale = 1) => ({
    taskText: {
        fontSize: Math.round((isMobile ? 15 : 17) * fontScale),
        fontWeight: '700',
        color: colors.text,
        marginBottom: SPACING.md,
        lineHeight: Math.round((isMobile ? 22 : 25) * fontScale),
        letterSpacing: -0.3,
    },
    // Поле и кнопка отправки — одной высоты: на desktop 44 (floor тач-таргета,
    // #1274), на телефоне 48. Отступ под полем даёт сам ряд: свой
    // `marginBottom` у поля сдвигал кнопку-стрелку вверх на 4px от центра поля.
    input: {
        backgroundColor: colors.backgroundSecondary,
        borderRadius: isMobile ? 14 : 12,
        paddingHorizontal: isMobile ? SPACING.lg : SPACING.md,
        paddingVertical: isMobile ? SPACING.ms : SPACING.sm,
        fontSize: Math.round(16 * fontScale),
        color: colors.text,
        minHeight: isMobile ? 48 : 44,
        borderWidth: 0,
        // Фокус поля показывает общее правило `input:focus-visible` в `app/global.css`;
        // ключ-псевдокласс в стиле react-native-web компилирует в битое правило (#2036).
        ...Platform.select({
            web: {
                transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                outlineStyle: 'none',
                boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.04)',
            } as any,
        }),
    },
    inputError: {
        borderColor: colors.danger,
        backgroundColor: 'rgba(239,68,68,0.04)',
        ...Platform.select({
            web: { boxShadow: '0 0 0 3px rgba(239,68,68,0.15)' } as any,
        }),
    },
    errorContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 4,
        marginBottom: SPACING.sm,
        padding: 10,
        backgroundColor: 'rgba(239,68,68,0.07)',
        borderRadius: 10,
        borderWidth: 1,
        borderColor: 'rgba(239,68,68,0.15)',
    },
    errorText: { color: colors.danger, fontSize: Math.round(13 * fontScale), fontWeight: '600', flex: 1 },
    // Мягкий старт (#2905): отказ на первой точке — спокойная заметка, не красная
    // рамка: тот же ритм, что у errorContainer, но нейтральная поверхность.
    softErrorContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 4,
        marginBottom: SPACING.sm,
        padding: 10,
        backgroundColor: colors.surfaceMuted,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.border,
    },
    softErrorText: { color: colors.text, fontSize: Math.round(13 * fontScale), fontWeight: '500', flex: 1, lineHeight: Math.round(18 * fontScale) },

    primaryButton: {
        paddingHorizontal: isMobile ? SPACING.xl : SPACING.lg,
        paddingVertical: isMobile ? SPACING.ms : SPACING.sm,
        borderRadius: isMobile ? 14 : 12,
        minHeight: isMobile ? 48 : 44,
        justifyContent: 'center',
        alignItems: 'center',
        ...globalFocusStyles.focusable,
        ...Platform.select({
            web: {
                backgroundImage: QUEST_DESIGN.stepActiveGradient,
                cursor: 'pointer',
                transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                boxShadow: '0 4px 14px rgba(245, 132, 44, 0.3)',
            } as any,
            default: { backgroundColor: colors.brand },
        }),
    },
    buttonText: { color: colors.textOnPrimary, fontWeight: '700', textAlign: 'center', fontSize: Math.round(16 * fontScale) },

    inputRow: {
        flexDirection: 'row', alignItems: 'center', gap: SPACING.sm,
        marginTop: isMobile ? SPACING.sm : 0, marginBottom: SPACING.sm,
    },
    // В колонке зазор ряда — единственный отступ поля от кнопки (прежде 10 + 8
    // от `marginBottom` поля), поэтому он крупнее рядного.
    freeTextInputRow: { flexDirection: 'column', alignItems: 'stretch', gap: SPACING.md },
    freeTextAnswerLabel: { marginBottom: SPACING.xs },
    checkButton: {
        width: isMobile ? 48 : 44,
        height: isMobile ? 48 : 44,
        borderRadius: isMobile ? 14 : 12,
        justifyContent: 'center',
        alignItems: 'center',
        flexShrink: 0,
        ...Platform.select({
            web: {
                backgroundImage: QUEST_DESIGN.stepActiveGradient,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                boxShadow: '0 4px 12px rgba(245, 132, 44, 0.3)',
            } as any,
            default: { backgroundColor: colors.brand },
        }),
    },

    // Пауза между неверными попытками (#1428): кнопка гаснет и вместо стрелки
    // показывает обратный отсчёт — иначе неактивная кнопка читается как поломка.
    checkButtonCooldown: { opacity: 0.55 },
    checkButtonCountdown: {
        color: colors.textOnPrimary,
        fontWeight: '700',
        fontSize: Math.round(18 * fontScale),
    },
    cooldownNote: { fontSize: 12, color: colors.textMuted, marginTop: SPACING.xs, lineHeight: 17 },

    inlineActions: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        flexWrap: 'wrap', gap: 12, marginTop: 8, marginBottom: 4,
    },
    linkText: {
        color: colors.textMuted, fontSize: 13, fontWeight: '500',
        minHeight: 44, lineHeight: 44,
        ...Platform.select({ web: { cursor: 'pointer' } as any }),
    },
    linkSeparator: { color: colors.borderStrong, fontSize: 13 },

    hintPrompt: { fontSize: 12, color: colors.textMuted, textAlign: 'center', marginTop: SPACING.xs },
    // Выход вперёд после серии неудач (#1430): накладывается поверх `linkText`,
    // поэтому тач-таргет и курсор берутся оттуда, а здесь остаётся только акцент —
    // на сломанном шаге подсказка ведёт в тупик, а этот путь работает.
    skipPrompt: {
        color: colors.brandText,
        fontWeight: '600',
        textAlign: 'center',
        marginTop: SPACING.xs,
    },
    // Пояснение перед полем для шагов со свободным ответом: снимает вопрос
    // «что от меня хотят» до первой попытки, а не после отказа.
    freeTextNote: { fontSize: 12, color: colors.textMuted, marginTop: SPACING.xs, lineHeight: 17 },
    hintContainer: {
        backgroundColor: colors.successSoft,
        paddingHorizontal: SPACING.md,
        paddingVertical: isMobile ? SPACING.sm : SPACING.ms,
        borderRadius: 12,
        marginTop: SPACING.sm,
        borderWidth: 1,
        borderColor: colors.successLight,
    },
    hintText: { color: colors.text, fontSize: Math.round(14 * fontScale), lineHeight: Math.round(20 * fontScale) },
    answerMapSplit: {
        flexDirection: 'column',
        gap: SPACING.md,
    },
    answerMapSplitWithAnswer: {
        ...Platform.select({
            web: !isMobile ? {
                flexDirection: 'row',
                alignItems: 'stretch',
            } : {} as any,
        }),
    },
    answerMapPane: {
        minWidth: 0,
    },
    answerPane: {
        ...Platform.select({
            web: {
                width: isMobile ? undefined : 260,
                flexShrink: isMobile ? undefined : 0,
            } as any,
        }),
    },
    mapPane: {
        flex: 1,
    },
    answerContainer: {
        backgroundColor: colors.successSoft,
        padding: SPACING.md,
        borderRadius: 12,
        marginTop: 0,
        borderWidth: 1,
        borderColor: colors.successLight,
    },
    answerLabel: { fontSize: 11, color: colors.textMuted, marginBottom: 4, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
    answerValue: { fontSize: Math.round(15 * fontScale), fontWeight: '700', color: colors.text },
    completedContinueButton: { marginTop: SPACING.md },
} as const);
