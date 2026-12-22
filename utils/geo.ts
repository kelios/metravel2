// src/utils/geo.ts

// CQ-2: единая реализация живёт в `utils/geoDistance.ts`; здесь — ре-экспорт
// для существующих импортёров.
export { haversineKm } from '@/utils/geoDistance';
