import React, { useLayoutEffect, useRef, useState } from 'react'
import { Text, TextInput, View } from 'react-native'
import Button from '@/components/ui/Button'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { FilterGroupOptionSlot } from '../ModernFilters'

const { spacing, typography, radii } = DESIGN_TOKENS

function normalizeCountrySearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .replace(/[-‐‑–—_.,;:!?'’"«»()/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

type OptionProps = Parameters<FilterGroupOptionSlot>[0] & {
  isLoading: boolean
}

export default function CountrySearchOptions({ isLoading, options, render }: OptionProps) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [query, setQuery] = useState('')
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const restoreFocus = useRef(false)
  useLayoutEffect(() => {
    if (query || !restoreFocus.current) return
    restoreFocus.current = false
    const input = inputRef.current
    if (typeof HTMLElement !== 'undefined' && input instanceof HTMLElement) {
      input.focus({ preventScroll: true })
    } else {
      input?.focus()
    }
  }, [query])

  const normalized = normalizeCountrySearch(query)
  const filtered = normalized
    ? options.filter(({ name }) => normalizeCountrySearch(name).includes(normalized))
    : options

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.xs }}>
        <TextInput
          ref={inputRef}
          testID="filter-country-search"
          value={query}
          onChangeText={setQuery}
          accessibilityLabel={t('sharedStatic:catalog.countrySearch')}
          placeholder={t('sharedStatic:catalog.countrySearch')}
          placeholderTextColor={colors.textMuted}
          style={{
            minHeight: 40, flex: 1, minWidth: 0, paddingHorizontal: spacing.sm,
            borderWidth: 1, borderColor: colors.border, borderRadius: radii.md,
            color: colors.primaryText, fontSize: Math.max(Number(typography.sizes.sm) || 0, 16),
          }}
          autoCorrect={false}
          maxLength={100}
        />
        {query.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            label={t('map:screens.tabs.PlacesScreen.ochistit_poisk_4f31e8e9')}
            onPress={() => {
              restoreFocus.current = true
              setQuery('')
            }}
          />
        )}
      </View>
      {!isLoading && filtered.length === 0 ? (
        <Text style={{ color: colors.textSecondary, paddingVertical: spacing.xs, fontSize: typography.sizes.sm }} accessibilityLiveRegion="polite">
          {t('sharedStatic:catalog.countrySearchEmpty')}
        </Text>
      ) : null}
      {render(filtered)}
    </>
  )
}
