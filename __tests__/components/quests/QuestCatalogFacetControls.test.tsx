import React from 'react';
import { render } from '@testing-library/react-native';
import QuestCatalogFacetControls from '@/screens/tabs/QuestCatalogFacetControls';
import { EMPTY_QUEST_CATALOG_FACETS } from '@/utils/questCatalogFacets';

it('includes the known count in the accessible name exactly once and omits the count while pending', async () => {
    const props = { facets: EMPTY_QUEST_CATALOG_FACETS, onChange: jest.fn(), counts: { dog: 4, walk: { 60: 0, 90: 2, 120: 4 } } };
    const screen = await render(<QuestCatalogFacetControls {...props} pending={false} />);
    expect(screen.getByTestId('quest-facet-dog').props.accessibilityLabel).toMatch(/\(4\)$/);
    expect(screen.getByTestId('quest-facet-walk-60').props.accessibilityLabel).toMatch(/\(0\)$/);
    await screen.rerender(<QuestCatalogFacetControls {...props} pending />);
    expect(screen.getByTestId('quest-facet-dog').props.accessibilityLabel).not.toContain('(4)');
    expect(screen.getByTestId('quest-facet-walk-60').props.accessibilityLabel).not.toContain('(0)');
});
