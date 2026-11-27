import { PermissionError, RuleError, type DataStore } from '@x10/shared/data';
import type { Person } from '@x10/shared/identity';
import { checkText } from '@x10/shared/lib';

import {
  limits,
  type EventLift,
  type HourlyCount,
  type Schema,
  type Shop,
  type StaffingCall,
  type WeatherHour,
} from '../model';
import { DEFAULT_MODEL_CONFIG, type ModelConfig } from './config';
import { parseCounterCsv, toDayKey, toHourKey, type ParsedCsvRow } from './modelEngine';

export interface FootprintsSnapshot {
  shops: Shop[];
  counts: HourlyCount[];
  weather: WeatherHour[];
  eventLifts: EventLift[];
  staffingCalls: StaffingCall[];
  config: ModelConfig;
}

const CONFIG_MARKER_PREFIX = 'cfg:';

function parseConfigKey(key: string): Partial<ModelConfig> | null {
  if (!key.startsWith(CONFIG_MARKER_PREFIX)) return null;
  const parts = key.slice(CONFIG_MARKER_PREFIX.length).split(':').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  return {
    ridgeLambda: parts[0],
    visitorsPerStaffHour: parts[1],
    minStaffPerHour: parts[2],
    staffingCallThresholdPct: parts[3],
  };
}

function encodeConfigKey(cfg: ModelConfig): string {
  return `${CONFIG_MARKER_PREFIX}${cfg.ridgeLambda}:${cfg.visitorsPerStaffHour}:${cfg.minStaffPerHour}:${cfg.staffingCallThresholdPct}`;
}

export async function loadSnapshot(store: DataStore<Schema>): Promise<FootprintsSnapshot> {
  const [shops, counts, weather, eventLifts, staffingCalls, markers] = await Promise.all([
    store.repo('Shop').list({ orderBy: { field: 'name', dir: 'asc' }, limit: 100 }),
    store.repo('HourlyCount').list({ orderBy: { field: 'hour', dir: 'asc' }, limit: 10000 }),
    store.repo('WeatherHour').list({ orderBy: { field: 'hour', dir: 'asc' }, limit: 10000 }),
    store.repo('EventLift').list({ orderBy: { field: 'day', dir: 'desc' }, limit: 500 }),
    store.repo('StaffingCall').list({ orderBy: { field: 'day', dir: 'desc' }, limit: 500 }),
    store.repo('AppMarker').list({ limit: 100 }),
  ]);

  let config: ModelConfig = { ...DEFAULT_MODEL_CONFIG };
  const cfgMarker = markers.find((m) => m.key.startsWith(CONFIG_MARKER_PREFIX));
  if (cfgMarker) {
    const parsed = parseConfigKey(cfgMarker.key);
    if (parsed) config = { ...DEFAULT_MODEL_CONFIG, ...parsed };
  }

  return { shops, counts, weather, eventLifts, staffingCalls, config };
}

/** Upsert a single hourly count, enforcing uniqueness on (shopId, hour). */
export async function recordHourlyCount(
  store: DataStore<Schema>,
  me: Person,
  input: { shopId: string; hour: string; visitors: number; transactions: number; flagged: boolean },
): Promise<HourlyCount> {
  if (!Number.isInteger(input.visitors) || input.visitors < 0) {
    throw new RuleError('Visitors must be a non-negative whole number.');
  }
  if (!Number.isInteger(input.transactions) || input.transactions < 0 || input.transactions > input.visitors) {
    throw new RuleError('Transactions must be between 0 and visitors.');
  }
  const normHour = toHourKey(input.hour);
  const existing = (await store.repo('HourlyCount').list({ limit: 10000 })).find(
    (c) => c.shopId === input.shopId && toHourKey(c.hour) === normHour,
  );
  if (existing) {
    if (existing.createdBy !== me.sub && !me.isAdmin) {
      throw new PermissionError('Only the creator of this count or an ops lead can update it.');
    }
    return store.repo('HourlyCount').update(existing.id, {
      visitors: input.visitors,
      transactions: input.transactions,
      flagged: input.flagged,
    });
  }
  return store.repo('HourlyCount').create({
    shopId: input.shopId,
    hour: normHour,
    visitors: input.visitors,
    transactions: input.transactions,
    flagged: input.flagged,
    createdBy: me.sub,
  });
}

/** Import valid rows from a counter CSV into HourlyCount. */
export async function importCounterCsv(
  store: DataStore<Schema>,
  me: Person,
  csvText: string,
): Promise<{ imported: number; rows: ParsedCsvRow[] }> {
  const shops = await store.repo('Shop').list();
  const rows = parseCounterCsv(csvText, shops);
  const valid = rows.filter((r) => !r.error && r.shopId);
  if (valid.length === 0) {
    throw new RuleError('No valid rows found to import.');
  }

  const existingList = await store.repo('HourlyCount').list({ limit: 10000 });
  const existingMap = new Map(existingList.map((c) => [`${c.shopId}|${toHourKey(c.hour)}`, c]));

  let imported = 0;
  for (const row of valid) {
    const key = `${row.shopId}|${row.hourIso}`;
    const existing = existingMap.get(key);
    if (existing) {
      if (existing.createdBy === me.sub || me.isAdmin) {
        await store.repo('HourlyCount').update(existing.id, {
          visitors: row.visitors,
          transactions: row.transactions,
          flagged: row.flagged,
        });
        imported++;
      }
    } else {
      await store.repo('HourlyCount').create({
        shopId: row.shopId!,
        hour: row.hourIso,
        visitors: row.visitors,
        transactions: row.transactions,
        flagged: row.flagged,
        createdBy: me.sub,
      });
      imported++;
    }
  }
  return { imported, rows };
}

