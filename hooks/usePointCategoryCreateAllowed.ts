// hooks/usePointCategoryCreateAllowed.ts
// #4237: может ли текущий пользователь создать категорию точки маршрута.
//
// С #4232 POST /categoryTravelAddress/ разрешён только персоналу
// (`IsAdminUser`, is_staff): категория глобальная и сразу видна всем авторам.
// Остальным сервер отвечает 403, поэтому действие «добавить категорию» им не
// показываем вовсе. Клиент знает о пользователе только `is_superuser` —
// отдельного is_staff в профиле нет; суперпользователь Django всегда персонал,
// поэтому проверка закрыта по умолчанию: лишней кнопки нет ни у кого, а
// сотрудник без прав суперпользователя выбирает категорию из списка.
// Единая точка решения для всех редакторов точки (EditMarkerModal,
// PointEditorSheet): правило меняется здесь, а не в каждом экране.

import { isPointCategoryCreateEnabled } from '@/config/featureFlags'
import { useAuthStore } from '@/stores/authStore'

export const canCreatePointCategory = (isSuperuser: boolean | null | undefined): boolean =>
  isPointCategoryCreateEnabled() && isSuperuser === true

export const usePointCategoryCreateAllowed = (): boolean =>
  canCreatePointCategory(useAuthStore((state) => state.isSuperuser))
