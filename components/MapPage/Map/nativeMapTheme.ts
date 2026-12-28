import { DESIGN_COLORS } from '@/constants/designSystem';
import type { ThemedColors } from '@/hooks/useTheme';
import { serializeForInlineScript } from '@/utils/webViewBridge';

export const withAlpha = (color: string, alpha: number) => {
  if (!color || color.startsWith('rgba') || color.startsWith('rgb')) {
    return color;
  }

  if (color.startsWith('#')) {
    const raw = color.replace('#', '');
    const hex = raw.length === 3 ? raw.split('').map((ch) => ch + ch).join('') : raw;
    const alphaHex = Math.round(alpha * 255).toString(16).padStart(2, '0');
    return `#${hex}${alphaHex}`;
  }

  return color;
};

// Only pass the tokens used by the document. The same projection initializes
// a new WebView and recolors an existing one.
export const nativeMapPalette = (colors: ThemedColors, shadow: string) => ({
  surface: colors.surface,
  text: colors.text,
  primary: colors.primary,
  textOnDark: colors.textOnDark,
  shadow,
  start: colors.success || colors.primary,
  warning: colors.warningDark || colors.warning,
  track: colors.accentDark || colors.accent || DESIGN_COLORS.travelPoint,
});

export const buildNativeThemeCommand = (colors: ThemedColors, shadow: string) =>
  `window.__metravelSetTheme && window.__metravelSetTheme(${serializeForInlineScript(nativeMapPalette(colors, shadow))})`;

// divIcons (including markers still in a cluster) inherit CSS variables. Canvas
// strokes need actual colors. Tag only theme-owned strokes, so a transfer or
// overlay with a coincidentally identical color keeps its own style.
export const NATIVE_MAP_THEME_SCRIPT = `
        function applyMapColors(colors) {
          Object.keys(colors).forEach(function(key) {
            document.documentElement.style.setProperty('--map-' + key, colors[key]);
          });
        }
        applyMapColors(mapTheme);
        window.__metravelSetTheme = function(colors) {
          if (Object.keys(mapTheme).every(function(key) { return colors[key] === mapTheme[key]; })) return;
          mapTheme = colors;
          applyMapColors(colors);
          map.eachLayer(function(layer) {
            var key = layer.options && layer.options.metravelStroke;
            if (key && layer.options.color !== colors[key]) layer.setStyle({ color: colors[key] });
          });
        };`;
