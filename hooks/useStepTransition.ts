import { useEffect, useMemo, useRef } from 'react';
import { Animated } from 'react-native';

/**
 * ✅ ФАЗА 2: Анимации переходов между шагами
 * Hook для управления анимациями при переходе между шагами визарда
 */

export interface StepTransitionConfig {
  duration?: number;
  useNativeDriver?: boolean;
  fadeIn?: boolean;
  slideIn?: boolean;
}

const DEFAULT_CONFIG: StepTransitionConfig = {
  duration: 300,
  useNativeDriver: false,
  fadeIn: true,
  slideIn: true,
};

/**
 * Hook для анимации появления шага
 */
export function useStepTransition(config: StepTransitionConfig = {}) {
  const mergedConfig = { ...DEFAULT_CONFIG, ...config };

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    const animations: Animated.CompositeAnimation[] = [];

    if (mergedConfig.fadeIn) {
      animations.push(
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: mergedConfig.duration!,
          useNativeDriver: mergedConfig.useNativeDriver!,
        })
      );
    }

    if (mergedConfig.slideIn) {
      animations.push(
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: mergedConfig.duration!,
          useNativeDriver: mergedConfig.useNativeDriver!,
        })
      );
    }

    if (animations.length > 0) {
      Animated.parallel(animations).start();
    }

    return () => {
      // Cleanup если нужно
    };
  }, [fadeAnim, slideAnim, mergedConfig.duration, mergedConfig.fadeIn, mergedConfig.slideIn, mergedConfig.useNativeDriver]);

  return useMemo(() => ({
    fadeAnim,
    slideAnim,
    animatedStyle: {
      opacity: mergedConfig.fadeIn ? fadeAnim : 1,
      transform: mergedConfig.slideIn
        ? [{ translateY: slideAnim }]
        : undefined,
    },
  }), [fadeAnim, slideAnim, mergedConfig.fadeIn, mergedConfig.slideIn]);
}
