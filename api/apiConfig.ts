// api/apiConfig.ts
// ✅ АРХИТЕКТУРА: Централизованная конфигурация API URL и таймаутов

import { getApiOriginConfig } from '@/api/apiOriginConfig';

const { baseUrl, isE2E } = getApiOriginConfig();
export { isE2E };
export const API_BASE_URL = baseUrl;

export const DEFAULT_TIMEOUT = 10000;
export const LONG_TIMEOUT = 30000;

// Ключ для безопасного хранилища. Объявлен один раз в `@/utils/authPlatform`,
// здесь только ре-экспорт под историческим именем — иначе переименование ключа
// разошлось бы с писателем пары (#1551). Осиротевший `REFRESH_TOKEN_KEY` убран:
// после #1545 refresh-ключом владеет исключительно `utils/authTokenStore.ts`.
export { ACCESS_TOKEN_STORAGE_KEY as TOKEN_KEY } from '@/utils/authPlatform';
