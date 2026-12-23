import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Pressable, Text, View } from 'react-native';
import { createStyles } from '../../components/roulette/styles';
import type { ThemedColors } from '../../hooks/useTheme';

// The test binds this constant to the actual wrapper used by RouletteScreen.
// Real RN web flex layout, not a copied CSS approximation; only the random
// data/card content is synthetic, and no server or account is touched.
declare const ROULETTE_UNSEEN_STYLE: keyof ReturnType<typeof createStyles>;
const color = '#f2f2f2';
const colors = {
  background: color, surface: '#fff', surfaceMuted: color, border: '#ccc', borderLight: '#ccc',
  borderStrong: '#aaa', primary: '#124c89', primaryDark: '#124c89', primaryText: '#124c89',
  text: '#111', textMuted: '#444', overlayLight: color,
  boxShadows: { heavy: 'none' }, shadows: { heavy: { shadowColor: '#000' } },
} as unknown as ThemedColors;
const styles = createStyles(colors);
function Fixture() {
  const mobile = window.innerWidth < 768;
  const [shown, setShown] = useState(0);
  return <View style={[styles.root, { height: window.innerHeight }]}>
    <View style={[styles.container, mobile && styles.containerMobile]}>
      {!mobile && <View style={styles.sidebar}><Text>Filters</Text></View>}
      <View style={[styles.main, mobile && styles.mainMobile]}>
        <View style={[styles.heroRow, mobile && styles.heroRowMobile]}>
          <View style={[styles.heroTextBlock, mobile && styles.heroTextBlockMobile]}>
            <Text style={styles.heroTitle}>Random routes</Text>
          </View>
        </View>
        <View testID="unseen-controls" style={styles[ROULETTE_UNSEEN_STYLE]}>
          <View style={{ minHeight: 44 }}><Text>Never repeat shown routes</Text></View>
          <Text testID="seen-count">Shown: {shown}</Text>
          <Text>Current session and filters only. Reset to see previous routes again.</Text>
          <Pressable testID="reset-seen" accessibilityRole="button" disabled={!shown}
            onPress={() => setShown(0)} style={{ minHeight: 44, justifyContent: 'center', backgroundColor: '#ccc' }}>
            <Text>Reset seen routes</Text>
          </Pressable>
        </View>
        <View style={styles.resultsContainer}>
          <Pressable testID="spin" accessibilityRole="button" onPress={() => setShown(3)}><Text>Spin</Text></Pressable>
          {!!shown && <View style={styles.cardsContainer}>
            {[1, 2, 3].map(id => <View key={id} style={{ height: 360, backgroundColor: '#bbb', marginBottom: 8 }}><Text>Route {id}</Text></View>)}
          </View>}
        </View>
      </View>
    </View>
  </View>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
