import { translate as i18nT } from '@/i18n'
// src/utils/validation.ts
// ✅ Утилиты для валидации входных данных

/**
 * Валидирует размер файла изображения
 */
export function validateImageFile(file: File | Blob): { valid: boolean; error?: string } {
    const MAX_SIZE_MB = 10;
    const MAX_SIZE_BYTES = MAX_SIZE_MB * 1024 * 1024;

    if (!file) {
        return { valid: false, error: i18nT('errors:utils.aiValidation.fayl_ne_vybran_384776df') };
    }

    if (file.size > MAX_SIZE_BYTES) {
        return { 
            valid: false, 
            error: i18nT('errors:utils.aiValidation.razmer_fayla_prevyshaet_value1_mb_vyberite_f_20cb5ac9', { value1: MAX_SIZE_MB })
        };
    }

    if (file.size === 0) {
        return { valid: false, error: i18nT('errors:utils.aiValidation.fayl_pustoy_379d5164') };
    }

    // Проверяем тип файла
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];
    if (file.type && !validTypes.includes(file.type.toLowerCase())) {
        return { 
            valid: false, 
            error: i18nT('errors:utils.aiValidation.nepodderzhivaemyy_format_fayla_ispolzuyte_jp_dcbd69f2')
        };
    }

    return { valid: true };
}

/**
 * Валидирует пароль на соответствие требованиям безопасности
 * @param password - Пароль для валидации
 * @returns Объект с результатом валидации
 */
export function validatePassword(password: string): { valid: boolean; error?: string } {
    if (!password || typeof password !== 'string') {
        return { valid: false, error: i18nT('errors:utils.aiValidation.parol_ne_mozhet_byt_pustym_96cd08c3') };
    }

    const trimmed = password.trim();
    
    if (trimmed.length === 0) {
        return { valid: false, error: i18nT('errors:utils.aiValidation.parol_ne_mozhet_byt_pustym_96cd08c3') };
    }

    if (trimmed.length < 8) {
        return { valid: false, error: i18nT('errors:utils.aiValidation.parol_dolzhen_soderzhat_minimum_8_simvolov_0779f6c6') };
    }

    if (trimmed.length > 128) {
        return { valid: false, error: i18nT('errors:utils.aiValidation.parol_slishkom_dlinnyy_maksimum_128_simvolov_46169e7c') };
    }

    if (!/[a-zа-яё]/.test(trimmed)) {
        return { valid: false, error: i18nT('errors:utils.aiValidation.parol_dolzhen_soderzhat_hotya_by_odnu_stroch_601b6164') };
    }

    if (!/[A-ZА-ЯЁ]/.test(trimmed)) {
        return { valid: false, error: i18nT('errors:utils.aiValidation.parol_dolzhen_soderzhat_hotya_by_odnu_zaglav_91e76d1c') };
    }

    if (!/\d/.test(trimmed)) {
        return { valid: false, error: i18nT('errors:utils.aiValidation.parol_dolzhen_soderzhat_hotya_by_odnu_tsifru_d687db58') };
    }

    // Опционально: проверка на специальные символы (можно включить для большей безопасности)
    // if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(trimmed)) {
    //     return { valid: false, error: 'Пароль должен содержать хотя бы один специальный символ' };
    // }

    return { valid: true };
}
