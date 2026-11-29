// components/home/homeHeroStyles/sliderNavStyles.ts
import { Platform } from 'react-native'

import type { HeroStyleContext } from './context'

export const createSliderNavStyles = (ctx: HeroStyleContext) => {
  const {
    showSideSlider,
  } = ctx

  return {
    sliderNav: {
      position: 'absolute' as const,
      top: '50%',
      left: 0,
      right: 0,
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 2,
      ...Platform.select({
        web: { transform: 'translateY(-50%)', pointerEvents: 'none' as const },
      }),
    },
    // D-010: transparent 44×44 hit-area wrapper (web only). The actual visible circle
    // is the inner sliderNavBtn View; this outer element just provides the ≥44px tap zone.
    sliderNavBtnHitArea: {
      width: 44,
      height: 44,
      borderRadius: 999,
      backgroundColor: 'transparent' as const,
      justifyContent: 'center',
      alignItems: 'center',
      ...Platform.select({
        web: { cursor: 'pointer', pointerEvents: 'auto' } as any,
      }),
    },
    sliderNavBtn: {
      width: showSideSlider ? 24 : 40,
      height: showSideSlider ? 24 : 40,
      borderRadius: showSideSlider ? 12 : 20,
      backgroundColor: 'rgba(248,241,231,0.06)',
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: 'rgba(248,240,228,0.14)',
      ...Platform.select({
        web: {
          transition:
            'background-color 0.18s ease, border-color 0.18s ease, transform 0.18s ease',
          backdropFilter: 'blur(10px)',
          WebkitBackdropFilter: 'blur(10px)',
          pointerEvents: 'none', // presentational only when inside hit-area wrapper
        } as any,
      }),
    },
    sliderNavBtnHover: {
      backgroundColor: 'rgba(248,241,231,0.1)',
      borderColor: 'rgba(248,240,228,0.2)',
      ...Platform.select({ web: { transform: 'scale(1.02)' } as any }),
    },
    // Счётчик слайдов: плашка в правом верхнем углу кадра, тёмная подложка
    // держит контраст на светлом небе.
    sliderCounter: {
      position: 'absolute' as const,
      top: showSideSlider ? 8 : 12,
      right: showSideSlider ? 8 : 12,
      zIndex: 3,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: 'rgba(12,10,8,0.45)',
      fontSize: 11,
      fontWeight: '600' as const,
      lineHeight: 14,
      textAlign: 'center' as const,
      fontVariant: ['tabular-nums'] as const,
      pointerEvents: 'none' as const,
    },



  } as const
}
