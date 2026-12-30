// utils/validation.ts
// ✅ АРХИТЕКТУРА: Единая система валидации форм
//
// yup-зависимость загружается через dynamic import только при первом
// обращении к схеме (на auth-страницах). Это держит ~30 KB gz yup вне
// initial-чанка __common.

import type { AnyObject, ObjectSchema } from 'yup'
import { getActiveLocale, translate as i18nT } from '@/i18n'


type YupModule = typeof import('@/utils/yupVendor')

let yupPromise: Promise<YupModule> | null = null
const getYup = (): Promise<YupModule> => {
    if (!yupPromise) {
        yupPromise = Promise.resolve(import('@/utils/yupVendor'))
    }
    return yupPromise
}

const memoize = <T extends AnyObject>(
    builder: (yup: YupModule) => ObjectSchema<T>,
): (() => Promise<ObjectSchema<T>>) => {
    let cached: ObjectSchema<T> | null = null
    let cachedLocale: string | null = null
    return async () => {
        const locale = getActiveLocale()
        if (cached && cachedLocale === locale) return cached
        const yup = await getYup()
        cached = builder(yup)
        cachedLocale = locale
        return cached
    }
}

/**
 * Схема валидации для упрощённой регистрации (INV2-07): только email + пароль.
 * Имя пользователя выводится из email, а подтверждение пароля убрано из формы,
 * поэтому эти поля здесь не проверяются.
 */
export const registrationEmailSchema = memoize((yup) =>
    yup.object({
        email: yup
            .string()
            .trim()
            .required(i18nT('errors:utils.validation.email_obyazatelen_97bfc28f'))
            .email(i18nT('errors:utils.validation.vvedite_korrektnyy_email_adres_5fccc4cc'))
            .max(255, i18nT('errors:utils.validation.email_ne_dolzhen_prevyshat_255_simvolov_10b65efb')),
        password: yup
            .string()
            .required(i18nT('errors:utils.validation.parol_obyazatelen_77a3e968'))
            .min(8, i18nT('errors:utils.validation.parol_dolzhen_soderzhat_minimum_8_simvolov_bef147ab'))
            .matches(
                /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
                i18nT('errors:utils.validation.parol_dolzhen_soderzhat_hotya_by_odnu_zaglav_97ae916f'),
            ),
    }),
)

/**
 * Схема валидации для входа
 */
export const loginSchema = memoize((yup) =>
    yup.object({
        email: yup
            .string()
            .trim()
            .required(i18nT('errors:utils.validation.email_obyazatelen_97bfc28f'))
            .email(i18nT('errors:utils.validation.vvedite_korrektnyy_email_adres_5fccc4cc')),
        password: yup
            .string()
            .trim()
            .required(i18nT('errors:utils.validation.parol_obyazatelen_77a3e968')),
    }),
)

/**
 * Схема валидации для установки нового пароля
 */
export const setNewPasswordSchema = memoize((yup) =>
    yup.object({
        password: yup
            .string()
            .required(i18nT('errors:utils.validation.parol_obyazatelen_77a3e968'))
            .min(8, i18nT('errors:utils.validation.parol_dolzhen_soderzhat_minimum_8_simvolov_bef147ab'))
            .matches(
                /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
                i18nT('errors:utils.validation.parol_dolzhen_soderzhat_hotya_by_odnu_zaglav_97ae916f'),
            ),
        confirmPassword: yup
            .string()
            .required(i18nT('errors:utils.validation.podtverzhdenie_parolya_obyazatelno_255d5bce'))
            .oneOf([yup.ref('password')], i18nT('errors:utils.validation.paroli_ne_sovpadayut_bb033315')),
    }),
)
