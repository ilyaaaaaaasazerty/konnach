import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import React, { useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Svg, { Line, Rect } from 'react-native-svg';
import { AppText, Button, Card, DateField, Header, MoneyText, Screen, SegmentedControl, toast } from '../../components/ui';
import { CashEntry, dailyTotals, DayTotals, entriesInRange, sumEntries, useCashStore } from '../../store/cash';
import { useSettingsStore } from '../../store/settings';
import { colors, radius, spacing } from '../../theme';
import { endOfDay, formatDate, formatMoney, formatTime, startOfDay } from '../../utils/format';

type Preset = 'today' | 'week' | 'month' | 'custom';

const PRESETS: { key: Preset; label: string }[] = [
  { key: 'today', label: 'اليوم' },
  { key: 'week', label: 'هذا الأسبوع' },
  { key: 'month', label: 'هذا الشهر' },
  { key: 'custom', label: 'مخصص' },
];

const MAX_BARS = 31;
const CHART_H = 150;

function presetRange(preset: Preset): [number, number] {
  const now = Date.now();
  const d = new Date(startOfDay(now));
  if (preset === 'week') d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); // week starts on Saturday
  if (preset === 'month') d.setDate(1);
  return [d.getTime(), endOfDay(now)];
}

/** Merges days into at most MAX_BARS buckets so long ranges stay readable. */
function toBuckets(days: DayTotals[]): { size: number; buckets: DayTotals[] } {
  const size = Math.max(1, Math.ceil(days.length / MAX_BARS));
  if (size === 1) return { size, buckets: days };
  const buckets: DayTotals[] = [];
  for (let i = 0; i < days.length; i += size) {
    const b = { day: days[i].day, in: 0, out: 0 };
    for (const x of days.slice(i, i + size)) {
      b.in += x.in;
      b.out += x.out;
    }
    buckets.push(b);
  }
  return { size, buckets };
}

