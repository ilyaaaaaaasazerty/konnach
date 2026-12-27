import React from 'react';
import { StyleSheet, Text, TextStyle, useWindowDimensions, View } from 'react-native';
import { usePrinterStore, type PaperWidth } from '../store/printer';
import { fonts } from '../theme';
import { PAPER_DOTS } from './escpos';
import { money, qtyLine, R, receiptDate, receiptTime } from './receiptText';
import type { ReceiptData } from './types';

/*
 * The one white surface of the app: a paper receipt, black on white.
 * All sizes below are in printer dots (203 dpi, 8 dots per mm) and are scaled by
 * u = widthPx / paperDots, so the printed picture has the same physical text size on
 * 58 mm and 80 mm paper and the on-screen preview is an exact miniature of it.
 */
const INK = '#000000';
const PAPER = '#FFFFFF';

export type ReceiptViewProps = {
  data: ReceiptData;
  /** Layout width in dp. Defaults to the screen width minus margins (max 360). */
  widthPx?: number;
  /** Defaults to the paper width chosen in the printer settings. */
  paperWidth?: PaperWidth;
};

export function ReceiptView({ data, widthPx, paperWidth }: ReceiptViewProps): React.JSX.Element {
  const storePaper = usePrinterStore((s) => s.paperWidth);
  const { width: screenW } = useWindowDimensions();
  const dots = PAPER_DOTS[paperWidth ?? storePaper] ?? 384;
  const width = widthPx && widthPx > 0 ? widthPx : Math.min(360, screenW - 32);
  const u = width / dots;

  const t = (size: number, family: keyof typeof fonts = 'semibold', extra?: TextStyle): TextStyle => ({
    fontFamily: fonts[family],
    fontSize: size * u,
    lineHeight: size * 1.55 * u,
    color: INK,
    ...extra,
  });
  const line = (thick = 2) => <View style={{ height: Math.max(1, thick * u), backgroundColor: INK, marginVertical: 8 * u }} />;
  const row = (label: string, value: string, size = 24, family: keyof typeof fonts = 'semibold') => (
    <View style={styles.row}>
      <Text allowFontScaling={false} style={[t(size, family), styles.flex]}>
        {label}
      </Text>
      <Text allowFontScaling={false} style={t(size, family === 'bold' ? 'bold' : 'semibold', { writingDirection: 'ltr', textAlign: 'right' })}>
        {value}
      </Text>
    </View>
  );

  const b = data.business;
  return (
    <View
      collapsable={false}
      style={{ width, backgroundColor: PAPER, paddingHorizontal: 10 * u, paddingTop: 10 * u, paddingBottom: 24 * u }}
    >
      {/* business */}
      {b.name ? (
        <Text allowFontScaling={false} style={t(36, 'bold', styles.center)}>
          {b.name}
        </Text>
      ) : null}
      {b.phone ? (
        <Text allowFontScaling={false} style={t(24, 'semibold', styles.center)}>
          {`${R.phone}: ‎${b.phone}`}
        </Text>
      ) : null}
      {b.address ? (
        <Text allowFontScaling={false} style={t(22, 'regular', styles.center)}>
          {b.address}
        </Text>
      ) : null}

      {line(3)}

      <View style={{ backgroundColor: INK, paddingVertical: 6 * u, marginBottom: 6 * u }}>
        <Text allowFontScaling={false} style={t(30, 'bold', { ...styles.center, color: PAPER })}>
          {R.title(data.number)}
        </Text>
      </View>
      <View style={styles.row}>
        <Text allowFontScaling={false} style={t(22)}>{`${R.date}: ${receiptDate(data)}`}</Text>
        <Text allowFontScaling={false} style={t(22)}>{`${R.time}: ${receiptTime(data)}`}</Text>
      </View>
      {data.customerName ? (
        <Text allowFontScaling={false} style={t(24)}>
          {`${R.customer}: ${data.customerName}`}
        </Text>
      ) : null}

      {line(2)}

      <View style={styles.row}>
        <Text allowFontScaling={false} style={[t(22, 'bold'), styles.flex]}>
          {R.item}
        </Text>
        <Text allowFontScaling={false} style={t(22, 'bold')}>
          {R.amount}
        </Text>
      </View>
      {line(1)}

      {data.lines.map((l, i) => (
        <View key={i} style={{ marginBottom: 6 * u }}>
          <Text allowFontScaling={false} style={t(25, 'bold')}>
            {l.name}
          </Text>
          <View style={styles.row}>
            <Text allowFontScaling={false} style={[t(23, 'regular'), styles.flex]}>
              {qtyLine(l)}
            </Text>
            <Text allowFontScaling={false} style={t(25, 'semibold')}>
              {money(l.total)}
            </Text>
          </View>
        </View>
      ))}

      {line(2)}

      {row(R.subtotal, money(data.subtotal))}
      {data.discount > 0 ? row(R.discount, `‎-${money(data.discount).replace('‎', '')}`) : null}

      <View style={{ borderWidth: Math.max(1, 3 * u), borderColor: INK, paddingHorizontal: 8 * u, marginVertical: 8 * u }}>
        {row(R.total, money(data.total), 36, 'bold')}
      </View>

      {row(R.paid, money(data.paid))}
      {data.remaining > 0 ? row(R.remaining, money(data.remaining), 26, 'bold') : null}
      {data.change > 0 ? row(R.change, money(data.change)) : null}

      {data.note ? (
        <>
          {line(1)}
          <Text allowFontScaling={false} style={t(23, 'regular')}>
            {`${R.note}: ${data.note}`}
          </Text>
        </>
      ) : null}

      {line(2)}
      <Text allowFontScaling={false} style={t(26, 'bold', styles.center)}>
        {R.thanks}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  flex: { flex: 1, flexShrink: 1 },
  center: { textAlign: 'center' },
});
