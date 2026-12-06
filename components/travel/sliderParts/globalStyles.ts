/**
 * Global CSS styles for Slider component
 * Injected once on web platform
 */

export function injectSliderGlobalStyles() {
  if (typeof document === 'undefined') return;

  const STYLE_ID = 'slider-web-global-styles';
  if (document.getElementById(STYLE_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    /* Navigation button hover effects */
    [data-testid="slider-wrapper"]:hover [data-testid^="slider-arrow-"],
    [data-testid="slider-wrapper"] [data-testid^="slider-arrow-"]:focus-visible {
      opacity: 1 !important;
    }
    [data-testid="slider-wrapper"] [data-testid^="slider-arrow-"]:hover {
      background-color: rgba(0,0,0,0.5) !important;
      border-color: rgba(255,255,255,0.3) !important;
      transform: scale(1.08) !important;
    }
    [data-testid="slider-wrapper"] [data-testid^="slider-arrow-"]:active {
      transform: scale(0.95) !important;
    }
    @media (hover: none) {
      [data-testid="slider-wrapper"] [data-testid^="slider-arrow-"] {
        opacity: 1 !important;
      }
    }

    /* ✅ OPTIMIZATION: Pulse animation for loading placeholders */
    @keyframes sliderPulse {
      0%, 100% {
        opacity: 0.3;
      }
      50% {
        opacity: 0.15;
      }
    }

    /* Image loading fade-in animation */
    @keyframes sliderFadeIn {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
  `;
  document.head.appendChild(style);
}
