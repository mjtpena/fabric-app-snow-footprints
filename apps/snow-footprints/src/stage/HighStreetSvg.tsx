import { useThemeColors } from '@x10/shared/ui';

import { formatSignedPct, type LensId, type ShopStageDatum } from './types';

interface Props {
  items: ShopStageDatum[];
  lens: LensId;
  focusedShopId: string | null;
  onSelectShop: (shopId: string | null) => void;
  snowMmHr: number;
  hourLabel: string;
  isForecast: boolean;
}

function lensText(datum: ShopStageDatum, lens: LensId, isForecast: boolean): string {
  const { evaluation: ev, staffing } = datum;
  if (ev.status === 'calibrating') return 'Calibrating';
  switch (lens) {
    case 'actual-vs-expected': {
      const pairs = isForecast ? (ev.expectedBootPairs ?? 0) : ev.actualBootPairs;
      const vis = isForecast ? Math.round(ev.expectedVisitors ?? 0) : (ev.actualVisitors ?? 0);
      return `${pairs} pr · ${vis}`;
    }
    case 'weather-impact':
      return formatSignedPct(ev.weatherImpactPct);
    case 'wni':
      return ev.wni !== null ? `WNI ${ev.wni.toFixed(2)}` : 'Forecast';
    case 'staffing-gap':
      return `${staffing.deltaStaffHours > 0 ? '+' : ''}${staffing.deltaStaffHours}h (${formatSignedPct(staffing.variancePct)})`;
    case 'conversion':
      return ev.conversionPct !== null ? `${ev.conversionPct.toFixed(0)}% conv` : 'Forecast';
  }
}

