import { getOnlyHost } from '@/__tests__/helpers/hostQueries'
// __tests__/achievements/PeerBadgePickerSheet.test.tsx
// Render tests for components/achievements/PeerBadgePickerSheet.tsx
//
// Стратегия: Modal в setup.ts мокается как View-wrapper (visible=false → null),
// хуки usePeerBadgeCatalog / useGrantPeerBadge мокаются через
// jest.mock('@/hooks/useAchievementsApi').

import React from 'react'
import { render, fireEvent, waitFor } from '@testing-library/react-native'
import type { PeerBadge, PeerBadgeReceived } from '@/api/achievements'
import { showToast } from '@/utils/toast'

jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }))
jest.mock('@/components/ui/ModalToastHost', () => () => null)

// expo-linear-gradient
jest.mock('expo-linear-gradient', () => {
  const React = require('react')
  const { View } = require('react-native')
  return {
    LinearGradient: ({ children, ...props }: any) =>
      React.createElement(View, { testID: 'linear-gradient', ...props }, children),
  }
})

// DESIGN_TOKENS
jest.mock('@/constants/designSystem', () => ({
  ...jest.requireActual('@/constants/designSystem'),
  DESIGN_TOKENS: {
    ...jest.requireActual('@/constants/designSystem').DESIGN_TOKENS,
    spacing: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 40 },
    typography: { sizes: { xs: 12, sm: 14, md: 16, lg: 18 } },
    radii: { xl: 16 },
  },
}))

// ImageCardMedia
jest.mock('@/components/ui/ImageCardMedia', () => {
  const React = require('react')
  const { View } = require('react-native')
  return function MockImageCardMedia({ alt, ...props }: any) {
    return React.createElement(View, { testID: 'image-card-media', accessibilityLabel: alt, ...props })
  }
})

// Hooks — мокаем целиком
const mockMutate = jest.fn().mockResolvedValue(undefined)
const mockRefetch = jest.fn()

jest.mock('@/hooks/useAchievementsApi', () => ({
  usePeerBadgeCatalog: jest.fn(),
  useGrantPeerBadge: jest.fn(),
}))

import { usePeerBadgeCatalog, useGrantPeerBadge } from '@/hooks/useAchievementsApi'
import PeerBadgePickerSheet from '@/components/achievements/PeerBadgePickerSheet'

const mockUsePeerBadgeCatalog = usePeerBadgeCatalog as jest.MockedFunction<typeof usePeerBadgeCatalog>
const mockUseGrantPeerBadge = useGrantPeerBadge as jest.MockedFunction<typeof useGrantPeerBadge>

// ── fixtures ────────────────────────────────────────────────────────────────

const makePeerBadge = (overrides: Partial<PeerBadge> = {}): PeerBadge => ({
  id: 101,
  slug: 'favorite-author',
  name: 'Любимый автор',
  description: 'Один из ваших любимых авторов',
  categorySlug: 'community',
  categoryName: 'От сообщества',
  tier: 'gold',
  imageUrl: null,
  points: 0,
  isSecret: false,
  order: 101,
  target: 'user',
  ...overrides,
})

const makeCatalog = (): PeerBadge[] => [
  makePeerBadge({ id: 101, slug: 'favorite-author', name: 'Любимый автор', target: 'user' }),
  makePeerBadge({ id: 102, slug: 'inspired-me', name: 'Вдохновил меня', target: 'user' }),
  makePeerBadge({ id: 111, slug: 'best-article', name: 'Лучшая статья', target: 'travel' }),
  makePeerBadge({ id: 112, slug: 'best-photos', name: 'Лучшие фото', target: 'travel' }),
]

const makeReceived = (
  badge: PeerBadge,
  count: number,
  grantedByMe: boolean,
): PeerBadgeReceived => ({ badge, count, grantedByMe })

const defaultProps = {
  onClose: jest.fn(),
  target: 'user' as const,
  received: [] as PeerBadgeReceived[],
}

// ── setup helpers ────────────────────────────────────────────────────────────

const setupHooks = (catalogData: PeerBadge[] | undefined, isLoading = false) => {
  mockUsePeerBadgeCatalog.mockReturnValue({
    data: catalogData,
    isLoading,
    error: null,
    isError: false,
    isSuccess: !isLoading,
    isFetching: false,
    refetch: mockRefetch,
  } as any)
  mockUseGrantPeerBadge.mockReturnValue({
    mutateAsync: mockMutate,
    mutate: mockMutate,
    isPending: false,
  } as any)
}

// ── visible=false ────────────────────────────────────────────────────────────

describe('PeerBadgePickerSheet — visible=false', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    setupHooks(makeCatalog())
  })

  it('renders nothing when visible=false', async () => {
    const { queryByText } = await render(
      <PeerBadgePickerSheet {...defaultProps} visible={false} />,
    )
    expect(queryByText('Наградить автора')).toBeNull()
    expect(queryByText('Любимый автор')).toBeNull()
  })
})

