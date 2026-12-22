import React, { useEffect, useMemo, useCallback, useRef } from 'react';
import {
    View,
    Text,
    TextInput,
    StyleSheet,
    ActivityIndicator,
    Platform,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { Button } from '@/ui/paper';
import ButtonBase from '@/components/ui/Button';

import MultiSelectField from '@/components/forms/MultiSelectField';
import CheckboxComponent from '@/components/forms/CheckboxComponent';
import PhotoUploadWithPreview from '@/components/travel/PhotoUploadWithPreview';
import TravelVisitedDateInput from '@/components/travel/TravelVisitedDateInput';
import { TravelFormData, TravelFilters, Travel } from '@/types/types';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme'; // ✅ РЕДИЗАЙН: Темная тема
import { useResponsive } from '@/hooks/useResponsive';
import { normalizeHttpOrInternalUrl, openExternalUrlInNewTab } from '@/utils/externalLinks';
import { webLinkPressProps } from '@/components/ui/webLinkPressProps';
import { normalizeUpsertFilterDictionaries } from '@/api/filterDictionaries';
import { loadExplicitTravelStatus, parseTravelStatusDateParts, useTravelStatus, setTravelStatus } from '@/stores/travelStatusStore';
import { useAuthStore } from '@/stores/authStore';
import { translate as i18nT } from '@/i18n'
import { isPhoneLayout } from '@/utils/phoneLayout';
import { buildTravelPath, buildTravelPathFromTravel } from '@/utils/routePaths';


const MultiSelectFieldAny: any = MultiSelectField;


interface FiltersComponentProps {
    filters: TravelFilters | null;
    formData: TravelFormData | null;
    setFormData: (data: TravelFormData) => void;
    travelDataOld?: Travel | null;
    onClose?: () => void;
    isSuperAdmin?: boolean;
    onSave: () => void;
    onFieldChange?: (field: keyof TravelFormData, value: any) => void;
    showSaveButton?: boolean;
    showPreviewButton?: boolean;
    showPublishControls?: boolean;
    showCountries?: boolean;
    showCategories?: boolean;
    showCoverImage?: boolean;
    showAdditionalFields?: boolean;
}

const FiltersUpsertComponent: React.FC<FiltersComponentProps> = ({
                                                                     filters,
                                                                     formData,
                                                                     setFormData,
                                                                     travelDataOld,
                                                                     onClose,
                                                                     isSuperAdmin = false,
                                                                     onSave,
                                                                     onFieldChange,
                                                                     showSaveButton = true,
                                                                     showPreviewButton = true,
                                                                     showPublishControls = true,
                                                                     showCountries = true,
                                                                     showCategories = true,
                                                                     showCoverImage = true,
                                                                     showAdditionalFields = true,
                                                                 }) => {
    const colors = useThemedColors(); // ✅ РЕДИЗАЙН: Темная тема
    const userId = useAuthStore((state) => state.userId);
    const travelStatusEntries = useTravelStatus();
    const { width, isPhone, isLargePhone } = useResponsive();
    const isMobile = isPhoneLayout({ width, isPhone, isLargePhone });
    const isLoading = !formData || !filters;

    const styles = useMemo(() => createStyles(colors), [colors]);

    // Справочники приходят уже типизированными (TravelFilters), но нормализатор
    // из api-слоя дополнительно раскрывает возможные обёртки ответа и alias-ключи
    // бэка, канонизируя id к строкам под MultiSelectField/TravelFormData.
    const {
        categories: resolvedCategories,
        transports: resolvedTransports,
        complexity: resolvedComplexity,
        companions: resolvedCompanions,
        over_nights_stay: resolvedOvernights,
        month: resolvedMonth,
        countries: resolvedCountries,
    } = useMemo(() => normalizeUpsertFilterDictionaries(filters), [filters]);

    // Keep a ref to the latest formData so the callback stays stable.
    const formDataRef = useRef(formData);
    formDataRef.current = formData;

    // Local handler fallback if onFieldChange is not provided
    const handleFieldChange = useCallback((field: keyof TravelFormData, value: any) => {
        if (onFieldChange) {
            onFieldChange(field, value);
        } else if (formDataRef.current) {
            setFormData({ ...formDataRef.current, [field]: value });
        }
    }, [onFieldChange, setFormData]);

    useEffect(() => {
        // если новая запись — явно фиксируем publish=false,
        // чтобы избежать случайной публикации до модерации
        if (!formData) return;
        if (!formData.id && formData.publish !== false) {
            handleFieldChange('publish', false);
        }
    }, [formData, handleFieldChange]);

    const form: any = formData;
    const currentCalendarStatus = form?.id
        ? travelStatusEntries.find((e) => String(e.id) === String(form.id))
        : undefined;

    // useTravelStatus только читает кэш. Без этой загрузки поле «Дата, когда
    // был(а)» пустовало, пока автор не откроет календарь или профиль.
    const editedTravelId = formData?.id;
    useEffect(() => {
        if (!editedTravelId || !showAdditionalFields) return;
        void loadExplicitTravelStatus(userId);
    }, [editedTravelId, showAdditionalFields, userId]);

    // Дата только показывается, в форму не пишется: иначе открытие шага
    // запускало бы автосохранение всей статьи без правок автора.
    const savedVisitedDate = currentCalendarStatus?.status === 'visited'
        ? currentCalendarStatus.visitedDate ?? ''
        : '';

    const openPreview = useCallback(() => {
        const url = buildTravelPath(form?.slug, { encode: false });
        if (!url) return;
        void openExternalUrlInNewTab(url, {
            allowRelative: true,
            baseUrl: 'https://metravel.by',
            onError: (error) => {
                if (__DEV__) {
                    console.warn('[FiltersUpsertComponent] Не удалось открыть URL:', error);
                }
            },
        });
    }, [form?.slug]);

    // #3511: «Предпросмотр» ведёт на страницу маршрута — на web это настоящая
    // `<a href target=_blank>` на тот же канонический адрес metravel.by, что открывал
    // openExternalUrlInNewTab; на native — прежний openPreview (экран приложения).
    const previewHref = useMemo(() => {
        const path = buildTravelPath(form?.slug, { encode: false });
        return path ? normalizeHttpOrInternalUrl(path) : '';
    }, [form?.slug]);

    // Memoized handlers for MultiSelectFields
    const handleCountriesChange = useCallback((v: any) => handleFieldChange('countries', v), [handleFieldChange]);
    const handleCategoriesChange = useCallback((v: any) => handleFieldChange('categories', v), [handleFieldChange]);
    const handleTransportsChange = useCallback((v: any) => handleFieldChange('transports', v), [handleFieldChange]);
    const handleComplexityChange = useCallback(
        (v: any) => handleFieldChange('complexity', v),
        [handleFieldChange]
    );
    const handleCompanionsChange = useCallback(
        (v: any) => handleFieldChange('companions', v),
        [handleFieldChange]
    );
    const handleOvernightsChange = useCallback(
        (v: any) => handleFieldChange('over_nights_stay', v),
        [handleFieldChange]
    );
    const handleMonthChange = useCallback((v: any) => handleFieldChange('month', v), [handleFieldChange]);
    const handleVisaChange = useCallback((v: any) => handleFieldChange('visa', v), [handleFieldChange]);
    const handleVisitedDateChange = useCallback((value: string) => {
        const normalized = value.trim();
        handleFieldChange('visitedDate', normalized);
        // Пустое поле снимает сохранённую дату; отметка «был» остаётся.
        const clearsSavedDate = !normalized && Boolean(savedVisitedDate);
        if (!form?.id || (!clearsSavedDate && !parseTravelStatusDateParts(normalized))) return;
        void setTravelStatus(
            {
                id: form.id,
                type: 'travel',
                title: form.name || travelDataOld?.name || i18nT('travel:common.untitled'),
                url: buildTravelPathFromTravel({ slug: form.slug, id: form.id }, { encode: false }) ?? '',
                imageUrl:
                    form.travel_image_thumb_url ||
                    form.travel_image_thumb_small_url ||
                    travelDataOld?.travel_image_thumb_url ||
                    travelDataOld?.travel_image_thumb_small_url ||
                    undefined,
                country: travelDataOld?.countryName || undefined,
                city: travelDataOld?.cityName || undefined,
                status: 'visited',
                visitedDate: normalized || undefined,
                travelYear: form.year,
                travelMonth: form.month,
                travelMonthName: travelDataOld?.monthName,
            },
            userId
        );
    }, [form?.id, form?.name, form?.slug, form?.travel_image_thumb_url, form?.travel_image_thumb_small_url, form?.year, form?.month, handleFieldChange, savedVisitedDate, travelDataOld, userId]);

    if (isLoading) {
        return (
            <View style={styles.loaderContainer}>
                <ActivityIndicator size="large" color={colors.primaryDark} />
                <Text style={styles.loadingText}>{i18nT('travel:components.travel.FiltersUpsertComponent.zagruzka_filtrov_fbb6fa5e')}</Text>
            </View>
        );
    }

    // Компонент всегда встраивается в уже скроллящийся шаг мастера
    // (TravelWizardStepExtras). Собственный вертикальный ScrollView на native
    // перехватывал жест родителя и растягивался на minHeight 100%, из-за чего
    // поля ниже категорий (год, точная дата, участники, дни, бюджет) были
    // недостижимы на Android. Скроллом владеет родитель.
    return (
        <View style={styles.container}>
            {onClose && isMobile && (
                <ButtonBase
                    label={i18nT('travel:components.travel.FiltersUpsertComponent.x_c2692853')}
                    onPress={() => onClose()}
                    variant="ghost"
                    size="sm"
                    style={styles.closeIcon}
                    labelStyle={styles.closeButtonText}
                    accessibilityLabel={i18nT('common:action.close')}
                />
            )}

            {showSaveButton && (
                <Button
                    mode="contained"
                    icon={({ size, color }) => <Feather name="save" size={size} color={color} />}
                    onPress={onSave}
                    style={styles.saveButton}
                    accessibilityRole="button"
                    accessibilityLabel={i18nT('travel:components.travel.FiltersUpsertComponent.sohranit_izmeneniya_573b2df9')}
                >
                    {i18nT('travel:components.travel.FiltersUpsertComponent.sohranit_cffd4fdc')}</Button>
            )}

            {showPreviewButton && form.slug && previewHref ? (
                <Button
                    mode="outlined"
                    icon={({ size, color }) => <Feather name="external-link" size={size} color={color} />}
                    // Шим paper на web отдаёт `...rest` в Pressable (RNW рисует `<a href>`),
                    // на native помощник возвращает только onPress; типы шима href не знают.
                    {...(webLinkPressProps({
                        href: previewHref,
                        external: true,
                        openNative: () => openPreview(),
                    }) as object)}
                    style={styles.floatingIconButton}
                    accessibilityRole="link"
                    accessibilityLabel={i18nT('travel:components.travel.FiltersUpsertComponent.otkryt_predprosmotr_marshruta_414a7689')}
                >
                    {i18nT('travel:components.travel.FiltersUpsertComponent.predprosmotr_675c70ff')}</Button>
            ) : null}


            {showPublishControls && (
                <>
                    <CheckboxComponent
                        label={i18nT('travel:components.travel.FiltersUpsertComponent.sohranit_kak_chernovik_b35d78e8')}
                        value={!form.publish}
                        onChange={(value) => handleFieldChange('publish', !value)}
                    />

                    {isSuperAdmin && (
                        <CheckboxComponent
                            label={i18nT('travel:components.travel.FiltersUpsertComponent.proshel_moderatsiyu_b3cab7a8')}
                            value={form.moderation ?? false}
                            onChange={(value) => handleFieldChange('moderation', value)}
                        />
                    )}
                </>
            )}

            {showCoverImage && (
                <View style={styles.imageUploadWrapper}>
                    <PhotoUploadWithPreview
                        collection="travelMainImage"
                        idTravel={form.id ?? null}
                        oldImage={
                            form.travel_image_thumb_small_url?.length
                                ? form.travel_image_thumb_small_url
                                : (travelDataOld as any)?.travel_image_thumb_small_url ?? null
                        }
                        placeholder={i18nT('travel:components.travel.FiltersUpsertComponent.peretaschite_oblozhku_puteshestviya_f3680ef2')}
                        maxSizeMB={10}
                    />
                    <Text style={styles.coverHint}>
                        {i18nT('travel:components.travel.FiltersUpsertComponent.rekomenduem_gorizontalnoe_izobrazhenie_sootn_fb2cc121')}</Text>
                </View>
            )}

            {showCountries && (
                <MultiSelectFieldAny
                    label={i18nT('travel:components.travel.FiltersUpsertComponent.strany_dlya_puteshestviya_e9cfa1f6')}
                    items={resolvedCountries}
                    value={form.countries ?? []}
                    onChange={handleCountriesChange}
                    labelField="title_ru"
                    valueField="country_id"
                />
            )}

            {showCategories && (
                <View nativeID="travelwizard-publish-categories">
                    <MultiSelectFieldAny
                        label={i18nT('travel:components.travel.FiltersUpsertComponent.kategorii_puteshestviy_c0a00d10')}
                        items={resolvedCategories}
                        value={form.categories ?? []}
                        onChange={handleCategoriesChange}
                        labelField="name"
                        valueField="id"
                    />
                </View>
            )}

            {showAdditionalFields && (
                <>
                    <MultiSelectFieldAny
                        label={i18nT('travel:components.travel.FiltersUpsertComponent.sredstva_peredvizheniya_548015cd')}
                    items={resolvedTransports}
                        value={form.transports ?? []}
                        onChange={handleTransportsChange}
                        labelField="name"
                        valueField="id"
                    />

                    <MultiSelectFieldAny
                        label={i18nT('travel:components.travel.FiltersUpsertComponent.fizicheskaya_podgotovka_d7610a5a')}
                    items={resolvedComplexity}
                        value={form.complexity ?? []}
                        onChange={handleComplexityChange}
                        labelField="name"
                        valueField="id"
                    />

                    <MultiSelectFieldAny
                        label={i18nT('travel:components.travel.FiltersUpsertComponent.s_kem_puteshestvuete_04f7938b')}
                    items={resolvedCompanions}
                        value={form.companions ?? []}
                        onChange={handleCompanionsChange}
                        labelField="name"
                        valueField="id"
                    />

                    <MultiSelectFieldAny
                        label={i18nT('travel:components.travel.FiltersUpsertComponent.tip_nochlega_446b0177')}
                    items={resolvedOvernights}
                        value={form.over_nights_stay ?? []}
                        onChange={handleOvernightsChange}
                        labelField="name"
                        valueField="id"
                    />

                    <MultiSelectFieldAny
                        label={i18nT('travel:components.travel.FiltersUpsertComponent.mesyats_puteshestviya_68091083')}
                    items={resolvedMonth}
                        value={form.month ?? []}
                        onChange={handleMonthChange}
                        labelField="name"
                        valueField="id"
                    />

                    {renderNumericInput(i18nT('travel:components.travel.FiltersUpsertComponent.god_puteshestviya_ad173b35'), 'year')}
                    {renderVisitedDateInput()}
                    <CheckboxComponent
                        label={i18nT('travel:components.travel.FiltersUpsertComponent.trebuetsya_viza_904fcbb9')}
                        value={form.visa ?? false}
                        onChange={handleVisaChange}
                    />
                    {renderNumericInput(i18nT('travel:components.travel.FiltersUpsertComponent.kolichestvo_uchastnikov_e94e6a74'), 'number_peoples')}
                    {renderNumericInput(i18nT('travel:components.travel.FiltersUpsertComponent.numberDaysLabel'), 'number_days', {
                        // #3566: число дней описанного в статье, а не всей поездки — его показывают карточка и шапка.
                        hint: i18nT('travel:components.travel.FiltersUpsertComponent.numberDaysHint'),
                        placeholder: i18nT('travel:components.travel.FiltersUpsertComponent.numberDaysPlaceholder'),
                    })}
                    {renderNumericInput(i18nT('travel:components.travel.FiltersUpsertComponent.byudzhet_rub_3eae045b'), 'budget')}
                </>
            )}
        </View>
    );

    // Поле, принимающее только цифры
    function renderNumericInput(
        label: string,
        field: keyof TravelFormData,
        options: { hint?: string; placeholder?: string } = {},
    ) {
        const current = form as TravelFormData;
        const fieldValue = (current[field] as any)?.toString?.() ?? '';
        
        return (
            <View style={styles.inputGroup}>
                <Text style={styles.label}>{label}</Text>
                <TextInput
                    style={styles.input}
                    value={fieldValue}
                    onChangeText={(value) => {
                        const digits = value.replace(/[^\d]/g, '');
                        if (digits !== fieldValue) {
                            handleFieldChange(field, digits);
                        }
                    }}
                    placeholder={options.placeholder ?? i18nT('travel:components.travel.FiltersUpsertComponent.vvedite_value1_fdb230f6', { value1: label.toLowerCase() })}
                    keyboardType={Platform.select({ ios: 'number-pad', android: 'numeric', default: 'numeric' })}
                    inputMode="numeric"
                    accessibilityLabel={label}
                    accessibilityHint={options.hint}
                />
                {options.hint ? <Text style={styles.fieldHint}>{options.hint}</Text> : null}
            </View>
        );
    }

    function renderVisitedDateInput() {
        const value = String(form.visitedDate || savedVisitedDate);

        return (
            <View style={styles.inputGroup}>
                <Text style={styles.label}>{i18nT('travel:components.travel.FiltersUpsertComponent.data_kogda_byl_a_3d68a928')}</Text>
                <TravelVisitedDateInput
                    value={value}
                    onChange={handleVisitedDateChange}
                    placeholder={i18nT('travel:components.travel.TravelVisitedDateInput.placeholder')}
                    accessibilityLabel={i18nT('travel:components.travel.FiltersUpsertComponent.data_kogda_byl_v_puteshestvii_ceab8b37')}
                    calendarLabel={i18nT('travel:components.travel.TravelVisitedDateInput.openCalendar')}
                    invalidDateMessage={i18nT('travel:components.travel.TravelVisitedDateInput.invalidDate')}
                />
                <Text style={styles.fieldHint}>
                    {i18nT('travel:components.travel.FiltersUpsertComponent.esli_tochnaya_data_ne_ukazana_kalendar_otnes_80347012')}</Text>
            </View>
        );
    }
};

// ✅ УЛУЧШЕНИЕ: Функция создания стилей с динамическими цветами для поддержки тем
const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
    container: {
        padding: DESIGN_TOKENS.spacing.lg,
        backgroundColor: colors.surface, // ✅ ДИЗАЙН: Динамический цвет фона
        width: '100%',
    },
    loaderContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: DESIGN_TOKENS.spacing.xxs
    },
    loadingText: {
        marginTop: DESIGN_TOKENS.spacing.sm,
        fontSize: DESIGN_TOKENS.typography.sizes.md,
        color: colors.textMuted, // ✅ ДИЗАЙН: Динамический цвет текста
    },
    imageUploadWrapper: {
        alignItems: 'center',
        marginVertical: 12
    },
    coverHint: {
        marginTop: 8,
        fontSize: DESIGN_TOKENS.typography.sizes.xs,
        color: colors.textMuted, // ✅ ДИЗАЙН: Динамический цвет текста
        textAlign: 'center',
    },

    inputGroup: { marginBottom: 12 },
    input: {
        borderWidth: 1,
        borderColor: colors.border, // ✅ ДИЗАЙН: Динамический цвет границы
        padding: DESIGN_TOKENS.spacing.sm,
        borderRadius: DESIGN_TOKENS.radii.sm,
        backgroundColor: colors.surface, // ✅ ДИЗАЙН: Динамический цвет фона
        color: colors.text, // ✅ ДИЗАЙН: Динамический цвет текста
    },
    label: {
        fontWeight: DESIGN_TOKENS.typography.weights.semibold as any,
        marginBottom: 4,
        color: colors.text, // ✅ ДИЗАЙН: Динамический цвет текста
    },
    fieldHint: {
        marginTop: 4,
        fontSize: DESIGN_TOKENS.typography.sizes.xs,
        color: colors.textMuted,
        lineHeight: 16,
    },

    resetButton: {
        marginTop: DESIGN_TOKENS.spacing.lg,
        borderColor: colors.warning, // ✅ ДИЗАЙН: Динамический цвет границы
    },

    closeIcon: {
        position: 'absolute',
        top: -16,
        right: -14,
        backgroundColor: colors.danger, // ✅ ДИЗАЙН: Динамический цвет фона
        borderRadius: 22,
        width: 44,
        height: 44,
        minHeight: 44,
        minWidth: 44,
        paddingHorizontal: 0,
        paddingVertical: 0,
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 1,
    },
    closeButtonText: {
        color: colors.textInverse, // ✅ ДИЗАЙН: Динамический цвет текста
        fontSize: DESIGN_TOKENS.typography.sizes.xs,
        lineHeight: 12,
    },

    saveButton: {
        backgroundColor: colors.primary, // ✅ ДИЗАЙН: Динамический цвет фона
        borderRadius: 12,
        marginBottom: 12,
    },
    floatingIconButton: {
        // 44 — минимальный тач-таргет; подпись делает кнопку шире в любом случае,
        // так что видимого изменения нет, а гейт видит кнопку с #1748.
        minWidth: 44,
        borderRadius: 20,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: colors.surface, // ✅ ДИЗАЙН: Динамический цвет фона
        elevation: 3,
        marginBottom: 12,
    },
});

export default React.memo(FiltersUpsertComponent);
