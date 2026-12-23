import React, { useMemo } from 'react';
import { View, Text, StyleSheet, Modal, Pressable, ScrollView, Platform } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { TravelFormData } from '@/types/types';
import ImageCardMedia from '@/components/ui/ImageCardMedia';
import { formatDays, getCountryLabel } from '@/utils/pluralize';
import { translate as i18nT, translatePlural } from '@/i18n'


interface TravelPreviewModalProps {
    visible: boolean;
    onClose: () => void;
    formData: TravelFormData;
}

/**
 * ✅ ФАЗА 2: Модальное окно с превью карточки путешествия
 * Позволяет пользователям увидеть как будет выглядеть их путешествие
 */
const TravelPreviewModal: React.FC<TravelPreviewModalProps> = ({
    visible,
    onClose,
    formData,
}) => {
    const colors = useThemedColors();
    const styles = useMemo(() => createStyles(colors), [colors]);

    const coverImage = useMemo(() => {
        if ((formData as any).travel_image_thumb_url) {
            return (formData as any).travel_image_thumb_url;
        }
        if ((formData as any).travel_image_thumb_small_url) {
            return (formData as any).travel_image_thumb_small_url;
        }
        return null;
    }, [formData]);

    const description = useMemo(() => {
        const raw = formData.description || '';
        const stripped = String(raw)
            .replace(/<[^>]*>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        if (stripped.length > 150) {
            return `${stripped.substring(0, 150)}...`;
        }
        return stripped;
    }, [formData.description]);

    const stats = useMemo(() => {
        const result = [];

        if ((formData as any).number_days) {
            result.push(formatDays(Number((formData as any).number_days)));
        }

        const markersCount = Array.isArray((formData as any).coordsMeTravel)
            ? ((formData as any).coordsMeTravel as any[]).length
            : 0;
        if (markersCount > 0) {
            result.push(translatePlural('travel:components.travel.TravelPreviewModal.value1_tochek_863e3e69', markersCount));
        }

        const countriesCount = Array.isArray((formData as any).countries)
            ? ((formData as any).countries as string[]).length
            : 0;
        if (countriesCount > 0) {
            result.push(`${countriesCount} ${getCountryLabel(countriesCount)}`);
        }

        return result;
    }, [formData]);

    const previewLabel = i18nT('travel:components.travel.TravelPreviewModal.prevyu_kartochki_2c411aac');
    const isWeb = Platform.OS === 'web';

    // #4095: на web диалог — сам RNW Modal (роль, aria-modal, ловушка, Escape,
    // возврат фокуса); имя вешаем на него, вторую роль внутри не заводим.
    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onClose}
            {...(isWeb ? { accessibilityLabel: previewLabel } : null)}
        >
            <View style={styles.overlay}>
                <Pressable
                    style={styles.backdrop}
                    onPress={onClose}
                    accessibilityRole="button"
                    accessibilityLabel={i18nT('travel:components.travel.TravelPreviewModal.zakryt_prevyu_c8ff6791')}
                />
                <View
                    style={styles.modalContent}
                    {...(isWeb ? null : { accessibilityLabel: previewLabel })}
                >
                    <View style={styles.modalHeader}>
                        <Text style={styles.modalTitle}>{i18nT('travel:components.travel.TravelPreviewModal.prevyu_kartochki_2c411aac')}</Text>
                        <Pressable
                            onPress={onClose}
                            style={styles.closeButton}
                            accessibilityRole="button"
                            accessibilityLabel={i18nT('travel:components.travel.TravelPreviewModal.zakryt_prevyu_c8ff6791')}
                        >
                            <Feather name="x" size={24} color={colors.text} />
                        </Pressable>
                    </View>

                    <ScrollView testID="travel-preview-scroll" style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
                        <View style={styles.previewCard}>
                            {coverImage ? (
                                <ImageCardMedia
                                    src={coverImage}
                                    alt={formData.name || i18nT('travel:components.travel.TravelPreviewModal.coverAlt')}
                                    fit="contain"
                                    blurBackground
                                    allowCriticalWebBlur
                                    style={styles.cardImage}
                                />
                            ) : (
                                <View style={styles.cardImagePlaceholder} testID="travel-preview-cover-placeholder" />
                            )}

                            <View style={styles.cardContent}>
                                <Text style={styles.cardTitle} numberOfLines={2}>
                                    {formData.name || i18nT('travel:common.untitled')}
                                </Text>

                                {!!description && (
                                    <Text testID="travel-preview-description" style={styles.cardDescription} numberOfLines={3}>
                                        {description}
                                    </Text>
                                )}

                                {stats.length > 0 && (
                                    <View style={styles.cardStats}>
                                        {stats.map((stat, index) => (
                                            <View key={index} style={styles.statItem}>
                                                <Feather name="info" size={14} color={colors.primaryDark} />
                                                <Text style={styles.statText}>{stat}</Text>
                                            </View>
                                        ))}
                                    </View>
                                )}

                                {Array.isArray((formData as any).categories) &&
                                 ((formData as any).categories as any[]).length > 0 && (
                                    <View style={styles.cardTags}>
                                        {((formData as any).categories as any[]).slice(0, 3).map((cat: any, index: number) => (
                                            <View key={index} style={styles.tag}>
                                                <Text style={styles.tagText}>
                                                    {typeof cat === 'object' ? cat.name : cat}
                                                </Text>
                                            </View>
                                        ))}
                                    </View>
                                )}
                            </View>
                        </View>

                        <View style={styles.hint}>
                            <Feather name="info" size={16} color={colors.primaryDark} />
                            <Text style={styles.hintText}>
                                {i18nT('travel:components.travel.TravelPreviewModal.tak_vashe_puteshestvie_budet_vyglyadet_v_spi_fbe74f45')}</Text>
                        </View>
                    </ScrollView>
                </View>
            </View>
        </Modal>
    );
};

