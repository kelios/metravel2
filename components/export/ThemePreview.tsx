import { useId, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, Platform, Modal } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useThemedColors } from '@/hooks/useTheme';
import { usePdfPremium } from '@/hooks/usePdfPremium';
import { isPremiumTheme } from '@/services/pdf-export/themes/themeTiers';
import { translate as i18nT } from '@/i18n'
import { handleWebViewRadioGroupKeyDown } from '@/components/ui/SelectionGroup';

import type { PdfThemeName } from '@/services/pdf-export/themes/types';

export type { PdfThemeName } from '@/services/pdf-export/themes/types';

interface ThemeInfo {
  id: PdfThemeName;
  name: string;
  description: string;
  colors: {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
  };
  preview: {
    headerFont: string;
    bodyFont: string;
    style: 'modern' | 'classic' | 'playful' | 'elegant';
  };
}

export const THEME_CATALOG: Record<PdfThemeName, ThemeInfo> = {
  minimal: {
    id: 'minimal',
    get name() { return i18nT('export:components.export.ThemePreview.theme.minimal.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.minimal.description') },
    colors: {
      primary: 'rgb(26, 26, 26)',
      secondary: 'rgb(102, 102, 102)',
      accent: 'rgb(199, 134, 106)',
      background: 'rgb(245, 245, 247)',
    },
    preview: {
      headerFont: 'Inter',
      bodyFont: 'Inter',
      style: 'modern',
    },
  },
  light: {
    id: 'light',
    get name() { return i18nT('export:components.export.ThemePreview.theme.light.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.light.description') },
    colors: {
      primary: 'rgb(30, 41, 59)',
      secondary: 'rgb(100, 116, 139)',
      accent: 'rgb(126, 166, 199)',
      background: 'rgb(249, 251, 252)',
    },
    preview: {
      headerFont: 'Inter',
      bodyFont: 'Inter',
      style: 'modern',
    },
  },
  dark: {
    id: 'dark',
    get name() { return i18nT('export:components.export.ThemePreview.theme.dark.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.dark.description') },
    colors: {
      primary: 'rgb(241, 245, 249)',
      secondary: 'rgb(203, 213, 225)',
      accent: 'rgb(210, 180, 140)',
      background: 'rgb(15, 23, 42)',
    },
    preview: {
      headerFont: 'Montserrat',
      bodyFont: 'Open Sans',
      style: 'modern',
    },
  },
  'travel-magazine': {
    id: 'travel-magazine',
    get name() { return i18nT('export:components.export.ThemePreview.theme.travelMagazine.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.travelMagazine.description') },
    colors: {
      primary: 'rgb(26, 26, 26)',
      secondary: 'rgb(74, 74, 74)',
      accent: 'rgb(201, 141, 114)',
      background: 'rgb(255, 255, 255)',
    },
    preview: {
      headerFont: 'Playfair Display',
      bodyFont: 'Lato',
      style: 'elegant',
    },
  },
  classic: {
    id: 'classic',
    get name() { return i18nT('export:components.export.ThemePreview.theme.classic.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.classic.description') },
    colors: {
      primary: 'rgb(44, 24, 16)',
      secondary: 'rgb(90, 74, 66)',
      accent: 'rgb(139, 69, 19)',
      background: 'rgb(250, 248, 245)',
    },
    preview: {
      headerFont: 'Crimson Text',
      bodyFont: 'Crimson Text',
      style: 'classic',
    },
  },
  modern: {
    id: 'modern',
    get name() { return i18nT('export:components.export.ThemePreview.theme.modern.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.modern.description') },
    colors: {
      primary: 'rgb(24, 24, 27)',
      secondary: 'rgb(82, 82, 91)',
      accent: 'rgb(157, 143, 189)',
      background: 'rgb(255, 255, 255)',
    },
    preview: {
      headerFont: 'Poppins',
      bodyFont: 'Inter',
      style: 'modern',
    },
  },
  romantic: {
    id: 'romantic',
    get name() { return i18nT('export:components.export.ThemePreview.theme.romantic.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.romantic.description') },
    colors: {
      primary: 'rgb(74, 25, 66)',
      secondary: 'rgb(139, 90, 131)',
      accent: 'rgb(201, 149, 169)',
      background: 'rgb(253, 242, 248)',
    },
    preview: {
      headerFont: 'Cormorant Garamond',
      bodyFont: 'Lora',
      style: 'elegant',
    },
  },
  adventure: {
    id: 'adventure',
    get name() { return i18nT('export:components.export.ThemePreview.theme.adventure.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.adventure.description') },
    colors: {
      primary: 'rgb(26, 26, 26)',
      secondary: 'rgb(74, 74, 74)',
      accent: 'rgb(200, 143, 116)',
      background: 'rgb(255, 255, 255)',
    },
    preview: {
      headerFont: 'Oswald',
      bodyFont: 'Roboto',
      style: 'playful',
    },
  },
  'black-white': {
    id: 'black-white',
    get name() { return i18nT('export:components.export.ThemePreview.theme.blackWhite.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.blackWhite.description') },
    colors: {
      primary: 'rgb(0, 0, 0)',
      secondary: 'rgb(74, 74, 74)',
      accent: 'rgb(0, 0, 0)',
      background: 'rgb(255, 255, 255)',
    },
    preview: {
      headerFont: 'Libre Franklin',
      bodyFont: 'PT Serif',
      style: 'classic',
    },
  },
  sepia: {
    id: 'sepia',
    get name() { return i18nT('export:components.export.ThemePreview.theme.sepia.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.sepia.description') },
    colors: {
      primary: 'rgb(62, 39, 35)',
      secondary: 'rgb(109, 76, 65)',
      accent: 'rgb(141, 110, 99)',
      background: 'rgb(245, 241, 232)',
    },
    preview: {
      headerFont: 'Libre Franklin',
      bodyFont: 'PT Serif',
      style: 'classic',
    },
  },
  newspaper: {
    id: 'newspaper',
    get name() { return i18nT('export:components.export.ThemePreview.theme.newspaper.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.newspaper.description') },
    colors: {
      primary: 'rgb(26, 26, 26)',
      secondary: 'rgb(74, 74, 74)',
      accent: 'rgb(185, 122, 122)',
      background: 'rgb(250, 250, 247)',
    },
    preview: {
      headerFont: 'Libre Franklin',
      bodyFont: 'PT Serif',
      style: 'modern',
    },
  },
  ocean: {
    id: 'ocean',
    get name() { return i18nT('export:components.export.ThemePreview.theme.ocean.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.ocean.description') },
    colors: {
      primary: 'rgb(12, 27, 42)',
      secondary: 'rgb(91, 122, 149)',
      accent: 'rgb(46, 139, 158)',
      background: 'rgb(240, 247, 250)',
    },
    preview: {
      headerFont: 'DM Sans',
      bodyFont: 'Source Sans 3',
      style: 'modern',
    },
  },
  forest: {
    id: 'forest',
    get name() { return i18nT('export:components.export.ThemePreview.theme.forest.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.forest.description') },
    colors: {
      primary: 'rgb(26, 46, 26)',
      secondary: 'rgb(90, 122, 90)',
      accent: 'rgb(74, 140, 92)',
      background: 'rgb(244, 248, 242)',
    },
    preview: {
      headerFont: 'Merriweather',
      bodyFont: 'Source Serif 4',
      style: 'classic',
    },
  },
  sunset: {
    id: 'sunset',
    get name() { return i18nT('export:components.export.ThemePreview.theme.sunset.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.sunset.description') },
    colors: {
      primary: 'rgb(45, 27, 20)',
      secondary: 'rgb(140, 107, 94)',
      accent: 'rgb(224, 120, 64)',
      background: 'rgb(254, 247, 240)',
    },
    preview: {
      headerFont: 'Outfit',
      bodyFont: 'Nunito',
      style: 'playful',
    },
  },
  nordic: {
    id: 'nordic',
    get name() { return i18nT('export:components.export.ThemePreview.theme.nordic.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.nordic.description') },
    colors: {
      primary: 'rgb(28, 37, 51)',
      secondary: 'rgb(122, 138, 158)',
      accent: 'rgb(107, 138, 173)',
      background: 'rgb(245, 247, 250)',
    },
    preview: {
      headerFont: 'Inter',
      bodyFont: 'Inter',
      style: 'modern',
    },
  },
  retro: {
    id: 'retro',
    get name() { return i18nT('export:components.export.ThemePreview.theme.retro.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.retro.description') },
    colors: {
      primary: 'rgb(42, 31, 20)',
      secondary: 'rgb(138, 114, 96)',
      accent: 'rgb(196, 132, 60)',
      background: 'rgb(248, 243, 236)',
    },
    preview: {
      headerFont: 'Playfair Display',
      bodyFont: 'Libre Baskerville',
      style: 'elegant',
    },
  },
  tropical: {
    id: 'tropical',
    get name() { return i18nT('export:components.export.ThemePreview.theme.tropical.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.tropical.description') },
    colors: {
      primary: 'rgb(26, 42, 36)',
      secondary: 'rgb(90, 122, 110)',
      accent: 'rgb(232, 87, 122)',
      background: 'rgb(242, 250, 246)',
    },
    preview: {
      headerFont: 'Poppins',
      bodyFont: 'Nunito',
      style: 'playful',
    },
  },
  illustrated: {
    id: 'illustrated',
    get name() { return i18nT('export:services.pdfExport.theme.illustrated.displayName') },
    get description() { return i18nT('export:services.pdfExport.theme.illustrated.description') },
    colors: {
      primary: '#2d2d2d',
      secondary: '#5a5a5a',
      accent: '#d4a574',
      background: '#fffef9',
    },
    preview: {
      headerFont: 'Comfortaa',
      bodyFont: 'Nunito',
      style: 'playful',
    },
  },
  'editorial-luxe': {
    id: 'editorial-luxe',
    get name() { return i18nT('export:components.export.ThemePreview.theme.editorialLuxe.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.editorialLuxe.description') },
    colors: {
      primary: 'rgb(33, 29, 24)',
      secondary: 'rgb(74, 68, 60)',
      accent: 'rgb(176, 141, 87)',
      background: 'rgb(246, 241, 231)',
    },
    preview: {
      headerFont: 'Cormorant Garamond',
      bodyFont: 'Source Serif 4',
      style: 'elegant',
    },
  },
  watercolor: {
    id: 'watercolor',
    get name() { return i18nT('export:components.export.ThemePreview.theme.watercolor.name') },
    get description() { return i18nT('export:components.export.ThemePreview.theme.watercolor.description') },
    colors: {
      primary: 'rgb(58, 64, 70)',
      secondary: 'rgb(92, 101, 109)',
      accent: 'rgb(90, 154, 160)',
      background: 'rgb(251, 249, 244)',
    },
    preview: {
      headerFont: 'Caveat',
      bodyFont: 'Nunito',
      style: 'playful',
    },
  },
};

