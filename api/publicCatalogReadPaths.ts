/** #5436: these catalogue GET/HEAD endpoints have an existing anonymous contract.
 * Caller must also explicitly select the public read transport. No detail/private
 * endpoint, identity-scoped marker, write, or arbitrary new path can opt in. */
const PUBLIC_CATALOG_PATHS = new Set([
  '/places/catalog/', '/places/catalog/category-groups/',
  '/public-trips/', '/travels/', '/travels/facets/', '/travels/random/',
  '/travels/popular/', '/travels/of-month/',
]);

export const allowsUnverifiedPublicRead = (url: string, method: string = 'GET'): boolean => {
  if (!['GET', 'HEAD'].includes(method.toUpperCase())) return false;
  try {
    const { pathname, searchParams } = new URL(url, 'https://local.invalid');
    return PUBLIC_CATALOG_PATHS.has(pathname.replace(/^\/api(?=\/)/, ''))
      && !searchParams.has('viewer') && !searchParams.has('include_match_reason');
  } catch { return false; }
};
