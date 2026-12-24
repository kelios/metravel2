import { useCallback } from 'react';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';

// #5433: открытая панель фильтров съедает системную «Назад». Закрытая панель
// возвращает false — хук оставляет прежний переход, скрытый экран не подписан.
export default function QuestFilterDrawerBack({ open, onClose }: { open: boolean; onClose: () => void }) {
    const dismiss = useCallback(() => {
        if (!open) return false;
        onClose();
        return true;
    }, [open, onClose]);
    useAndroidBackHandler(dismiss);
    return null;
}
