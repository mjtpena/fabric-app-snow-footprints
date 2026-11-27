import { useCallback, useMemo, useState } from 'react';
import { CloudSnow, Plus, Trash2 } from 'lucide-react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  DataState,
  Field,
  InlineError,
  Input,
  PageHeader,
  Section,
  Select,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  TextArea,
  Th,
  Toast,
  Tr,
} from '@x10/shared/ui';

import { toDayKey } from '../domain/modelEngine';
import { addEventLift, loadSnapshot, recordWeatherHour, removeEventLift } from '../domain/store';
import { limits, type Schema } from '../model';

export function WeatherDeskPage() {
  const { store, me } = useApp<Schema>();
  const load = useCallback(() => loadSnapshot(store), [store]);
  const state = useAsync(load, [load]);

  const [region, setRegion] = useState('North Quarter');
  const [hourStr, setHourStr] = useState('');
  const [tempC, setTempC] = useState('-1.5');
  const [snowMmHr, setSnowMmHr] = useState('2.2');
  const [rainMmHr, setRainMmHr] = useState('0');
  const [windKmh, setWindKmh] = useState('28');
  const [isForecast, setIsForecast] = useState(true);
  const [weatherErr, setWeatherErr] = useState<string | null>(null);
  const [savingWeather, setSavingWeather] = useState(false);

  const [liftShopId, setLiftShopId] = useState('');
  const [liftDay, setLiftDay] = useState('');
  const [liftPct, setLiftPct] = useState('20');
  const [liftReason, setLiftReason] = useState('');
  const [liftErr, setLiftErr] = useState<string | null>(null);
  const [savingLift, setSavingLift] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const shops = state.data?.shops ?? [];
  const forecastHours = useMemo(
    () => (state.data?.weather ?? []).filter((w) => w.isForecast).sort((a, b) => a.hour.localeCompare(b.hour)),
    [state.data],
  );
  const defaultForecastDay = useMemo(
    () => (forecastHours[0] ? toDayKey(forecastHours[0].hour) : toDayKey(new Date().toISOString())),
    [forecastHours],
  );

  const effectiveHour = hourStr || `${defaultForecastDay}T12:00:00Z`;
  const effectiveLiftDay = liftDay || defaultForecastDay;

  const handleWeatherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me) return;
    setWeatherErr(null);
    setSavingWeather(true);
    try {
      await recordWeatherHour(store, me, {
        region,
        hour: effectiveHour,
        tempC: Number(tempC),
        snowMmHr: Number(snowMmHr),
        rainMmHr: Number(rainMmHr),
        windKmh: Number(windKmh),
        isForecast,
      });
      await state.reload();
      setToast('Weather hour saved.');
    } catch (err) {
      setWeatherErr(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingWeather(false);
    }
  };

  const handleLiftSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me) return;
    setLiftErr(null);
    setSavingLift(true);
    try {
      await addEventLift(store, me, {
        shopId: liftShopId || null,
        day: effectiveLiftDay,
        liftPct: Number(liftPct),
        reason: liftReason,
      });
      setLiftReason('');
      await state.reload();
      setToast('Event lift recorded and excluded from future fits.');
    } catch (err) {
      setLiftErr(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingLift(false);
    }
  };

  const handleDeleteLift = async (id: string) => {
    if (!me) return;
    await removeEventLift(store, me, id);
    await state.reload();
    setToast('Event lift removed.');
  };

  const shopNameMap = useMemo(() => new Map(shops.map((s) => [s.id, s.name])), [shops]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Weather Desk"
        subtitle="Enter regional hourly forecasts and log event-day overrides."
      />

      <DataState state={state} isEmpty={(d) => d.shops.length === 0}>
        {() => (
          <>
        <StatStrip>
          <Stat label="Forecast hours" value={forecastHours.length} />
          <Stat
            label="Peak forecast snow"
            value={`${Math.max(0, ...forecastHours.map((w) => w.snowMmHr)).toFixed(1)} mm/h`}
            tone="brand"
          />
          <Stat label="Active event lifts" value={state.data?.eventLifts.length ?? 0} />
        </StatStrip>

        <div className="grid gap-6 lg:grid-cols-2">
          <Section title="Forecast & weather entry">
            <Card>
              <form onSubmit={handleWeatherSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Region" htmlFor="wd-region" required>
                    <Select id="wd-region" value={region} onChange={(e) => setRegion(e.target.value)}>
                      <option value="North Quarter">North Quarter</option>
                      <option value="Harbourside">Harbourside</option>
                    </Select>
                  </Field>
                  <Field label="Hour (UTC ISO)" htmlFor="wd-hour" required>
                    <Input
                      id="wd-hour"
                      value={effectiveHour}
                      onChange={(e) => setHourStr(e.target.value)}
                      className="font-mono"
                    />
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Field label="Temp (°C)" htmlFor="wd-temp">
                    <Input id="wd-temp" type="number" step="0.1" value={tempC} onChange={(e) => setTempC(e.target.value)} />
                  </Field>
                  <Field label="Snow (mm/h)" htmlFor="wd-snow">
                    <Input id="wd-snow" type="number" step="0.1" min={0} value={snowMmHr} onChange={(e) => setSnowMmHr(e.target.value)} />
                  </Field>
                  <Field label="Rain (mm/h)" htmlFor="wd-rain">
                    <Input id="wd-rain" type="number" step="0.1" min={0} value={rainMmHr} onChange={(e) => setRainMmHr(e.target.value)} />
                  </Field>
                  <Field label="Wind (km/h)" htmlFor="wd-wind">
                    <Input id="wd-wind" type="number" step="1" min={0} value={windKmh} onChange={(e) => setWindKmh(e.target.value)} />
                  </Field>
                </div>
                <Checkbox label="Mark as forecast hour" checked={isForecast} onChange={setIsForecast} />
                <InlineError error={weatherErr} />
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" icon={<CloudSnow className="h-4 w-4" />} busy={savingWeather}>
                    Save weather hour
                  </Button>
                </div>
              </form>
            </Card>
          </Section>

          <Section title="Event lift override (Rule 5)">
            <Card>
              <form onSubmit={handleLiftSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Scope" htmlFor="el-shop">
                    <Select id="el-shop" value={liftShopId} onChange={(e) => setLiftShopId(e.target.value)}>
                      <option value="">All shops (estate-wide)</option>
                      {shops.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Day" htmlFor="el-day" required>
                    <Input id="el-day" type="date" value={effectiveLiftDay} onChange={(e) => setLiftDay(e.target.value)} />
                  </Field>
                </div>
                <Field label="Expected lift (%)" htmlFor="el-pct" required>
                  <Input id="el-pct" type="number" step="1" value={liftPct} onChange={(e) => setLiftPct(e.target.value)} />
                </Field>
                <Field
                  label="Reason (20+ characters)"
                  htmlFor="el-reason"
                  required
                  counter={{ value: liftReason.trim().length, max: limits.eventLiftReason.max }}
                >
                  <TextArea
                    id="el-reason"
                    rows={3}
                    value={liftReason}
                    onChange={(e) => setLiftReason(e.target.value)}
                    placeholder="Late-night festive market driving extra evening footfall"
                  />
                </Field>
                <InlineError error={liftErr} />
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" icon={<Plus className="h-4 w-4" />} busy={savingLift}>
                    Add event lift
                  </Button>
                </div>
              </form>
            </Card>
          </Section>
        </div>

        <Section title="Logged event lifts">
          <TableWrap label="Event lifts">
            <Table density="compact">
              <thead>
                <tr>
                  <Th>Day</Th>
                  <Th>Shop</Th>
                  <Th numeric>Lift</Th>
                  <Th>Reason</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {(state.data?.eventLifts ?? []).map((ev) => (
                  <Tr key={ev.id}>
                    <Td className="font-mono text-xs">{toDayKey(ev.day)}</Td>
                    <Td>{ev.shopId ? shopNameMap.get(ev.shopId) ?? ev.shopId : 'All shops'}</Td>
                    <Td numeric>
                      <Badge tone="brand">+{ev.liftPct}%</Badge>
                    </Td>
                    <Td>{ev.reason}</Td>
                    <Td numeric>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        aria-label={`Remove lift ${ev.reason}`}
                        onClick={() => handleDeleteLift(ev.id)}
                      />
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        </Section>

        <Section title="Tomorrow's hourly forecast">
          <TableWrap label="Forecast weather hours">
            <Table density="compact">
              <thead>
                <tr>
                  <Th>Region</Th>
                  <Th>Hour (UTC)</Th>
                  <Th numeric>Temp °C</Th>
                  <Th numeric>Snow mm/h</Th>
                  <Th numeric>Rain mm/h</Th>
                  <Th numeric>Wind km/h</Th>
                </tr>
              </thead>
              <tbody>
                {forecastHours.map((w) => (
                  <Tr key={w.id}>
                    <Td>{w.region}</Td>
                    <Td className="font-mono text-xs">{w.hour.slice(0, 16).replace('T', ' ')}</Td>
                    <Td numeric>{w.tempC.toFixed(1)}</Td>
                    <Td numeric>{w.snowMmHr.toFixed(1)}</Td>
                    <Td numeric>{w.rainMmHr.toFixed(1)}</Td>
                    <Td numeric>{w.windKmh.toFixed(0)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        </Section>
          </>
        )}
      </DataState>

      {toast && <Toast message={toast} tone="ok" onDone={() => setToast(null)} />}
    </div>
  );
}
