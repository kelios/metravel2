import type React from 'react';

// setup.ts loads the native matcher graph before this file. Select web before Chip is evaluated.
jest.resetModules();
jest.doMock('react-native', () => jest.requireActual('react-native-web'));
jest.doMock('@/hooks/useTheme', () => ({
    useThemedColors: () => ({ primary: 'var(--color-primary)', primarySoft: '#edf3ef', surface: '#fff', primaryText: '#47685c', text: '#222' }),
}));

const { createElement }: typeof React = require('react');
const { fireEvent, render, screen }: typeof import('@testing-library/react') = require('@testing-library/react');
const { PlainFilterChip: QuestFilterChip }: typeof import('@/components/ui/Chip') = require('@/components/ui/Chip');

it('uses one real button with direct localized text and the pressed state', () => {
    const onPress = jest.fn();
    const props = { label: 'Пешком ≤60 мин (0)', onPress, testID: 'quest-facet-walk-60' };
    const { rerender } = render(createElement(QuestFilterChip, { ...props, selected: false }));
    const button = screen.getByRole('button', { name: 'Пешком ≤60 мин (0)' }) as HTMLButtonElement;
    expect(button.tagName).toBe('BUTTON');
    expect(button.type).toBe('button');
    expect(button.tabIndex).toBe(0);
    expect(button.children).toHaveLength(0);
    expect(button.childNodes).toHaveLength(1);
    expect(button.firstChild?.nodeType).toBe(Node.TEXT_NODE);
    expect(button.textContent).toBe('Пешком ≤60 мин (0)');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.style.boxShadow).toContain('0px 1px 3px rgba(0,0,0,0.04)');
    expect(parseFloat(button.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
    rerender(createElement(QuestFilterChip, { ...props, selected: true }));
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.style.boxShadow).toBe('0px 4px 10px var(--color-primary)');
    expect(button.children).toHaveLength(0);
    expect(button.childNodes).toHaveLength(1);
    expect(button.firstChild?.nodeType).toBe(Node.TEXT_NODE);
});
