import type { DataStore } from '@x10/shared/data';
import type { SeedContext } from '@x10/shared/runtime';

import { SEED_COEFFICIENTS } from './domain/config';
import { dotBeta, extractWeatherFeatures } from './domain/modelEngine';
import type { Schema, ShopFormat } from './model';

/** Deterministic Mulberry32 PRNG — never uses Math.random() or Date.now(). */
function mulberry32(seedNum: number): () => number {
  let a = seedNum >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface ShopSpec {
  name: string;
  format: ShopFormat;
  region: string;
  baseVisitors: number;
  conversionRate: number;
  weeksOfHistory: number;
}

const SHOP_SPECS: ShopSpec[] = [
  { name: 'Alder & Loom', format: 'high-street', region: 'North Quarter', baseVisitors: 118, conversionRate: 0.28, weeksOfHistory: 8 },
  { name: 'Bramble Books', format: 'high-street', region: 'North Quarter', baseVisitors: 92, conversionRate: 0.34, weeksOfHistory: 8 },
  { name: 'Frostline Outpost', format: 'high-street', region: 'North Quarter', baseVisitors: 136, conversionRate: 0.24, weeksOfHistory: 8 },
  { name: 'Hearthstone Home', format: 'mall', region: 'North Quarter', baseVisitors: 148, conversionRate: 0.22, weeksOfHistory: 8 },
  { name: 'Cinder Roastery', format: 'high-street', region: 'Harbourside', baseVisitors: 108, conversionRate: 0.41, weeksOfHistory: 8 },
  { name: 'Mercer Woollens', format: 'outlet', region: 'Harbourside', baseVisitors: 124, conversionRate: 0.26, weeksOfHistory: 8 },
  { name: 'Larkspur Apothecary', format: 'mall', region: 'Harbourside', baseVisitors: 86, conversionRate: 0.36, weeksOfHistory: 8 },
  // 8th shop: new opening, only 2 clean weeks of history (< 3 clean weeks -> "calibrating")
  { name: 'Pine & Salt Kiosk', format: 'kiosk', region: 'Harbourside', baseVisitors: 68, conversionRate: 0.45, weeksOfHistory: 2 },
];

const OPEN_HOUR = 10;
const CLOSE_HOUR = 17; // 7 open hours: 10:00..16:00

function utcDayStart(now: Date, dayOffset: number): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + dayOffset, 0, 0, 0, 0));
}

function isoHour(dayStart: Date, hour: number): string {
  return new Date(dayStart.getTime() + hour * 3_600_000).toISOString();
}

function hourShapeMultiplier(dayOfWeek: number, hour: number): number {
  const dowFactor = dayOfWeek === 6 ? 1.24 : dayOfWeek === 0 ? 1.08 : dayOfWeek === 5 ? 1.12 : 0.96;
  const hourCurve: Record<number, number> = {
    10: 0.78,
    11: 0.95,
    12: 1.18,
    13: 1.22,
    14: 1.12,
    15: 1.04,
    16: 0.88,
  };
  return dowFactor * (hourCurve[hour] ?? 1.0);
}

interface WeatherSpec {
  tempC: number;
  snowMmHr: number;
  rainMmHr: number;
  windKmh: number;
  isForecast: boolean;
}

