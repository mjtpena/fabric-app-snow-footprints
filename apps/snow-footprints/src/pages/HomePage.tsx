import { useCallback, useMemo, useState } from 'react';
import { CloudSnow, HelpCircle } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useAsync, usePolling } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  DataState,
  Dialog,
  FloatingPanel,
  Kbd,
  Legend,
  LensBar,
  StagePage,
  TodayPanel,
  ViewAsSwitch,
  ViewToggle,
  supportsWebGL,
  useHotkeys,
  useReducedMotion,
  useThemeColors,
  type TodayItem,
} from '@x10/shared/ui';

import { personas } from '../app.config';
import {
  evaluateDayStaffing,
  evaluateShopHour,
  fitShopModel,
  indexWeather,
  toDayKey,
  toHourKey,
} from '../domain/modelEngine';
import { loadSnapshot } from '../domain/store';
import type { Schema } from '../model';
import { HighStreetCanvas } from '../stage/HighStreetCanvas';
import { HighStreetList } from '../stage/HighStreetList';
import { HighStreetSvg } from '../stage/HighStreetSvg';
import {
  LENSES,
  formatHourLabel,
  formatSignedPct,
  legendForLens,
  type DayChoice,
  type LensId,
  type ShopStageDatum,
} from '../stage/types';

