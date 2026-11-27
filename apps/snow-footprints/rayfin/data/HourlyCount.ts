import { boolean, date, entity, int, role, text, uuid } from '@microsoft/rayfin-core';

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
export class HourlyCount {
  @uuid() id!: string;
  @uuid() shopId!: string;
  @date() hour!: Date;
  @int() visitors!: number;
  @int() transactions!: number;
  @boolean() flagged!: boolean;
  @text({ min: 1, max: 255 }) createdBy!: string;
}
