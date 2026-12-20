import { Platform } from 'react-native';
import { type QuestColors, SPACING, QUEST_DESIGN } from './shared';
import { QUEST_INTRO_COVER_ROW } from '../questCoverMedia';

export const createCardStyles = (colors: QuestColors, isMobile: boolean, _screenW: number, fontScale = 1) => ({
    card: {
        backgroundColor: colors.surface,
        borderRadius: isMobile ? 14 : 16,
        padding: SPACING.md,
        marginBottom: SPACING.md,
        borderWidth: 0,
        ...Platform.select({
            web: {
                boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                transition: 'all 0.2s ease',
            } as any,
            android: { elevation: 2 },
            ios: {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: 0.06,
                shadowRadius: 6,
            },
        }),
        backfaceVisibility: 'hidden',
    },
    cardHeader: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        marginBottom: isMobile ? SPACING.md : SPACING.ms,
        gap: isMobile ? SPACING.sm : SPACING.ms,
    },
    stepNumber: {
        width: isMobile ? 38 : 36,
        height: isMobile ? 38 : 36,
        borderRadius: isMobile ? 11 : 10,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        ...Platform.select({
            web: {
                backgroundImage: 'linear-gradient(135deg, rgba(245, 132, 44, 0.12) 0%, rgba(224, 112, 32, 0.08) 100%)',
            } as any,
            default: { backgroundColor: colors.brandSoft },
        }),
    },
    stepNumberCompleted: {
        ...Platform.select({
            web: {
                backgroundImage: 'linear-gradient(135deg, rgba(82, 125, 102, 0.15) 0%, rgba(66, 109, 86, 0.1) 100%)',
            } as any,
            default: { backgroundColor: colors.successSoft },
        }),
    },
    stepNumberText: { fontSize: isMobile ? 14 : 15, fontWeight: '800', color: colors.brandText },
    headerContent: { flex: 1 },
    // Телефон: обложка над названием. Компьютер: обложка слева, название и адрес
    // справа; колонка текста не уже minTextWidth, обложка сжимается первой.
    introHero: isMobile ? {} : {
        flexDirection: 'row' as const,
        alignItems: 'center' as const,
        gap: SPACING.md,
        marginBottom: SPACING.ms,
    },
    introHeroText: isMobile ? {} : {
        flexGrow: 1,
        flexShrink: 0,
        flexBasis: QUEST_INTRO_COVER_ROW.minTextWidth,
        minWidth: QUEST_INTRO_COVER_ROW.minTextWidth,
    },
    cardHeaderInHero: isMobile ? {} : { marginBottom: 0 },
    introCover: isMobile ? { marginBottom: SPACING.sm } : {
        flexBasis: QUEST_INTRO_COVER_ROW.maxWidth,
        flexShrink: 1,
        maxWidth: QUEST_INTRO_COVER_ROW.maxWidth,
        minWidth: QUEST_INTRO_COVER_ROW.minWidth,
        aspectRatio: QUEST_INTRO_COVER_ROW.aspectRatio,
    },
    introTitle: {
        fontSize: Math.round(22 * fontScale),
        lineHeight: Math.round(28 * fontScale),
        fontWeight: '800',
        color: colors.text,
        marginBottom: SPACING.sm,
    },
    stepTitle: {
        fontSize: Math.round((isMobile ? 17 : 20) * fontScale),
        fontWeight: '800',
        color: colors.text,
        marginBottom: 4,
        letterSpacing: -0.4,
        lineHeight: Math.round((isMobile ? 23 : 26) * fontScale),
    },
    pointRoleLabel: {
        alignSelf: 'flex-start',
        marginBottom: 4,
        color: colors.textMuted,
        fontSize: Math.round(12 * fontScale),
        lineHeight: Math.round(16 * fontScale),
        fontWeight: '700',
        textTransform: 'uppercase',
        letterSpacing: 0.4,
    },
    location: {
        fontSize: 14,
        color: colors.brandText,
        fontWeight: isMobile ? '600' : '500',
        ...Platform.select({
            web: {
                cursor: 'pointer',
                transition: 'color 0.2s ease',
            } as any,
        }),
    },
    completedBadge: {
        borderRadius: 10,
        width: 32,
        height: 32,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        ...Platform.select({
            web: {
                backgroundImage: 'linear-gradient(135deg, rgba(82, 125, 102, 0.2) 0%, rgba(66, 109, 86, 0.15) 100%)',
            } as any,
            default: { backgroundColor: colors.successSoft },
        }),
    },
    completedText: { color: colors.success, fontWeight: '800', fontSize: 16 },

    section: { marginBottom: SPACING.md },
    sectionTitle: {
        fontSize: QUEST_DESIGN.sectionTitleSize,
        fontWeight: '700',
        color: colors.textMuted,
        marginBottom: SPACING.sm,
        textTransform: 'uppercase',
        letterSpacing: 1.2,
    },
    storyText: {
        fontSize: Math.round((isMobile ? 14 : QUEST_DESIGN.bodySize) * fontScale),
        lineHeight: Math.round((isMobile ? 22 : 24) * fontScale),
        color: colors.text,
        letterSpacing: -0.1,
    },
    // Честное расстояние до точки: короткой строкой — обычный длинный перегон,
    // карточкой с действиями — тот, за которым точка становится необязательной.
    legNote: {
        fontSize: Math.round(13 * fontScale),
        lineHeight: Math.round(18 * fontScale),
        color: colors.textMuted,
        marginBottom: SPACING.sm,
    },
    farStepCard: {
        backgroundColor: colors.backgroundSecondary,
        borderRadius: 14,
        padding: isMobile ? SPACING.md : SPACING.ms,
        borderWidth: 1,
        borderColor: colors.border,
        gap: SPACING.sm,
    },
    farStepHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.xs,
    },
    farStepTitle: {
        fontSize: Math.round((isMobile ? 14 : 15) * fontScale),
        lineHeight: Math.round((isMobile ? 20 : 22) * fontScale),
        fontWeight: '800',
        color: colors.text,
        flexShrink: 1,
    },
    farStepText: {
        fontSize: Math.round(14 * fontScale),
        lineHeight: Math.round(20 * fontScale),
        color: colors.text,
    },
    farStepActions: {
        flexDirection: isMobile ? 'column' : 'row',
        // Долг маршрута (#1633) кладёт сюда по кнопке на каждую отложенную
        // точку — на квесте из восьми точек их семь плюс «завершить здесь».
        // Строка без переноса выносила их за карточку и за колонку контента,
        // поверх карты. Ряд обязан переноситься.
        flexWrap: isMobile ? 'nowrap' : 'wrap',
        alignItems: isMobile ? 'stretch' : 'center',
        gap: SPACING.sm,
    },
    // Заголовок точки в подписи кнопки длины не знает: без потолка одна
    // кнопка перерастает карточку и на узком экране, где перенос уже не
    // спасает. Ширину режем здесь, текст внутри укорачивает сама Button.
    farStepActionButton: {
        maxWidth: '100%',
    },
    visitorInfoCard: {
        backgroundColor: colors.backgroundSecondary,
        borderRadius: 14,
        padding: isMobile ? SPACING.md : SPACING.ms,
        borderWidth: 1,
        borderColor: colors.border,
        gap: SPACING.sm,
    },
    visitorInfoHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.xs,
    },
    visitorInfoTitle: {
        fontSize: Math.round((isMobile ? 14 : 15) * fontScale),
        lineHeight: Math.round((isMobile ? 20 : 22) * fontScale),
        fontWeight: '800',
        color: colors.text,
    },
    visitorInfoRow: {
        gap: 2,
    },
    visitorInfoLabel: {
        fontSize: Math.round(12 * fontScale),
        lineHeight: Math.round(16 * fontScale),
        fontWeight: '700',
        color: colors.textMuted,
        textTransform: 'uppercase',
        letterSpacing: 0.6,
    },
    visitorInfoValue: {
        fontSize: Math.round(14 * fontScale),
        lineHeight: Math.round(20 * fontScale),
        color: colors.text,
    },
    visitorInfoLink: {
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: SPACING.xs,
        ...Platform.select({ web: { cursor: 'pointer' } as any }),
    },
    visitorInfoLinkText: {
        fontSize: Math.round(14 * fontScale),
        lineHeight: Math.round(20 * fontScale),
        fontWeight: '700',
        color: colors.brandText,
    },
} as const);
