/**
 * Domain constants for Snow Footprints (Day 10.6).
 * Every model threshold and staffing constant lives here.
 */
export interface ModelConfig {
  /** Maximum snow (mm/h) for a clean baseline week. */
  cleanMaxSnowMmHr: number;
  /** Minimum temperature (°C) for a clean baseline week. */
  cleanMinTempC: number;
  /** Number of recent clean same-hour-of-week counts used for the median baseline. */
  baselineCleanWeeksWindow: number;
  /** Minimum clean weeks required before a shop exits "calibrating". */
  minCleanWeeksForModel: number;
  /** Ridge penalty λ for IRLS Poisson regression. */
  ridgeLambda: number;
  /** Maximum IRLS iterations. */
  maxIrlsIterations: number;
  /** Convergence tolerance for IRLS coefficient updates. */
  irlsTolerance: number;
  /** Z-score for the 80% forecast interval (two-sided). */
  forecastIntervalZ: number;
  /** Visitors per staff-hour in Rule 4: max(minStaffPerHour, ceil(visitors / visitorsPerStaffHour)). */
  visitorsPerStaffHour: number;
  /** Minimum staff hours per open hour. */
  minStaffPerHour: number;
  /** Relative variance threshold (15%) that proposes a StaffingCall. */
  staffingCallThresholdPct: number;
  /** Minimum character length for an EventLift reason. */
  minEventLiftReasonChars: number;
  /** Visitors represented by one printed boot pair on the high street. */
  visitorsPerBootPair: number;
}

export const DEFAULT_MODEL_CONFIG: ModelConfig = {
  cleanMaxSnowMmHr: 0.2,
  cleanMinTempC: 0,
  baselineCleanWeeksWindow: 4,
  minCleanWeeksForModel: 3,
  ridgeLambda: 1,
  maxIrlsIterations: 25,
  irlsTolerance: 1e-6,
  forecastIntervalZ: 1.2816,
  visitorsPerStaffHour: 14,
  minStaffPerHour: 2,
  staffingCallThresholdPct: 15,
  minEventLiftReasonChars: 20,
  visitorsPerBootPair: 10,
};

/** Feature caps and offsets from Rule 2. */
export const WEATHER_FEATURE_BOUNDS = {
  maxSnowMmHr: 5,
  coldRefTempC: 5,
  coldDivisor: 10,
  maxRainMmHr: 5,
  windRefKmh: 20,
  windDivisor: 20,
} as const;

/** Planted reference coefficients used by the deterministic demo seed. */
export const SEED_COEFFICIENTS = {
  snow: -0.35,
  cold: -0.12,
  rain: -0.10,
  wind: -0.08,
} as const;
