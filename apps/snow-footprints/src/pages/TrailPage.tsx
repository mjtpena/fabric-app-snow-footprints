import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { SimpleLineChart } from '@x10/shared/charts';
import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Callout,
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
import { formatHourLabel, formatSignedPct } from '../stage/types';

function shiftDayKey(base: string, delta: number): string {
  const d = new Date(`${base}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return toDayKey(d.toISOString());
}

export function TrailPage() {
  const { store } = useApp<Schema>();
  const [params] = useSearchParams();
  const load = useCallback(() => loadSnapshot(store), [store]);
  const state = useAsync(load, [load]);

  const shops = state.data?.shops ?? [];
  const [shopId, setShopId] = useState(() => params.get('shop') ?? '');
  const [dayMode, setDayMode] = useState<'today' | 'tomorrow' | 'snow-day' | 'yesterday'>('snow-day');

  const selectedShop = shops.find((s) => s.id === shopId) ?? shops[0] ?? null;

  const anchorDay = useMemo(() => {
    const counts = state.data?.counts ?? [];
    return counts.length > 0 ? toDayKey(counts[counts.length - 1].hour) : toDayKey(new Date().toISOString());
  }, [state.data]);

  const activeDayKey =
    dayMode === 'tomorrow'
      ? shiftDayKey(anchorDay, 1)
      : dayMode === 'yesterday'
        ? shiftDayKey(anchorDay, -1)
        : dayMode === 'snow-day'
          ? shiftDayKey(anchorDay, -21)
          : anchorDay;

  const replay = useMemo(() => {
    if (!state.data || !selectedShop) return null;
    const wIdx = indexWeather(state.data.weather);
    const cIdx = new Map(state.data.counts.map((c) => [`${c.shopId}|${toHourKey(c.hour)}`, c]));
    const fit = fitShopModel(selectedShop, state.data.counts, wIdx, state.data.eventLifts, state.data.config);

    const hours = [];
    for (let h = selectedShop.openHour; h < selectedShop.closeHour; h++) {
      const hourIso = `${activeDayKey}T${String(h).padStart(2, '0')}:00:00.000Z`;
      const weather = wIdx.get(`${selectedShop.region}|${hourIso}`);
      const count = cIdx.get(`${selectedShop.id}|${hourIso}`);
      const ev = evaluateShopHour(selectedShop, fit, hourIso, count, weather, state.data.eventLifts, state.data.config);
      hours.push({ hour: h, label: formatHourLabel(h), ev, weather });
    }
    return { fit, hours };
  }, [state.data, selectedShop, activeDayKey]);

  const chartData = useMemo(() => {
    if (!replay) return [];
    return replay.hours.map((row) => ({
      hour: row.label,
      Actual: row.ev.actualVisitors ?? undefined,
      Expected: row.ev.expectedVisitors !== null ? Math.round(row.ev.expectedVisitors) : undefined,
      Baseline: row.ev.baseline !== null ? Math.round(row.ev.baseline) : undefined,
    }));
  }, [replay]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trail"
        subtitle="Replay a shop's hourly footprint curve against its IRLS weather-adjusted expectation."
      />

      <DataState state={state} isEmpty={(d) => d.shops.length === 0}>
        {() =>
          selectedShop && replay ? (
            <>
            <Toolbar>
              <FilterSelect
                label="Shop"
                value={selectedShop.id}
                onChange={setShopId}
                options={shops.map((s) => ({ value: s.id, label: s.name }))}
              />
              <FilterSelect
                label="Day"
                value={dayMode}
                onChange={(v) => setDayMode(v as typeof dayMode)}
                options={[
                  { value: 'snow-day', label: `Snow Day (${shiftDayKey(anchorDay, -21)})` },
                  { value: 'tomorrow', label: `Tomorrow Forecast (${shiftDayKey(anchorDay, 1)})` },
                  { value: 'today', label: `Today (${anchorDay})` },
                  { value: 'yesterday', label: `Yesterday (${shiftDayKey(anchorDay, -1)})` },
                ]}
              />
              <Badge tone={replay.fit.status === 'calibrating' ? 'warn' : 'ok'}>
                {replay.fit.status === 'calibrating'
                  ? `Calibrating (${replay.fit.cleanWeeksCount}/3 clean wks)`
                  : `Calibrated · ${replay.fit.sampleSize} fit hrs · ${replay.fit.iterations} iters`}
              </Badge>
            </Toolbar>

            {replay.fit.status === 'calibrating' ? (
              <Callout tone="warn" title={`${selectedShop.name} is still calibrating`}>
                Only {replay.fit.cleanWeeksCount} clean weather weeks have been recorded (3 required). Weather adjustment and forecasts unlock automatically once the third clean week lands.
              </Callout>
            ) : (
              <StatStrip>
                <Stat label="β snow (per mm/h)" value={replay.fit.beta.snow.toFixed(3)} tone="brand" />
                <Stat label="β cold (per 10°C < 5)" value={replay.fit.beta.cold.toFixed(3)} />
                <Stat label="β rain (per mm/h)" value={replay.fit.beta.rain.toFixed(3)} />
                <Stat label="β wind (per 20 km/h > 20)" value={replay.fit.beta.wind.toFixed(3)} />
                <Stat label="Dispersion φ" value={replay.fit.dispersion.toFixed(2)} />
              </StatStrip>
            )}

            <Section title={`Hourly curve · ${selectedShop.name} (${activeDayKey})`}>
              <Card>
                <SimpleLineChart
                  title="Hourly visitors vs expectation"
                  summary="Actual visitor counts plotted alongside weather-adjusted expectation and clean-week baseline."
                  bare
                  data={chartData}
                  xKey="hour"
                  series={[
                    { key: 'Actual', label: 'Actual visitors' },
                    { key: 'Expected', label: 'Weather-adjusted expected' },
                    { key: 'Baseline', label: 'Clean-week baseline' },
                  ]}
                  height={260}
                />
              </Card>
            </Section>

            <Section title="Hour-by-hour ledger">
              <TableWrap label="Hourly trail ledger">
                <Table density="compact">
                  <thead>
                    <tr>
                      <Th>Hour</Th>
                      <Th numeric>Snow mm/h</Th>
                      <Th numeric>Temp °C</Th>
                      <Th numeric>Baseline</Th>
                      <Th numeric>Expected (80%)</Th>
                      <Th numeric>Actual</Th>
                      <Th numeric>Boot pairs</Th>
                      <Th numeric>Weather</Th>
                      <Th numeric>WNI</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {replay.hours.map((r) => (
                      <Tr key={r.hour}>
                        <Td className="font-mono text-xs">{r.label}</Td>
                        <Td numeric>{(r.weather?.snowMmHr ?? 0).toFixed(1)}</Td>
                        <Td numeric>{(r.weather?.tempC ?? 0).toFixed(1)}</Td>
                        <Td numeric muted>{r.ev.baseline !== null ? Math.round(r.ev.baseline) : '—'}</Td>
                        <Td numeric>
                          {r.ev.expectedVisitors !== null
                            ? `${Math.round(r.ev.expectedVisitors)} (${Math.round(r.ev.forecastLow80 ?? 0)}–${Math.round(r.ev.forecastHigh80 ?? 0)})`
                            : '—'}
                        </Td>
                        <Td numeric>{r.ev.actualVisitors ?? '—'}</Td>
                        <Td numeric>{dayMode === 'tomorrow' ? (r.ev.expectedBootPairs ?? '—') : r.ev.actualBootPairs}</Td>
                        <Td numeric>{formatSignedPct(r.ev.weatherImpactPct)}</Td>
                        <Td numeric>{r.ev.wni !== null ? r.ev.wni.toFixed(2) : '—'}</Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            </Section>
            </>
          ) : null
        }
      </DataState>
    </div>
  );
}
