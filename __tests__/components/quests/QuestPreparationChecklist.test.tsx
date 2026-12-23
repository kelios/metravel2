import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import QuestPreparationChecklist, { preparationItemKeys } from '@/components/quests/QuestPreparationChecklist';

it('includes venue rules and tickets only when the route metadata requires a ticket', () => {
    expect(preparationItemKeys(['citywalk'])).toEqual(['water', 'charge', 'weather', 'shoes', 'access']);
    expect(preparationItemKeys(['bike', 'ticket-required'])).toEqual(['water', 'charge', 'weather', 'bike', 'ticket']);
});

it('starts collapsed, remains optional and toggles only local checkbox state', async () => {
    const screen = await render(<QuestPreparationChecklist tags={['ticket-required']} />);
    expect(screen.queryByTestId('quest-preparation-water')).toBeNull();
    await fireEvent.press(screen.getByRole('button'));
    await fireEvent.press(screen.getByTestId('quest-preparation-water'));
    expect(screen.getByTestId('quest-preparation-water').props.accessibilityState.checked).toBe(true);
    expect(screen.getByTestId('quest-preparation-ticket').props.accessibilityState.checked).toBe(false);
    await fireEvent.press(screen.getByTestId('quest-preparation-water'));
    expect(screen.getByTestId('quest-preparation-water').props.accessibilityState.checked).toBe(false);
});