/** Deterministic weather profile per dayOffset (-56..+1) and region. */
function weatherFor(dayOffset: number, hour: number, region: string, rng: () => number): WeatherSpec {
  const regionDelta = region === 'Harbourside' ? 0.6 : 0;

  // Tomorrow's forecast (+1): 2 mm/h snow across both regions
  if (dayOffset === 1) {
    return {
      tempC: Number((-1.2 + regionDelta * 0.5).toFixed(1)),
      snowMmHr: 2.0,
      rainMmHr: 0,
      windKmh: Number((26 + (hour % 3) * 2).toFixed(1)),
      isForecast: true,
    };
  }

  // Today (0): crisp light snow flurries, cold breeze
  if (dayOffset === 0) {
    return {
      tempC: Number((1.4 + regionDelta * 0.4).toFixed(1)),
      snowMmHr: 0.4,
      rainMmHr: 0,
      windKmh: 22,
      isForecast: false,
    };
  }

  // Snow day 3 weeks ago (-21): ~-35% footfall (snow 1.2 mm/h, temp 2.0 C => exp(-0.42 - 0.036) = 0.634)
  if (dayOffset === -21) {
    return {
      tempC: 2.0,
      snowMmHr: 1.2,
      rainMmHr: 0,
      windKmh: 18,
      isForecast: false,
    };
  }

  // Yesterday (-1): mild clean day so yesterday's WNI highlights real store outperformance/underperformance
  if (dayOffset === -1) {
    return {
      tempC: 5.5,
      snowMmHr: 0,
      rainMmHr: 0,
      windKmh: 14,
      isForecast: false,
    };
  }

  // Ensure most weeks have clean days (for >= 4 clean baseline weeks per hour-of-week),
  // while sprinkling snow, cold, rain, and wind across the 8 weeks so IRLS identifies all 4 betas cleanly.
  const absDay = Math.abs(dayOffset);
  const mod = absDay % 7;

  // Keep weeks 1 & 2 (-14..-1) mostly clean so the 2-week shop has 2 clean weeks (< 3 -> calibrating)
  if (dayOffset >= -14 && dayOffset <= -2) {
    if (dayOffset === -10) {
      // Flagged event day
      return { tempC: 4.5, snowMmHr: 0, rainMmHr: 0, windKmh: 15, isForecast: false };
    }
    if (dayOffset === -6) {
      return { tempC: 3.0, snowMmHr: 0, rainMmHr: 1.8, windKmh: 28, isForecast: false };
    }
    return {
      tempC: Number((6.2 + regionDelta + (rng() - 0.5) * 1.2).toFixed(1)),
      snowMmHr: 0,
      rainMmHr: 0,
      windKmh: Number((12 + rng() * 6).toFixed(1)),
      isForecast: false,
    };
  }

  // Older weeks (-56..-15): mix of clean days (~60%) and varied weather (~40%)
  if (mod === 2) {
    // Snowy days across weeks with varied temp so snow & cold decorrelate cleanly
    return {
      tempC: Number((absDay % 14 === 2 ? -1.5 : 1.5).toFixed(1)),
      snowMmHr: Number((1.4 + (hour % 3) * 0.5).toFixed(1)),
      rainMmHr: 0,
      windKmh: Number((16 + (hour % 3) * 4).toFixed(1)),
      isForecast: false,
    };
  }
  if (mod === 4) {
    // Rainy windy day
    return {
      tempC: Number((3.8 + regionDelta).toFixed(1)),
      snowMmHr: 0,
      rainMmHr: Number((2.2 + (hour % 3) * 0.5).toFixed(1)),
      windKmh: Number((32 + (hour % 3) * 4).toFixed(1)),
      isForecast: false,
    };
  }
  if (mod === 5 && absDay % 10 === 5) {
    // Cold dry snap
    return {
      tempC: Number((-3.5 + (hour - 12) * 0.3).toFixed(1)),
      snowMmHr: 0,
      rainMmHr: 0,
      windKmh: Number((28 + rng() * 6).toFixed(1)),
      isForecast: false,
    };
  }

  // Clean mild day
  return {
    tempC: Number((6.5 + regionDelta + (rng() - 0.5) * 2).toFixed(1)),
    snowMmHr: 0,
    rainMmHr: 0,
    windKmh: Number((11 + rng() * 7).toFixed(1)),
    isForecast: false,
  };
}

