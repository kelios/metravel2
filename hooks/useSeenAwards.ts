import { useEffect, useState } from 'react';

import { useQueryOwner } from '@/hooks/useQueryOwner';
import { loadSeenAwards, peekSeenAwards, type SeenAwards } from '@/utils/awardToastSeen';

/**
 * Память показанных наград текущего пользователя (#5291).
 *
 * `null` — пользователя нет или память ещё читается. Тост в этом состоянии не
 * показывает ничего: пока неизвестно, сказано ли о награде, молчим.
 */
export function useSeenAwards(): SeenAwards | null {
  const owner = useQueryOwner();
  const [state, setState] = useState<{ owner: string | null; seen: SeenAwards | null }>(() => ({
    owner,
    seen: owner ? peekSeenAwards(owner) : null,
  }));

  useEffect(() => {
    if (!owner) return;
    let alive = true;
    void loadSeenAwards(owner).then((seen) => {
      if (alive) setState({ owner, seen });
    });
    return () => {
      alive = false;
    };
  }, [owner]);

  // Память прежнего пользователя новому не подходит: до конца чтения — `null`.
  return state.owner === owner ? state.seen : null;
}
