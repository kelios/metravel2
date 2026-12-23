import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import SearchCatalogLinksBoundary from '@/components/listTravel/SearchCatalogLinks.web';
let mockPage: string | string[] | undefined = '999999';
const mockHead = jest.fn();
jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({ page: mockPage }), useLoaderData: () => { throw new Error('client must not use loader'); } }));
jest.mock('@/components/seo/LazyInstantSEO', () => ({ __esModule: true, default: (props: unknown) => { mockHead(props); return null; } }));

it('no SSR marker on invalid/out-of-range document never mounts the normal first-page query and links to a real first-page navigation', () => {
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  const renderCatalog = jest.fn(() => <div data-testid="normal-list" />);
  function Catalog() { return renderCatalog(); }
  act(() => root.render(<SearchCatalogLinksBoundary><Catalog /></SearchCatalogLinksBoundary>));
  expect(renderCatalog).not.toHaveBeenCalled();
  expect(container.querySelector('[data-testid="search-catalog-unavailable"] a')?.getAttribute('href')).toBe('/search');
  expect(mockHead).toHaveBeenLastCalledWith(expect.objectContaining({ robots: 'noindex, nofollow', canonical: expect.stringMatching(/\/search$/) }));
  mockPage = ['2', '3'];
  act(() => root.render(<SearchCatalogLinksBoundary><Catalog /></SearchCatalogLinksBoundary>));
  expect(renderCatalog).not.toHaveBeenCalled();
  mockPage = undefined;
  act(() => root.render(<SearchCatalogLinksBoundary><Catalog /></SearchCatalogLinksBoundary>));
  expect(renderCatalog).toHaveBeenCalled();
  act(() => root.unmount()); container.remove();
});
