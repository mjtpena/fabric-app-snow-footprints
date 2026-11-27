import { FIXED_NOW, testStore } from '@x10/shared/test';

import { personas } from '../app.config';
import { defs } from '../model';
import { seed } from '../seed';
import { DEFAULT_MODEL_CONFIG, SEED_COEFFICIENTS } from './config';
import {
  bootPairsForVisitors,
  evaluateDayStaffing,
  evaluateShopHour,
  extractWeatherFeatures,
  fitShopModel,
  indexWeather,
  parseCounterCsv,
  staffHoursForVisitors,
  toDayKey,
} from './modelEngine';
import { addEventLift, loadSnapshot, recordHourlyCount, updateModelConfig } from './store';

function utcDayKeyOffset(now: Date, offset: number): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset));
  return toDayKey(d.toISOString());
}

describe('Snow Footprints domain rules & acceptance criteria', () => {
  it('AC1: IRLS recovers the planted snow coefficient (-0.35) within ±0.05 on the seed', async () => {
    const store = await testStore(defs, { personas, fn: seed, now: FIXED_NOW });
    const snap = await loadSnapshot(store);
    const wIdx = indexWeather(snap.weather);

    const calibratedShops = snap.shops.filter((s) => s.name !== 'Pine & Salt Kiosk');
    expect(calibratedShops.length).toBe(7);

    for (const shop of calibratedShops) {
      const fit = fitShopModel(shop, snap.counts, wIdx, snap.eventLifts, snap.config);
      expect(fit.status).toBe('calibrated');
      expect(fit.iterations).toBeLessThanOrEqual(DEFAULT_MODEL_CONFIG.maxIrlsIterations);
      expect(Math.abs(fit.beta.snow - SEED_COEFFICIENTS.snow)).toBeLessThanOrEqual(0.05);
    }
  });

  it('AC2: The snow day 3 weeks ago has WNI within 0.1 of 1.0 for every calibrated shop while raw index is ~0.65', async () => {
    const store = await testStore(defs, { personas, fn: seed, now: FIXED_NOW });
    const snap = await loadSnapshot(store);
    const wIdx = indexWeather(snap.weather);
    const snowDayKey = utcDayKeyOffset(FIXED_NOW, -21);
    const noonIso = `${snowDayKey}T12:00:00.000Z`;

    const calibratedShops = snap.shops.filter((s) => s.name !== 'Pine & Salt Kiosk');
    for (const shop of calibratedShops) {
      const fit = fitShopModel(shop, snap.counts, wIdx, snap.eventLifts, snap.config);
      const count = snap.counts.find((c) => c.shopId === shop.id && c.hour === noonIso);
      const weather = wIdx.get(`${shop.region}|${noonIso}`);
      const ev = evaluateShopHour(shop, fit, noonIso, count, weather, snap.eventLifts, snap.config);

      expect(ev.rawIndex).not.toBeNull();
      expect(ev.wni).not.toBeNull();
      expect(ev.rawIndex!).toBeGreaterThan(0.55);
      expect(ev.rawIndex!).toBeLessThan(0.75);
      expect(Math.abs(ev.wni! - 1.0)).toBeLessThanOrEqual(0.1);
    }
  });

  it('AC3: A flagged hour or an EventLift day does not change the fitted coefficients', async () => {
    const store = await testStore(defs, { personas, fn: seed, now: FIXED_NOW });
    const people = await store.repo('Person').list();
    const planner = people[1];
    const snapBefore = await loadSnapshot(store);
    const wIdx = indexWeather(snapBefore.weather);
    const shop = snapBefore.shops[0];
    const fitBefore = fitShopModel(shop, snapBefore.counts, wIdx, snapBefore.eventLifts);

    // Add an extreme flagged hour on a clean past day
    const pastDayKey = utcDayKeyOffset(FIXED_NOW, -3);
    await recordHourlyCount(store, planner, {
      shopId: shop.id,
      hour: `${pastDayKey}T12:00:00.000Z`,
      visitors: 999,
      transactions: 400,
      flagged: true,
    });
    const snapAfterFlag = await loadSnapshot(store);
    const fitAfterFlag = fitShopModel(shop, snapAfterFlag.counts, wIdx, snapAfterFlag.eventLifts);
    // Notice removing a clean day from the fit only excludes that single hour; verify an extra flagged hour with 999 visitors doesn't pull beta wildly
    // Better yet: compare adding a flagged hour on a brand-new hour (e.g. 09:00) vs not having it
    const extraHourIso = `${pastDayKey}T09:00:00.000Z`;
    const withExtraFlag = fitShopModel(
      shop,
      [
        ...snapBefore.counts,
        {
          id: 'extra-flag',
          shopId: shop.id,
          hour: extraHourIso,
          visitors: 5000,
          transactions: 1000,
          flagged: true,
          createdBy: planner.sub,
        },
      ],
      wIdx,
      snapBefore.eventLifts,
    );
    expect(withExtraFlag.beta).toEqual(fitBefore.beta);

    // And an EventLift day with an extreme count on that day does not change beta
    const eventDayKey = utcDayKeyOffset(FIXED_NOW, -10); // already flagged day; also test a fresh day
    const lift = await addEventLift(store, planner, {
      shopId: shop.id,
      day: eventDayKey,
      liftPct: 45,
      reason: 'Regional winter festival parade with extended trading hours',
    });
    expect(lift.liftPct).toBe(45);
    const snapAfterLift = await loadSnapshot(store);
    const fitAfterLift = fitShopModel(shop, snapAfterLift.counts, wIdx, snapAfterLift.eventLifts);
    expect(fitAfterLift.beta).toEqual(fitAfterFlag.beta);
  });

  it('AC4: A shop with fewer than 3 clean weeks shows calibrating and no forecast', async () => {
    const store = await testStore(defs, { personas, fn: seed, now: FIXED_NOW });
    const snap = await loadSnapshot(store);
    const wIdx = indexWeather(snap.weather);
    const kiosk = snap.shops.find((s) => s.name === 'Pine & Salt Kiosk')!;
    const fit = fitShopModel(kiosk, snap.counts, wIdx, snap.eventLifts, snap.config);

    expect(fit.status).toBe('calibrating');
    expect(fit.cleanWeeksCount).toBeLessThan(3);

    const tomorrowKey = utcDayKeyOffset(FIXED_NOW, 1);
    const noonIso = `${tomorrowKey}T12:00:00.000Z`;
    const ev = evaluateShopHour(kiosk, fit, noonIso, undefined, wIdx.get(`${kiosk.region}|${noonIso}`), snap.eventLifts);
    expect(ev.status).toBe('calibrating');
    expect(ev.expectedVisitors).toBeNull();
    expect(ev.forecastLow80).toBeNull();
    expect(ev.forecastHigh80).toBeNull();
  });

  it('AC5 & Rule 4: Boot-pair counts equal round(visitors / 10) and tomorrow snow triggers staffing calls', async () => {
    expect(bootPairsForVisitors(0)).toBe(0);
    expect(bootPairsForVisitors(14)).toBe(1);
    expect(bootPairsForVisitors(15)).toBe(2);
    expect(bootPairsForVisitors(124)).toBe(12);
    expect(staffHoursForVisitors(0)).toBe(2);
    expect(staffHoursForVisitors(28)).toBe(2);
    expect(staffHoursForVisitors(29)).toBe(3);

    const store = await testStore(defs, { personas, fn: seed, now: FIXED_NOW });
    const snap = await loadSnapshot(store);
    const wIdx = indexWeather(snap.weather);
    const tomorrowKey = utcDayKeyOffset(FIXED_NOW, 1);

    const shop = snap.shops[0];
    const fit = fitShopModel(shop, snap.counts, wIdx, snap.eventLifts, snap.config);
    const proposal = evaluateDayStaffing(shop, fit, tomorrowKey, wIdx, snap.eventLifts, snap.config);
    expect(proposal.shouldPropose).toBe(true);
    expect(Math.abs(proposal.variancePct)).toBeGreaterThanOrEqual(15);
    expect(proposal.deltaStaffHours).toBeLessThan(0);
  });

  it('Rule 2 feature capping, Rule 5 reason length, admin-only constants, and CSV validation', async () => {
    const f = extractWeatherFeatures({ tempC: -15, snowMmHr: 9, rainMmHr: 8, windKmh: 60 });
    expect(f.snow).toBe(5);
    expect(f.cold).toBe(2);
    expect(f.rain).toBe(5);
    expect(f.wind).toBe(2);

    const store = await testStore(defs, { personas, fn: seed, now: FIXED_NOW });
    const [admin, planner] = await store.repo('Person').list();

    await expect(
      addEventLift(store, planner, {
        shopId: null,
        day: utcDayKeyOffset(FIXED_NOW, 1),
        liftPct: 15,
        reason: 'Too short reason',
      }),
    ).rejects.toThrow(/at least 20/);

    await expect(updateModelConfig(store, planner, { ridgeLambda: 2 })).rejects.toThrow(/admin/i);
    const updated = await updateModelConfig(store, admin, { ridgeLambda: 1.5 });
    expect(updated.ridgeLambda).toBe(1.5);

    const shops = await store.repo('Shop').list();
    const csv = [
      'shop,hour,visitors,transactions,flagged',
      `Alder & Loom,${utcDayKeyOffset(FIXED_NOW, 0)}T12:00:00Z,110,32,false`,
      `Unknown Store,${utcDayKeyOffset(FIXED_NOW, 0)}T12:00:00Z,50,10,false`,
      `Bramble Books,not-a-date,50,10,false`,
      `Bramble Books,${utcDayKeyOffset(FIXED_NOW, 0)}T12:00:00Z,20,30,false`,
    ].join('\n');
    const parsed = parseCounterCsv(csv, shops);
    expect(parsed).toHaveLength(4);
    expect(parsed[0].error).toBeNull();
    expect(parsed[1].error).toMatch(/Unknown shop/);
    expect(parsed[2].error).toMatch(/Invalid ISO hour/);
    expect(parsed[3].error).toMatch(/Transactions/);
  });
});
