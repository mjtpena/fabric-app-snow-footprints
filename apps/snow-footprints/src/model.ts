import type { EntityDefs } from '@x10/shared/data';
import { AppMarkerDef, PersonDef, type AppMarker, type Person } from '@x10/shared/identity';

export type ShopFormat = 'high-street' | 'mall' | 'outlet' | 'kiosk';

export const limits = {
  shopName: { min: 3, max: 60 },
  region: { min: 1, max: 40 },
  eventLiftReason: { min: 20, max: 200 },
  staffingCallReason: { min: 0, max: 300 },
} as const;

export interface Shop {
  id: string;
  name: string;
  format: ShopFormat;
  region: string;
  openHour: number;
  closeHour: number;
  createdBy: string;
}

export interface HourlyCount {
  id: string;
  shopId: string;
  hour: string;
  visitors: number;
  transactions: number;
  flagged: boolean;
  createdBy: string;
}

export interface WeatherHour {
  id: string;
  region: string;
  hour: string;
  tempC: number;
  snowMmHr: number;
  rainMmHr: number;
  windKmh: number;
  isForecast: boolean;
  createdBy: string;
}

export interface EventLift {
  id: string;
  shopId: string | null;
  day: string;
  liftPct: number;
  reason: string;
  createdBy: string;
}

export interface StaffingCall {
  id: string;
  shopId: string;
  day: string;
  extraStaffHours: number;
  modelLiftPct: number;
  reason: string | null;
  createdBy: string;
}

export type Schema = {
  Person: Person;
  AppMarker: AppMarker;
  Shop: Shop;
  HourlyCount: HourlyCount;
  WeatherHour: WeatherHour;
  EventLift: EventLift;
  StaffingCall: StaffingCall;
};

export const defs: EntityDefs<Schema> = {
  Person: PersonDef,
  AppMarker: AppMarkerDef,
  Shop: {
    name: 'Shop',
    fields: {
      id: 'uuid',
      name: 'text',
      format: 'text',
      region: 'text',
      openHour: 'int',
      closeHour: 'int',
      createdBy: 'text',
    },
  },
  HourlyCount: {
    name: 'HourlyCount',
    fields: {
      id: 'uuid',
      shopId: 'uuid',
      hour: 'date',
      visitors: 'int',
      transactions: 'int',
      flagged: 'bool',
      createdBy: 'text',
    },
  },
  WeatherHour: {
    name: 'WeatherHour',
    fields: {
      id: 'uuid',
      region: 'text',
      hour: 'date',
      tempC: 'decimal',
      snowMmHr: 'decimal',
      rainMmHr: 'decimal',
      windKmh: 'decimal',
      isForecast: 'bool',
      createdBy: 'text',
    },
  },
  EventLift: {
    name: 'EventLift',
    fields: {
      id: 'uuid',
      shopId: 'uuid',
      day: 'date',
      liftPct: 'decimal',
      reason: 'text',
      createdBy: 'text',
    },
  },
  StaffingCall: {
    name: 'StaffingCall',
    fields: {
      id: 'uuid',
      shopId: 'uuid',
      day: 'date',
      extraStaffHours: 'decimal',
      modelLiftPct: 'decimal',
      reason: 'text',
      createdBy: 'text',
    },
  },
};