/** Complete deterministic SVG fallback for ?nowebgl and reduced-motion environments. */
export function HighStreetSvg({
  items,
  lens,
  focusedShopId,
  onSelectShop,
  snowMmHr,
  hourLabel,
  isForecast,
}: Props) {
  const colors = useThemeColors();
  const dark = colors.dark;

  const W = 960;
  const H = 560;
  const padX = 48;
  const topY = 74;
  const botY = 486;
  const doorH = 58;
  const streetTop = topY + doorH + 6;
  const streetBot = botY - doorH - 6;
  const streetMidY = (streetTop + streetBot) / 2;
  const slotW = (W - padX * 2) / 4;
  const doorW = Math.min(slotW - 22, 192);

  const snowBg = dark ? '#111827' : '#EEF3F8';
  const streetBg = dark ? '#192336' : '#E2E9F2';
  const eavesFill = dark ? '#1F293B' : '#CBD5E1';
  const eavesStroke = dark ? '#334155' : '#94A3B8';
  const actualPrint = dark ? '#E2E8F0' : '#1E293B';
  const ghostStroke = dark ? 'rgba(148, 163, 184, 0.55)' : 'rgba(71, 85, 105, 0.45)';
  const missingFill = dark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(217, 119, 6, 0.13)';
  const brassText = dark ? '#FFFBEB' : '#1E1607';

  const northShops = items.slice(0, 4);
  const southShops = items.slice(4, 8);

  const renderRow = (rowItems: ShopStageDatum[], side: 'north' | 'south') =>
    rowItems.map((datum, idx) => {
      const cx = padX + slotW * idx + slotW / 2;
      const x = cx - doorW / 2;
      const y = side === 'north' ? topY : botY - doorH;
      const isFocused = datum.shop.id === focusedShopId;
      const ev = datum.evaluation;
      const actualPairs = isForecast ? 0 : ev.actualBootPairs;
      const expectedPairs = ev.expectedBootPairs ?? 0;
      const missingPairs = isForecast ? 0 : ev.missingBootPairs;
      const totalPairs = Math.min(24, isForecast ? expectedPairs : Math.max(actualPairs, expectedPairs));
      const trailStartY = side === 'north' ? streetMidY - 12 : streetMidY + 12;
      const trailEndY = side === 'north' ? y + doorH + 12 : y - 12;

      return (
        <g
          key={datum.shop.id}
          role="button"
          tabIndex={0}
          aria-label={`${datum.shop.name}, ${isForecast ? expectedPairs : actualPairs} boot pairs`}
          data-shop-id={datum.shop.id}
          data-boot-pairs={isForecast ? expectedPairs : actualPairs}
          className="cursor-pointer outline-none"
          onClick={() => onSelectShop(datum.shop.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectShop(datum.shop.id);
            }
          }}
        >
          {/* Warm doorway window spill */}
          <polygon
            points={
              side === 'north'
                ? `${x + 14},${y + doorH} ${x + doorW - 14},${y + doorH} ${x + doorW + 12},${y + doorH + 54} ${x - 12},${y + doorH + 54}`
                : `${x + 14},${y} ${x + doorW - 14},${y} ${x + doorW + 12},${y - 54} ${x - 12},${y - 54}`
            }
            fill={side === 'north' ? 'url(#windowSpillNorth)' : 'url(#windowSpillSouth)'}
          />

          {/* Bootprint pairs */}
          {Array.from({ length: totalPairs }).map((_, p) => {
            const frac = totalPairs <= 1 ? 0.5 : p / (totalPairs - 1);
            const lane = totalPairs > 10 ? (p % 2 === 0 ? -16 : 16) : 0;
            const py = trailStartY + (trailEndY - trailStartY) * frac;
            const px = cx + lane;
            const mode = isForecast
              ? 'ghost'
              : p < actualPairs
                ? 'actual'
                : p < actualPairs + missingPairs
                  ? 'missing'
                  : 'ghost';

            const fill = mode === 'actual' ? actualPrint : mode === 'missing' ? missingFill : 'none';
            const stroke = mode === 'actual' ? 'none' : mode === 'missing' ? colors.warn : ghostStroke;
            const dash = mode === 'missing' ? '2 2' : undefined;

            return (
              <g key={p} transform={`translate(${px}, ${py})`}>
                <ellipse cx={-5} cy={side === 'north' ? 2 : -2} rx={2.6} ry={4} fill={fill} stroke={stroke} strokeWidth={1.1} strokeDasharray={dash} />
                <ellipse cx={5} cy={side === 'north' ? -2 : 2} rx={2.6} ry={4} fill={fill} stroke={stroke} strokeWidth={1.1} strokeDasharray={dash} />
              </g>
            );
          })}

          {/* Shopfront eave */}
          <rect
            x={x}
            y={y}
            width={doorW}
            height={doorH}
            rx={8}
            fill={eavesFill}
            stroke={isFocused ? colors.accent[9] : eavesStroke}
            strokeWidth={isFocused ? 2.5 : 1.25}
          />

          {/* Brass nameplate */}
          <rect x={x + 10} y={y + 10} width={doorW - 20} height={22} rx={4} fill="url(#brassPlate)" />
          <text
            x={cx}
            y={y + 24.5}
            textAnchor="middle"
            fill={brassText}
            fontSize={11}
            fontWeight={600}
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            {datum.shop.name.length > 20 ? `${datum.shop.name.slice(0, 18)}…` : datum.shop.name}
          </text>

          {/* Lens metric readout */}
          <text
            x={cx}
            y={y + 47}
            textAnchor="middle"
            fill={dark ? '#E2E8F0' : '#0F172A'}
            fontSize={10.5}
            fontWeight={600}
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            {lensText(datum, lens, isForecast)}
          </text>
        </g>
      );
    });

  // Deterministic static snowflakes when snowMmHr > 0
  const flakeCount = snowMmHr > 0 ? Math.min(36, Math.round(snowMmHr * 16)) : 0;

  return (
    <div className="flex h-full w-full items-center justify-center" data-testid="stage-svg">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-full w-full max-w-[1160px]"
        role="img"
        aria-label="Top-down snow high street showing paired bootprints walking to each shop doorway (SVG view)"
      >
        <defs>
          <linearGradient id="brassPlate" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={dark ? '#6F582C' : '#C8A35A'} />
            <stop offset="50%" stopColor={dark ? '#C7A764' : '#E8D29B'} />
            <stop offset="100%" stopColor={dark ? '#6F582C' : '#C8A35A'} />
          </linearGradient>
          <linearGradient id="windowSpillNorth" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={dark ? 'rgba(251, 191, 36, 0.24)' : 'rgba(245, 158, 11, 0.16)'} />
            <stop offset="100%" stopColor="rgba(245, 158, 11, 0)" />
          </linearGradient>
          <linearGradient id="windowSpillSouth" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor={dark ? 'rgba(251, 191, 36, 0.24)' : 'rgba(245, 158, 11, 0.16)'} />
            <stop offset="100%" stopColor="rgba(245, 158, 11, 0)" />
          </linearGradient>
        </defs>

        <rect x={0} y={0} width={W} height={H} fill={snowBg} />
        <rect x={padX - 8} y={streetTop} width={W - (padX - 8) * 2} height={streetBot - streetTop} rx={16} fill={streetBg} />
        <line
          x1={padX + 12}
          y1={streetMidY}
          x2={W - padX - 12}
          y2={streetMidY}
          stroke={dark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(100, 116, 139, 0.25)'}
          strokeWidth={1.5}
          strokeDasharray="8 10"
        />
        <text
          x={padX + 14}
          y={streetTop + 15}
          fill={dark ? 'rgba(148, 163, 184, 0.55)' : 'rgba(71, 85, 105, 0.55)'}
          fontSize={9.5}
          fontWeight={600}
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          HIGH STREET · {hourLabel} {isForecast ? 'FORECAST' : 'ACTUAL'}
        </text>

        {renderRow(northShops, 'north')}
        {renderRow(southShops, 'south')}

        {Array.from({ length: flakeCount }).map((_, i) => {
          const sx = ((i * 197 + 43) % (W - 40)) + 20;
          const sy = ((i * 113 + 29) % (H - 40)) + 20;
          return (
            <circle
              key={i}
              cx={sx}
              cy={sy}
              r={1.6 + (i % 3) * 0.5}
              fill={dark ? 'rgba(241, 245, 249, 0.45)' : 'rgba(255, 255, 255, 0.85)'}
            />
          );
        })}
      </svg>
    </div>
  );
}
