import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import Chip, { PlainFilterChip } from '@/components/ui/Chip';
import QuestCatalogFacetControls from '@/screens/tabs/QuestCatalogFacetControls';
import { EMPTY_QUEST_CATALOG_FACETS } from '@/utils/questCatalogFacets';

it('uses the existing native Chip for plain filter labels', () => {
    expect(PlainFilterChip).toBe(Chip);
});

it('includes the known count in the accessible name exactly once and omits the count while pending', async () => {
    const props = { facets: EMPTY_QUEST_CATALOG_FACETS, onChange: jest.fn(), counts: { dog: 4, walk: { 60: 0, 90: 2, 120: 4 } } };
    const screen = await render(<QuestCatalogFacetControls {...props} pending={false} layout="rail" />);
    expect(screen.getByTestId('quest-facet-dog').props.accessibilityLabel).toMatch(/\(4\)$/);
    expect(screen.getByTestId('quest-facet-walk-60').props.accessibilityLabel).toMatch(/\(0\)$/);
    await screen.rerender(<QuestCatalogFacetControls {...props} pending layout="rail" />);
    expect(screen.getByTestId('quest-facet-dog').props.accessibilityLabel).not.toContain('(4)');
    expect(screen.getByTestId('quest-facet-walk-60').props.accessibilityLabel).not.toContain('(0)');
});

// #4304: числа расширяют чипы; перенос добавлял на 390 px третий ряд и давал CLS 0,1275.
it('keeps the catalogue filters on one row and wraps them only inside the filter panel', async () => {
    const onChange = jest.fn();
    const props = { facets: EMPTY_QUEST_CATALOG_FACETS, onChange, counts: { dog: 287, walk: { 60: 16, 90: 85, 120: 234 } }, pending: false };
    const wraps = (node: any): boolean => Boolean(node && typeof node === 'object' && (
        [node.props?.style, node.props?.contentContainerStyle].some((style) => (StyleSheet.flatten(style) as any)?.flexWrap === 'wrap')
        || (node.children ?? []).some(wraps)
    ));
    const screen = await render(<QuestCatalogFacetControls {...props} layout="rail" />);
    expect(wraps(screen.toJSON())).toBe(false);
    await fireEvent.press(screen.getByTestId('quest-facet-walk-120'));
    expect(onChange.mock.calls[0][0](EMPTY_QUEST_CATALOG_FACETS).walkMinutes).toBe(120);
    await screen.rerender(<QuestCatalogFacetControls {...props} layout="wrap" />);
    expect(wraps(screen.toJSON())).toBe(true);
});