// ── visible=true, target filtering ──────────────────────────────────────────

describe('PeerBadgePickerSheet — visible=true, target filtering', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    setupHooks(makeCatalog())
  })

  it('shows only user-targeted badges when target="user"', async () => {
    const { getByText, queryByText } = await render(
      <PeerBadgePickerSheet {...defaultProps} visible target="user" />,
    )
    expect(getByText('Любимый автор')).toBeTruthy()
    expect(getByText('Вдохновил меня')).toBeTruthy()
    // travel-targeted should not appear
    expect(queryByText('Лучшая статья')).toBeNull()
    expect(queryByText('Лучшие фото')).toBeNull()
  })

  it('shows only travel-targeted badges when target="travel"', async () => {
    const { getByText, queryByText } = await render(
      <PeerBadgePickerSheet {...defaultProps} visible target="travel" />,
    )
    expect(getByText('Лучшая статья')).toBeTruthy()
    expect(getByText('Лучшие фото')).toBeTruthy()
    expect(queryByText('Любимый автор')).toBeNull()
    expect(queryByText('Вдохновил меня')).toBeNull()
  })

  it('renders no options when catalog is empty', async () => {
    setupHooks([])
    const { queryByText } = await render(
      <PeerBadgePickerSheet {...defaultProps} visible target="user" />,
    )
    expect(queryByText('Любимый автор')).toBeNull()
  })

  it('renders no options when catalog is undefined (loading)', async () => {
    setupHooks(undefined, false)
    const { queryByText } = await render(
      <PeerBadgePickerSheet {...defaultProps} visible target="user" />,
    )
    expect(queryByText('Любимый автор')).toBeNull()
  })

  it('shows a catalog error and retry instead of disguising the failure as an empty catalog', async () => {
    mockUsePeerBadgeCatalog.mockReturnValue({
      data: makeCatalog(), isLoading: false, isError: true, isFetching: false,
      refetch: mockRefetch,
    } as ReturnType<typeof usePeerBadgeCatalog>)
    const screen = await render(<PeerBadgePickerSheet {...defaultProps} visible />)
    expect(screen.getByTestId('peer-badge-catalog-error')).toBeTruthy()
    expect(screen.queryByText('Нет доступных наград')).toBeNull()
    expect(screen.queryByText('Любимый автор')).toBeNull()
    await fireEvent.press(screen.getByTestId('peer-badge-catalog-retry'))
    expect(mockRefetch).toHaveBeenCalledTimes(1)
    expect(mockMutate).not.toHaveBeenCalled()
  })
})

// ── "Выдать" / "Выдано" по grantedByMe ──────────────────────────────────────

describe('PeerBadgePickerSheet — Выдать/Выдано toggle text', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    setupHooks(makeCatalog())
  })

  it('shows "Выдать" for badge not yet granted', async () => {
    const { getAllByText } = await render(
      <PeerBadgePickerSheet {...defaultProps} visible target="user" received={[]} />,
    )
    const buttons = getAllByText('Выдать')
    expect(buttons.length).toBeGreaterThan(0)
  })

  it('shows "Выдано" for badge already granted by me', async () => {
    const catalog = makeCatalog()
    const received = [makeReceived(catalog[0], 3, true)]

    const { getByText } = await render(
      <PeerBadgePickerSheet
        {...defaultProps}
        visible
        target="user"
        received={received}
      />,
    )
    expect(getByText('Выдано')).toBeTruthy()
  })

  it('shows "Выдать" for badge received by others but not by me (grantedByMe=false)', async () => {
    const catalog = makeCatalog()
    const received = [makeReceived(catalog[0], 5, false)]

    const { getAllByText } = await render(
      <PeerBadgePickerSheet
        {...defaultProps}
        visible
        target="user"
        received={received}
      />,
    )
    const giveButtons = getAllByText('Выдать')
    expect(giveButtons.length).toBeGreaterThan(0)
  })
})

// ── тап по опции вызывает mutate ──────────────────────────────────────────────

