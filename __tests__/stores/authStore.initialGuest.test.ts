import { isInitialGuestVerification, resetAuthStoreForTests, useAuthStore } from '@/stores/authStore'
import { beginAuthPublication, holdAuthCredentialWrite, isAuthTransitionBlocked, noteAuthOwnerLeft } from '@/utils/authTransition'

describe('guest window during cold-start verification', () => {
  beforeEach(resetAuthStoreForTests)
  afterEach(resetAuthStoreForTests)

  it('exists only within the first verification, without opening ordinary commands', () => {
    expect(isInitialGuestVerification()).toBe(false)
    const probe = beginAuthPublication('verification')!
    expect(isInitialGuestVerification()).toBe(true)
    expect(isAuthTransitionBlocked()).toBe(true)
    probe.finish(true)
    expect(isInitialGuestVerification()).toBe(false)
    beginAuthPublication('verification')
    expect(isInitialGuestVerification()).toBe(false)
  })

  it.each([{ authReady: true }, { isAuthenticated: true }, { userId: '7' }])(
    'checks the underlying owner even when the facade masks %p', state => {
      useAuthStore.setState(state)
      beginAuthPublication('verification')
      expect(useAuthStore.getState()).toMatchObject({ authReady: false, isAuthenticated: false, userId: null })
      expect(isInitialGuestVerification()).toBe(false)
    },
  )

  it('never applies to issuance, a failed proof or a later retry', () => {
    const login = beginAuthPublication('issuance')!
    expect(isInitialGuestVerification()).toBe(false)
    login.finish(false)
    beginAuthPublication('verification')
    expect(isInitialGuestVerification()).toBe(false)
  })

  it('closes immediately when proof becomes unavailable', () => {
    const probe = beginAuthPublication('verification')!
    probe.markVerificationUnavailable()
    expect(isInitialGuestVerification()).toBe(false)
    probe.finish(false)
    beginAuthPublication('verification')
    expect(isInitialGuestVerification()).toBe(false)
  })

  it.each(['before', 'during'])('rejects a credential write %s verification even after release', when => {
    if (when === 'during') beginAuthPublication('verification')
    const release = holdAuthCredentialWrite()
    if (when === 'before') beginAuthPublication('verification')
    expect(isInitialGuestVerification()).toBe(false)
    release(true)
    expect(isInitialGuestVerification()).toBe(false)
  })

  it('rejects verification after an owner change', () => {
    noteAuthOwnerLeft()
    beginAuthPublication('verification')
    expect(isInitialGuestVerification()).toBe(false)
  })
})
