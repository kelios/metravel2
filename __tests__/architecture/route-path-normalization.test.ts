import { normalizeBreadcrumbPath, normalizeCanonicalPath, normalizeNavigationPath, normalizeNoQueryPath } from '@/utils/routePathNormalization'

describe('route path policy golden fixtures', () => {
  it.each<[string, string, string | null, string]>([
    ['/index/', '/', '/index/', '/index/'],
    ['/a//b/%2F?q=x#section', '/a//b/%2F', '/a//b/%2F', '/a//b/%2F?q=x#section'],
    ['/a/?q=%00', '/a', '/a/', '/a/?q=%00'],
    ['//', '', null, '//'],
    ['  /a #section', '/a', '/a', '/  /a #section'],
    ['https://elsewhere.example/x?y=z', 'https://elsewhere.example/x', null, 'https://elsewhere.example/x?y=z'],
    ['', '/', null, '/'],
    ['/Łódź/%20/', '/Łódź/%20', '/Łódź/%20/', '/Łódź/%20/'],
  ])('preserves distinct canonical, navigation and breadcrumb policies (%s)', (input, canonical, navigation, breadcrumb) => {
    expect(normalizeCanonicalPath(input)).toBe(canonical)
    expect(normalizeNavigationPath(input, 300)).toBe(navigation)
    expect(normalizeBreadcrumbPath(input)).toBe(breadcrumb)
  })

  it('strips query/hash without changing encoded data and caps history only', () => {
    expect(normalizeNoQueryPath('/a%3Fb%23c?hidden')).toBe('/a%3Fb%23c')
    expect(normalizeNavigationPath(42, 300)).toBeNull()
    expect(normalizeNavigationPath('/abcdef#private', 4)).toBe('/abc')
    expect(normalizeCanonicalPath('/abcdef#private')).toBe('/abcdef')
  })
})
