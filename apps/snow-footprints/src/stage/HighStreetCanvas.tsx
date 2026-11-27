import { useEffect, useMemo, useRef, useState } from 'react';

import { useReducedMotion, useThemeColors } from '@x10/shared/ui';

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

interface DoorRect {
  shopId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  side: 'north' | 'south';
}

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
}

function makeFlakes(count: number): Flake[] {
  const arr: Flake[] = [];
  for (let i = 0; i < count; i++) {
    const s = (i * 2654435761) >>> 0;
    arr.push({
      x: (s % 1000) / 1000,
      y: ((s >>> 10) % 1000) / 1000,
      r: 1.1 + ((s >>> 20) % 22) / 10,
      vy: 0.035 + ((s >>> 8) % 100) / 2200,
      vx: -0.008 + ((s >>> 16) % 100) / 6000,
      phase: (i * 1.37) % (Math.PI * 2),
    });
  }
  return arr;
}

function drawBootSole(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  mode: 'actual' | 'ghost' | 'missing',
  fill: string,
  stroke: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Forefoot oval + heel block
  ctx.beginPath();
  ctx.ellipse(0, -3.2, 2.7, 4.1, 0, 0, Math.PI * 2);
  ctx.roundRect(-2.1, 1.8, 4.2, 3.4, 1.4);

  if (mode === 'actual') {
    ctx.fillStyle = fill;
    ctx.fill();
  } else if (mode === 'ghost') {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  } else {
    // Missing print: snow-filled recessed hole
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.setLineDash([2, 2]);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function lensBadge(datum: ShopStageDatum, lens: LensId, isForecast: boolean): { text: string; tone: 'accent' | 'ok' | 'warn' | 'muted' } {
  const { evaluation: ev, staffing } = datum;
  if (ev.status === 'calibrating') {
    return { text: 'Calibrating', tone: 'muted' };
  }
  switch (lens) {
    case 'actual-vs-expected': {
      const pairs = isForecast ? (ev.expectedBootPairs ?? 0) : ev.actualBootPairs;
      const vis = isForecast ? Math.round(ev.expectedVisitors ?? 0) : (ev.actualVisitors ?? 0);
      return {
        text: `${pairs} pr · ${vis}`,
        tone: ev.missingBootPairs >= 3 ? 'warn' : 'accent',
      };
    }
    case 'weather-impact': {
      const imp = ev.weatherImpactPct ?? 0;
      return {
        text: formatSignedPct(imp),
        tone: imp <= -25 ? 'accent' : imp <= -10 ? 'warn' : 'ok',
      };
    }
    case 'wni': {
      if (ev.wni === null) return { text: 'Forecast', tone: 'muted' };
      return {
        text: `WNI ${ev.wni.toFixed(2)}`,
        tone: ev.wni >= 1.08 ? 'accent' : ev.wni < 0.92 ? 'warn' : 'ok',
      };
    }
    case 'staffing-gap': {
      const sign = staffing.deltaStaffHours > 0 ? '+' : '';
      return {
        text: `${sign}${staffing.deltaStaffHours}h (${formatSignedPct(staffing.variancePct)})`,
        tone: staffing.shouldPropose ? 'accent' : 'ok',
      };
    }
    case 'conversion': {
      if (ev.conversionPct === null) return { text: 'Forecast', tone: 'muted' };
      return {
        text: `${ev.conversionPct.toFixed(0)}% conv`,
        tone: ev.conversionPct >= 35 ? 'accent' : ev.conversionPct >= 25 ? 'ok' : 'muted',
      };
    }
  }
}

export function HighStreetCanvas({
  items,
  lens,
  focusedShopId,
  onSelectShop,
  snowMmHr,
  hourLabel,
  isForecast,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rectsRef = useRef<DoorRect[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 960, height: 640 });
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();

  const flakeCount = useMemo(() => {
    if (reducedMotion || snowMmHr <= 0) return 0;
    return Math.min(90, Math.max(14, Math.round(snowMmHr * 38)));
  }, [reducedMotion, snowMmHr]);

  const flakesRef = useRef<Flake[]>([]);
  useEffect(() => {
    flakesRef.current = makeFlakes(flakeCount);
  }, [flakeCount]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);

    let rafId = 0;
    let lastTime = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      ctx.save();
      ctx.scale(dpr, dpr);

      const W = size.width;
      const H = size.height;
      const dark = colors.dark;

      // 1. Fresh snow ground & high-street base
      const snowBg = dark ? '#111827' : '#EEF3F8';
      const streetBg = dark ? '#192336' : '#E2E9F2';
      const snowDrift = dark ? 'rgba(226, 232, 240, 0.05)' : 'rgba(255, 255, 255, 0.72)';
      const eavesFill = dark ? '#1F293B' : '#CBD5E1';
      const eavesStroke = dark ? '#334155' : '#94A3B8';
      const brassBg = dark ? '#6F582C' : '#C8A35A';
      const brassHi = dark ? '#C7A764' : '#E8D29B';
      const brassText = dark ? '#FFFBEB' : '#1E1607';
      const actualPrint = dark ? '#E2E8F0' : '#1E293B';
      const ghostStroke = dark ? 'rgba(148, 163, 184, 0.55)' : 'rgba(71, 85, 105, 0.45)';
      const missingFill = dark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(217, 119, 6, 0.13)';
      const missingStroke = colors.warn;

      ctx.fillStyle = snowBg;
      ctx.fillRect(0, 0, W, H);

      // Layout geometry: leave breathing room for StagePage floating controls
      const padX = Math.max(24, W * 0.05);
      const topY = Math.max(76, H * 0.14);
      const botY = Math.min(H - 96, H * 0.85);
      const streetTop = topY + 62;
      const streetBot = botY - 62;
      const streetMidY = (streetTop + streetBot) / 2;

      // Central cobblestone / snowy footpath band
      ctx.fillStyle = streetBg;
      ctx.beginPath();
      ctx.roundRect(padX - 8, streetTop, W - (padX - 8) * 2, streetBot - streetTop, 16);
      ctx.fill();

      // Subtle snowdrifts along the street margins
      ctx.fillStyle = snowDrift;
      ctx.fillRect(padX, streetTop + 4, W - padX * 2, 16);
      ctx.fillRect(padX, streetBot - 20, W - padX * 2, 16);

      // Central dashed pedestrian spine
      ctx.save();
      ctx.strokeStyle = dark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(100, 116, 139, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 10]);
      ctx.beginPath();
      ctx.moveTo(padX + 12, streetMidY);
      ctx.lineTo(W - padX - 12, streetMidY);
      ctx.stroke();
      ctx.restore();

      // Subtle street axis label
      ctx.fillStyle = dark ? 'rgba(148, 163, 184, 0.48)' : 'rgba(71, 85, 105, 0.52)';
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`HIGH STREET · ${hourLabel} ${isForecast ? 'FORECAST' : 'ACTUAL'}`, padX + 14, streetMidY - 7);

      // 2. Draw 8 shops (4 north, 4 south)
      const northShops = items.slice(0, 4);
      const southShops = items.slice(4, 8);
      const slotW = (W - padX * 2) / 4;
      const doorW = Math.min(slotW - 22, 190);
      const doorH = 54;
      const rects: DoorRect[] = [];

      const drawRow = (rowItems: ShopStageDatum[], side: 'north' | 'south') => {
        rowItems.forEach((datum, idx) => {
          const cx = padX + slotW * idx + slotW / 2;
          const x = cx - doorW / 2;
          const y = side === 'north' ? topY : botY - doorH;
          const isFocused = datum.shop.id === focusedShopId;
          const isHovered = datum.shop.id === hoveredId;

          rects.push({ shopId: datum.shop.id, x, y, w: doorW, h: doorH, side });

          // Warm shopfront window light spilling onto the snow
          const convAlpha =
            lens === 'conversion' && datum.evaluation.conversionPct !== null
              ? Math.min(0.42, 0.08 + (datum.evaluation.conversionPct / 100) * 0.7)
              : dark
                ? 0.22
                : 0.14;
          const gradY0 = side === 'north' ? y + doorH : y;
          const gradY1 = side === 'north' ? y + doorH + 56 : y - 56;
          const spill = ctx.createLinearGradient(cx, gradY0, cx, gradY1);
          spill.addColorStop(0, dark ? `rgba(251, 191, 36, ${convAlpha})` : `rgba(245, 158, 11, ${convAlpha})`);
          spill.addColorStop(1, 'rgba(245, 158, 11, 0)');
          ctx.fillStyle = spill;
          ctx.beginPath();
          if (side === 'north') {
            ctx.moveTo(x + 12, y + doorH);
            ctx.lineTo(x + doorW - 12, y + doorH);
            ctx.lineTo(x + doorW + 14, y + doorH + 56);
            ctx.lineTo(x - 14, y + doorH + 56);
          } else {
            ctx.moveTo(x + 12, y);
            ctx.lineTo(x + doorW - 12, y);
            ctx.lineTo(x + doorW + 14, y - 56);
            ctx.lineTo(x - 14, y - 56);
          }
          ctx.closePath();
          ctx.fill();

          // Lens highlight aura for active lens
          const badge = lensBadge(datum, lens, isForecast);
          const toneColor =
            badge.tone === 'accent'
              ? colors.accent[9]
              : badge.tone === 'ok'
                ? colors.ok
                : badge.tone === 'warn'
                  ? colors.warn
                  : colors.muted;

          if (isFocused || isHovered) {
            ctx.save();
            ctx.strokeStyle = colors.accent[9];
            ctx.lineWidth = isFocused ? 2.5 : 1.5;
            ctx.beginPath();
            ctx.roundRect(x - 4, y - 4, doorW + 8, doorH + 8, 12);
            ctx.stroke();
            ctx.restore();
          }

          // Shopfront eave & roof body
          ctx.fillStyle = eavesFill;
          ctx.strokeStyle = isFocused ? colors.accent[9] : eavesStroke;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.roundRect(x, y, doorW, doorH, 8);
          ctx.fill();
          ctx.stroke();

          // Snow ridge along the outer eave edge
          ctx.fillStyle = dark ? 'rgba(241, 245, 249, 0.14)' : 'rgba(255, 255, 255, 0.85)';
          const ridgeY = side === 'north' ? y + 2 : y + doorH - 7;
          ctx.beginPath();
          ctx.roundRect(x + 6, ridgeY, doorW - 12, 5, 3);
          ctx.fill();

          // Engraved brass nameplate
          const plateW = doorW - 20;
          const plateH = 22;
          const plateX = cx - plateW / 2;
          const plateY = side === 'north' ? y + 12 : y + 10;
          const brassGrad = ctx.createLinearGradient(plateX, plateY, plateX + plateW, plateY + plateH);
          brassGrad.addColorStop(0, brassBg);
          brassGrad.addColorStop(0.5, brassHi);
          brassGrad.addColorStop(1, brassBg);
          ctx.fillStyle = brassGrad;
          ctx.beginPath();
          ctx.roundRect(plateX, plateY, plateW, plateH, 4);
          ctx.fill();

          // Corner brass rivets
          ctx.fillStyle = dark ? '#3B2C12' : '#785A28';
          ctx.beginPath();
          ctx.arc(plateX + 5, plateY + plateH / 2, 1.3, 0, Math.PI * 2);
          ctx.arc(plateX + plateW - 5, plateY + plateH / 2, 1.3, 0, Math.PI * 2);
          ctx.fill();

          // Shop name on brass plate
          ctx.fillStyle = brassText;
          ctx.font = '600 11px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const shortName = datum.shop.name.length > 20 ? `${datum.shop.name.slice(0, 18)}…` : datum.shop.name;
          ctx.fillText(shortName, cx, plateY + plateH / 2 + 0.5);

          // Metric readout strip under brass plate
          const metricY = side === 'north' ? y + 43 : y + 40;
          ctx.fillStyle = toneColor;
          ctx.beginPath();
          ctx.arc(cx - 40, metricY, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = dark ? '#E2E8F0' : '#0F172A';
          ctx.font = '600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textAlign = 'left';
          ctx.fillText(badge.text, cx - 33, metricY + 0.5);

          // 3. Draw paired bootprints walking from central street spine to the doorway!
          const ev = datum.evaluation;
          const actualPairs = isForecast ? 0 : ev.actualBootPairs;
          const expectedPairs = ev.expectedBootPairs ?? 0;
          const missingPairs = isForecast ? 0 : ev.missingBootPairs;
          const totalPairsToDraw = Math.min(
            24,
            isForecast ? expectedPairs : Math.max(actualPairs, expectedPairs),
          );

          const trailStartY = side === 'north' ? streetMidY - 12 : streetMidY + 12;
          const trailEndY = side === 'north' ? y + doorH + 10 : y - 10;
          const dirAngle = side === 'north' ? 0 : Math.PI;

          // Calibrating survey ribbon
          if (ev.status === 'calibrating') {
            ctx.save();
            ctx.strokeStyle = brassHi;
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(cx - 26, trailEndY);
            ctx.lineTo(cx + 26, trailEndY);
            ctx.stroke();
            ctx.restore();
          }

          for (let p = 0; p < totalPairsToDraw; p++) {
            const frac = totalPairsToDraw <= 1 ? 0.5 : p / (totalPairsToDraw - 1);
            // Two subtle parallel lanes if > 10 pairs so every pair stays legible
            const lane = totalPairsToDraw > 10 ? (p % 2 === 0 ? -16 : 16) : 0;
            const py = trailStartY + (trailEndY - trailStartY) * frac;
            const px = cx + lane;

            let mode: 'actual' | 'ghost' | 'missing' = 'actual';
            if (isForecast) {
              mode = 'ghost';
            } else if (p < actualPairs) {
              mode = 'actual';
            } else if (p < actualPairs + missingPairs) {
              mode = 'missing';
            } else {
              mode = 'ghost';
            }

            // Left & right staggered boot sole
            drawBootSole(ctx, px - 5, py + (side === 'north' ? 2 : -2), dirAngle - 0.1, mode, mode === 'missing' ? missingFill : actualPrint, mode === 'missing' ? missingStroke : ghostStroke);
            drawBootSole(ctx, px + 5, py + (side === 'north' ? -2 : 2), dirAngle + 0.1, mode, mode === 'missing' ? missingFill : actualPrint, mode === 'missing' ? missingStroke : ghostStroke);
          }
        });
      };

      drawRow(northShops, 'north');
      drawRow(southShops, 'south');
      rectsRef.current = rects;

      // 4. Gentle snowfall overlay (paused when hidden, off when reducedMotion)
      if (!reducedMotion && flakesRef.current.length > 0) {
        const flakes = flakesRef.current;
        ctx.fillStyle = dark ? 'rgba(241, 245, 249, 0.55)' : 'rgba(255, 255, 255, 0.85)';
        for (const fl of flakes) {
          if (!document.hidden) {
            fl.y += fl.vy * dt * 6;
            fl.x += (fl.vx + Math.sin(now / 1400 + fl.phase) * 0.004) * dt * 6;
            if (fl.y > 1) fl.y -= 1;
            if (fl.x < 0) fl.x += 1;
            if (fl.x > 1) fl.x -= 1;
          }
          ctx.beginPath();
          ctx.arc(fl.x * W, fl.y * H, fl.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
      if (!reducedMotion && flakeCount > 0) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [items, lens, focusedShopId, hoveredId, size, colors, reducedMotion, flakeCount, hourLabel, isForecast]);

  const hitShop = (clientX: number, clientY: number): string | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (const r of rectsRef.current) {
      // Allow clicking either the doorway or its footprint trail lane
      const trailYMin = r.side === 'north' ? r.y : r.y - 110;
      const trailYMax = r.side === 'north' ? r.y + r.h + 110 : r.y + r.h;
      if (x >= r.x - 8 && x <= r.x + r.w + 8 && y >= trailYMin && y <= trailYMax) {
        return r.shopId;
      }
    }
    return null;
  };

  return (
    <div ref={containerRef} className="relative h-full w-full select-none" data-testid="stage-canvas">
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-pointer"
        aria-label="Top-down snow high street showing paired bootprints walking to each shop doorway"
        onMouseMove={(e) => setHoveredId(hitShop(e.clientX, e.clientY))}
        onMouseLeave={() => setHoveredId(null)}
        onClick={(e) => onSelectShop(hitShop(e.clientX, e.clientY))}
      />
      {/* Accessible hidden summary buttons so keyboard & Playwright can read exact boot-pair counts */}
      <div className="sr-only" aria-label="Shop boot-pair counts">
        {items.map((d) => (
          <button
            key={d.shop.id}
            type="button"
            data-shop-id={d.shop.id}
            data-boot-pairs={isForecast ? (d.evaluation.expectedBootPairs ?? 0) : d.evaluation.actualBootPairs}
            onClick={() => onSelectShop(d.shop.id)}
          >
            {d.shop.name}: {isForecast ? (d.evaluation.expectedBootPairs ?? 0) : d.evaluation.actualBootPairs} boot pairs
          </button>
        ))}
      </div>
    </div>
  );
}