/** Deterministic seed for Snow Footprints (Day 10.6). */
export async function seed(store: DataStore<Schema>, ctx: SeedContext): Promise<void> {
  const [admin, planner] = ctx.people;
  const ownerSub = planner?.sub ?? admin.sub;
  const rng = mulberry32(1062026);

  const shopRepo = store.repo('Shop');
  const weatherRepo = store.repo('WeatherHour');
  const countRepo = store.repo('HourlyCount');
  const liftRepo = store.repo('EventLift');
  const callRepo = store.repo('StaffingCall');

  // 1. Create the 8 shops
  const createdShops = [];
  for (const spec of SHOP_SPECS) {
    const shop = await shopRepo.create({
      name: spec.name,
      format: spec.format,
      region: spec.region,
      openHour: OPEN_HOUR,
      closeHour: CLOSE_HOUR,
      createdBy: admin.sub,
    });
    createdShops.push({ shop, spec });
  }

  // 2. Build 8 weeks of weather (-56..+1) for both regions
  const regions = ['North Quarter', 'Harbourside'];
  const weatherLookup = new Map<string, WeatherSpec>();
  const weatherCreates: Array<Omit<Schema['WeatherHour'], 'id'>> = [];

  for (let dayOffset = -56; dayOffset <= 1; dayOffset++) {
    const dStart = utcDayStart(ctx.now, dayOffset);
    for (const region of regions) {
      for (let h = OPEN_HOUR; h < CLOSE_HOUR; h++) {
        const w = weatherFor(dayOffset, h, region, rng);
        const hourIso = isoHour(dStart, h);
        weatherLookup.set(`${region}|${hourIso}`, w);
        weatherCreates.push({
          region,
          hour: hourIso,
          tempC: w.tempC,
          snowMmHr: w.snowMmHr,
          rainMmHr: w.rainMmHr,
          windKmh: w.windKmh,
          isForecast: w.isForecast,
          createdBy: ownerSub,
        });
      }
    }
  }

  // Sequential writes so MemoryStore/localStorage snapshots never race
  for (const row of weatherCreates) {
    await weatherRepo.create(row);
  }

  // 3. Build hourly counts for each shop (-56..0, or -14..0 for the calibrating kiosk)
  const countCreates: Array<Omit<Schema['HourlyCount'], 'id'>> = [];
  for (let sIdx = 0; sIdx < createdShops.length; sIdx++) {
    const { shop, spec } = createdShops[sIdx];
    const startOffset = spec.weeksOfHistory === 2 ? -6 : -56;

    for (let dayOffset = startOffset; dayOffset <= 0; dayOffset++) {
      const dStart = utcDayStart(ctx.now, dayOffset);
      const dow = dStart.getUTCDay();
      const isFlaggedEventDay = dayOffset === -10;
      const isYesterday = dayOffset === -1;

      for (let h = OPEN_HOUR; h < CLOSE_HOUR; h++) {
        const hourIso = isoHour(dStart, h);
        const w = weatherLookup.get(`${shop.region}|${hourIso}`)!;
        const base = spec.baseVisitors * hourShapeMultiplier(dow, h);
        const f = extractWeatherFeatures(w);
        const weatherMult = Math.exp(dotBeta(SEED_COEFFICIENTS, f));

        // Subtle deterministic noise (±2.5%) so IRLS recovers β_snow within ±0.05
        const noise = 1 + (rng() - 0.5) * 0.05;
        let expected = base * weatherMult * noise;

        if (isFlaggedEventDay) {
          expected *= 1.65;
        }
        // Yesterday: differentiate best and worst WNI slightly for the Today panel & Thaw Report
        if (isYesterday) {
          if (sIdx === 0) expected *= 1.18; // Alder & Loom: strongest WNI yesterday
          if (sIdx === 3) expected *= 0.84; // Hearthstone Home: weakest WNI yesterday
        }

        const visitors = Math.max(4, Math.round(expected));
        const transactions = Math.min(visitors, Math.max(1, Math.round(visitors * spec.conversionRate * (0.94 + rng() * 0.12))));

        countCreates.push({
          shopId: shop.id,
          hour: hourIso,
          visitors,
          transactions,
          flagged: isFlaggedEventDay,
          createdBy: ownerSub,
        });
      }
    }
  }

  for (const row of countCreates) {
    await countRepo.create(row);
  }

  // 4. EventLifts: one expiring today (high street lantern evening), one on the past flagged day
  const todayIso = utcDayStart(ctx.now, 0).toISOString();
  await liftRepo.create({
    shopId: null,
    day: todayIso,
    liftPct: 22,
    reason: 'Winter lantern twilight market and late-night high street trading',
    createdBy: ownerSub,
  });

  // 5. One logged StaffingCall on tomorrow's snow forecast for Frostline Outpost
  const tomorrowIso = utcDayStart(ctx.now, 1).toISOString();
  await callRepo.create({
    shopId: createdShops[2].shop.id,
    day: tomorrowIso,
    extraStaffHours: -24,
    modelLiftPct: -54,
    reason: 'Forecast 2 mm/h snow cuts footfall by half; trimming floor roster to core winter cover.',
    createdBy: ownerSub,
  });
}
