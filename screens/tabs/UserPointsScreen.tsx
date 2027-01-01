// src/screens/tabs/UserPointsScreen.tsx
import { useRef, useState } from 'react';
import { View, StyleSheet, Modal, ActivityIndicator } from 'react-native';
import { PointsList } from '@/components/UserPoints/PointsList';
import { ImportWizard } from '@/components/UserPoints/ImportWizard';
import InstantSEO from '@/components/seo/LazyInstantSEO';
import { useAuth } from '@/context/AuthContext';
import { router, useIsFocused } from 'expo-router';
import { useThemedColors } from '@/hooks/useTheme';
import { buildLoginHref } from '@/utils/authNavigation';
import { buildCanonicalUrl } from '@/utils/seo';
import EmptyState from '@/components/ui/EmptyState';
import { translate as i18nT } from '@/i18n'


export default function UserPointsScreen() {
  const importSerial = useRef(0);
  const [importAttempt, setImportAttempt] = useState<number | null>(null);
  const openImport = () => {
    const next = ++importSerial.current;
    setImportAttempt(active => active ?? next);
  };
  // A retained Done or Cancel callback belongs only to its own opening.
  const closeImport = () => setImportAttempt(active => active === importAttempt ? null : active);
  const { isAuthenticated, authReady } = useAuth();
  const colors = useThemedColors();
  const isFocused = useIsFocused();

  const styles = createStyles(colors);
  const seoBlock = isFocused ? (
    <InstantSEO
      headKey="userpoints"
      title={`${i18nT('navigationStatic:breadcrumb.userpoints')} | MeTravel`}
      description={i18nT('shared:screens.tabs.UserPointsScreen.dlya_sohraneniya_i_prosmotra_vashih_tochek_n_5b5b8307')}
      canonical={buildCanonicalUrl('/userpoints')}
      robots="noindex, nofollow"
    />
  ) : null;

  if (!authReady) {
    return (
      <View style={styles.authContainer} testID="userpoints-auth-loading">
        {seoBlock}
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  // EMPTY-01: Используем EmptyState для консистентного UX
  if (!isAuthenticated) {
    return (
      <View style={styles.authContainer}>
        {seoBlock}
        <EmptyState
          density="full"
          icon="map-pin"
          title={i18nT('shared:screens.tabs.UserPointsScreen.voydite_chtoby_upravlyat_tochkami_c083ffa1')}
          description={i18nT('shared:screens.tabs.UserPointsScreen.dlya_sohraneniya_i_prosmotra_vashih_tochek_n_5b5b8307')}
          action={{
            label: i18nT('shared:screens.tabs.UserPointsScreen.voyti_784c8ba4'),
            onPress: () => router.push(buildLoginHref({ redirect: '/userpoints', intent: 'userpoints' }) as any),
          }}
          variant="empty"
        />
      </View>
    );
  }

  return (
    <View style={styles.container} testID="userpoints-screen">
      {seoBlock}
      <PointsList onImportPress={openImport} />

      <Modal
        visible={importAttempt !== null}
        animationType="slide"
        presentationStyle="pageSheet"
      >
        {importAttempt !== null && (
          <ImportWizard key={importAttempt} onComplete={closeImport} onCancel={closeImport} />
        )}
      </Modal>
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  authContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: colors.background,
  },
});