const CONTROL_SIZE = 40;

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: colors.overlay,
        justifyContent: 'center',
        alignItems: 'center',
        padding: DESIGN_TOKENS.spacing.md,
        position: 'relative',
    },
    backdrop: {
        ...StyleSheet.absoluteFill,
        backgroundColor: 'transparent',
    },
    modalContent: {
        width: '100%',
        maxWidth: 500,
        maxHeight: '80%',
        backgroundColor: colors.surface,
        borderRadius: DESIGN_TOKENS.radii.lg,
        borderWidth: 1,
        borderColor: colors.borderLight,
        overflow: 'hidden',
        ...(Platform.OS === 'web'
            ? ({
                boxShadow:
                    (colors.boxShadows as any)?.modal ?? DESIGN_TOKENS.shadows.modal,
            } as any)
            : {}),
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: DESIGN_TOKENS.spacing.lg,
        paddingVertical: DESIGN_TOKENS.spacing.md,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.borderLight,
    },
    modalTitle: {
        fontSize: DESIGN_TOKENS.typography.sizes.lg,
        fontWeight: '700',
        color: colors.text,
    },
    closeButton: {
        width: CONTROL_SIZE,
        height: CONTROL_SIZE,
        borderRadius: DESIGN_TOKENS.radii.sm,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.backgroundSecondary,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.borderLight,
    },
    // #5350: окно растёт по содержимому до `maxHeight`; `flex: 1` (flexBasis 0) у
    // списка на native (Yoga) схлопывает его в ноль — тот же случай, что в окне
    // «Добавить точку вручную».
    scrollView: {
        flexGrow: 0,
        flexShrink: 1,
        flexBasis: 'auto',
    },
    scrollContent: {
        padding: DESIGN_TOKENS.spacing.lg,
    },
    previewCard: {
        backgroundColor: colors.surface,
        borderRadius: DESIGN_TOKENS.radii.md,
        borderWidth: 1,
        borderColor: colors.borderLight,
        overflow: 'hidden',
        ...(Platform.OS === 'web'
            ? ({
                boxShadow:
                    (colors.boxShadows as any)?.card ?? DESIGN_TOKENS.shadows.card,
            } as any)
            : {}),
    },
    cardImage: {
        width: '100%',
        height: 200,
        backgroundColor: colors.surfaceMuted,
    },
    cardImagePlaceholder: {
        width: '100%',
        height: 200,
        backgroundColor: colors.backgroundSecondary,
        borderBottomWidth: 1,
        borderBottomColor: colors.borderLight,
    },
    cardContent: {
        padding: DESIGN_TOKENS.spacing.md,
    },
    cardTitle: {
        fontSize: DESIGN_TOKENS.typography.sizes.lg,
        fontWeight: '700',
        color: colors.text,
        marginBottom: DESIGN_TOKENS.spacing.sm,
    },
    cardDescription: {
        fontSize: DESIGN_TOKENS.typography.sizes.sm,
        color: colors.textMuted,
        lineHeight: 20,
        marginBottom: DESIGN_TOKENS.spacing.sm,
    },
    cardStats: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: DESIGN_TOKENS.spacing.sm,
        marginBottom: DESIGN_TOKENS.spacing.sm,
    },
    statItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: DESIGN_TOKENS.spacing.xxs,
    },
    statText: {
        fontSize: DESIGN_TOKENS.typography.sizes.xs,
        color: colors.textMuted,
    },
    cardTags: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: DESIGN_TOKENS.spacing.xs,
    },
    tag: {
        paddingHorizontal: DESIGN_TOKENS.spacing.sm,
        paddingVertical: DESIGN_TOKENS.spacing.xxs,
        backgroundColor: colors.primarySoft,
        borderRadius: DESIGN_TOKENS.radii.pill,
    },
    tagText: {
        fontSize: DESIGN_TOKENS.typography.sizes.xs,
        color: colors.primaryText,
        fontWeight: '600',
    },
    hint: {
        flexDirection: 'row',
        gap: DESIGN_TOKENS.spacing.sm,
        marginTop: DESIGN_TOKENS.spacing.lg,
        padding: DESIGN_TOKENS.spacing.md,
        backgroundColor: colors.primarySoft,
        borderRadius: DESIGN_TOKENS.radii.md,
    },
    hintText: {
        flex: 1,
        fontSize: DESIGN_TOKENS.typography.sizes.sm,
        color: colors.text,
        lineHeight: 20,
    },
});

export default React.memo(TravelPreviewModal);
