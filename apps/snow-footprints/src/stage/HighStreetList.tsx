import { Badge, Table, TableWrap, Td, Th, Tr } from '@x10/shared/ui';

import { formatSignedPct, type ShopStageDatum } from './types';

interface Props {
  items: ShopStageDatum[];
  hourLabel: string;
  isForecast: boolean;
  onSelectShop: (shopId: string) => void;
}

export function HighStreetList({ items, hourLabel, isForecast, onSelectShop }: Props) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-base font-semibold text-fg">
          Store × Hour Footfall ({hourLabel} {isForecast ? 'Forecast' : 'Actual'})
        </h2>
        <span className="font-mono text-xs text-muted">1 boot pair = round(visitors / 10)</span>
      </div>
      <TableWrap label="Store by hour weather-adjusted footfall">
        <Table>
          <thead>
            <tr>
              <Th>Shop</Th>
              <Th>Format</Th>
              <Th>Status</Th>
              <Th numeric>{isForecast ? 'Forecast' : 'Visitors'}</Th>
              <Th numeric>Boot pairs</Th>
              <Th numeric>Expected (80%)</Th>
              <Th numeric>Weather</Th>
              <Th numeric>WNI</Th>
              <Th numeric>Staff Δ</Th>
            </tr>
          </thead>
          <tbody>
            {items.map((d) => {
              const ev = d.evaluation;
              const pairs = isForecast ? (ev.expectedBootPairs ?? 0) : ev.actualBootPairs;
              const isCal = ev.status === 'calibrating';
              return (
                <Tr
                  key={d.shop.id}
                  onClick={() => onSelectShop(d.shop.id)}
                  data-testid={`list-row-${d.shop.id}`}
                  data-boot-pairs={pairs}
                >
                  <Td className="font-medium text-fg">{d.shop.name}</Td>
                  <Td muted>{d.shop.format}</Td>
                  <Td>
                    <Badge tone={isCal ? 'warn' : d.staffing.shouldPropose ? 'brand' : 'ok'}>
                      {isCal ? 'Calibrating' : d.staffing.shouldPropose ? 'Roster nudge' : 'Calibrated'}
                    </Badge>
                  </Td>
                  <Td numeric>
                    {isForecast
                      ? isCal
                        ? '—'
                        : Math.round(ev.expectedVisitors ?? 0)
                      : ev.actualVisitors ?? '—'}
                  </Td>
                  <Td numeric data-testid={`list-pairs-${d.shop.id}`}>
                    {isCal && isForecast ? '—' : pairs}
                  </Td>
                  <Td numeric muted>
                    {isCal || ev.expectedVisitors === null
                      ? '—'
                      : `${Math.round(ev.expectedVisitors)} (${Math.round(ev.forecastLow80 ?? 0)}–${Math.round(ev.forecastHigh80 ?? 0)})`}
                  </Td>
                  <Td numeric>{isCal ? '—' : formatSignedPct(ev.weatherImpactPct)}</Td>
                  <Td numeric>{ev.wni !== null ? ev.wni.toFixed(2) : '—'}</Td>
                  <Td numeric>
                    {isCal
                      ? '—'
                      : `${d.staffing.deltaStaffHours > 0 ? '+' : ''}${d.staffing.deltaStaffHours}h`}
                  </Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      </TableWrap>
    </div>
  );
}