describe('PeerBadgePickerSheet — tap calls mutate', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    setupHooks(makeCatalog())
  })

  it('calls grant.mutate with badgeSlug and recipientId when user-target option tapped', async () => {
    const { getByLabelText } = await render(
      <PeerBadgePickerSheet
        {...defaultProps}
        visible
        target="user"
        recipientId={42}
        received={[]}
      />,
    )
    await fireEvent.press(getByLabelText(/Выдать значок «Любимый автор»/))
    expect(mockMutate).toHaveBeenCalledWith(
      expect.objectContaining({ badgeSlug: 'favorite-author', recipientId: 42 }),
    )
  })

  it('calls grant.mutate with travelId when travel-target option tapped', async () => {
    const { getByLabelText } = await render(
      <PeerBadgePickerSheet
        {...defaultProps}
        visible
        target="travel"
        travelId={99}
        received={[]}
      />,
    )
    await fireEvent.press(getByLabelText(/Выдать значок «Лучшая статья»/))
    expect(mockMutate).toHaveBeenCalledWith(
      expect.objectContaining({ badgeSlug: 'best-article', travelId: 99 }),
    )
  })

  it('reports a rejected grant as an error without a successful award toast', async () => {
    mockMutate.mockRejectedValueOnce(new Error('grant rejected'))
    const screen = await render(
      <PeerBadgePickerSheet {...defaultProps} visible target="user" recipientId={42} />,
    )
    await fireEvent.press(screen.getByLabelText(/Выдать значок «Любимый автор»/))
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' })))
    expect(showToast).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }))
    expect(screen.queryByText('Выдано')).toBeNull()
  })

  it('label changes to "Забрать" for already granted badge', async () => {
    const catalog = makeCatalog()
    const received = [makeReceived(catalog[0], 3, true)]

    const { getByLabelText } = await render(
      <PeerBadgePickerSheet
        {...defaultProps}
        visible
        target="user"
        recipientId={1}
        received={received}
      />,
    )
    // badge is granted → label should be "Забрать значок «...»"
    const el = getByLabelText(/Забрать значок «Любимый автор»/)
    expect(el).toBeTruthy()
    await fireEvent.press(el)
    expect(mockMutate).toHaveBeenCalledWith(
      expect.objectContaining({ badgeSlug: 'favorite-author' }),
    )
  })
})

// ── заголовок листа ───────────────────────────────────────────────────────────

describe('PeerBadgePickerSheet — heading', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    setupHooks(makeCatalog())
  })

  it('shows "Наградить автора" for user target by default', async () => {
    const { getByText } = await render(
      <PeerBadgePickerSheet {...defaultProps} visible target="user" />,
    )
    expect(getByText('Наградить автора')).toBeTruthy()
  })

  it('shows "Наградить путешествие" for travel target by default', async () => {
    const { getByText } = await render(
      <PeerBadgePickerSheet {...defaultProps} visible target="travel" />,
    )
    expect(getByText('Наградить путешествие')).toBeTruthy()
  })

  it('shows custom title when provided', async () => {
    const { getByText } = await render(
      <PeerBadgePickerSheet {...defaultProps} visible target="user" title="Выдать медаль" />,
    )
    expect(getByText('Выдать медаль')).toBeTruthy()
  })
})

// ── loading state ─────────────────────────────────────────────────────────────

describe('PeerBadgePickerSheet — loading', () => {
  it('shows ActivityIndicator while catalog is loading', async () => {
    jest.clearAllMocks()
    setupHooks(undefined, true)
    const { container } = await render(
      <PeerBadgePickerSheet {...defaultProps} visible target="user" />,
    )
    expect(getOnlyHost(container, node => node.type === 'ActivityIndicator')).toBeTruthy()
  })
})

describe('PeerBadgePickerSheet — empty catalog', () => {
  it('shows a clear empty state instead of a blank sheet', async () => {
    jest.clearAllMocks()
    setupHooks([], false)

    const { getByText } = await render(
      <PeerBadgePickerSheet {...defaultProps} visible target="travel" title="Наградить статью" />,
    )

    expect(getByText('Наградить статью')).toBeTruthy()
    expect(getByText('Нет доступных наград')).toBeTruthy()
  })
})

// #4237: награда за скрытое путешествие — сервер (#4232) отвечает 404.
describe('PeerBadgePickerSheet — скрытое путешествие', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    setupHooks(makeCatalog())
  })

  it('404 при награде статьи — «путешествие недоступно», а не общий сбой', async () => {
    mockMutate.mockRejectedValueOnce(Object.assign(new Error('Not found'), { status: 404 }))
    const screen = await render(
      <PeerBadgePickerSheet {...defaultProps} visible target="travel" recipientId={5} travelId={77} />,
    )

    await fireEvent.press(screen.getByText('Лучшая статья'))

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
        type: 'error',
        text1: 'Путешествие недоступно: его скрыли или сняли с публикации.',
      })),
    )
  })

  it('прочие отказы — прежний общий текст', async () => {
    mockMutate.mockRejectedValueOnce(Object.assign(new Error('boom'), { status: 500 }))
    const screen = await render(
      <PeerBadgePickerSheet {...defaultProps} visible target="travel" recipientId={5} travelId={77} />,
    )

    await fireEvent.press(screen.getByText('Лучшая статья'))

    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' })))
    expect((showToast as jest.Mock).mock.calls[0][0].text1).not.toMatch(/недоступно/)
  })
})
