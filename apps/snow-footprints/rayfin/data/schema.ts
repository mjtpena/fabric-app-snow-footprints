import { AppMarker } from './AppMarker.js';
import { EventLift } from './EventLift.js';
import { HourlyCount } from './HourlyCount.js';
import { Person } from './Person.js';
import { Shop } from './Shop.js';
import { StaffingCall } from './StaffingCall.js';
import { WeatherHour } from './WeatherHour.js';

export type AppSchema = {
  Person: Person;
  AppMarker: AppMarker;
  Shop: Shop;
  HourlyCount: HourlyCount;
  WeatherHour: WeatherHour;
  EventLift: EventLift;
  StaffingCall: StaffingCall;
};

export const schema = [Person, AppMarker, Shop, HourlyCount, WeatherHour, EventLift, StaffingCall];
