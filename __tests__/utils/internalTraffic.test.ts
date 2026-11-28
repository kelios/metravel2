import {
  SERVICE_ACCOUNT_USER_IDS,
  isInternalStaffIdentity,
  isInternalTestCampaign,
  isInternalTestCampaignHref,
} from '@/utils/internalTraffic'

const { EXCLUDED_USER_IDS } = require('@/scripts/quest-funnel')

describe('utils/internalTraffic (#3506)', () => {
  it('excludes the same service accounts as the server quest funnel', () => {
    expect([...SERVICE_ACCOUNT_USER_IDS]).toEqual(EXCLUDED_USER_IDS)
  })

  it.each([
    ['test', true],
    [' TEST ', true],
    ['latest', false],
    ['test2680', false],
    ['', false],
    [null, false],
  ])('utm_campaign %p is internal: %p', (campaign, expected) => {
    expect(isInternalTestCampaign(campaign)).toBe(expected)
  })

  it('reads utm_campaign from a landing URL and ignores malformed input', () => {
    expect(isInternalTestCampaignHref('https://metravel.by/?utm_source=instagram&utm_campaign=test')).toBe(true)
    expect(isInternalTestCampaignHref('https://metravel.by/?utm_source=test')).toBe(false)
    expect(isInternalTestCampaignHref('not a url')).toBe(false)
    expect(isInternalTestCampaignHref(undefined)).toBe(false)
  })

  it.each([
    [{ isAuthenticated: true, isSuperuser: true, userId: '1' }, true],
    [{ isAuthenticated: true, isSuperuser: false, userId: '120' }, true],
    [{ isAuthenticated: true, isSuperuser: false, userId: 120 }, true],
    [{ isAuthenticated: true, isSuperuser: false, userId: '7' }, false],
    [{ isAuthenticated: false, isSuperuser: true, userId: '1' }, false],
    [{ isAuthenticated: false, isSuperuser: false, userId: null }, false],
  ])('staff identity %j → %p', (identity, expected) => {
    expect(isInternalStaffIdentity(identity)).toBe(expected)
  })
})