interface ThemePreviewProps {
  selectedTheme: PdfThemeName;
  onThemeSelect: (theme: PdfThemeName) => void;
  compact?: boolean;
}

export default function ThemePreview({
  selectedTheme,
  onThemeSelect,
  compact = false,
}: ThemePreviewProps) {
  const colors = useThemedColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const themes = Object.values(THEME_CATALOG);
  const { isPremium, requireUnlock, trackPaywallView } = usePdfPremium();
  const [paywallTheme, setPaywallTheme] = useState<ThemeInfo | null>(null);
  const titleId = useId();
  const title = i18nT('export:components.export.ThemePreview.vyberite_temu_oformleniya_7aab6079');
  const isLocked = (theme: ThemeInfo) => !isPremium && isPremiumTheme(theme.id);
  const tabStop = themes.find((theme) => theme.id === selectedTheme && !isLocked(theme))
    ?? themes.find((theme) => !isLocked(theme));

  const handleSelect = (theme: ThemeInfo) => {
    if (isLocked(theme)) {
      trackPaywallView(theme.id);
      setPaywallTheme(theme);
      return;
    }
    onThemeSelect(theme.id);
  };

  return (
    <View style={styles.container}>
      <Text nativeID={titleId} style={styles.sectionTitle}>{title}</Text>
      <View
        accessibilityRole="radiogroup"
        {...(Platform.OS === 'web'
          ? { role: 'radiogroup' as const, 'aria-labelledby': titleId, onKeyDown: handleWebViewRadioGroupKeyDown }
          : { accessibilityLabel: title })}
      >
        <ScrollView
          horizontal={compact}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={compact ? styles.horizontalScroll : styles.gridContainer}
        >
          {themes.map((theme) => (
            <ThemeCard
              key={theme.id}
              theme={theme}
              isSelected={selectedTheme === theme.id}
              isLocked={isLocked(theme)}
              isTabStop={theme === tabStop}
              onSelect={() => handleSelect(theme)}
              compact={compact}
              styles={styles}
            />
          ))}
        </ScrollView>
      </View>

      <PaywallSheet
        theme={paywallTheme}
        styles={styles}
        onClose={() => setPaywallTheme(null)}
        onUnlock={(name) => {
          requireUnlock(name);
          setPaywallTheme(null);
        }}
      />
    </View>
  );
}