function shiftDayKey(baseDayKey: string, deltaDays: number): string {
  const d = new Date(`${baseDayKey}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return toDayKey(d.toISOString());
}

export function HomePage() {
  const { store, me, switchPersona } = useApp<Schema>();
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();
  const useSvgFallback = !supportsWebGL() || reducedMotion;

  const [view, setView] = useState<'stage' | 'list'>('stage');
  const [lens, setLens] = useState<LensId>('actual-vs-expected');
  const [selectedDayId, setSelectedDayId] = useState<DayChoice['id']>('today');
  const [selectedHour, setSelectedHour] = useState<number>(12);
  const [focusedShopId, setFocusedShopId] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  const load = useCallback(() => loadSnapshot(store), [store]);
  const state = useAsync(load, [load]);
  usePolling(state.reload, 5000);

  const data = state.data;

  // Derive anchor "today" from the latest non-forecast count day
  const dayChoices = useMemo<DayChoice[]>(() => {
    const latestActualDay =
      data && data.counts.length > 0
        ? toDayKey(data.counts[data.counts.length - 1].hour)
        : toDayKey(new Date().toISOString());
    return [
      { id: 'today', label: 'Today', dayKey: latestActualDay, badge: 'Live' },
      { id: 'tomorrow', label: 'Tomorrow', dayKey: shiftDayKey(latestActualDay, 1), badge: '2 mm/h snow' },
      { id: 'yesterday', label: 'Yesterday', dayKey: shiftDayKey(latestActualDay, -1), badge: 'WNI' },
      { id: 'snow-day', label: 'Snow Day (-3w)', dayKey: shiftDayKey(latestActualDay, -21), badge: '−35% raw' },
      { id: 'event-day', label: 'Event Day', dayKey: shiftDayKey(latestActualDay, -10), badge: 'Flagged' },
    ];
  }, [data]);

  const activeDay = dayChoices.find((d) => d.id === selectedDayId) ?? dayChoices[0];
  const isForecastDay = activeDay.id === 'tomorrow';

  const computed = useMemo(() => {
    if (!data) return null;
    const weatherIndex = indexWeather(data.weather);
    const countIndex = new Map(data.counts.map((c) => [`${c.shopId}|${toHourKey(c.hour)}`, c]));
    const fits = new Map(
      data.shops.map((s) => [s.id, fitShopModel(s, data.counts, weatherIndex, data.eventLifts, data.config)]),
    );

    const tomorrowKey = dayChoices.find((d) => d.id === 'tomorrow')!.dayKey;
    const yesterdayKey = dayChoices.find((d) => d.id === 'yesterday')!.dayKey;
    const todayKey = dayChoices.find((d) => d.id === 'today')!.dayKey;

    const hourIso = `${activeDay.dayKey}T${String(selectedHour).padStart(2, '0')}:00:00.000Z`;
    const items: ShopStageDatum[] = data.shops.map((shop) => {
      const fit = fits.get(shop.id)!;
      const weather = weatherIndex.get(`${shop.region}|${hourIso}`);
      const count = countIndex.get(`${shop.id}|${hourIso}`);
      const evaluation = evaluateShopHour(shop, fit, hourIso, count, weather, data.eventLifts, data.config);
      const staffing = evaluateDayStaffing(shop, fit, tomorrowKey, weatherIndex, data.eventLifts, data.config);
      return { shop, fit, evaluation, staffing, weather };
    });

    // Build TodayPanel (3-5 ranked clickable items)
    const todayItems: TodayItem[] = [];

    // 1. Largest tomorrow staffing variance >= 15%
    const staffingCalls = items
      .filter((i) => i.staffing.shouldPropose)
      .sort((a, b) => Math.abs(b.staffing.variancePct) - Math.abs(a.staffing.variancePct));
    if (staffingCalls[0]) {
      const top = staffingCalls[0];
      todayItems.push({
        id: `staff-${top.shop.id}`,
        title: `${top.shop.name} tomorrow staffing`,
        severity: 'brand',
        value: `${top.staffing.deltaStaffHours > 0 ? '+' : ''}${top.staffing.deltaStaffHours}h`,
        unit: formatSignedPct(top.staffing.variancePct),
        lens: 'staffing-gap',
        meta: `${staffingCalls.length} stores differ by ≥15% under tomorrow's snow forecast`,
        onClick: () => {
          setSelectedDayId('tomorrow');
          setLens('staffing-gap');
          setFocusedShopId(top.shop.id);
        },
      });
    }

    // 2. Calibrating store (< 3 clean weeks)
    const calibrating = items.find((i) => i.fit.status === 'calibrating');
    if (calibrating) {
      todayItems.push({
        id: `cal-${calibrating.shop.id}`,
        title: `${calibrating.shop.name} calibrating`,
        severity: 'warn',
        value: `${calibrating.fit.cleanWeeksCount}/3`,
        unit: 'clean wks',
        lens: 'actual-vs-expected',
        meta: 'Excluded from weather adjustment until 3 clean weeks land',
        onClick: () => {
          setSelectedDayId('today');
          setLens('actual-vs-expected');
          setFocusedShopId(calibrating.shop.id);
        },
      });
    }

    // 3. Event lift expiring today
    const expiringLift = data.eventLifts.find((ev) => toDayKey(ev.day) === todayKey);
    if (expiringLift) {
      todayItems.push({
        id: `lift-${expiringLift.id}`,
        title: 'Event lift expires tonight',
        severity: 'info',
        value: `+${expiringLift.liftPct}%`,
        unit: 'override',
        lens: 'actual-vs-expected',
        meta: expiringLift.reason,
        onClick: () => {
          setSelectedDayId('today');
          setLens('actual-vs-expected');
          setFocusedShopId(expiringLift.shopId ?? data.shops[0]?.id ?? null);
        },
      });
    }

    // 4 & 5. Best and worst WNI yesterday
    const yestWni = data.shops
      .map((shop) => {
        const fit = fits.get(shop.id)!;
        if (fit.status === 'calibrating') return null;
        const yHour = `${yesterdayKey}T12:00:00.000Z`;
        const ev = evaluateShopHour(
          shop,
          fit,
          yHour,
          countIndex.get(`${shop.id}|${yHour}`),
          weatherIndex.get(`${shop.region}|${yHour}`),
          data.eventLifts,
          data.config,
        );
        return ev.wni !== null ? { shop, wni: ev.wni } : null;
      })
      .filter((x): x is { shop: (typeof data.shops)[number]; wni: number } => x !== null)
      .sort((a, b) => b.wni - a.wni);

    if (yestWni.length >= 2) {
      const best = yestWni[0];
      const worst = yestWni[yestWni.length - 1];
      todayItems.push({
        id: `wni-best-${best.shop.id}`,
        title: `Best WNI yesterday: ${best.shop.name}`,
        severity: 'ok',
        value: best.wni.toFixed(2),
        unit: 'WNI',
        lens: 'wni',
        meta: 'Top weather-adjusted footfall across the estate',
        onClick: () => {
          setSelectedDayId('yesterday');
          setLens('wni');
          setFocusedShopId(best.shop.id);
        },
      });
      todayItems.push({
        id: `wni-worst-${worst.shop.id}`,
        title: `Lowest WNI yesterday: ${worst.shop.name}`,
        severity: 'warn',
        value: worst.wni.toFixed(2),
        unit: 'WNI',
        lens: 'wni',
        meta: 'Trailed weather-adjusted expectation',
        onClick: () => {
          setSelectedDayId('yesterday');
          setLens('wni');
          setFocusedShopId(worst.shop.id);
        },
      });
    }

    const avgSnow =
      items.reduce((acc, i) => acc + (i.weather?.snowMmHr ?? 0), 0) / Math.max(1, items.length);
    const avgTemp =
      items.reduce((acc, i) => acc + (i.weather?.tempC ?? 0), 0) / Math.max(1, items.length);

    return { items, todayItems, avgSnow, avgTemp };
  }, [data, activeDay, selectedHour, dayChoices]);

  const focusedDatum = useMemo(
    () => computed?.items.find((i) => i.shop.id === focusedShopId) ?? null,
    [computed, focusedShopId],
  );

  const roleOptions = useMemo(
    () =>
      personas.map((p) => ({
        value: p.sub,
        label: p.isAdmin ? 'Ops Lead' : 'Planner',
        name: p.name,
      })),
    [],
  );

  useHotkeys({
    'shift+?': () => setHelpOpen((o) => !o),
    escape: () => setFocusedShopId(null),
    '[': () => setSelectedHour((h) => Math.max(10, h - 1)),
    ']': () => setSelectedHour((h) => Math.min(16, h + 1)),
  });

  const legendItems = useMemo(
    () => legendForLens(lens, colors.accent[9], colors.ok, colors.warn, colors.muted),
    [lens, colors],
  );

  const stageElement = (
    <DataState state={state} isEmpty={(d) => d.shops.length === 0}>
      {() =>
        computed ? (
          <div className="relative h-full w-full md:w-[calc(100%-var(--side-w,0px))]">
          {useSvgFallback ? (
            <HighStreetSvg
              items={computed.items}
              lens={lens}
              focusedShopId={focusedShopId}
              onSelectShop={setFocusedShopId}
              snowMmHr={computed.avgSnow}
              hourLabel={formatHourLabel(selectedHour)}
              isForecast={isForecastDay}
            />
          ) : (
            <HighStreetCanvas
              items={computed.items}
              lens={lens}
              focusedShopId={focusedShopId}
              onSelectShop={setFocusedShopId}
              snowMmHr={computed.avgSnow}
              hourLabel={formatHourLabel(selectedHour)}
              isForecast={isForecastDay}
            />
          )}

          {/* Compact floating day + hour scrubber bar */}
          <div className="pointer-events-auto absolute top-2 left-4 z-10 flex flex-wrap items-center gap-2 md:top-[96px]">
            <FloatingPanel padding="sm" className="flex flex-wrap items-center gap-1.5">
              {dayChoices.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedDayId(d.id)}
                  className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                    d.id === activeDay.id
                      ? 'bg-accent-9 text-accent-contrast'
                      : 'text-fg hover:bg-surface-2'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </FloatingPanel>

            <FloatingPanel padding="sm" className="flex items-center gap-2.5">
              <CloudSnow className="h-3.5 w-3.5 text-accent-11" />
              <label htmlFor="stage-hour-scrubber" className="font-mono text-xs text-fg">
                {formatHourLabel(selectedHour)}
              </label>
              <input
                id="stage-hour-scrubber"
                data-testid="hour-scrubber"
                type="range"
                min={10}
                max={16}
                step={1}
                value={selectedHour}
                onChange={(e) => setSelectedHour(Number(e.target.value))}
                aria-label="Replay hour of day"
                className="w-24 accent-[var(--accent-9)]"
              />
              <span className="font-mono text-xs text-muted">
                {computed.avgSnow.toFixed(1)} mm/h · {computed.avgTemp.toFixed(1)} °C
              </span>
            </FloatingPanel>
          </div>

          {/* Focused shop inspector card */}
          {focusedDatum && (
            <FloatingPanel
              padding="md"
              title={`${focusedDatum.shop.name} · ${focusedDatum.shop.region}`}
              actions={
                <Button size="sm" variant="ghost" onClick={() => setFocusedShopId(null)}>
                  Close
                </Button>
              }
              className="pointer-events-auto absolute bottom-20 left-4 z-20 w-[min(340px,calc(100%-2rem))]"
            >
              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={focusedDatum.fit.status === 'calibrating' ? 'warn' : 'brand'}>
                    {focusedDatum.fit.status === 'calibrating'
                      ? `Calibrating (${focusedDatum.fit.cleanWeeksCount}/3 clean weeks)`
                      : `Calibrated · β_snow ${focusedDatum.fit.beta.snow.toFixed(2)}`}
                  </Badge>
                  <span className="font-mono text-xs text-muted">
                    {isForecastDay
                      ? `${focusedDatum.evaluation.expectedBootPairs ?? 0} expected pairs`
                      : `${focusedDatum.evaluation.actualBootPairs} actual pairs`}
                  </span>
                </div>

                {focusedDatum.fit.status === 'calibrating' ? (
                  <p className="m-0 text-xs text-muted">
                    Fewer than 3 clean weather weeks recorded. Showing actual footfall only without weather adjustment or forecast.
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                    <div>
                      <div className="text-muted">{isForecastDay ? 'Forecast' : 'Actual'}</div>
                      <div className="text-sm font-semibold text-fg">
                        {isForecastDay
                          ? Math.round(focusedDatum.evaluation.expectedVisitors ?? 0)
                          : (focusedDatum.evaluation.actualVisitors ?? '—')}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted">Weather</div>
                      <div className="text-sm font-semibold text-fg">
                        {formatSignedPct(focusedDatum.evaluation.weatherImpactPct)}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted">WNI</div>
                      <div className="text-sm font-semibold text-fg">
                        {focusedDatum.evaluation.wni !== null ? focusedDatum.evaluation.wni.toFixed(2) : '—'}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <Link
                    to={`/trail?shop=${focusedDatum.shop.id}`}
                    className="text-xs font-medium text-accent-11 hover:underline"
                  >
                    Open in Trail →
                  </Link>
                  <Link
                    to="/roster"
                    className="text-xs font-medium text-accent-11 hover:underline"
                  >
                    Roster Nudge →
                  </Link>
                </div>
              </div>
            </FloatingPanel>
          )}
        </div>
        ) : null
      }
    </DataState>
  );

  return (
    <>
      <StagePage
        label="Footprints in fresh snow high street"
        view={view}
        title="Footprints in Fresh Snow"
        meta={
          computed
            ? `${computed.items.length} shops · ${activeDay.label} ${formatHourLabel(selectedHour)} · ${computed.avgSnow.toFixed(1)} mm/h snow`
            : 'Loading high street…'
        }
        breadcrumb={
          focusedDatum
            ? [{ label: 'High Street', onClick: () => setFocusedShopId(null) }, { label: focusedDatum.shop.name }]
            : [{ label: 'High Street' }]
        }
        topRight={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              icon={<HelpCircle className="h-4 w-4" />}
              aria-label="Keyboard shortcuts"
              onClick={() => setHelpOpen(true)}
            />
            <ViewToggle
              value={view}
              onChange={setView}
              stageLabel="High Street"
              listLabel="List"
              glass={view === 'stage'}
            />
          </div>
        }
        lenses={<LensBar lenses={LENSES} value={lens} onChange={setLens} />}
        legend={<Legend title="Snow key" items={legendItems} collapsible defaultOpen={false} />}
        bottomRight={
          <ViewAsSwitch
            options={roleOptions}
            value={me?.sub ?? personas[0].sub}
            onChange={(sub) => switchPersona?.(sub)}
          />
        }
        side={
          <TodayPanel
            bare
            title="Today"
            date={activeDay.dayKey}
            items={computed?.todayItems ?? []}
            activeId={focusedShopId ?? undefined}
            onSelect={(item) => item.onClick?.()}
          />
        }
        sideCount={computed?.todayItems.length ?? 0}
        stage={stageElement}
        list={
          computed ? (
            <HighStreetList
              items={computed.items}
              hourLabel={formatHourLabel(selectedHour)}
              isForecast={isForecastDay}
              onSelectShop={(id) => {
                setFocusedShopId(id);
                setView('stage');
              }}
            />
          ) : null
        }
      />

      <Dialog open={helpOpen} onClose={() => setHelpOpen(false)} title="Keyboard shortcuts">
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span>Switch lenses</span>
            <span className="flex gap-1">
              <Kbd>1</Kbd>–<Kbd>5</Kbd>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Toggle High Street / List view</span>
            <Kbd>L</Kbd>
          </div>
          <div className="flex items-center justify-between">
            <span>Cycle View-as persona</span>
            <Kbd>V</Kbd>
          </div>
          <div className="flex items-center justify-between">
            <span>Step hour scrubber</span>
            <span className="flex gap-1">
              <Kbd>[</Kbd> <Kbd>]</Kbd>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Clear focused shop</span>
            <Kbd>Esc</Kbd>
          </div>
        </div>
      </Dialog>
    </>
  );
}
