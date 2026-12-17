import { Platform } from 'react-native'

import { readHomeSearchQuery, rememberHomeHeroSearch, writeHomeSearchQuery } from '@/utils/homeSearchQuery'

describe('homeSearchQuery', () => {
  const previousPlatform = Platform.OS

  beforeEach(() => {
    Platform.OS = 'web'
    window.sessionStorage.clear()
  })

  afterEach(() => {
    Platform.OS = previousPlatform
    window.sessionStorage.clear()
  })

  it('stores the trimmed query for this tab and reads it back', () => {
    expect(rememberHomeHeroSearch('  Wieliczka  ')).toBe('/search?search=Wieliczka')
    expect(readHomeSearchQuery()).toBe('Wieliczka')
  })

  it('encodes the query and clears it when the submit is empty', () => {
    rememberHomeHeroSearch('Wieliczka & соль')
    expect(readHomeSearchQuery()).toBe('Wieliczka & соль')
    expect(rememberHomeHeroSearch('   ')).toBe('/search')
    expect(readHomeSearchQuery()).toBe('')
  })

  it('drops the key when the submitted query is empty', () => {
    writeHomeSearchQuery('Wieliczka')
    writeHomeSearchQuery('   ')
    expect(readHomeSearchQuery()).toBe('')
    expect(window.sessionStorage.getItem('metravel.homeSearchQuery.v1')).toBeNull()
  })

  it('stays empty when the platform is not web', () => {
    Platform.OS = 'ios'
    writeHomeSearchQuery('Wieliczka')
    expect(readHomeSearchQuery()).toBe('')
  })

  it('stays empty when sessionStorage throws', () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('private mode')
    })
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('private mode')
    })
    expect(() => writeHomeSearchQuery('Wieliczka')).not.toThrow()
    expect(readHomeSearchQuery()).toBe('')
  })
})
