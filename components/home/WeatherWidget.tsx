/**
 * Компонент виджета погоды
 * ✅ РЕДИЗАЙН: Поддержка темной темы + компактный дизайн
 */
import { memo, useMemo } from 'react';
import { Platform, View, Text, StyleSheet, ScrollView } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useThemedColors } from '@/hooks/useTheme';
import { useWeatherWidgetModel } from './hooks/useWeatherWidgetModel';
import { translate as i18nT } from '@/i18n'
import { formatDate } from '@/i18n/format'

type Props = {
    points: { coord: string; address?: string }[];
    countryName?: string;
    onSettled?: () => void;
    routeForecast?: { kind: 'firstMapPoint' } | { kind: 'selected'; pointNumber: number };
};

function WeatherWidget({ points, countryName, onSettled, routeForecast }: Props) {
    const colors = useThemedColors(); // ✅ РЕДИЗАЙН: Темная тема
    const styles = useMemo(() => createStyles(colors), [colors]);
    const { forecast, isDisabled, locationLabel, status } = useWeatherWidgetModel({
        points,
        countryName,
        onSettled,
    });

    if (isDisabled || !points?.length || !locationLabel) return null;

    const location = routeForecast?.kind === 'selected' && !points[0]?.address?.trim()
      ? i18nT('sharedStatic:travelWeather.pointNumber', { number: routeForecast.pointNumber })
      : locationLabel;
    const title = routeForecast?.kind === 'firstMapPoint'
      ? i18nT('sharedStatic:travelWeather.firstMapPointForecast', { location })
      : routeForecast?.kind === 'selected'
        ? i18nT('sharedStatic:travelWeather.selectedForecast', { location })
        : i18nT('home:components.home.WeatherWidget.titleWithLocation', { location });
    const hasForecast = forecast.length > 0;
    const fallbackIcon = status === 'error' ? 'alert-circle' : 'cloud';
    const fallbackText =
      status === 'error'
        ? i18nT('home:components.home.WeatherWidget.ne_udalos_zagruzit_prognoz_proverte_koordina_af7a7335')
        : i18nT('home:components.home.WeatherWidget.zagruzhaem_prognoz_58fcfd93');

    return (
      <View style={styles.wrapper}>
          <View style={styles.titleContainer}>
              <Text style={[styles.title, { color: colors.text }]}>
                  {title}</Text>
          </View>

          {hasForecast ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.forecastContainer}
            >
                {forecast.map((day, index) => (
                  <View key={day.date} style={[
                      styles.forecastItem,
                      index === forecast.length - 1 && styles.lastItem
                  ]}>
                      <View style={styles.dateIconContainer}>
                          <Text style={[styles.date, { color: colors.textMuted }]}>{formatDateShort(day.date)}</Text>
                          <View
                            style={styles.iconContainer}
                            accessibilityRole="image"
                            {...(Platform.OS === 'web' ? { 'aria-label': day.condition } : { accessibilityLabel: day.condition })}
                          >
                            <Feather name={day.icon} size={20} color={colors.textMuted} />
                          </View>
                      </View>
                      <View style={styles.tempContainer}>
                          <Text style={[styles.tempMax, { color: colors.text }]}>{Math.round(day.temperatureMax)}°</Text>
                          <Text style={[styles.tempMin, { color: colors.textMuted }]}>/{Math.round(day.temperatureMin)}°</Text>
                      </View>
                      <Text style={[styles.desc, { color: colors.textMuted }]}>
                          {day.condition}
                      </Text>
                  </View>
                ))}
            </ScrollView>
          ) : (
            <View style={styles.messageRow} accessibilityRole="text">
              <Feather name={fallbackIcon} size={18} color={colors.textMuted} />
              <Text style={[styles.messageText, { color: colors.textMuted }]}>
                {fallbackText}
              </Text>
            </View>
          )}
      </View>
    );
}

function formatDateShort(dateStr: string): string {
    const date = new Date(dateStr);
    return formatDate(date, { weekday: 'short', day: 'numeric' });
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
    // ✅ РЕДИЗАЙН: Компактный wrapper
    wrapper: {
        width: '100%',
        maxWidth: '100%',
        backgroundColor: 'transparent',
        borderRadius: 0,
        paddingVertical: 8, // было 10px (-20%)
        paddingHorizontal: 0,
        marginBottom: 0,
        borderWidth: 0,
        borderColor: 'transparent',
        marginTop: 10, // было 12px (-17%)
        overflow: 'visible',
    },
    titleContainer: {
        position: 'relative',
        marginBottom: 7, // было 8px (-12.5%)
    },
    title: {
        fontSize: 13, // было 14px (-7%)
        fontWeight: '600',
        color: colors.text,
        width: '100%',
        flexWrap: 'wrap',
        ...(Platform.OS === 'web' ? {
            cursor: 'default',
            textDecorationLine: 'none',
        } as any : {}),
    },
    forecastContainer: {
        flexDirection: 'row',
        gap: 12,
        paddingRight: 8,
    },
    forecastItem: {
        alignItems: 'center',
        paddingVertical: 1,
        minWidth: 80,
        width: 80,
    },
    lastItem: {
        marginRight: 0,
    },
    dateIconContainer: {
        alignItems: 'center',
        marginBottom: 5, // было 6px (-17%)
    },
    date: {
        fontSize: 13, // было 14px (-7%)
        fontWeight: '500',
        color: colors.textMuted,
        marginBottom: 3, // было 4px (-25%)
        textAlign: 'center',
    },
    iconContainer: {
        width: 28,
        height: 28,
        alignItems: 'center',
        justifyContent: 'center',
    },
    tempContainer: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        marginBottom: 2,
    },
    tempMax: {
        fontSize: 13, // было 14px (-7%)
        fontWeight: '600',
        color: colors.text,
    },
    tempMin: {
        fontSize: 13, // было 14px (-7%)
        fontWeight: '400',
        color: colors.textMuted,
    },
    desc: {
        fontSize: 13, // было 14px (-7%)
        color: colors.textMuted,
        fontWeight: '400',
        textAlign: 'center',
        maxWidth: '100%',
        flexWrap: 'wrap',
    },
    messageRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 44,
        paddingVertical: 4,
    },
    messageText: {
        flex: 1,
        fontSize: 13,
        lineHeight: 18,
        fontWeight: '500',
    },
});

export default memo(WeatherWidget);