function BarChart({ buckets, width }: { buckets: DayTotals[]; width: number }) {
  const max = Math.max(1, ...buckets.map((b) => Math.max(b.in, b.out)));
  const slot = width / buckets.length;
  const bar = Math.max(2, Math.min(14, slot * 0.34));
  const gap = Math.min(3, slot * 0.06);
  const h = (v: number) => (v <= 0 ? 0 : Math.max(2, (v / max) * (CHART_H - 8)));
  return (
    <Svg width={width} height={CHART_H}>
      {[0.25, 0.5, 0.75].map((f) => (
        <Line key={f} x1={0} x2={width} y1={CHART_H * f} y2={CHART_H * f} stroke={colors.border} strokeWidth={1} strokeDasharray="3 5" />
      ))}
      {buckets.map((b, i) => {
        // SVG is not mirrored in RTL, so place the oldest day on the right by hand.
        const cx = width - (i + 0.5) * slot;
        return (
          <React.Fragment key={b.day}>
            <Rect x={cx + gap / 2} y={CHART_H - h(b.in)} width={bar} height={h(b.in)} rx={Math.min(3, bar / 2)} fill={colors.success} />
            <Rect x={cx - gap / 2 - bar} y={CHART_H - h(b.out)} width={bar} height={h(b.out)} rx={Math.min(3, bar / 2)} fill={colors.danger} />
          </React.Fragment>
        );
      })}
      <Line x1={0} x2={width} y1={CHART_H - 0.5} y2={CHART_H - 0.5} stroke={colors.border} strokeWidth={1} />
    </Svg>
  );
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildHtml(
  business: string,
  from: number,
  to: number,
  totals: { in: number; out: number; net: number },
  list: CashEntry[],
): string {
  const rows = list
    .map(
      (e) => `<tr>
        <td>${formatDate(e.date)} - ${formatTime(e.date)}</td>
        <td>${esc(e.note ?? '')}</td>
        <td class="in">${e.type === 'in' ? formatMoney(e.amount) : ''}</td>
        <td class="out">${e.type === 'out' ? formatMoney(e.amount) : ''}</td>
      </tr>`,
    )
    .join('');
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/>
<style>
  body{font-family:sans-serif;color:#16161A;padding:24px;direction:rtl}
  h1{margin:0;font-size:22px;color:#9F1220} .sub{color:#666;margin:4px 0 18px}
  .cards{display:flex;gap:10px;margin-bottom:18px}
  .card{flex:1;border:1px solid #ddd;border-radius:10px;padding:10px 12px}
  .card small{color:#666;display:block;margin-bottom:4px} .card b{font-size:16px}
  table{width:100%;border-collapse:collapse;font-size:12px}
  th{background:#16161A;color:#fff;padding:8px;text-align:right}
  td{padding:7px 8px;border-bottom:1px solid #e5e5e5;text-align:right}
  .in{color:#15803D;font-weight:bold} .out{color:#C81E1E;font-weight:bold}
  .foot{margin-top:18px;color:#999;font-size:10px;text-align:center}
</style></head><body>
  <h1>${esc(business || 'دفتري')}</h1>
  <div class="sub">تقرير الصندوق: من ${formatDate(from)} إلى ${formatDate(to)}</div>
  <div class="cards">
    <div class="card"><small>إجمالي الدخل</small><b class="in">${formatMoney(totals.in)}</b></div>
    <div class="card"><small>إجمالي الخرج</small><b class="out">${formatMoney(totals.out)}</b></div>
    <div class="card"><small>الصافي</small><b class="${totals.net < 0 ? 'out' : 'in'}">${formatMoney(totals.net)}</b></div>
  </div>
  <table><thead><tr><th>التاريخ</th><th>الملاحظة</th><th>دخل</th><th>خرج</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="4">لا توجد عمليات في هذه الفترة</td></tr>'}</tbody></table>
  <div class="foot">عدد العمليات: ${list.length}</div>
</body></html>`;
}

export default function CashReportScreen() {
  const entries = useCashStore((s) => s.entries);
  const businessName = useSettingsStore((s) => s.businessName);
  const { width } = useWindowDimensions();

  const [preset, setPreset] = useState<Preset>('today');
  const [customFrom, setCustomFrom] = useState(() => startOfDay(Date.now() - 6 * 24 * 60 * 60 * 1000));
  const [customTo, setCustomTo] = useState(() => Date.now());
  const [sharing, setSharing] = useState(false);

  const [from, to] = useMemo<[number, number]>(() => {
    if (preset !== 'custom') return presetRange(preset);
    const a = startOfDay(Math.min(customFrom, customTo));
    const b = endOfDay(Math.max(customFrom, customTo));
    return [a, b];
  }, [preset, customFrom, customTo]);

  const list = useMemo(() => entriesInRange(entries, from, to), [entries, from, to]);
  const totals = useMemo(() => sumEntries(list), [list]);
  const { size, buckets } = useMemo(() => toBuckets(dailyTotals(list, from, to)), [list, from, to]);

  const chartWidth = width - spacing.lg * 4;

  const share = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const { uri } = await Print.printToFileAsync({ html: buildHtml(businessName, from, to, totals, list) });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'مشاركة تقرير الصندوق', UTI: 'com.adobe.pdf' });
      } else {
        toast('المشاركة غير متاحة على هذا الجهاز');
      }
    } catch {
      toast('تعذر إنشاء ملف التقرير');
    } finally {
      setSharing(false);
    }
  };

  return (
    <Screen scroll padded>
      <Header title="تقرير الصندوق" />
      <View style={styles.body}>
        <SegmentedControl options={PRESETS} value={preset} onChange={(k: string) => setPreset(k as Preset)} />

        {preset === 'custom' ? (
          <Animated.View entering={FadeInDown.duration(220)} style={styles.dates}>
            <View style={styles.flex}>
              <DateField label="من" value={customFrom} onChange={setCustomFrom} />
            </View>
            <View style={styles.flex}>
              <DateField label="إلى" value={customTo} onChange={setCustomTo} />
            </View>
          </Animated.View>
        ) : (
          <AppText variant="caption" color={colors.textMuted} center>
            {formatDate(from) === formatDate(to) ? formatDate(from) : `${formatDate(from)} - ${formatDate(to)}`}
          </AppText>
        )}

        <Animated.View entering={FadeInDown.duration(260)}>
          <Card style={styles.netCard}>
            <AppText variant="caption" color={colors.textMuted}>
              الصافي
            </AppText>
            <MoneyText amount={totals.net} type={totals.net < 0 ? 'out' : 'in'} animated size={30} weight="bold" />
            <View style={styles.totals}>
              <View style={[styles.total, { backgroundColor: colors.successSoft }]}>
                <AppText variant="caption" color={colors.textMuted}>
                  إجمالي الدخل
                </AppText>
                <MoneyText amount={totals.in} type="in" animated size={16} weight="bold" />
              </View>
              <View style={[styles.total, { backgroundColor: colors.dangerSoft }]}>
                <AppText variant="caption" color={colors.textMuted}>
                  إجمالي الخرج
                </AppText>
                <MoneyText amount={totals.out} type="out" animated size={16} weight="bold" />
              </View>
            </View>
          </Card>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(260)}>
          <Card style={styles.chartCard}>
            <View style={styles.chartHead}>
              <AppText weight="semibold" style={styles.flex}>
                الدخل والخرج حسب الأيام
              </AppText>
              <View style={styles.legend}>
                <View style={[styles.dot, { backgroundColor: colors.success }]} />
                <AppText variant="caption" color={colors.textMuted}>
                  دخل
                </AppText>
                <View style={[styles.dot, { backgroundColor: colors.danger }]} />
                <AppText variant="caption" color={colors.textMuted}>
                  خرج
                </AppText>
              </View>
            </View>
            {list.length === 0 ? (
              <View style={styles.noData}>
                <AppText color={colors.textMuted} center>
                  لا توجد عمليات في هذه الفترة
                </AppText>
              </View>
            ) : (
              <>
                <BarChart buckets={buckets} width={chartWidth} />
                <View style={styles.axis}>
                  <AppText variant="caption" color={colors.textFaint}>
                    {formatDate(from)}
                  </AppText>
                  {buckets.length > 1 ? (
                    <AppText variant="caption" color={colors.textFaint}>
                      {formatDate(to)}
                    </AppText>
                  ) : null}
                </View>
                {size > 1 ? (
                  <AppText variant="caption" color={colors.textFaint} center>
                    {`كل عمود يمثل ${size} أيام`}
                  </AppText>
                ) : null}
              </>
            )}
          </Card>
        </Animated.View>

        <AppText variant="caption" color={colors.textMuted} center>
          {`عدد العمليات: ${list.length}`}
        </AppText>

        <Button title="مشاركة التقرير PDF" icon="share-social-outline" onPress={share} loading={sharing} disabled={list.length === 0} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl },
  flex: { flex: 1 },
  dates: { flexDirection: 'row', gap: spacing.md },
  netCard: { alignItems: 'center', gap: spacing.xs },
  totals: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md, alignSelf: 'stretch' },
  total: { flex: 1, borderRadius: radius.md, padding: spacing.md, gap: 2 },
  chartCard: { gap: spacing.md },
  chartHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  noData: { height: CHART_H, alignItems: 'center', justifyContent: 'center' },
});