/** Create or update a WeatherHour entry for a region and UTC hour. */
export async function recordWeatherHour(
  store: DataStore<Schema>,
  me: Person,
  input: {
    region: string;
    hour: string;
    tempC: number;
    snowMmHr: number;
    rainMmHr: number;
    windKmh: number;
    isForecast: boolean;
  },
): Promise<WeatherHour> {
  const regionErr = checkText(input.region, { ...limits.region, label: 'Region' });
  if (regionErr) throw new RuleError(regionErr);
  if (input.snowMmHr < 0 || input.rainMmHr < 0 || input.windKmh < 0) {
    throw new RuleError('Snow, rain, and wind values cannot be negative.');
  }
  const normHour = toHourKey(input.hour);
  const existing = (await store.repo('WeatherHour').list({ limit: 10000 })).find(
    (w) => w.region === input.region.trim() && toHourKey(w.hour) === normHour,
  );
  if (existing) {
    if (existing.createdBy !== me.sub && !me.isAdmin) {
      throw new PermissionError('Only the creator of this weather hour or an ops lead can update it.');
    }
    return store.repo('WeatherHour').update(existing.id, {
      tempC: input.tempC,
      snowMmHr: input.snowMmHr,
      rainMmHr: input.rainMmHr,
      windKmh: input.windKmh,
      isForecast: input.isForecast,
    });
  }
  return store.repo('WeatherHour').create({
    region: input.region.trim(),
    hour: normHour,
    tempC: input.tempC,
    snowMmHr: input.snowMmHr,
    rainMmHr: input.rainMmHr,
    windKmh: input.windKmh,
    isForecast: input.isForecast,
    createdBy: me.sub,
  });
}

/** Rule 5: add an EventLift override (reason >= 20 chars). */
export async function addEventLift(
  store: DataStore<Schema>,
  me: Person,
  input: { shopId: string | null; day: string; liftPct: number; reason: string },
): Promise<EventLift> {
  const err = checkText(input.reason, { ...limits.eventLiftReason, label: 'Reason' });
  if (err) throw new RuleError(err);
  if (input.liftPct < -80 || input.liftPct > 200) {
    throw new RuleError('Event lift must be between -80% and +200%.');
  }
  const dayIso = `${toDayKey(input.day)}T00:00:00.000Z`;
  return store.repo('EventLift').create({
    shopId: input.shopId,
    day: dayIso,
    liftPct: input.liftPct,
    reason: input.reason.trim(),
    createdBy: me.sub,
  });
}

export async function removeEventLift(store: DataStore<Schema>, me: Person, id: string): Promise<void> {
  const existing = await store.repo('EventLift').get(id);
  if (!existing) return;
  if (existing.createdBy !== me.sub && !me.isAdmin) {
    throw new PermissionError('Only the creator or an ops lead can delete an event lift.');
  }
  await store.repo('EventLift').remove(id);
}

/** Log a StaffingCall decision for a shop and day. */
export async function logStaffingCall(
  store: DataStore<Schema>,
  me: Person,
  input: { shopId: string; day: string; extraStaffHours: number; modelLiftPct: number; reason?: string },
): Promise<StaffingCall> {
  const trimmedReason = input.reason?.trim() ?? '';
  if (trimmedReason.length > limits.staffingCallReason.max) {
    throw new RuleError(`Reason must be at most ${limits.staffingCallReason.max} characters.`);
  }
  const dayIso = `${toDayKey(input.day)}T00:00:00.000Z`;
  return store.repo('StaffingCall').create({
    shopId: input.shopId,
    day: dayIso,
    extraStaffHours: input.extraStaffHours,
    modelLiftPct: input.modelLiftPct,
    reason: trimmedReason || null,
    createdBy: me.sub,
  });
}

/** Admin-only: update model and staffing constants (enforced in domain). */
export async function updateModelConfig(
  store: DataStore<Schema>,
  me: Person,
  patch: Partial<Pick<ModelConfig, 'ridgeLambda' | 'visitorsPerStaffHour' | 'minStaffPerHour' | 'staffingCallThresholdPct'>>,
  now = new Date(),
): Promise<ModelConfig> {
  if (!me.isAdmin) {
    throw new PermissionError('Only the Retail Ops Lead (admin) can change model and staffing constants.');
  }
  const markers = await store.repo('AppMarker').list({ limit: 100 });
  const existing = markers.find((m) => m.key.startsWith(CONFIG_MARKER_PREFIX));
  const current: ModelConfig = existing
    ? { ...DEFAULT_MODEL_CONFIG, ...(parseConfigKey(existing.key) ?? {}) }
    : { ...DEFAULT_MODEL_CONFIG };
  const next: ModelConfig = {
    ...current,
    ...patch,
  };
  if (next.ridgeLambda < 0.01 || next.ridgeLambda > 50) {
    throw new RuleError('Ridge penalty λ must be between 0.01 and 50.');
  }
  if (next.visitorsPerStaffHour < 4 || next.visitorsPerStaffHour > 50) {
    throw new RuleError('Visitors per staff-hour must be between 4 and 50.');
  }
  if (next.staffingCallThresholdPct < 5 || next.staffingCallThresholdPct > 50) {
    throw new RuleError('Staffing call threshold must be between 5% and 50%.');
  }

  const encoded = encodeConfigKey(next);
  if (existing) {
    await store.repo('AppMarker').update(existing.id, { key: encoded, createdAt: now.toISOString() });
  } else {
    await store.repo('AppMarker').create({
      key: encoded,
      createdAt: now.toISOString(),
    });
  }
  return next;
}
