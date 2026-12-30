import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { ErrorState, createStyles } from '@/components/quests/questByIdChrome'
import { getThemedColors } from '@/constants/designSystem'
import { translate as i18nT } from '@/i18n'
import { beginAuthPublication } from '@/utils/authTransition'
import { flushQuestUpgradeDrafts, mergeQuestUpgradeDrafts, readQuestUpgradeDrafts } from '@/utils/questUpgradeDraft'
import { openQuestUpgrade } from '@/utils/questUpgradeAction'
import { QUEST_BUNDLE_DENIAL_PREFIX, withQuestBundleValidation } from '@/services/offline/questBundleDenial'

const questBundleDenialKey = (questId: string) => `${QUEST_BUNDLE_DENIAL_PREFIX}${encodeURIComponent(questId)}`;

jest.mock('@/utils/questUpgradeAction', () => ({ openQuestUpgrade: jest.fn() }))
const colors = getThemedColors(false)
const showUpgrade = (scope: string, questId?: string) => render(<ErrorState colors={colors} styles={createStyles(colors)} isFocused={false} onRetry={jest.fn()} upgradeRequired upgradeDraftScope={scope} upgradeQuestId={questId} />)
const original = AsyncStorage.setItem
const updateLabel = () => i18nT('quests:questUpgrade.update')

beforeEach(() => jest.clearAllMocks())

test('background update cannot leave until the current exact draft is saved', async () => {
  const scope = 'background-card__u540'
  const impl = jest.isMockFunction(original) ? original.getMockImplementation() : undefined
  const failure = jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('quota'))
  try {
    await expect(mergeQuestUpgradeDrafts(scope, new Map(), 'step', 'latest raw')).rejects.toThrow('quota')
    const screen = await showUpgrade(scope)
    await fireEvent.press(screen.getByText(updateLabel()))
    await waitFor(() => expect(screen.getByText(i18nT('quests:questUpgrade.draftSaveFailed'))).toBeTruthy())
    expect(openQuestUpgrade).not.toHaveBeenCalled()
    failure.mockRestore()
    if (impl && jest.isMockFunction(AsyncStorage.setItem)) AsyncStorage.setItem.mockImplementation(impl)
    await fireEvent.press(screen.getByText(updateLabel()))
    await waitFor(() => expect(openQuestUpgrade).toHaveBeenCalledTimes(1))
    expect((await readQuestUpgradeDrafts(scope)).get('step')).toBe('latest raw')
    expect(await readQuestUpgradeDrafts('background-card__u541')).toEqual(new Map())
  } finally {
    failure.mockRestore()
    if (impl && jest.isMockFunction(AsyncStorage.setItem)) AsyncStorage.setItem.mockImplementation(impl)
  }
})

test('a deferred upgrade click from an old A session cannot reload a new A session after ABA', async () => {
  const scope = 'aba-card__u540'
  const impl = jest.isMockFunction(original) ? original.getMockImplementation() : undefined
  let finish!: () => void
  const stored = jest.spyOn(AsyncStorage, 'setItem').mockImplementationOnce((key, val) => new Promise<void>((resolve, reject) => {
    finish = () => { Promise.resolve(impl ? impl(key, val) : original.call(AsyncStorage, key, val)).then(() => resolve(), reject) }
  }))
  try {
    const pending = mergeQuestUpgradeDrafts(scope, new Map(), 'step', 'old-A')
    const screen = await showUpgrade(scope)
    await waitFor(() => expect(finish).toEqual(expect.any(Function)))
    const pressed = fireEvent.press(screen.getByText(updateLabel()))
    await Promise.resolve()
    beginAuthPublication('issuance')!.finish(true)
    beginAuthPublication('issuance')!.finish(true)
    finish()
    await pending
    await pressed
    await act(async () => { await flushQuestUpgradeDrafts(scope) })
    expect(openQuestUpgrade).not.toHaveBeenCalled()
    expect((await readQuestUpgradeDrafts(scope)).get('step')).toBe('old-A')
    expect(await readQuestUpgradeDrafts('aba-card__u541')).toEqual(new Map())
  } finally {
    stored.mockRestore()
    if (impl && jest.isMockFunction(AsyncStorage.setItem)) AsyncStorage.setItem.mockImplementation(impl)
  }
})


test('upgrade retry reports marker persistence failure separately and never opens before durability', async () => {
  const questId = 'cache-card-quest'
  const scope = 'cache-card-quest__u540'
  await AsyncStorage.setItem(`quest-bundle:${questId}`, 'synthetic existing package')
  const impl = jest.isMockFunction(original) ? original.getMockImplementation() : undefined
  const failure = jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (key, value) => {
    if (key === questBundleDenialKey(questId) && JSON.parse(value).kind === 'denied') throw new Error('quota')
    if (impl) await impl(key, value)
  })
  try {
    await withQuestBundleValidation(questId, validation => validation.denied({ status: 426, data: { code: 'quest_client_upgrade_required', minimum_protocol: 2 } }))
    const screen = await showUpgrade(scope, questId)
    await fireEvent.press(screen.getByText(updateLabel()))
    await waitFor(() => expect(screen.getByText(i18nT('quests:questUpgrade.cacheValidationFailed'))).toBeTruthy())
    expect(openQuestUpgrade).not.toHaveBeenCalled()
    failure.mockRestore()
    if (impl && jest.isMockFunction(AsyncStorage.setItem)) AsyncStorage.setItem.mockImplementation(impl)
    await fireEvent.press(screen.getByText(updateLabel()))
    await waitFor(() => expect(openQuestUpgrade).toHaveBeenCalledTimes(1))
  } finally {
    failure.mockRestore()
    if (impl && jest.isMockFunction(AsyncStorage.setItem)) AsyncStorage.setItem.mockImplementation(impl)
  }
})
