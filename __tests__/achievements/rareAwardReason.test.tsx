import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import RareAwardCard from '@/components/achievements/RareAwardCard';
import type { RareAward } from '@/api/achievements';

const mockShareVisible = jest.fn();
jest.mock('@/components/achievements/ShareBadgeSheet', () => (props: { visible: boolean }) => { mockShareVisible(props.visible); return null; });
jest.mock('@/components/achievements/BadgeMedal', () => () => null);
const reason = Array.from({ length: 15 }, (_, i) => `Reason line ${i + 1}`).join('\n');
const award: RareAward = { id: 12, slug: 'fixture-award', category: 'fixture', level: 'legendary', title: 'Rare award', reason, grantedAt: '2026-12-10T12:00:00Z', grantedByProfile: null, ownerLimit: null, isRare: true, shareTemplate: 'rare' };

test('#4832 own full private reason disclosure never opens share; public card unchanged', async () => {
  const view = await render(<RareAwardCard award={award} expandReason />);
  expect(screen.getByText(reason).props.numberOfLines).toBe(3);
  await fireEvent.press(screen.getByTestId('rare-award-reason-12'));
  expect(screen.getByText(reason).props.numberOfLines).toBeUndefined();
  expect(screen.getByTestId('rare-award-reason-12').props.accessibilityState.expanded).toBe(true);
  await fireEvent.press(screen.getByTestId('rare-award-reason-12'));
  expect(screen.getByText(reason).props.numberOfLines).toBe(3);
  expect(mockShareVisible).not.toHaveBeenCalledWith(true);
  await view.rerender(<RareAwardCard award={award} shareable={false} />);
  expect(screen.queryByTestId('rare-award-reason-12')).toBeNull();
  expect(screen.getByText(reason).props.numberOfLines).toBe(3);
});
