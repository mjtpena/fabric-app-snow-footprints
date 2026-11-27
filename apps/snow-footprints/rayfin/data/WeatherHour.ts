import { boolean, date, decimal, entity, role, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.createdBy),
})
@role('authenticated', 'update', {
  policy: (claims, item) => claims.sub.eq(item.createdBy),
  exclude: ['createdBy'],
})
@role('authenticated', 'delete', {
  policy: (claims, item) => claims.sub.eq(item.createdBy),
})
export class WeatherHour {
  @uuid() id!: string;
  @text({ min: 1, max: 40 }) region!: string;
  @date() hour!: Date;
  @decimal() tempC!: number;
  @decimal() snowMmHr!: number;
  @decimal() rainMmHr!: number;
  @decimal() windKmh!: number;
  @boolean() isForecast!: boolean;
  @text({ min: 1, max: 255 }) createdBy!: string;
}
