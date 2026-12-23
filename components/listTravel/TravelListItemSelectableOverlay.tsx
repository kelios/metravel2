import { Pressable, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { translate as i18nT } from '@/i18n'


type Props = {
  isWeb: boolean
  isSelected: boolean
  handlePress: () => void
  handleSelectableWebActivate: (event?: any, source?: 'click' | 'touch' | 'key') => void
  styles: Record<string, any>
  colors: {
    textOnPrimary: string
  }
}

export default function TravelListItemSelectableOverlay({
  isWeb,
  isSelected,
  handlePress,
  handleSelectableWebActivate,
  styles,
  colors,
}: Props) {
  const checkboxLabel = isSelected ? i18nT('travel:components.listTravel.TravelListItemSelectableOverlay.ubrat_iz_vybrannogo_de894210') : i18nT('travel:components.listTravel.TravelListItemSelectableOverlay.vybrat_c1d06133')

  return (
    <>
      {/* Полупрозрачный overlay поверх изображения при выборе */}
      {isSelected && (
        <View style={[styles.selectedOverlay, { pointerEvents: 'none' } as any]} />
      )}

      <View style={[styles.checkWrap, { pointerEvents: 'auto' }] as any}>
        {isWeb ? (
          <View
            {...({
              role: 'checkbox',
              'aria-checked': isSelected,
              'aria-label': checkboxLabel,
              tabIndex: 0,
              testID: 'selection-checkbox',
              onClick: (e: MouseEvent) => {
                handleSelectableWebActivate(e, 'click')
              },
              onTouchEnd: (e: TouchEvent) => {
                handleSelectableWebActivate(e, 'touch')
              },
              onKeyDown: (e: KeyboardEvent) => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                handleSelectableWebActivate(e, 'key')
              },
              onMouseDown: (e: MouseEvent) => e.stopPropagation?.(),
            } as any)}
            style={[styles.checkboxHitTarget ?? null, { cursor: 'pointer' } as any]}
          >
            <View style={[styles.selectionCheckboxGlyph, isSelected && styles.selectionCheckboxGlyphChecked]}>
              {isSelected && <Feather name="check" size={14} color={colors.textOnPrimary} />}
            </View>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={checkboxLabel}
            testID="selection-checkbox"
            style={styles.checkboxHitTarget}
            {...({ onPress: handlePress } as any)}
          >
            <View style={[styles.selectionCheckboxGlyph, isSelected && styles.selectionCheckboxGlyphChecked]}>
              {isSelected && <Feather name="check" size={14} color={colors.textOnPrimary} />}
            </View>
          </Pressable>
        )}
      </View>
    </>
  )
}
