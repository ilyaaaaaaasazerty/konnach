import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { fonts } from '../theme';
import { formatMoney } from '../utils/format';
import { barcodeBars, type LabelData } from './barcode';

export function LabelView({ data, width, dots }: { data: LabelData; width: number; dots: number }) {
  const { bars, width: modules } = barcodeBars(data.code);
  const u = width / dots;
  const moduleWidth = Math.max(1, Math.floor((dots - 24) / modules));
  return (
    <View style={{ width, backgroundColor: '#fff', padding: 12 * u, alignItems: 'center' }}>
      <Text allowFontScaling={false} style={{ fontFamily: fonts.bold, color: '#000', fontSize: 27 * u, textAlign: 'center' }}>{data.name}</Text>
      <Svg width={modules * moduleWidth * u} height={90 * u} viewBox={`0 0 ${modules} 90`} preserveAspectRatio="none">
        {bars.map((b) => <Rect key={b.x} x={b.x} y={0} width={b.width} height={90} fill="#000" />)}
      </Svg>
      <Text allowFontScaling={false} style={{ color: '#000', fontSize: 20 * u, writingDirection: 'ltr' }}>{data.code}</Text>
      <Text allowFontScaling={false} style={{ fontFamily: fonts.bold, color: '#000', fontSize: 30 * u }}>{formatMoney(data.price)}</Text>
    </View>
  );
}
