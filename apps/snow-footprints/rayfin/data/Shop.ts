import { entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';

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
export class Shop {
  @uuid() id!: string;
  @text({ min: 3, max: 60 }) name!: string;
  @set('high-street', 'mall', 'outlet', 'kiosk') format!: 'high-street' | 'mall' | 'outlet' | 'kiosk';
  @text({ min: 1, max: 40 }) region!: string;
  @int() openHour!: number;
  @int() closeHour!: number;
  @text({ min: 1, max: 255 }) createdBy!: string;
}
