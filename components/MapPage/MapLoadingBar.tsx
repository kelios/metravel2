/**
 * MapLoadingBar — тонкая progress-полоса поверх карты при загрузке/обновлении данных
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet } from 'react-native';
import { useThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n'


interface MapLoadingBarProps {
  visible: boolean;
}

const BAR_HEIGHT = 4;

export const MapLoadingBar: React.FC<MapLoadingBarProps> = React.memo(({ visible }) => {
  const colors = useThemedColors();
  const progress = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const loopRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    loopRef.current?.stop();
    loopRef.current = null;

    if (visible) {
      opacity.setValue(1);
      progress.setValue(0);
      loopRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(progress, {
            toValue: 1,
            duration: 1200,
            useNativeDriver: false,
          }),
          Animated.timing(progress, {
            toValue: 0,
            duration: 0,
            useNativeDriver: false,
          }),
        ]),
      );
      loopRef.current.start();
    } else {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: false,
      }).start(() => {
        progress.stopAnimation();
        progress.setValue(0);
      });
    }

    return () => {
      loopRef.current?.stop();
      loopRef.current = null;
    };
  }, [visible, progress, opacity]);

  const width = progress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['0%', '70%', '100%'],
  });

  return (
    <Animated.View
      style={[styles.container, { opacity, pointerEvents: 'none' }]}
      accessible={visible}
      accessibilityRole={visible ? 'progressbar' : undefined}
      accessibilityLabel={visible ? i18nT('map:components.MapPage.MapLoadingBar.zagruzka_dannyh_karty_6b46de24') : undefined}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      {...(Platform.OS === 'web' ? { 'aria-hidden': !visible, 'aria-busy': visible || undefined } : null)}
    >
      <Animated.View
        style={[
          styles.bar,
          {
            backgroundColor: colors.primary,
            width: width as any,
            ...(Platform.OS === 'web'
              ? ({
                  backgroundColor: colors.primary,
                  backgroundImage: `linear-gradient(90deg, ${colors.primary} 0%, ${colors.accent} 100%)`,
                  backgroundRepeat: 'no-repeat',
                  backgroundSize: '100% 100%',
                  boxShadow: `0 0 12px ${colors.primary}40`,
                } as any)
              : null),
          },
        ]}
      />
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: BAR_HEIGHT,
    zIndex: 10,
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ pointerEvents: 'none' } as any) : null),
  },
  bar: {
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
  },
});
