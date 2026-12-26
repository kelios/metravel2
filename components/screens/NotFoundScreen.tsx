import { StyleSheet, View } from 'react-native'

import CustomHeader from '@/components/layout/CustomHeader'
import { NotFoundContent } from '@/components/screens/NotFoundContent'

// Catch-all `[...missing]` лежит вне `(tabs)`, поэтому шапка сайта сюда сама
// не приходит. CustomHeader — владелец верхнего отступа, как на `contact`.
export default function NotFoundScreen() {
  return (
    <View style={styles.root}>
      <CustomHeader />
      <NotFoundContent />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
})