interface PaywallSheetProps {
  theme: ThemeInfo | null;
  styles: ReturnType<typeof createStyles>;
  onClose: () => void;
  onUnlock: (name: PdfThemeName) => void;
}

function PaywallSheet({ theme, styles, onClose, onUnlock }: PaywallSheetProps) {
  return (
    <Modal
      visible={theme !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.paywallRoot}>
        <Pressable
          style={styles.paywallBackdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={i18nT('common:action.close')}
          testID="theme-paywall-backdrop"
        />
        <View style={styles.paywallCard} testID="theme-paywall-panel">
          <View style={styles.paywallIcon}>
            <Feather name="lock" size={22} color={styles.paywallIconGlyph.color} />
          </View>
          <Text style={styles.paywallTitle}>{i18nT('export:components.export.ThemePreview.premium_shablon_95830281')}</Text>
          <Text style={styles.paywallSubtitle}>
            {theme
              ? i18nT('export:components.export.ThemePreview.tema_value1_dostupna_v_premium_versii_knigi_fe088940', { value1: theme.name })
              : i18nT('export:components.export.ThemePreview.eta_tema_dostupna_v_premium_versii_knigi_57c65b28')}
          </Text>
          <Pressable
            style={styles.paywallCta}
            onPress={() => theme && onUnlock(theme.id)}
            accessibilityRole="button"
          >
            <Text style={styles.paywallCtaText}>{i18nT('export:components.export.ThemePreview.otkryt_premium_252532ee')}</Text>
          </Pressable>
          <Pressable style={styles.paywallDismiss} onPress={onClose} accessibilityRole="button">
            <Text style={styles.paywallDismissText}>{i18nT('export:components.export.ThemePreview.ne_seychas_0537f0db')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

interface ThemeCardProps {
  theme: ThemeInfo;
  isSelected: boolean;
  isLocked: boolean;
  isTabStop: boolean;
  onSelect: () => void;
  compact: boolean;
  styles: ReturnType<typeof createStyles>;
}

function ThemeCard({ theme, isSelected, isLocked, isTabStop, onSelect, compact, styles }: ThemeCardProps) {
  // Locked options are intentional paywall buttons, not selectable radios.
  const premiumHint = isLocked
    ? i18nT('export:components.export.ThemePreview.premium_shablon_95830281')
    : undefined;
  return (
    <Pressable
      style={[
        styles.themeCard,
        compact && styles.themeCardCompact,
        isSelected && styles.themeCardSelected,
      ]}
      onPress={onSelect}
      accessibilityRole={isLocked ? 'button' : 'radio'}
      accessibilityLabel={premiumHint ? `${theme.name} — ${premiumHint}` : theme.name}
      accessibilityState={isLocked ? undefined : { checked: isSelected }}
      {...(Platform.OS === 'web' && !isLocked ? { 'aria-checked': isSelected, tabIndex: isTabStop ? 0 : -1 } : {})}
    >
      {/* Миниатюра темы */}
      <View style={[styles.thumbnail, { backgroundColor: theme.colors.background }]}>
        <View style={styles.thumbnailContent}>
          {/* Заголовок */}
          <View
            style={[
              styles.thumbnailHeader,
              { backgroundColor: theme.colors.primary, borderColor: theme.colors.accent },
            ]}
          />
          {/* Текстовые блоки */}
          <View style={styles.thumbnailBody}>
            <View style={[styles.thumbnailLine, { backgroundColor: theme.colors.secondary }]} />
            <View
              style={[
                styles.thumbnailLine,
                styles.thumbnailLineShort,
                { backgroundColor: theme.colors.secondary },
              ]}
            />
          </View>
          {/* Акцентный элемент */}
          <View
            style={[
              styles.thumbnailAccent,
              { backgroundColor: theme.colors.accent },
            ]}
          />
        </View>
      </View>

      {/* Информация о теме */}
      <View style={styles.themeInfo}>
        <Text style={styles.themeName} numberOfLines={2}>
          {theme.name}
        </Text>
        {!compact && (
          <Text style={styles.themeDescription} numberOfLines={2}>
            {theme.description}
          </Text>
        )}
        
        {/* Цветовая палитра */}
        <View style={styles.colorPalette}>
          <View style={[styles.colorDot, { backgroundColor: theme.colors.primary }]} />
          <View style={[styles.colorDot, { backgroundColor: theme.colors.accent }]} />
          <View style={[styles.colorDot, { backgroundColor: theme.colors.secondary }]} />
        </View>

        {/* Шрифты */}
        {!compact && (
          <Text style={styles.fontInfo}>
            {theme.preview.headerFont} / {theme.preview.bodyFont}
          </Text>
        )}
      </View>

      {/* Индикатор выбора */}
      {isSelected && !isLocked && (
        <View style={styles.selectedBadge}>
          <Feather name="check" size={16} color={styles.selectedBadgeText.color} />
        </View>
      )}

      {/* Замок премиум-темы */}
      {isLocked && (
        <View style={styles.lockBadge}>
          <Feather name="lock" size={14} color={styles.lockBadgeGlyph.color} />
        </View>
      )}
    </Pressable>
  );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
  container: {
    paddingVertical: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 16,
    paddingHorizontal: 16,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 8,
  },
  horizontalScroll: {
    paddingHorizontal: 16,
    gap: 12,
  },
  themeCard: {
    width: '48%',
    marginHorizontal: '1%',
    marginBottom: 16,
    minHeight: 240,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border,
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: colors.boxShadows.card } as any)
      : { ...colors.shadows.medium }),
  },
  themeCardCompact: {
    width: 180,
    marginHorizontal: 0,
  },
  themeCardSelected: {
    borderColor: colors.primary,
    borderWidth: 3,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: colors.boxShadows.heavy } as any)
      : { ...colors.shadows.hover }),
  },
  thumbnail: {
    height: 140,
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  thumbnailContent: {
    flex: 1,
    justifyContent: 'space-between',
  },
  thumbnailHeader: {
    height: 24,
    borderRadius: 4,
    borderLeftWidth: 4,
  },
  thumbnailBody: {
    gap: 6,
  },
  thumbnailLine: {
    height: 8,
    borderRadius: 2,
    opacity: 0.6,
  },
  thumbnailLineShort: {
    width: '70%',
  },
  thumbnailAccent: {
    height: 16,
    width: 40,
    borderRadius: 8,
    alignSelf: 'flex-end',
  },
  themeInfo: {
    padding: 12,
  },
  themeName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 4,
    lineHeight: 20,
    minHeight: 40,
  },
  themeDescription: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 8,
    lineHeight: 16,
    minHeight: 32,
  },
  colorPalette: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 6,
  },
  colorDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  fontInfo: {
    fontSize: 10,
    color: colors.textTertiary,
    fontStyle: 'italic',
  },
  selectedBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: colors.boxShadows.medium } as any)
      : { ...colors.shadows.medium }),
  },
  selectedBadgeText: {
    color: colors.textOnPrimary,
    fontSize: 16,
    fontWeight: 'bold',
  },
  lockBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: colors.boxShadows.medium } as any)
      : { ...colors.shadows.medium }),
  },
  lockBadgeGlyph: {
    color: colors.textMuted,
  },
  paywallRoot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  paywallBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  paywallCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: colors.boxShadows.heavy } as any)
      : { ...colors.shadows.hover }),
  },
  paywallIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceMuted ?? colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  paywallIconGlyph: {
    color: colors.primaryText,
  },
  paywallTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 8,
    textAlign: 'center',
  },
  paywallSubtitle: {
    fontSize: 14,
    color: colors.textMuted,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 20,
  },
  paywallCta: {
    alignSelf: 'stretch',
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 8,
  },
  paywallCtaText: {
    color: colors.textOnPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  paywallDismiss: {
    paddingVertical: 8,
    alignItems: 'center',
  },
  paywallDismissText: {
    color: colors.textTertiary,
    fontSize: 13,
  },
});
