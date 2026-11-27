import { useCallback, useMemo, useState } from 'react';
import { Check, SlidersHorizontal } from 'lucide-react';

import { useAsync } from '@x10/shared/lib';
import { AdminOnly, useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  Card,
  DataState,
  Field,
  InlineError,
  Input,
  PageHeader,
  Section,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Toast,
  Tr,
} from '@x10/shared/ui';

import { evaluateDayStaffing, fitShopModel, indexWeather, toDayKey } from '../domain/modelEngine';
import { loadSnapshot, logStaffingCall, updateModelConfig } from '../domain/store';
import type { Schema } from '../model';
import { formatSignedPct } from '../stage/types';

function shiftDayKey(base: string, delta: number): string {
  const d = new Date(`${base}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return toDayKey(d.toISOString());
}

export function RosterNudgePage() {
  const { store, me } = useApp<Schema>();
  const load = useCallback(() => loadSnapshot(store), [store]);
  const state = useAsync(load, [load]);

  const [loggingShopId, setLoggingShopId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [cfgErr, setCfgErr] = useState<string | null>(null);
  const [savingCfg, setSavingCfg] = useState(false);

  const [ridgeLambda, setRidgeLambda] = useState('');
  const [visPerStaff, setVisPerStaff] = useState('');
  const [thresholdPct, setThresholdPct] = useState('');

  const data = state.data;
  const tomorrowKey = useMemo(() => {
    const counts = data?.counts ?? [];
    const latest = counts.length > 0 ? toDayKey(counts[counts.length - 1].hour) : toDayKey(new Date().toISOString());
    return shiftDayKey(latest, 1);
  }, [data]);

  const proposals = useMemo(() => {
    if (!data) return [];
    const wIdx = indexWeather(data.weather);
    return data.shops.map((shop) => {
      const fit = fitShopModel(shop, data.counts, wIdx, data.eventLifts, data.config);
      return evaluateDayStaffing(shop, fit, tomorrowKey, wIdx, data.eventLifts, data.config);
    });
  }, [data, tomorrowKey]);

  const triggeredCount = proposals.filter((p) => p.shouldPropose).length;
  const totalDeltaHours = proposals.reduce((acc, p) => acc + p.deltaStaffHours, 0);

  const handleLogCall = async (p: (typeof proposals)[number]) => {
    if (!me) return;
    setLoggingShopId(p.shopId);
    try {
      await logStaffingCall(store, me, {
        shopId: p.shopId,
        day: p.dayKey,
        extraStaffHours: p.deltaStaffHours,
        modelLiftPct: Number(p.modelLiftPct.toFixed(1)),
        reason: `Proposed by forecast snow model (${formatSignedPct(p.variancePct)} vs roster baseline).`,
      });
      await state.reload();
      setToast(`Staffing call logged for ${p.shopName}.`);
    } finally {
      setLoggingShopId(null);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me || !data) return;
    setCfgErr(null);
    setSavingCfg(true);
    try {
      await updateModelConfig(store, me, {
        ridgeLambda: ridgeLambda ? Number(ridgeLambda) : data.config.ridgeLambda,
        visitorsPerStaffHour: visPerStaff ? Number(visPerStaff) : data.config.visitorsPerStaffHour,
        staffingCallThresholdPct: thresholdPct ? Number(thresholdPct) : data.config.staffingCallThresholdPct,
      });
      await state.reload();
      setToast('Model & staffing constants updated.');
    } catch (err) {
      setCfgErr(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSavingCfg(false);
    }
  };

  const shopNameMap = useMemo(() => new Map((data?.shops ?? []).map((s) => [s.id, s.name])), [data]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roster Nudge"
        subtitle={`Tomorrow's forecast (${tomorrowKey}) staffing calls proposed at ≥${data?.config.staffingCallThresholdPct ?? 15}% variance.`}
      />

      <DataState state={state} isEmpty={(d) => d.shops.length === 0}>
        {() => (
          <>
        <StatStrip>
          <Stat label="Calls proposed (≥15%)" value={triggeredCount} tone={triggeredCount > 0 ? 'brand' : 'ok'} />
          <Stat label="Net staff-hour delta" value={`${totalDeltaHours > 0 ? '+' : ''}${totalDeltaHours}h`} />
          <Stat label="Logged calls" value={data?.staffingCalls.length ?? 0} />
          <Stat label="Ratio rule" value={`1 staff / ${data?.config.visitorsPerStaffHour ?? 14} vis`} />
        </StatStrip>

        <Section title={`Proposed adjustments for ${tomorrowKey}`}>
          <TableWrap label="Tomorrow staffing proposals">
            <Table>
              <thead>
                <tr>
                  <Th>Shop</Th>
                  <Th>Status</Th>
                  <Th numeric>Baseline hrs</Th>
                  <Th numeric>Forecast hrs</Th>
                  <Th numeric>Delta</Th>
                  <Th numeric>Variance</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {proposals.map((p) => (
                  <Tr key={p.shopId}>
                    <Td className="font-medium text-fg">{p.shopName}</Td>
                    <Td>
                      <Badge tone={p.status === 'calibrating' ? 'warn' : p.shouldPropose ? 'brand' : 'ok'}>
                        {p.status === 'calibrating' ? 'Calibrating' : p.shouldPropose ? 'Call proposed' : 'Within band'}
                      </Badge>
                    </Td>
                    <Td numeric>{p.status === 'calibrating' ? '—' : `${p.baselineStaffHours}h`}</Td>
                    <Td numeric>{p.status === 'calibrating' ? '—' : `${p.forecastStaffHours}h`}</Td>
                    <Td numeric>
                      {p.status === 'calibrating' ? '—' : `${p.deltaStaffHours > 0 ? '+' : ''}${p.deltaStaffHours}h`}
                    </Td>
                    <Td numeric>{p.status === 'calibrating' ? '—' : formatSignedPct(p.variancePct)}</Td>
                    <Td numeric>
                      {p.shouldPropose && (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Check className="h-3.5 w-3.5" />}
                          busy={loggingShopId === p.shopId}
                          onClick={() => handleLogCall(p)}
                        >
                          Log call
                        </Button>
                      )}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        </Section>

        <Section title="Logged staffing calls">
          <TableWrap label="Logged staffing calls">
            <Table density="compact">
              <thead>
                <tr>
                  <Th>Day</Th>
                  <Th>Shop</Th>
                  <Th numeric>Extra hrs</Th>
                  <Th numeric>Model lift</Th>
                  <Th>Reason</Th>
                </tr>
              </thead>
              <tbody>
                {(data?.staffingCalls ?? []).map((c) => (
                  <Tr key={c.id}>
                    <Td className="font-mono text-xs">{toDayKey(c.day)}</Td>
                    <Td>{shopNameMap.get(c.shopId) ?? c.shopId}</Td>
                    <Td numeric>{`${c.extraStaffHours > 0 ? '+' : ''}${c.extraStaffHours}h`}</Td>
                    <Td numeric>{formatSignedPct(c.modelLiftPct)}</Td>
                    <Td muted>{c.reason ?? '—'}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        </Section>

        <AdminOnly>
          <Section title="Model & staffing constants (Retail Ops Lead)">
            <Card>
              <form onSubmit={handleSaveConfig} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Ridge penalty λ" htmlFor="cfg-lambda">
                    <Input
                      id="cfg-lambda"
                      type="number"
                      step="0.1"
                      value={ridgeLambda || String(data?.config.ridgeLambda ?? 1)}
                      onChange={(e) => setRidgeLambda(e.target.value)}
                    />
                  </Field>
                  <Field label="Visitors per staff-hour" htmlFor="cfg-vis">
                    <Input
                      id="cfg-vis"
                      type="number"
                      step="1"
                      value={visPerStaff || String(data?.config.visitorsPerStaffHour ?? 14)}
                      onChange={(e) => setVisPerStaff(e.target.value)}
                    />
                  </Field>
                  <Field label="Proposal threshold (%)" htmlFor="cfg-thresh">
                    <Input
                      id="cfg-thresh"
                      type="number"
                      step="1"
                      value={thresholdPct || String(data?.config.staffingCallThresholdPct ?? 15)}
                      onChange={(e) => setThresholdPct(e.target.value)}
                    />
                  </Field>
                </div>
                <InlineError error={cfgErr} />
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" icon={<SlidersHorizontal className="h-4 w-4" />} busy={savingCfg}>
                    Save constants
                  </Button>
                </div>
              </form>
            </Card>
          </Section>
        </AdminOnly>
          </>
        )}
      </DataState>

      {toast && <Toast message={toast} tone="ok" onDone={() => setToast(null)} />}
    </div>
  );
}
