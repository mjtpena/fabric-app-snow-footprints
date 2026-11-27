import type { LegendItem, LensOption } from '@x10/shared/ui';

import type { DayStaffingProposal, HourEvaluation, ShopModelFit } from '../domain/modelEngine';
import type { Shop, WeatherHour } from '../model';

export type LensId = 'actual-vs-expected' | 'weather-impact' | 'wni' | 'staffing-gap' | 'conversion';

export const LENSES: LensOption<LensId>[] = [
  { value: 'actual-vs-expected', label: 'Actual', description: 'Dark bootprints for actual visitors, pale ghosts for model expectation, snow-filled holes where actual trails.' },
  { value: 'weather-impact', label: 'Weather %', description: 'Percentage footfall change attributed to snow, cold, rain, and wind.' },
  { value: 'wni', label: 'WNI', description: 'Weather-Normalised Index: strips weather out so stores compare fairly around 1.00.' },
  { value: 'staffing-gap', label: 'Staffing', description: 'Highlights stores where forecast staff hours differ from roster baseline by 15% or more.' },
  { value: 'conversion', label: 'Conv.', description: 'Share of visitors completing a transaction at each doorway.' },
];

export interface ShopStageDatum {
  shop: Shop;
  fit: ShopModelFit;
  evaluation: HourEvaluation;
  staffing: DayStaffingProposal;
  weather: WeatherHour | undefined;
}

export interface DayChoice {
  id: 'today' | 'tomorrow' | 'yesterday' | 'snow-day' | 'event-day';
  label: string;
  dayKey: string;
  badge: string;
}

export function legendForLens(lens: LensId, accentColor: string, okColor: string, warnColor: string, mutedColor: string): LegendItem[] {
  switch (lens) {
    case 'actual-vs-expected':
      return [
        { label: 'Actual print (1 pair = 10)', color: accentColor, shape: 'dot' },
        { label: 'Expected ghost print', color: mutedColor, shape: 'ring' },
        { label: 'Missing (snow-filled)', color: warnColor, shape: 'dash' },
        { label: 'Calibrating (<3 clean wks)', color: mutedColor, shape: 'square' },
      ];
    case 'weather-impact':
      return [
        { label: 'Severe drag (≤ −25%)', color: accentColor, shape: 'dot' },
        { label: 'Moderate drag (−10% to −25%)', color: warnColor, shape: 'dot' },
        { label: 'Mild / clear (> −10%)', color: okColor, shape: 'dot' },
      ];
    case 'wni':
      return [
        { label: 'Outperforming (WNI ≥ 1.08)', color: accentColor, shape: 'dot' },
        { label: 'On par (0.92 – 1.08)', color: okColor, shape: 'dot' },
        { label: 'Trailing (WNI < 0.92)', color: warnColor, shape: 'dot' },
      ];
    case 'staffing-gap':
      return [
        { label: 'Roster nudge (|Δ| ≥ 15%)', color: accentColor, shape: 'dot' },
        { label: 'Within roster band', color: okColor, shape: 'dot' },
        { label: 'Calibrating', color: mutedColor, shape: 'ring' },
      ];
    case 'conversion':
      return [
        { label: 'High conversion (≥ 35%)', color: accentColor, shape: 'dot' },
        { label: 'Mid conversion (25–35%)', color: okColor, shape: 'dot' },
        { label: 'Low / forecast only', color: mutedColor, shape: 'ring' },
      ];
  }
}

export function formatSignedPct(v: number | null): string {
  if (v === null) return '—';
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(0)}%`;
}

export function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}
