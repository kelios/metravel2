import { memo } from 'react';
import { View, Text } from 'react-native';
import { formatNumber } from '@/i18n/format';
import Feather from '@expo/vector-icons/Feather';
import { createTravelListItemStyles } from './travelListItemStyles';

const ICON_STYLE = { marginRight: 4 } as const;
const VISIBLE_COUNTRIES = 2;

type Props = {
  countries: string[];
  styles: ReturnType<typeof createTravelListItemStyles>;
  iconColor: string;
  /** За странами идёт автор: страны не сжимаются раньше него (#3918). */
  besideAuthor?: boolean;
};

const TravelListItemCountriesList = memo(function TravelListItemCountriesList({
  countries,
  styles,
  iconColor,
  besideAuthor = false,
}: Props) {
  if (!countries.length) return null;
  // Скрытые страны не пропадают молча: «Австрия, Германия +1» (#3918).
  const hidden = countries.length - VISIBLE_COUNTRIES;

  return (
    <View style={[styles.tags, besideAuthor && styles.tagsBesideAuthor]} testID="card-countries">
      <Feather name="map-pin" size={10} color={iconColor} style={ICON_STYLE} />
      <Text style={styles.tagTxt} numberOfLines={1} ellipsizeMode="tail">
        {countries.slice(0, VISIBLE_COUNTRIES).join(', ')}
      </Text>
      {hidden > 0 ? <Text style={styles.tagMore}>{`+${formatNumber(hidden)}`}</Text> : null}
    </View>
  );
});

export default TravelListItemCountriesList;
