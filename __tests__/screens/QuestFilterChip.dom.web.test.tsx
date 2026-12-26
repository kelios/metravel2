import { fireEvent, render, screen } from '@testing-library/react';
import QuestFilterChip from '@/screens/tabs/QuestFilterChip.web';

jest.mock('@/hooks/useTheme', () => ({
    useThemedColors: () => ({ primary: 'var(--color-primary)', primarySoft: '#edf3ef', surface: '#fff', primaryText: '#47685c', text: '#222' }),
}));

it('uses one real button with direct localized text and the pressed state', () => {
    const onPress = jest.fn();
    const { rerender } = render(<QuestFilterChip label="Пешком ≤60 мин (0)" selected={false} onPress={onPress} testID="quest-facet-walk-60" />);
    const button = screen.getByRole('button', { name: 'Пешком ≤60 мин (0)' }) as HTMLButtonElement;
    expect(button.tagName).toBe('BUTTON');
    expect(button.type).toBe('button');
    expect(button.tabIndex).toBe(0);
    expect(button.children).toHaveLength(0);
    expect(button.textContent).toBe('Пешком ≤60 мин (0)');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.style.boxShadow).toContain('0px 1px 3px rgba(0,0,0,0.04)');
    expect(parseFloat(button.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
    rerender(<QuestFilterChip label="Пешком ≤60 мин (0)" selected onPress={onPress} testID="quest-facet-walk-60" />);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.style.boxShadow).toBe('0px 4px 10px var(--color-primary)');
    expect(button.children).toHaveLength(0);
});
