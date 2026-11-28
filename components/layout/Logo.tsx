import React, { Suspense, useMemo, useState } from 'react';
import { Text, StyleSheet, TouchableOpacity, Image, Platform, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme, useThemedColors, type ThemedColors } from '@/hooks/useTheme';
import { webDataSetProps } from '@/utils/webProps';
import { HEADER_LOGO_WEB_SRC } from '@/components/layout/headerLayoutContract';
import { translate as i18nT } from '@/i18n'
import { webLinkPressProps } from '@/components/ui/webLinkPressProps'
import { lazyWithRetry } from '@/utils/chunkReload';

const ChristmasLogoDecoration = lazyWithRetry(() => import('./ChristmasLogoDecoration'), {
    name: 'ChristmasLogoDecoration',
});


type LogoProps = {
    isCompact?: boolean;
    showWordmark?: boolean;
    variant?: 'default';
};

// #1298: хуки для media-query-раскладки шапки в критическом CSS. До гидратации
// web рисует desktop-логотип (32px + словесная часть), а ниже 1280px CSS сразу
// приводит его к компактному виду — тому же, что поставит React после гидратации.
const webLogoDataSet = (key: 'headerLogoImage' | 'headerLogoWordmark' | 'headerLogoFrame' | 'headerLogoTravel') =>
    Platform.OS === 'web' ? webDataSetProps({ [key]: 'true' }) : null;

export default React.memo(function Logo({
    isCompact = false,
    showWordmark = true,
    variant: _variant = 'default',
}: LogoProps) {
    const colors = useThemedColors();
    const { activeSeasonalTheme } = useTheme();
    const styles = useMemo(() => getStyles(colors), [colors]);
    const [logoLoadFailed, setLogoLoadFailed] = useState(false);
    const primarySource =
        Platform.OS === 'web'
            ? ({ uri: HEADER_LOGO_WEB_SRC } as const)
            : require('../../assets/icons/logo_yellow_60x60.png');
    const fallbackSource =
        Platform.OS === 'web'
            ? ({ uri: '/assets/icons/logo_yellow.png' } as const)
            : require('../../assets/icons/logo_yellow_60x60.png');

    return (
        <TouchableOpacity
            // #3500: `<a href="/">` для браузера и краулера; переход остаётся SPA.
            {...webLinkPressProps({ href: '/', navigate: () => router.push('/') })}
            style={styles.logoContainer}
            accessibilityRole="link"
            accessibilityHint={i18nT('navigation:components.layout.Logo.pereyti_na_glavnuyu_stranitsu_98203dd9')}
        >
            <View style={[styles.logoFrame, isCompact && styles.logoCompact]} {...webLogoDataSet('headerLogoFrame')}>
                <Image
                    source={logoLoadFailed ? fallbackSource : primarySource}
                    // #2170: без defaultSource RN-Web ставит картинку только после её
                    // onLoad, то есть после гидратации — в статическом HTML логотипа
                    // не было вовсе. С ним адрес есть в разметке с первого кадра.
                    defaultSource={Platform.OS === 'web' ? primarySource : undefined}
                    style={[styles.logo, isCompact && styles.logoCompact]}
                    resizeMode="contain"
                    onError={() => setLogoLoadFailed(true)}
                    accessibilityLabel={i18nT('navigation:components.layout.Logo.metravel_logotip_14780610')}
                    alt={i18nT('navigation:components.layout.Logo.metravel_logotip_14780610')}
                    {...webLogoDataSet('headerLogoImage')}
                />
                {activeSeasonalTheme === 'christmas' && (
                    <Suspense fallback={null}><ChristmasLogoDecoration variant="hat" /></Suspense>
                )}
            </View>
            {activeSeasonalTheme === 'christmas' && (
                <Suspense fallback={null}><ChristmasLogoDecoration variant="tree" /></Suspense>
            )}
            {showWordmark && (
                <Text style={styles.logoTextRow} {...webLogoDataSet('headerLogoWordmark')}>
                    <Text style={styles.logoTextMe}>{i18nT('navigation:components.layout.Logo.me_7e450b64')}</Text><Text style={styles.logoTextTravel} {...webLogoDataSet('headerLogoTravel')}>{i18nT('navigation:components.layout.Logo.travel_6006be95')}</Text>
                </Text>
            )}
        </TouchableOpacity>
    );
});

const getStyles = (colors: ThemedColors) => StyleSheet.create({
    logoContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 44,
        minHeight: 44,
        flexShrink: 0,
    },
    logoFrame: {
        width: 32,
        height: 32,
        position: 'relative',
        overflow: 'visible',
    },
    logo: { 
        width: 32, 
        height: 32,
        ...Platform.select({
            web: { objectFit: 'contain' } as any,
        }),
    },
    logoCompact: {
        width: 26, 
        height: 26,
    },
    logoTextMe: { 
        color: colors.primaryText,
        fontSize: 18,
        fontWeight: '600',
    },
    logoTextTravel: { 
        color: colors.success,
        fontSize: 18,
        fontWeight: '600',
    },
    logoTextRow: { 
        marginLeft: 8,
    },
});
