import React from 'react';
import { Text } from 'react-native';
import { render } from '@testing-library/react-native';

import { FiltersProvider, useFiltersContext, useFilterState, useFilterMetrics, useFilterNearby, useFilterActions } from '@/context/MapFiltersContext';
import { makeFiltersContext } from '../utils/makeFiltersContext';

function BusyProbe() {
  const { isBusy } = useFiltersContext();
  return <Text testID="busy">{String(Boolean(isBusy))}</Text>;
}

describe('FiltersProvider context memo (ST-2)', () => {
  it('propagates an isBusy change even when every other field is referentially stable', async () => {
    const base = makeFiltersContext({ isBusy: true });
    const { getByTestId, rerender } = await render(
      <FiltersProvider {...base}>
        <BusyProbe />
      </FiltersProvider>,
    );
    expect(getByTestId('busy').props.children).toBe('true');

    // Same callbacks, same arrays — only the loading flag flips. The previous
    // hand-written dependency list omitted `isBusy`, so consumers kept the stale
    // value and rendered the empty state while the map was still loading.
    await rerender(
      <FiltersProvider {...base} isBusy={false}>
        <BusyProbe />
      </FiltersProvider>,
    );
    expect(getByTestId('busy').props.children).toBe('false');
  });

  it('keeps the context value referentially stable when nothing changed', async () => {
    const seen: unknown[] = [];
    function IdentityProbe() {
      seen.push(useFiltersContext());
      return null;
    }
    const base = makeFiltersContext();
    const { rerender } = await render(
      <FiltersProvider {...base}>
        <IdentityProbe />
      </FiltersProvider>,
    );
    await rerender(
      <FiltersProvider {...base}>
        <IdentityProbe />
      </FiltersProvider>,
    );

    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(new Set(seen).size).toBe(1);
  });
  it('only notifies independent domain consumers on metric and GPS changes', async () => {
    const seen = { filters: 0, metrics: 0, nearby: 0, actions: 0 };
    const FilterProbe = React.memo(function FilterProbe() {
      const { resultsTotal } = useFilterState();
      seen.filters += 1;
      return <Text testID="count">{resultsTotal}</Text>;
    });
    const MetricsProbe = React.memo(function MetricsProbe() {
      const { routeDistance } = useFilterMetrics();
      seen.metrics += 1;
      return <Text testID="distance">{routeDistance}</Text>;
    });
    const NearbyProbe = React.memo(function NearbyProbe() {
      const { userLocation } = useFilterNearby();
      seen.nearby += 1;
      return <Text testID="latitude">{userLocation?.latitude}</Text>;
    });
    const ActionsProbe = React.memo(function ActionsProbe() {
      useFilterActions(); seen.actions += 1; return null;
    });
    const children = <><FilterProbe /><MetricsProbe /><NearbyProbe /><ActionsProbe /></>;
    const base = makeFiltersContext({ resultsTotal: 7 });
    const view = await render(<FiltersProvider {...base}>{children}</FiltersProvider>);
    const initial = { ...seen };
    await view.rerender(<FiltersProvider {...base} routeDistance={1500}>{children}</FiltersProvider>);
    expect(seen).toEqual({ ...initial, metrics: initial.metrics + 1 });
    expect(view.getByTestId('distance').props.children).toBe(1500);
    await view.rerender(<FiltersProvider {...base} routeDistance={1500} userLocation={{ latitude: 52, longitude: 21 }}>{children}</FiltersProvider>);
    expect(seen).toEqual({ ...initial, metrics: initial.metrics + 1, nearby: initial.nearby + 1 });
    expect(view.getByTestId('latitude').props.children).toBe(52);
    await view.rerender(<FiltersProvider {...base} routeDistance={1500} resultsTotal={9}>{children}</FiltersProvider>);
    expect(view.getByTestId('count').props.children).toBe(9);
    expect(seen.filters).toBe(initial.filters + 1);
  });

});
