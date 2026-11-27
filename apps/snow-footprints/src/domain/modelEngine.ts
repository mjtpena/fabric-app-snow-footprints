import type { EventLift, HourlyCount, Shop, WeatherHour } from '../model';
import { DEFAULT_MODEL_CONFIG, WEATHER_FEATURE_BOUNDS, type ModelConfig } from './config';

export interface WeatherFeatures {
  snow: number;
  cold: number;
  rain: number;
  wind: number;
}

export interface WeatherCoefficients {
  snow: number;
  cold: number;
  rain: number;
  wind: number;
}

export interface ShopModelFit {
  shopId: string;
  status: 'calibrated' | 'calibrating';
  cleanWeeksCount: number;
  sampleSize: number;
  iterations: number;
  converged: boolean;
  beta: WeatherCoefficients;
  dispersion: number;
  /** Keyed by `${dayOfWeek}-${hourOfDay}` (UTC). */
  baselines: Record<string, number>;
}

export interface HourEvaluation {
  shopId: string;
  hourIso: string;
  dayKey: string;
  hourOfDay: number;
  status: 'calibrated' | 'calibrating';
  baseline: number | null;
  actualVisitors: number | null;
  actualTransactions: number | null;
  flagged: boolean;
  expectedVisitors: number | null;
  forecastLow80: number | null;
  forecastHigh80: number | null;
  weatherMultiplier: number | null;
  weatherImpactPct: number | null;
  eventLiftPct: number;
  rawIndex: number | null;
  wni: number | null;
  actualBootPairs: number;
  expectedBootPairs: number | null;
  missingBootPairs: number;
  conversionPct: number | null;
  actualStaffHours: number | null;
  expectedStaffHours: number | null;
  baselineStaffHours: number | null;
}

export interface DayStaffingProposal {
  shopId: string;
  shopName: string;
  dayKey: string;
  status: 'calibrated' | 'calibrating';
  baselineStaffHours: number;
  forecastStaffHours: number;
  deltaStaffHours: number;
  variancePct: number;
  modelLiftPct: number;
  shouldPropose: boolean;
  totalForecastVisitors: number;
  totalBaselineVisitors: number;
}

export interface ParsedCsvRow {
  lineNumber: number;
  shopName: string;
  shopId: string | null;
  hourIso: string;
  visitors: number;
  transactions: number;
  flagged: boolean;
  error: string | null;
}

/** Extract YYYY-MM-DD in UTC from an ISO timestamp or date string. */
export function toDayKey(iso: string): string {
  return iso.slice(0, 10);
}

/** Normalize an ISO timestamp to the top of the UTC hour (`YYYY-MM-DDTHH:00:00.000Z`). */
export function toHourKey(iso: string): string {
  const d = new Date(iso);
  d.setUTCMinutes(0, 0, 0);
  return d.toISOString();
}

