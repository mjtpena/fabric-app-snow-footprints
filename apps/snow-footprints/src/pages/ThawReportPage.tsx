import { useCallback, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';

import { SimpleBarChart } from '@x10/shared/charts';
import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  Card,
  DataState,
  FilterSelect,
  PageHeader,
  Section,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Toolbar,
  Tr,
} from '@x10/shared/ui';

import { evaluateShopHour, fitShopModel, indexWeather, toDayKey, toHourKey } from '../domain/modelEngine';
import { loadSnapshot } from '../domain/store';
import type { Schema } from '../model';

function shiftDayKey(base: string, delta: number): string {
  const d = new Date(`${base}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return toDayKey(d.toISOString());
}

export function ThawReportPage() {
  const { store } = useApp<Schema>();
  const load = useCallback(() => loadSnapshot(store), [store]);
  const state = useAsync(load, [load]);
  const [dayMode, setDayMode] = useState<'snow-day' | 'yesterday' | 'today'>('snow-day');

  const anchorDay = useMemo(() => {
    const counts = state.data?.counts ?? [];
    return counts.length > 0 ? toDayKey(counts[counts.length - 1].hour) : toDayKey(new Date().toISOString());
  }, [state.data]);

  const activeDayKey =
    dayMode === 'snow-day'
      ? shiftDayKey(anchorDay, -21)
      : dayMode === 'yesterday'
        ? shiftDayKey(anchorDay, -1)
        : anchorDay;

  const rows = useMemo(() => {
    if (!state.data) return [];
    const wIdx = indexWeather(state.data.weather);
    const cIdx = new Map(state.data.counts.map((c) => [`${c.shopId}|${toHourKey(c.hour)}`, c]));

    return state.data.shops
      .map((shop) => {
        const fit = fitShopModel(shop, state.data!.counts, wIdx, state.data!.eventLifts, state.data!.config);
        let actualSum = 0;
        let baseSum = 0;
        let wniWeighted = 0;
        let hoursCounted = 0;
        for (let h = shop.openHour; h < shop.closeHour; h++) {
          const hourIso = `${activeDayKey}T${String(h).padStart(2, '0')}:00:00.000Z`;
          const ev = evaluateShopHour(
            shop,
            fit,
            hourIso,
            cIdx.get(`${shop.id}|${hourIso}`),
            wIdx.get(`${shop.region}|${hourIso}`),
            state.data!.eventLifts,
            state.data!.config,
          );
          if (ev.actualVisitors !== null) actualSum += ev.actualVisitors;
          if (ev.baseline !== null && ev.wni !== null) {
            baseSum += ev.baseline;
            wniWeighted += ev.wni;
            hoursCounted++;
          }
        }
        const rawIndex = baseSum > 0 ? actualSum / baseSum : null;
        const wni = hoursCounted > 0 ? wniWeighted / hoursCounted : null;
        return { shop, fit, actualSum, baseSum, rawIndex, wni };
      })
      .sort((a, b) => (b.wni ?? -1) - (a.wni ?? -1));
  }, [state.data, activeDayKey]);

  const calibratedRows = rows.filter((r) => r.wni !== null);
  const avgRaw =
    calibratedRows.reduce((acc, r) => acc + (r.rawIndex ?? 0), 0) / Math.max(1, calibratedRows.length);
  const avgWni =
    calibratedRows.reduce((acc, r) => acc + (r.wni ?? 0), 0) / Math.max(1, calibratedRows.length);

  const chartData = calibratedRows.map((r) => ({
    shop: r.shop.name.split(' ')[0],
    'Raw Index': Number((r.rawIndex ?? 0).toFixed(2)),
    WNI: Number((r.wni ?? 0).toFixed(2)),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Thaw Report"
        subtitle="Weather-normalised league table: strip snow and cold out to compare stores fairly."
        actions={
          <Button variant="secondary" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
            Print report
          </Button>
        }
      />

      <DataState state={state} isEmpty={(d) => d.shops.length === 0}>
        {() => (
          <>
        <Toolbar>
          <FilterSelect
            label="Day"
            value={dayMode}
            onChange={(v) => setDayMode(v as typeof dayMode)}
            options={[
              { value: 'snow-day', label: `Snow Day (${shiftDayKey(anchorDay, -21)})` },
              { value: 'yesterday', label: `Yesterday (${shiftDayKey(anchorDay, -1)})` },
              { value: 'today', label: `Today (${anchorDay})` },
            ]}
          />
        </Toolbar>

        <StatStrip>
          <Stat label="Estate avg raw index" value={avgRaw.toFixed(2)} tone={avgRaw < 0.8 ? 'warn' : 'neutral'} />
          <Stat label="Estate avg WNI" value={avgWni.toFixed(2)} tone="brand" />
          <Stat label="Calibrated stores" value={`${calibratedRows.length} / ${rows.length}`} />
        </StatStrip>

        <Section title="Raw index vs Weather-Normalised Index">
          <Card>
            <SimpleBarChart
              title="Raw index vs WNI"
              summary="Comparison of raw footfall index against Weather-Normalised Index across calibrated stores."
              bare
              data={chartData}
              xKey="shop"
              series={[
                { key: 'Raw Index', label: 'Raw Index (actual / baseline)' },
                { key: 'WNI', label: 'WNI (weather stripped)' },
              ]}
              height={240}
            />
          </Card>
        </Section>

        <Section title={`Store league table (${activeDayKey})`}>
          <TableWrap label="Weather-normalised store league table">
            <Table>
              <thead>
                <tr>
                  <Th numeric>Rank</Th>
                  <Th>Shop</Th>
                  <Th>Format</Th>
                  <Th>Status</Th>
                  <Th numeric>Actual visitors</Th>
                  <Th numeric>Raw index</Th>
                  <Th numeric>WNI</Th>
                  <Th numeric>β snow</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <Tr key={r.shop.id}>
                    <Td numeric muted>{r.wni !== null ? i + 1 : '—'}</Td>
                    <Td className="font-medium text-fg">{r.shop.name}</Td>
                    <Td muted>{r.shop.format}</Td>
                    <Td>
                      <Badge tone={r.fit.status === 'calibrating' ? 'warn' : (r.wni ?? 1) >= 1.05 ? 'brand' : 'ok'}>
                        {r.fit.status === 'calibrating' ? 'Calibrating' : (r.wni ?? 1) >= 1.05 ? 'Outperforming' : 'On par'}
                      </Badge>
                    </Td>
                    <Td numeric>{r.actualSum}</Td>
                    <Td numeric>{r.rawIndex !== null ? r.rawIndex.toFixed(2) : '—'}</Td>
                    <Td numeric className="font-semibold text-fg">
                      {r.wni !== null ? r.wni.toFixed(2) : '—'}
                    </Td>
                    <Td numeric muted>{r.fit.status === 'calibrating' ? '—' : r.fit.beta.snow.toFixed(2)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        </Section>
          </>
        )}
      </DataState>
    </div>
  );
}
