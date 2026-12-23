import React from 'react';
import { render, screen } from '@testing-library/react-native';
import type { Travel } from '@/types/types';
import DraftUpdatedAt, { draftUpdatedAtLabel } from '@/components/screens/profile/DraftUpdatedAt';
import { formatDateTime } from '@/i18n/format';
import { translate as i18nT } from '@/i18n';

const draft = (id: number, updated_at?: string) => ({ id, updated_at, publication_status: 'draft' } as Travel);

test('#4494 shows actual distinct last-edit timestamps, unknown date, no published/public display', async () => {
  const a = '2026-12-10T09:10:00Z'; const b = '2026-12-20T17:20:00Z';
  await render(<><DraftUpdatedAt travel={draft(1, a)} ownTab /><DraftUpdatedAt travel={draft(2, b)} ownTab />
    <DraftUpdatedAt travel={draft(3)} ownTab /><DraftUpdatedAt travel={draft(4, a)} ownTab={false} />
    <DraftUpdatedAt travel={{ ...draft(5, a), publication_status: 'published' }} ownTab /></>);
  expect(screen.getByTestId('draft-updated-at-1')).toHaveTextContent(i18nT('profile:draftUpdatedAt.label', { date: formatDateTime(a) }));
  expect(screen.getByTestId('draft-updated-at-2')).toHaveTextContent(i18nT('profile:draftUpdatedAt.label', { date: formatDateTime(b) }));
  expect(screen.getByTestId('draft-updated-at-3')).toHaveTextContent(i18nT('profile:draftUpdatedAt.unknown'));
  expect(screen.queryByTestId('draft-updated-at-4')).toBeNull();
  expect(screen.queryByTestId('draft-updated-at-5')).toBeNull();
  expect(draftUpdatedAtLabel('not-a-date')).toBe(i18nT('profile:draftUpdatedAt.unknown'));
  expect(draftUpdatedAtLabel('2026-02-31T12:00:00Z')).toBe(i18nT('profile:draftUpdatedAt.unknown'));
  expect(draftUpdatedAtLabel('2024-02-29T12:00:00Z')).not.toBe(i18nT('profile:draftUpdatedAt.unknown'));
});