/** UTC hour-of-week key `${dayOfWeek}-${hourOfDay}`. */
export function hourOfWeekKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCDay()}-${d.getUTCHours()}`;
}

/** UTC week bucket index (days since epoch / 7, floored). */
export function utcWeekBucket(iso: string): number {
  const d = new Date(iso);
  return Math.floor(d.getTime() / (7 * 86_400_000));
}

/** Compute median of a non-empty numeric array. */
export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Rule 2 feature vector x = [min(snow, 5), max(0, 5 - T)/10, min(rain, 5), max(0, wind - 20)/20]. */
export function extractWeatherFeatures(w: Pick<WeatherHour, 'tempC' | 'snowMmHr' | 'rainMmHr' | 'windKmh'>): WeatherFeatures {
  return {
    snow: Math.min(Math.max(0, w.snowMmHr), WEATHER_FEATURE_BOUNDS.maxSnowMmHr),
    cold: Math.max(0, WEATHER_FEATURE_BOUNDS.coldRefTempC - w.tempC) / WEATHER_FEATURE_BOUNDS.coldDivisor,
    rain: Math.min(Math.max(0, w.rainMmHr), WEATHER_FEATURE_BOUNDS.maxRainMmHr),
    wind: Math.max(0, w.windKmh - WEATHER_FEATURE_BOUNDS.windRefKmh) / WEATHER_FEATURE_BOUNDS.windDivisor,
  };
}

export function featureVector(f: WeatherFeatures): [number, number, number, number] {
  return [f.snow, f.cold, f.rain, f.wind];
}

export function dotBeta(beta: WeatherCoefficients, f: WeatherFeatures): number {
  return beta.snow * f.snow + beta.cold * f.cold + beta.rain * f.rain + beta.wind * f.wind;
}

/** Rule 1: is this hour from a clean weather week (snow <= 0.2, temp >= 0, not flagged, no event lift)? */
export function isCleanHour(
  count: HourlyCount,
  weather: WeatherHour | undefined,
  hasEventLift: boolean,
  cfg: ModelConfig = DEFAULT_MODEL_CONFIG,
): boolean {
  if (count.flagged || hasEventLift) return false;
  if (!weather) return false;
  return weather.snowMmHr <= cfg.cleanMaxSnowMmHr && weather.tempC >= cfg.cleanMinTempC;
}

/** Rule 5: find active EventLift multiplier for a shop on a given YYYY-MM-DD day. */
export function activeEventLiftPct(eventLifts: EventLift[], shopId: string, dayKey: string): number {
  let total = 0;
  for (const ev of eventLifts) {
    if (toDayKey(ev.day) !== dayKey) continue;
    if (ev.shopId === null || ev.shopId === shopId) {
      total += ev.liftPct;
    }
  }
  return total;
}

export function hasEventLiftOnDay(eventLifts: EventLift[], shopId: string, dayKey: string): boolean {
  return eventLifts.some((ev) => toDayKey(ev.day) === dayKey && (ev.shopId === null || ev.shopId === shopId));
}

/** Solve A * x = b for a 4x4 symmetric positive-definite matrix using partial pivoting Gaussian elimination. */
function solve4x4(A: number[][], b: number[]): [number, number, number, number] {
  const n = 4;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-12) continue;
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / diag;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }
  const x = [0, 0, 0, 0];
  for (let r = n - 1; r >= 0; r--) {
    let sum = M[r][n];
    for (let c = r + 1; c < n; c++) sum -= M[r][c] * x[c];
    x[r] = Math.abs(M[r][r]) < 1e-12 ? 0 : sum / M[r][r];
  }
  return [x[0], x[1], x[2], x[3]];
}

export interface IrlsObservation {
  y: number;
  base: number;
  x: [number, number, number, number];
}

/**
 * Rule 2: Poisson regression with offset ln(base) fitted by IRLS with ridge penalty λ.
 * ln μ = ln(base) + β · x
 */
export function fitPoissonIrls(
  observations: IrlsObservation[],
  cfg: ModelConfig = DEFAULT_MODEL_CONFIG,
): { beta: WeatherCoefficients; dispersion: number; iterations: number; converged: boolean } {
  const zero: WeatherCoefficients = { snow: 0, cold: 0, rain: 0, wind: 0 };
  if (observations.length === 0) {
    return { beta: zero, dispersion: 1, iterations: 0, converged: true };
  }

  let b: [number, number, number, number] = [0, 0, 0, 0];
  let iterations = 0;
  let converged = false;

  for (let iter = 0; iter < cfg.maxIrlsIterations; iter++) {
    iterations = iter + 1;
    // Hessian H = X^T W X + λ I, Gradient g = X^T (y - μ) - λ b
    const H: number[][] = [
      [cfg.ridgeLambda, 0, 0, 0],
      [0, cfg.ridgeLambda, 0, 0],
      [0, 0, cfg.ridgeLambda, 0],
      [0, 0, 0, cfg.ridgeLambda],
    ];
    const g: number[] = [
      -cfg.ridgeLambda * b[0],
      -cfg.ridgeLambda * b[1],
      -cfg.ridgeLambda * b[2],
      -cfg.ridgeLambda * b[3],
    ];

    for (const obs of observations) {
      if (obs.base <= 0) continue;
      const lin = obs.x[0] * b[0] + obs.x[1] * b[1] + obs.x[2] * b[2] + obs.x[3] * b[3];
      const clampedLin = Math.max(-8, Math.min(8, lin));
      const mu = Math.max(1e-6, obs.base * Math.exp(clampedLin));
      const resid = obs.y - mu;

      for (let j = 0; j < 4; j++) {
        g[j] += obs.x[j] * resid;
        for (let k = j; k < 4; k++) {
          H[j][k] += mu * obs.x[j] * obs.x[k];
        }
      }
    }
    for (let j = 0; j < 4; j++) {
      for (let k = 0; k < j; k++) {
        H[j][k] = H[k][j];
      }
    }

    const delta = solve4x4(H, g);
    let maxDelta = 0;
    for (let j = 0; j < 4; j++) {
      b[j] += delta[j];
      maxDelta = Math.max(maxDelta, Math.abs(delta[j]));
    }
    if (maxDelta < cfg.irlsTolerance) {
      converged = true;
      break;
    }
  }

  // Rule 3: Dispersion φ = max(1, Pearson χ² / (n - p))
  const p = 4;
  let pearsonChi2 = 0;
  let validN = 0;
  for (const obs of observations) {
    if (obs.base <= 0) continue;
    const lin = obs.x[0] * b[0] + obs.x[1] * b[1] + obs.x[2] * b[2] + obs.x[3] * b[3];
    const mu = Math.max(1e-6, obs.base * Math.exp(Math.max(-8, Math.min(8, lin))));
    pearsonChi2 += ((obs.y - mu) * (obs.y - mu)) / mu;
    validN++;
  }
  const dispersion = validN > p ? Math.max(1, pearsonChi2 / (validN - p)) : 1;

  return {
    beta: { snow: b[0], cold: b[1], rain: b[2], wind: b[3] },
    dispersion,
    iterations,
    converged,
  };
}

/** Build a lookup map of WeatherHour by `${region}|${hourKey}`. */
export function indexWeather(weather: WeatherHour[]): Map<string, WeatherHour> {
  const map = new Map<string, WeatherHour>();
  for (const w of weather) {
    map.set(`${w.region}|${toHourKey(w.hour)}`, w);
  }
  return map;
}

/** Fit Rule 1 baselines + Rule 2 IRLS model for a single shop. */
export function fitShopModel(
  shop: Shop,
  counts: HourlyCount[],
  weatherIndex: Map<string, WeatherHour>,
  eventLifts: EventLift[],
  cfg: ModelConfig = DEFAULT_MODEL_CONFIG,
): ShopModelFit {
  const shopCounts = counts
    .filter((c) => c.shopId === shop.id)
    .sort((a, b) => a.hour.localeCompare(b.hour));

  // Group clean observations by hour-of-week and track distinct clean weeks
  const cleanByHow = new Map<string, number[]>();
  const cleanWeeks = new Set<number>();

  for (const c of shopCounts) {
    const w = weatherIndex.get(`${shop.region}|${toHourKey(c.hour)}`);
    const liftExists = hasEventLiftOnDay(eventLifts, shop.id, toDayKey(c.hour));
    if (!isCleanHour(c, w, liftExists, cfg)) continue;
    cleanWeeks.add(utcWeekBucket(c.hour));
    const how = hourOfWeekKey(c.hour);
    const arr = cleanByHow.get(how) ?? [];
    arr.push(c.visitors);
    cleanByHow.set(how, arr);
  }

  const cleanWeeksCount = cleanWeeks.size;
  if (cleanWeeksCount < cfg.minCleanWeeksForModel) {
    return {
      shopId: shop.id,
      status: 'calibrating',
      cleanWeeksCount,
      sampleSize: 0,
      iterations: 0,
      converged: false,
      beta: { snow: 0, cold: 0, rain: 0, wind: 0 },
      dispersion: 1,
      baselines: {},
    };
  }

  // Rule 1: median of the last 4 same-hour counts from clean weeks only
  const baselines: Record<string, number> = {};
  for (const [how, arr] of cleanByHow.entries()) {
    const recent = arr.slice(-cfg.baselineCleanWeeksWindow);
    baselines[how] = median(recent);
  }

  // Rule 2: exclude flagged hours and EventLift days from the IRLS fit
  const observations: IrlsObservation[] = [];
  for (const c of shopCounts) {
    if (c.flagged) continue;
    if (hasEventLiftOnDay(eventLifts, shop.id, toDayKey(c.hour))) continue;
    const w = weatherIndex.get(`${shop.region}|${toHourKey(c.hour)}`);
    if (!w) continue;
    const base = baselines[hourOfWeekKey(c.hour)];
    if (!base || base <= 0) continue;
    observations.push({
      y: c.visitors,
      base,
      x: featureVector(extractWeatherFeatures(w)),
    });
  }

  const fitted = fitPoissonIrls(observations, cfg);
  return {
    shopId: shop.id,
    status: 'calibrated',
    cleanWeeksCount,
    sampleSize: observations.length,
    iterations: fitted.iterations,
    converged: fitted.converged,
    beta: fitted.beta,
    dispersion: fitted.dispersion,
    baselines,
  };
}

/** Rule 4: staff hours needed per hour = max(2, ceil(visitors / 14)). */
export function staffHoursForVisitors(visitors: number, cfg: ModelConfig = DEFAULT_MODEL_CONFIG): number {
  return Math.max(cfg.minStaffPerHour, Math.ceil(Math.max(0, visitors) / cfg.visitorsPerStaffHour));
}

/** Acceptance Criterion 5: boot-pair count = round(visitors / 10). */
export function bootPairsForVisitors(visitors: number, cfg: ModelConfig = DEFAULT_MODEL_CONFIG): number {
  return Math.round(Math.max(0, visitors) / cfg.visitorsPerBootPair);
}

/** Evaluate a single shop at a specific hour (historical or forecast). */
export function evaluateShopHour(
  shop: Shop,
  fit: ShopModelFit,
  hourIso: string,
  count: HourlyCount | undefined,
  weather: WeatherHour | undefined,
  eventLifts: EventLift[],
  cfg: ModelConfig = DEFAULT_MODEL_CONFIG,
): HourEvaluation {
  const normHour = toHourKey(hourIso);
  const dayKey = toDayKey(normHour);
  const hourOfDay = new Date(normHour).getUTCHours();
  const actualVisitors = count ? count.visitors : null;
  const actualTransactions = count ? count.transactions : null;
  const flagged = count ? count.flagged : false;
  const liftPct = activeEventLiftPct(eventLifts, shop.id, dayKey);
  const actualBootPairs = actualVisitors !== null ? bootPairsForVisitors(actualVisitors, cfg) : 0;
  const conversionPct =
    actualVisitors && actualVisitors > 0 && actualTransactions !== null
      ? (actualTransactions / actualVisitors) * 100
      : null;

  if (fit.status === 'calibrating') {
    return {
      shopId: shop.id,
      hourIso: normHour,
      dayKey,
      hourOfDay,
      status: 'calibrating',
      baseline: null,
      actualVisitors,
      actualTransactions,
      flagged,
      expectedVisitors: null,
      forecastLow80: null,
      forecastHigh80: null,
      weatherMultiplier: null,
      weatherImpactPct: null,
      eventLiftPct: liftPct,
      rawIndex: null,
      wni: null,
      actualBootPairs,
      expectedBootPairs: null,
      missingBootPairs: 0,
      conversionPct,
      actualStaffHours: actualVisitors !== null ? staffHoursForVisitors(actualVisitors, cfg) : null,
      expectedStaffHours: null,
      baselineStaffHours: null,
    };
  }

  const base = fit.baselines[hourOfWeekKey(normHour)] ?? null;
  if (!base || base <= 0) {
    return {
      shopId: shop.id,
      hourIso: normHour,
      dayKey,
      hourOfDay,
      status: 'calibrated',
      baseline: null,
      actualVisitors,
      actualTransactions,
      flagged,
      expectedVisitors: null,
      forecastLow80: null,
      forecastHigh80: null,
      weatherMultiplier: null,
      weatherImpactPct: null,
      eventLiftPct: liftPct,
      rawIndex: null,
      wni: null,
      actualBootPairs,
      expectedBootPairs: null,
      missingBootPairs: 0,
      conversionPct,
      actualStaffHours: actualVisitors !== null ? staffHoursForVisitors(actualVisitors, cfg) : null,
      expectedStaffHours: null,
      baselineStaffHours: null,
    };
  }

  const f = weather ? extractWeatherFeatures(weather) : { snow: 0, cold: 0, rain: 0, wind: 0 };
  const weatherMultiplier = Math.exp(dotBeta(fit.beta, f));
  const weatherImpactPct = (weatherMultiplier - 1) * 100;
  const liftFactor = 1 + liftPct / 100;
  const expectedVisitors = Math.max(0, base * weatherMultiplier * liftFactor);
  const halfWidth = cfg.forecastIntervalZ * Math.sqrt(fit.dispersion * Math.max(1, expectedVisitors));
  const forecastLow80 = Math.max(0, expectedVisitors - halfWidth);
  const forecastHigh80 = expectedVisitors + halfWidth;

  const rawIndex = actualVisitors !== null ? actualVisitors / base : null;
  const wni = actualVisitors !== null ? actualVisitors / weatherMultiplier / base : null;
  const expectedBootPairs = bootPairsForVisitors(expectedVisitors, cfg);
  const missingBootPairs =
    actualVisitors !== null ? Math.max(0, expectedBootPairs - actualBootPairs) : 0;

  return {
    shopId: shop.id,
    hourIso: normHour,
    dayKey,
    hourOfDay,
    status: 'calibrated',
    baseline: base,
    actualVisitors,
    actualTransactions,
    flagged,
    expectedVisitors,
    forecastLow80,
    forecastHigh80,
    weatherMultiplier,
    weatherImpactPct,
    eventLiftPct: liftPct,
    rawIndex,
    wni,
    actualBootPairs,
    expectedBootPairs,
    missingBootPairs,
    conversionPct,
    actualStaffHours: actualVisitors !== null ? staffHoursForVisitors(actualVisitors, cfg) : null,
    expectedStaffHours: staffHoursForVisitors(expectedVisitors, cfg),
    baselineStaffHours: staffHoursForVisitors(base, cfg),
  };
}

/** Rule 4: evaluate a full day's staffing proposal for a shop. */
export function evaluateDayStaffing(
  shop: Shop,
  fit: ShopModelFit,
  dayKey: string,
  weatherIndex: Map<string, WeatherHour>,
  eventLifts: EventLift[],
  cfg: ModelConfig = DEFAULT_MODEL_CONFIG,
): DayStaffingProposal {
  if (fit.status === 'calibrating') {
    return {
      shopId: shop.id,
      shopName: shop.name,
      dayKey,
      status: 'calibrating',
      baselineStaffHours: 0,
      forecastStaffHours: 0,
      deltaStaffHours: 0,
      variancePct: 0,
      modelLiftPct: 0,
      shouldPropose: false,
      totalForecastVisitors: 0,
      totalBaselineVisitors: 0,
    };
  }

  let baselineStaffHours = 0;
  let forecastStaffHours = 0;
  let totalBaselineVisitors = 0;
  let totalForecastVisitors = 0;

  for (let h = shop.openHour; h < shop.closeHour; h++) {
    const hh = String(h).padStart(2, '0');
    const hourIso = `${dayKey}T${hh}:00:00.000Z`;
    const w = weatherIndex.get(`${shop.region}|${hourIso}`);
    const ev = evaluateShopHour(shop, fit, hourIso, undefined, w, eventLifts, cfg);
    if (ev.baseline !== null && ev.expectedVisitors !== null) {
      baselineStaffHours += ev.baselineStaffHours ?? 0;
      forecastStaffHours += ev.expectedStaffHours ?? 0;
      totalBaselineVisitors += ev.baseline;
      totalForecastVisitors += ev.expectedVisitors;
    }
  }

  const deltaStaffHours = forecastStaffHours - baselineStaffHours;
  const variancePct = baselineStaffHours > 0 ? (deltaStaffHours / baselineStaffHours) * 100 : 0;
  const modelLiftPct =
    totalBaselineVisitors > 0 ? ((totalForecastVisitors - totalBaselineVisitors) / totalBaselineVisitors) * 100 : 0;

  return {
    shopId: shop.id,
    shopName: shop.name,
    dayKey,
    status: 'calibrated',
    baselineStaffHours,
    forecastStaffHours,
    deltaStaffHours,
    variancePct,
    modelLiftPct,
    shouldPropose: Math.abs(variancePct) >= cfg.staffingCallThresholdPct,
    totalForecastVisitors: Math.round(totalForecastVisitors),
    totalBaselineVisitors: Math.round(totalBaselineVisitors),
  };
}

/** Parse a counter CSV for the Doormat tool: `shop,hour,visitors,transactions,flagged`. */
export function parseCounterCsv(csvText: string, shops: Shop[]): ParsedCsvRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const byName = new Map(shops.map((s) => [s.name.toLowerCase(), s]));
  const startIdx = lines[0].toLowerCase().startsWith('shop') ? 1 : 0;
  const rows: ParsedCsvRow[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const parts = lines[i].split(',').map((p) => p.trim());
    const lineNumber = i + 1;
    if (parts.length < 4) {
      rows.push({
        lineNumber,
        shopName: parts[0] ?? '',
        shopId: null,
        hourIso: '',
        visitors: 0,
        transactions: 0,
        flagged: false,
        error: 'Expected at least 4 columns: shop, hour, visitors, transactions[, flagged]',
      });
      continue;
    }

    const [shopName, rawHour, rawVis, rawTx, rawFlag] = parts;
    const shop = byName.get(shopName.toLowerCase());
    const parsedDate = new Date(rawHour);
    const visitors = Number(rawVis);
    const transactions = Number(rawTx);
    const flagged = (rawFlag ?? '').toLowerCase() === 'true' || rawFlag === '1';

    let error: string | null = null;
    if (!shop) error = `Unknown shop "${shopName}"`;
    else if (Number.isNaN(parsedDate.getTime())) error = `Invalid ISO hour "${rawHour}"`;
    else if (!Number.isInteger(visitors) || visitors < 0) error = `Visitors must be a non-negative integer`;
    else if (!Number.isInteger(transactions) || transactions < 0 || transactions > visitors) {
      error = `Transactions must be between 0 and visitors (${visitors})`;
    }

    rows.push({
      lineNumber,
      shopName,
      shopId: shop?.id ?? null,
      hourIso: Number.isNaN(parsedDate.getTime()) ? rawHour : toHourKey(parsedDate.toISOString()),
      visitors: Number.isFinite(visitors) ? visitors : 0,
      transactions: Number.isFinite(transactions) ? transactions : 0,
      flagged,
      error,
    });
  }

  return rows;
}
