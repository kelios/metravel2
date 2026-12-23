import React from 'react'
import Feather from '@expo/vector-icons/Feather'
import type { TextStyle } from 'react-native'

import Svg, { Circle, Path } from '@/components/layout/navigationIconSvg.web'

import { mapIconName } from '@/components/MapPage/mapIconName'
import type { IconSize } from '@/constants/iconSizes'

type MapIconProps = {
  name: string
  size: IconSize
  color: string
  style?: TextStyle
}

function MapIcon({ name, size, color, style }: MapIconProps) {
  // Use the same reviewed car, route-walk and bike geometry as NavigationIcon
  // (#3234), through its tiny DOM SVG primitive. No additional icon font or
  // native-svg graph on web. Parent controls retain their labels and roles.
  if (name === 'directions-car' || name === 'directions-walk' || name === 'directions-bike') {
    const stroke = { fill: 'none', stroke: color, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style} aria-hidden="true" focusable={false}>
        {name === 'directions-car' ? (
          <>
            <Path d="M3 16.5 V12.5 L5.2 7.6 A2 2 0 0 1 7 6.5 H17 A2 2 0 0 1 18.8 7.6 L21 12.5 V16.5 Z M3.4 12.5 H20.6" {...stroke} />
            <Circle cx={7.5} cy={16.5} r={1.9} fill={color} />
            <Circle cx={16.5} cy={16.5} r={1.9} fill={color} />
          </>
        ) : name === 'directions-walk' ? (
          <>
            <Circle cx={12} cy={4.3} r={2.1} fill={color} />
            <Path d="M12 6.6 11 12.6 14.4 19.6" {...stroke} />
            <Path d="M11 12.6 8.2 19.6" {...stroke} />
            <Path d="M15 11 11.6 8.6 8.4 10.2" {...stroke} />
          </>
        ) : (
          <>
            <Circle cx={6} cy={16.2} r={3.6} {...stroke} />
            <Circle cx={18} cy={16.2} r={3.6} {...stroke} />
            <Path d="M6 16.2 9.4 9.6h5.2M12 16.2 9.4 9.6M12 16.2l3.4-6.1L18 16.2" {...stroke} />
            <Path d="M14.1 7.6h2.4M8 7.4h2.8" {...stroke} />
          </>
        )}
      </Svg>
    )
  }
  return <Feather name={mapIconName(name)} size={size} color={color} style={style} />
}

export default React.memo(MapIcon)
