import { useState, type ReactNode } from 'react'
import { Text, View } from 'react-native'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { translate as i18nT } from '@/i18n'
import { useAdventLocalDraft } from './useAdventLocalDraft'

/** Advent-only adapter. Shared games never opt into this local storage. */
export function AdventDraftChoice<T>({ draftKey, signature, empty, decode, hasProgress, children }: {
  draftKey: string
  signature: string
  empty: T
  decode: (raw: unknown) => T | null
  hasProgress: (value: T) => boolean
  children: (initial: T, onChange: (value: T) => void, clear: () => void) => ReactNode
}) {
  const draft = useAdventLocalDraft(draftKey, signature, empty, decode)
  const [continueChoice, setContinueChoice] = useState(false)
  if (!draft.ready) return <Text>{i18nT('adventStatic:game.draftLoading')}</Text>
  if (!continueChoice && hasProgress(draft.value)) {
    return (
      <View>
        <Text accessibilityLiveRegion="polite">{i18nT('adventStatic:game.draftFound')}</Text>
        <ButtonGroup>
          <Button variant="secondary" label={i18nT('adventStatic:game.draftReset')}
            onPress={() => { if (draft.save(empty)) setContinueChoice(true) }} testID="advent-draft-reset" />
          <Button variant="primary" label={i18nT('adventStatic:game.draftResume')}
            onPress={() => setContinueChoice(true)} testID="advent-draft-resume" />
        </ButtonGroup>
      </View>
    )
  }
  return <>{children(draft.value,
    value => { setContinueChoice(true); draft.save(value) },
    () => { draft.save(empty) })}</>
}
